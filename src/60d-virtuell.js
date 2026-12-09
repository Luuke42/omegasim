  // ============================== VIRTUELLE FAHRT (v1.1.3, WIP) ==============================
  //
  // BESTELLT: "Modus 'virtuell' neben 'auf Bahn' und 'frei': virtuelles Auto auf der Editor-Strecke
  // mit Verfolgerkamera, Rueckfall Balkonia, 3D-Auto nach der Physik, mit Motorsound, erst einmal
  // ohne NPCs, nur Zeitnahme." Und auf Nachfrage: "frei fahren" (nicht in der Spur gefuehrt).
  //
  // DER KNIFF: Das virtuelle Auto ist ein Garagenauto ohne Bluetooth. Es meldet dieselben Pakete wie
  // ein echtes (Byte 11 Teilezaehler, Byte 12 Teilecode, 0x00 neben der Bahn) ueber onCarNotify. Damit
  // laufen Rundenzeit, Sektoren, Rennen, Time Attack, Telemetrie und Motorsound ohne zweite
  // Zeitnahme. Gesendet wird an eine Attrappe (rx), die nichts tut.
  //
  // FAHREN: Tempo aus der Physik (physEngine, also das gewaehlte Fahrgefuehl), Richtung aus dem
  // uebertragenen Lenkwinkel (outputs.servoAngle) nach dem Einspurmodell mit Haftgrenze: bei hohem
  // Tempo dreht das Auto nicht enger, als die Reifen tragen. Neben der Bahn bremst der Teppich; wer
  // laenger als VF_ABSEITS_ZURUECK_MS daneben steht, wird zurueckgesetzt (wie von Hand).
  //
  // BILD: eigener, kleiner WebGL-Renderer (keine Bibliothek): Boden, Fahrbahn aus der Mittellinie des
  // Editors (trackCenterline/trackNormals), Randsteine wie im Editor (links blau-weiss, rechts
  // rot-weiss), Teilegrenzen, Start/Ziel, Verfolgerkamera. Das Auto ist seit v1.1.9 der Vulture V5R aus
  // Speed Dreams (Modell, Lichter, Federung, Fahrdaten); der Kasten in Autofarbe bleibt als Rueckfall.
  const VF_RAD_GRAD = 26;           // groesster Radeinschlag bei vollem Lenkbefehl
  const VF_ACHSE = 7.0;             // Radstand in Streckeneinheiten (~7,5 cm)
  const VF_MU = 1.0;                // Haftbeiwert auf trockener Bahn (mal gripScale fuer Regen)
  const VF_ABSEITS_BREMSE = 3.0;    // Tempoverlust neben der Bahn je Sekunde (exponentiell)
  const VF_ABSEITS_ZURUECK_MS = 2500;
  // v1.6.69 BESTELLT: "Mach eine Option, die mir erlaubt, im virtuellen Fahren abzuschalten, dass das Auto zurueck auf die
  // Strecke gesetzt wird." Ab Werk an (wie bisher); aus = neben der Bahn weiterfahren, zurueck nur ueber den Knopf.
  const VF_ZURUECK_STORE = 'omegasim-vf-zuruecksetzen';
  function vfZuruecksetzenAn() { try { return localStorage.getItem(VF_ZURUECK_STORE) !== 'aus'; } catch (e) { return true; } }
  // v1.3.125: Option "Kein Tempoverlust neben der Bahn" (Vorgabe Aus = das Auto bremst wie bisher).
  // 'aus' schaltet den Tempoverlust ab, das Auto faehrt neben der Bahn ungebremst weiter.
  // v1.8.95 BESTELLT: "Standardmäßig sollen virtuelle Autos neben der Strecke nicht ausgebremst werden." Die Bremse ist jetzt nur noch
  // an, wenn der Wert ausdruecklich 'an' ist (nur der Schalter schreibt 'an'). Wer nie geschaltet hat (kein Eintrag) bekommt die neue
  // Vorgabe ohne Umstellung; wer 'aus' oder 'an' gewaehlt hat, behaelt seine Wahl. 'an' = Tempoverlust, Gasdeckel und Griffverlust
  // neben der Bahn (auf echten Strecken auch die Kiesbremse); aus = das Auto faehrt ungebremst weiter.
  const VF_ABSEITS_BREMSE_STORE = 'omegasim-vf-abseits-bremse';
  function vfAbseitsBremseAn() {
    try { return localStorage.getItem(VF_ABSEITS_BREMSE_STORE) === 'an'; } catch (e) { return false; }
  }
  const VF_TAKT_MS = 45;            // Paketfolge wie ein echtes Auto
  // Autos in echter 1:50-Groesse (aus dem Fork gnen54, Vergleich mit Fusion: Autos waren zu gross). Bisher war jedes
  // Auto pauschal 9,6 Einheiten lang (gut 10 cm echt). 1 m am Vorbild = 20 mm = 1,86 Einheiten (TRACK_UNITS_PER_CM 0,930).
  // VF_AUTO (Kasten, Kollision, Rand) wird beim Laden des Modells auf dessen Masse gesetzt; Startwert 4,4 x 2,0 x 1,3 m.
  const VF_EINHEITEN_JE_M = 1000 / 50 * 0.093023;
  const VF_AUTO = { L: 4.4 * VF_EINHEITEN_JE_M, B: 2.0 * VF_EINHEITEN_JE_M, H: 1.3 * VF_EINHEITEN_JE_M };
  const VF_AUTO_START = Object.assign({}, VF_AUTO);   // v1.7.116: je Fahrt zuruecksetzen (sonst Masse des vorigen Autos)
  function vfAutoMasseSetzen(d) {
    if (!d || !(d.laenge > 0)) return;
    VF_AUTO.L = d.laenge * VF_EINHEITEN_JE_M;
    if (d.breite > 0) VF_AUTO.B = d.breite * VF_EINHEITEN_JE_M;
    if (d.hoehe > 0) VF_AUTO.H = d.hoehe * VF_EINHEITEN_JE_M;
  }
  const VF = { aktiv: false, car: null, vorherRolle: null, vorherSpieler: null, schicht: null, cv: null, hud: null,
               gl: null, prog: null, bahn: null, auto: null, pts: null, nrm: null, tiles: null, zu: false,
               x: 0, y: 0, h: 0, idx: 0, zaehler: 0, kachel: -2, abseits: false, abseitsSeit: 0, raf: 0, takt: 0,
               letzt: 0, kam: null, rundeAb: 0, letzte: null, beste: null, trackModeVorher: null,
               npcs: null, npcBogen: null, npcRunde: 0, tempoFaktor: 1 };

  // v1.1.3 GEMELDET: "Ich kann das virtuelle Auto mit Pfeiltasten nicht steuern." Die Menuefuehrung
  // (50b-menu-nav.js) nahm die Pfeiltasten, sobald auf der Seite bedienbare Zeilen lagen, und das Pad
  // fuhr im Menue-Zustand nicht. Waehrend der virtuellen Fahrt fahren Pfeiltasten und Pad IMMER:
  // menuNavActive() und konsoleMenue() fragen das hier ab. Als Funktionsdeklaration und mit try, weil
  // sie schon gerufen werden kann, bevor VF angelegt ist.
  function vfAktiv() { try { return !!VF.aktiv; } catch (e) { return false; } }
  // v1.5.84 BESTELLT: "Fallback-Strecke soll eine Boxengasse haben (ersten beiden Geraden nach Start/Ziel kannst du durch
  // Boxengasse ersetzen)". Balkonia wie in der Challenge (SG2RLGR3...), nur G2 -> B: das Boxenteil ist so lang wie zwei
  // Geraden, die Form der Strecke bleibt. Die Challenge selbst bleibt unveraendert.
  // v1.8.105: VF_ERSATZ_CODE ist nur noch der letzte Rueckfall (und die Strecke der Probefahrt). Ohne gebaute Bahn faehrt
  // Virtuell auf der Strecke der neuesten echten Zeiten mit Boxengasse vor Start/Ziel (vfErsatzCode, 72c-strecken-online.js).
  const VF_ERSATZ_CODE = 'SBRLGR3LGHLGLJR4G3R2@270';
  function vfTilesWaehlen() {
    if (currentTrackTiles && currentTrackTiles.length >= 3) return currentTrackTiles;
    let p = null, fest = true;
    try { const e = vfErsatzInfo(); p = codeToTrack(e.code); fest = e.quelle === 'fest'; } catch (e) { p = null; }
    if (!p || !p.tiles || p.tiles.length < 3) { p = codeToTrack(VF_ERSATZ_CODE); fest = true; }
    if (p && p.tiles && p.tiles.length >= 3) {
      currentTrackTiles = p.tiles;
      if (typeof refreshTrackPreview === 'function') refreshTrackPreview();
      showHudToast(fest ? t('Keine Strecke im Editor - es geht auf Balkonia') : t('Keine Strecke im Editor - es geht auf die Strecke mit den neuesten Zeiten'));
      return p.tiles;
    }
    return null;
  }
  // Kartentyp -> gemeldeter Code (auf der Schiene).
  function vfCode(typ) {
    if (typ === TILE_TYPE.START) return START_CODE_RAIL;
    if (typ === TILE_TYPE.PIT) return 0x07;
    if (typ === TILE_TYPE.ENGE) return 0x0a;
    return typ & 0xff;
  }

  // ---- WebGL ------------------------------------------------------------------------------
  function vfShader(gl, typ, quelle) {
    const s = gl.createShader(typ);
    gl.shaderSource(s, quelle); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function vfProgramm(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
      'attribute vec3 p; attribute vec3 c; uniform mat4 m; uniform mat4 w; uniform vec3 aug; varying vec3 vc; varying float vd; varying float vsd;'
      + 'void main(){ vec4 q = w * vec4(p, 1.0); gl_Position = m * q; vc = c; vd = gl_Position.w;' + ' vec2 dd_ = q.xz - aug.xz; vsd = max(dot(dd_, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd_, dd_) + 0.0001);' + '}'));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
      'precision mediump float; varying vec3 vc; varying float vd; varying float vsd; uniform vec3 nebel; uniform vec3 dunst; uniform float alf; uniform vec3 sonne;'
      + 'void main(){ float f = ' + vfNebelF() + '; gl_FragColor = vec4(mix(vc * sonne, mix(nebel, dunst, vsd * vsd), f), alf); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  function vfPuffer(gl, daten) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(daten), gl.STATIC_DRAW);
    return { b, n: daten.length / 6 };
  }
  // Himmel: ein Vollbild-Quad in NDC. Der Farbverlauf wird im WELTRAUM gerechnet und bleibt beim
  // Umsehen am Horizont (v1.3.124). Die (ungenormte) Blickrichtung ist im Bild linear - sie wird je
  // ECKE aufgespannt und interpoliert; im Pixel bleibt nur Normieren und Mischen. Die Kamerabasis kommt
  // als Zahlen (uniform3f), ohne Arrays je Bild.
  function vfProgrammHimmel(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
      'attribute vec3 p; uniform vec3 right; uniform vec3 up; uniform vec3 fwd; uniform vec2 halb; varying vec3 vdir;'
      + 'void main(){ gl_Position = vec4(p, 1.0); vdir = fwd + right * (p.x * halb.x) + up * (p.y * halb.y); }'));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
      // v1.5 BESTELLT ("skybox ... damit der Horizont nicht so kahl aussieht"): eigene Wolken aus Rauschen (4 Lagen) auf
      // einer gedachten Wolkendecke, die langsam zieht, und ein Schein um die Sonne. highp, wo es das gibt: das Rauschen
      // braucht die Genauigkeit (mediump liefert auf Handys Streifen).
      '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vdir; uniform vec3 horizont; uniform vec3 zenit; uniform float wolken; uniform float zeit; uniform float regen; uniform float dunkel; uniform float nacht;'
      + 'uniform vec3 dunst; uniform float umwelt; uniform vec3 unten;'
      + 'float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }'
      + 'float rs(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);'
      + ' return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), f.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + vec2(1.0, 1.0)), f.x), f.y); }'
      + 'float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * rs(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }'
      // v1.5.94 (G2): natuerlicherer Verlauf - am Horizont schnell, nach oben langsam tiefer, ein heller Saum am Horizont.
      + 'void main(){ vec3 d = normalize(vdir); float h = pow(clamp(d.y + 0.03, 0.0, 1.0), 0.55);'
      + ' vec3 c = mix(horizont, zenit, h) + vec3(0.07, 0.065, 0.05) * exp(-abs(d.y) * 16.0);'
      // v1.5.94 (G3): zur Sonne hin heller und waermer in Horizontnaehe (dieselbe Farbe wie der Dunst in der Ferne).
      + ' vec2 hz = d.xz * inversesqrt(dot(d.xz, d.xz) + 0.0001); float sd = max(dot(hz, vec2(0.8137, 0.5812)), 0.0);'
      + ' c = mix(c, dunst, sd * sd * pow(1.0 - h, 3.0));'
      // v1.7.70: Sonnenschein nachts aus, unter Wolken/Regen gedaempft.
      + ' float s = max(dot(d, normalize(vec3(0.35, 0.9, 0.25))), 0.0); c += vec3(1.0, 0.92, 0.78) * (pow(s, 48.0) * 0.45 + pow(s, 5.0) * 0.10) * (1.0 - dunkel) * (1.0 - 0.8 * regen);'
      + ' float dd = 0.0;'
      + ' if (d.y > 0.015 && wolken > 0.0) {'
      + '  vec2 uv = d.xz / d.y * 0.55 + vec2(zeit * 0.006, zeit * 0.002);'
      + '  float n = fbm(uv * 1.6);'
      + '  float dichte = smoothstep(0.62 - 0.22 * regen - 0.18 * wolken, 0.92, n) * smoothstep(0.015, 0.22, d.y);'
      + '  vec3 wf = mix(mix(vec3(0.98), horizont, 0.25), vec3(0.52, 0.55, 0.60), regen) * (0.82 + 0.18 * smoothstep(0.4, 0.9, n)) * (1.0 - dunkel);'
      + '  dd = clamp(dichte, 0.0, 1.0); c = mix(c, wf, dd * 0.92); }'
      // v1.7.70: Sterne (nur nachts): ein runder Punkt in wenigen Zellen eines Gitters am Himmel, unter Wolken weg.
      + ' if (nacht > 0.0 && d.y > 0.02) { vec2 sp = d.xz / (d.y + 0.25) * 140.0; float st = hs(floor(sp));'
      + '  float b = step(0.994, st) * smoothstep(0.46, 0.05, length(fract(sp) - 0.5)) * (1.0 - dd) * smoothstep(0.02, 0.2, d.y);'
      + '  c += vec3(0.9, 0.93, 1.0) * b * nacht * (1.1 + 0.9 * fract(st * 977.0)); }'
      // Nur fuer die Umgebungskarte (G2): unter dem Horizont der Boden.
      + ' if (umwelt > 0.5 && d.y < 0.0) c = mix(c, unten, smoothstep(0.0, 0.1, -d.y));'
      + ' gl_FragColor = vec4(c, 1.0); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return { p, ap: gl.getAttribLocation(p, 'p'), right: gl.getUniformLocation(p, 'right'),
             up: gl.getUniformLocation(p, 'up'), fwd: gl.getUniformLocation(p, 'fwd'), halb: gl.getUniformLocation(p, 'halb'),
             horizont: gl.getUniformLocation(p, 'horizont'), zenit: gl.getUniformLocation(p, 'zenit'),
             wolken: gl.getUniformLocation(p, 'wolken'), zeit: gl.getUniformLocation(p, 'zeit'), regen: gl.getUniformLocation(p, 'regen'),
             dunkel: gl.getUniformLocation(p, 'dunkel'), nacht: gl.getUniformLocation(p, 'nacht'),
             dunst: gl.getUniformLocation(p, 'dunst'), umwelt: gl.getUniformLocation(p, 'umwelt'), unten: gl.getUniformLocation(p, 'unten') };
  }
  function vfHimmel(gl) {
    const a = [-1, 1, 0, 1, 1, 0, 1, -1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0];
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
    return { b, n: 6 };
  }
  // ---- v1.8.45: HIMMEL MIT BAUMRING AM HORIZONT (nur freie Strecken mit himmel: 'baeume', WIP) ----
  // BESTELLT: "In Hockenheim, the Sichtweite is too short and I don't see the backwall painting. Go for a skybox instead with
  // trees on the horizon (can have a painted look)." Der Himmel (Verlauf, Wolken, Sonne) ist schon da; dazu kommt ein Band um
  // die Kamera (Zylinder, Radius VF_HIMMEL_BAUM_R, folgt der Kamera, schreibt keine Tiefe) mit einem gemalten Wald:
  // vier Lagen Baumkronen und Tannen als Pinselkleckse, hinten blass und blau, vorn dunkel, unten im Dunst des Horizonts.
  // Das Bild entsteht einmal je Sitzung auf einer Leinwand (kein Download), der Zylinder ist ein Zeichenaufruf.
  // Wiederverwendbar: jede freie Strecke setzt in VF_FREIE einfach himmel: 'baeume' (und fern, nebel fuer die Sicht).
  const VF_HIMMEL_BAUM_R = 5200, VF_HIMMEL_BAUM_H = 520, VF_HIMMEL_BAUM_UNTEN = -90, VF_HIMMEL_BAUM_WDH = 4;
  let vfHimmelBaumBild = null;
  function vfHimmelBaeumeBild() {
    if (vfHimmelBaumBild) return vfHimmelBaumBild;
    const W = 2048, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const rnd = vfZufall(8472);
    g.clearRect(0, 0, W, H);
    // Lagen von hinten (blass, klein, hoher Horizont) nach vorn (dunkel, gross, tiefer): [Grundlinie, Hoehe, Farbe, Anzahl, Tannenanteil]
    const lagen = [[0.80, 70, [128, 150, 150], 150, 0.15], [0.84, 84, [100, 128, 118], 130, 0.3], [0.89, 100, [70, 104, 78], 110, 0.45], [0.95, 118, [46, 80, 52], 90, 0.55]];
    const wickel = (fn) => { fn(0); fn(-W); fn(W); };   // nahtlos: jede Form auch um eine Bildbreite versetzt
    lagen.forEach(([basis, hoeh, c, n, tanne], li) => {
      const y0 = H * basis;
      // Unterholz-Band der Lage (ein Streifen Gruen, damit zwischen den Staemmen kein Himmel durchscheint)
      g.fillStyle = 'rgb(' + c.map((x) => Math.round(x * 0.85)).join(',') + ')';
      g.fillRect(0, y0 - hoeh * 0.18, W, H - (y0 - hoeh * 0.18));
      for (let i = 0; i < n; i++) {
        const x = rnd() * W, h = hoeh * (0.55 + rnd() * 0.55), br = h * (0.26 + rnd() * 0.14), ton = 0.82 + rnd() * 0.36;
        const col = (f, a) => 'rgba(' + c.map((v) => Math.max(0, Math.min(255, Math.round(v * ton * f)))).join(',') + ',' + a + ')';
        if (rnd() < tanne) {
          // Tanne: uebereinander gesetzte Dreiecke mit weichem Pinselrand
          wickel((dx) => {
            g.fillStyle = col(0.8, 1);
            for (let s = 0; s < 5; s++) {
              const t = s / 5, yy = y0 - h * (1 - t * 0.78), bb = br * (0.35 + t * 0.9);
              g.beginPath(); g.moveTo(x + dx, yy - h * 0.2); g.lineTo(x + dx - bb, yy + h * 0.17); g.lineTo(x + dx + bb, yy + h * 0.17); g.closePath(); g.fill();
            }
            g.fillStyle = col(1.18, 0.55);
            g.beginPath(); g.moveTo(x + dx - br * 0.1, y0 - h); g.lineTo(x + dx - br * 0.55, y0 - h * 0.45); g.lineTo(x + dx - br * 0.05, y0 - h * 0.5); g.closePath(); g.fill();
          });
        } else {
          // Laubbaum: Krone aus Klecksen (hell oben links, dunkel unten rechts), kurzer Stamm
          wickel((dx) => {
            g.fillStyle = col(0.55, 1); g.fillRect(x + dx - 1.4, y0 - h * 0.34, 2.8, h * 0.4);
            const kx = x + dx, ky = y0 - h * 0.62, kr = h * 0.42;
            for (let k = 0; k < 9; k++) {
              const a = rnd() * 6.283, rr = rnd() * kr * 0.62, px = kx + Math.cos(a) * rr * 1.1, py = ky + Math.sin(a) * rr * 0.9;
              const sh = 0.78 + 0.34 * (0.5 - (px - kx) / (kr * 2) - (py - ky) / (kr * 2));
              g.fillStyle = col(sh, 0.95); g.beginPath(); g.ellipse(px, py, kr * (0.34 + rnd() * 0.16), kr * (0.3 + rnd() * 0.14), rnd(), 0, 6.283); g.fill();
            }
            g.fillStyle = col(1.22, 0.5); g.beginPath(); g.ellipse(kx - kr * 0.25, ky - kr * 0.3, kr * 0.3, kr * 0.22, 0, 0, 6.283); g.fill();
          });
        }
      }
    });
    const d = g.getImageData(0, 0, W, H);
    vfHimmelBaumBild = { d: new Uint8Array(d.data), w: W, h: H };
    return vfHimmelBaumBild;
  }
  function vfHimmelBaeumeBauen(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
      'attribute vec3 p; attribute vec2 uv; uniform mat4 m; uniform vec3 aug; uniform vec3 mass; varying vec2 vuv; varying float vh;'
      + 'void main(){ vec3 q = vec3(aug.x + p.x * mass.x, p.y * mass.y + mass.z, aug.z + p.z * mass.x); gl_Position = m * vec4(q, 1.0); vuv = uv; vh = uv.y; }'));   // v1.8.95: mass.y = Hoehenfaktor; v1.8.105: mass.z = Absenkung
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
      'precision mediump float; uniform sampler2D tx; uniform vec3 nebel; uniform vec3 sonne; uniform float fuss; varying vec2 vuv; varying float vh;'
      // Farbe mal Tageslicht; zum Horizont (unten im Band) in den Dunst des Himmels gemischt
      + 'void main(){ vec4 t = texture2D(tx, vuv); if (t.a < 0.04) discard;'
      + ' float dunst = clamp(0.30 + fuss * smoothstep(0.55, 1.0, vh), 0.0, 1.0);'   // v1.8.105: fuss (0,7 echte Strecken)
      + ' vec3 c = mix(t.rgb * (0.35 + 0.65 * sonne), nebel, dunst * 0.8);'
      + ' gl_FragColor = vec4(c, t.a); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    // Zylinder: 96 Segmente, y von unten bis oben, u zaehlt VF_HIMMEL_BAUM_WDH Wiederholungen, v 0 oben / 1 unten
    const seg = 96, a = [];
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * 6.2832, a1 = (i + 1) / seg * 6.2832, u0 = i / seg * VF_HIMMEL_BAUM_WDH, u1 = (i + 1) / seg * VF_HIMMEL_BAUM_WDH;
      const o = VF_HIMMEL_BAUM_UNTEN, h = VF_HIMMEL_BAUM_H + VF_HIMMEL_BAUM_UNTEN;
      const q = (ang, y, u, v) => [Math.cos(ang), y, Math.sin(ang), u, v];
      [q(a0, h, u0, 0), q(a1, h, u1, 0), q(a1, o, u1, 1), q(a0, h, u0, 0), q(a1, o, u1, 1), q(a0, o, u0, 1)].forEach((v) => a.push(...v));
    }
    const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
    const tx = vfTexturHoch(gl, vfHimmelBaeumeBild(), false, 2, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    const u = {}; ['m', 'aug', 'mass', 'tx', 'nebel', 'sonne', 'fuss'].forEach((x) => { u[x] = gl.getUniformLocation(p, x); });
    return { gl, p, u, vbo, n: a.length / 5, tx, ap: gl.getAttribLocation(p, 'p'), auv: gl.getAttribLocation(p, 'uv'), pv: new Float32Array(16) };
  }
  function vfHimmelBaeumeMalen(gl, pv, auge) {
    if (!VF.himBaeume || VF.himBaeume.gl !== gl) VF.himBaeume = vfHimmelBaeumeBauen(gl);
    const H = VF.himBaeume;
    if (H.kaputt) return;
    gl.useProgram(H.p);
    for (let i = 0; i < 16; i++) H.pv[i] = pv[i];
    gl.uniformMatrix4fv(H.u.m, false, H.pv);
    vfTzSetzen(gl, H.u);
    gl.uniform3f(H.u.aug, auge[0], auge[1], auge[2]);   // nach vfTzSetzen (das schreibt aug aus dem Auge des Spielers)
    // v1.8.95: ohne Zimmer (Carrera-Bahnen) naeher (3400, in die ferne Ebene von 4000) und im selben Winkel (Hoehe mal 3400/5200).
    // v1.8.105 BESTELLT: "virtuelles Fahren: am Horizont ist ein weißer Streifen - schiebe ggf den bäume-horizont etwas runter,
    // damit der da nicht ist". Der untere Teil des Rings ist stark in den Horizontdunst gemischt (dunst bis 0,8); weil der Boden
    // die Ringkante erst knapp unter der Hoehe 0 verdeckt, stand dieser fast weisse Dunststreifen sichtbar zwischen Boden und
    // Baeumen. Der Ring sitzt jetzt VF_HIMMEL_RING_SENK Einheiten tiefer (der dunstigste Fuss liegt hinter dem Boden), und der
    // Dunst steigt zum Fuss nur noch um VF_HIMMEL_RING_FUSS statt 0,7: die Baeume stehen gruen auf dem Boden. Nur Carrera-Bahnen
    // (echte Strecken behalten ihren Ring). Kein Zusatzaufwand: ein Uniform, gleicher Zeichenaufruf.
    const ring = VF.himmelRaum && !(VF.frei && VF.frei.himmel);
    if (ring) gl.uniform3f(H.u.mass, VF_HIMMEL_RING_R, VF_HIMMEL_RING_R / VF_HIMMEL_BAUM_R, -VF_HIMMEL_RING_SENK);
    else gl.uniform3f(H.u.mass, VF_HIMMEL_BAUM_R, 1, 0);
    gl.uniform1f(H.u.fuss, ring ? VF_HIMMEL_RING_FUSS : 0.7);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, H.tx); gl.uniform1i(H.u.tx, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, H.vbo);
    gl.enableVertexAttribArray(H.ap); gl.vertexAttribPointer(H.ap, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(H.auv); gl.vertexAttribPointer(H.auv, 2, gl.FLOAT, false, 20, 12);
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, H.n);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); if (cull) gl.enable(gl.CULL_FACE);
    gl.disableVertexAttribArray(H.ap); gl.disableVertexAttribArray(H.auv);
  }
  function vfHex(hex) {
    const h = String(hex || '#888888').replace('#', '');
    const v = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
  }
  // Ein Viereck (zwei Dreiecke) in der Ebene y.
  function vfQuad(a, p1, p2, p3, p4, y, f) {
    [p1, p2, p3, p1, p3, p4].forEach((p) => a.push(p[0], y, p[1], f[0], f[1], f[2]));
  }
  // Eine senkrechte Wand (zwei Dreiecke) zwischen y0 und y1 an den zwei Kartenpunkten p1, p2.
  function vfWand(a, p1, p2, y0, y1, f) {
    [p1, p2, p2, p1, p2, p1].forEach((p, i) => a.push(p[0], [y0, y0, y1, y0, y1, y1][i], p[1], f[0], f[1], f[2]));
  }
  // ---- BAHN UND BODEN MIT TEXTUREN (v1.3.39, WIP) ----------------------------------------------
  // BESTELLT: "Verbessere die Textur der Schienen. Du darfst kleinere Kratzer reinmachen." und
  // "Verbessere die Textur jenseits der Schienen. Es soll aussehen wie ein Parkett- oder Laminatboden
  // (nicht nur eine Textur wenn moeglich). Achte darauf, dass der Massstab korrekt ist (1/50)."
  //
  // MASSSTAB: Die Szene rechnet in den Einheiten der Streckenkarte (x = Karten-x, z = Karten-y, y oben),
  // TRACK_UNITS_PER_CM = 0,930 Einheiten je ECHTEM Zentimeter: eine gerade Kachel (43 cm) ist 40
  // Einheiten lang, die Fahrbahn (25 cm) 23,3 Einheiten breit. Die echte Bahn liegt auf einem echten
  // Fussboden, also liegen die Dielen in echten Massen im selben System: 19 x 130 cm = 17,7 x 120,9
  // Einheiten (gut drei Viertel der Bahnbreite), Fischgraet-Staebe 7 x 35 cm = 6,5 x 32,6. Fuer das
  // 1:50-Auto ist eine Diele 9,5 m breit - so sieht es auf dem Wohnzimmerboden auch aus.
  //
  // LATENZ (100-Euro-Handys): Die Pixel der Texturen entstehen EINMAL je Sitzung (vfTexDaten, der
  // Boden nur fuer die gewaehlte Art), eine neue Fahrt laedt sie nur hoch (mit Mipmaps). Die Geometrie
  // entsteht einmal je Fahrt. Je Bild: drei Zeichenaufrufe mit EINEM Texturzugriff je Pixel; der Glanz
  // (Fresnel) wird je Ecke gerechnet, nicht je Pixel. Der Boden schreibt keine Tiefe (er liegt unter
  // allem), damit flackert zwischen Boden und Fahrbahn nichts, auch nicht bei 16-Bit-Tiefenpuffern.
  const VF_BODEN_STORE = 'omegasim-vf-boden';
  // ton: Grundtoene der Dielen (je Diele einer, leicht gestreut), maser: Farbe der Jahresringe,
  // ringCm: Ringabstand, poren: Anteil der Porenstriche (Eiche), ast: Wahrscheinlichkeit eines Asts.
  const VF_BOEDEN = [
    // v1.8.13 BESTELLT: "Make the track more realistic, like in the attached photos." Die Fotos zeigen zwei Eichenlaminate:
    // 'eiche' = warmes rotbraunes Eichenlaminat mit kraeftiger Maserung (feine dunkle Porenstriche) und dunklen schmalen Fugen,
    // 'grau' = helleres graubeiges Eichenlaminat. Kennungen bleiben (gespeicherte Wahl), nur Namen und Farben aendern sich.
    { id: 'eiche', name: 'Eiche rotbraun', art: 'diele', breiteCm: 19, laengeCm: 130, spalten: 8, zeilen: 1,
      ton: [[152, 110, 86], [140, 99, 77], [162, 118, 93], [132, 93, 72], [147, 105, 82]], maser: [96, 62, 44],
      kontrast: 0.62, ringCm: 0.9, poren: 6.0, ast: 0.25, glanz: 0.34 },
    { id: 'grau', name: 'Eiche grau-beige', art: 'diele', breiteCm: 19.3, laengeCm: 128.5, spalten: 8, zeilen: 1,
      ton: [[184, 164, 140], [172, 152, 129], [194, 174, 150], [163, 144, 122], [178, 158, 135]], maser: [124, 100, 78],
      kontrast: 0.50, ringCm: 1.1, poren: 3.5, ast: 0.3, glanz: 0.36 },
    { id: 'fischgraet', name: 'Fischgrät', art: 'fischgraet', breiteCm: 7, laengeCm: 35, spalten: 16, zeilen: 2,
      ton: [[190, 143, 94], [176, 128, 82], [201, 157, 106], [163, 118, 74], [184, 136, 86]], maser: [122, 82, 48],
      kontrast: 0.42, ringCm: 0.8, poren: 1.0, ast: 0.08, glanz: 0.28 },
    // v1.5 BESTELLT: "als weitere Bodenart (Standard) den Rasen ... mit Baeumen in der Ferne, damit der Horizont nicht so
    // kahl aussieht". Eigener Rasen (kein Code aus uno-com-escada, das ist PolyForm Noncommercial): nahtlose Fliesen aus
    // Rauschen in drei Lagen und kurzen Halmen, im Dielenraster ohne Fugen gelegt. Baeume: vfBaeumeBauen.
    // v1.6.44 aus gnen54s PR 4 (ee49684, 0796adc): "ein neutraler Boden ohne Dielen, nicht komplett eintoenig, so ein bisschen
    // wie marmoriert, nicht schwarz". Nahtlos kachelbare Flaeche 120 x 60 cm, ohne Fugen.
    { id: 'stein', name: 'Stein grau marmoriert', art: 'flaeche', breiteCm: 60, laengeCm: 120, spalten: 1, zeilen: 1,
      ton: [[104, 104, 107]], hell: [130, 130, 133], ader: [70, 70, 75], glanz: 0.34 },
    { id: 'rasen', name: 'Rasen (klassisch)', art: 'rasen', flock: true, breiteCm: 120, laengeCm: 120, spalten: 2, zeilen: 1,
      ton: [[46, 78, 32], [72, 106, 44], [104, 116, 58]], maser: [0, 0, 0], kontrast: 0, ringCm: 1, poren: 0, ast: 0, glanz: 0.0 },
    // v1.7.32 BESTELLT: "mache einen weiteren Untergrund RoRe. Hier soll der Rasen wie auf dem 2. Screenshot aussehen und der
    // Asphalt auch wie die Strasse dort (Rollrennstrecke)". Gedeckteres, olives Gras mit dunklen Bueschelflecken, gelbbraunen
    // trockenen Stellen und Erdflecken (erde); die Fahrbahn wird dazu grauer Asphalt (vfBahnArt).
    { id: 'rore', name: 'Rasen (RoRe)', art: 'rasen', flock: true, breiteCm: 120, laengeCm: 120, spalten: 2, zeilen: 1,
      ton: [[50, 66, 34], [88, 102, 56], [128, 118, 74]], erde: [112, 98, 74], trockenAb: 0.58, halmKontrast: 1.7,
      maser: [0, 0, 0], kontrast: 0, ringCm: 1, poren: 0, ast: 0, glanz: 0.0 },
  ];
  const VF_ATLAS_B = 2048, VF_ATLAS_H = 1024;   // Bodenatlas (8 MB, mit Mipmaps 10,7 MB)
  // v1.5.88 BESTELLT: "Textur der Strecke verbessern (höhere Auflösung des Belages und der Randstreifen) - sieht vor allem
  // in Motorhaubenkamera nicht so gut aus". Doppelte Aufloesung in beiden Richtungen: Fahrbahn 20 statt 10 px je cm quer
  // und 48 statt 24 px je cm laengs, Randstreifen 512 x 2048. Alles, was in Pixeln gemessen war (Fugen, Striche im
  // Randstreifen, Abrieb), ist mit VF_TEX_K mitgewachsen; was in cm gezeichnet wird, bleibt gleich gross, nur schaerfer.
  const VF_TEX_K = 2;
  const VF_BAHN_TEX = 1024 * VF_TEX_K, VF_BAHN_SPALTE = 256 * VF_TEX_K;   // Fahrbahn: 4 Teile nebeneinander (3 gebraucht, 1 Start/Ziel)
  // v1.5.84: Ort der Ziellinie auf dem Startteil (Anteil der Laenge in Fahrtrichtung), fuer Textur und Rundenzaehlung.
  const VF_ZIEL_ANTEIL = 0.8;
  const VF_RAND_B = 256 * VF_TEX_K, VF_RAND_H = 1024 * VF_TEX_K;   // Randstreifen: blau | rot, 4 Pfeiltakte uebereinander
  const VF_FUGE = 0.07;                          // halbe Steckfuge in Einheiten (zusammen ~1,5 mm)
  const VF_FUGE_FARBE = [0.22, 0.22, 0.23];
  // v1.7.81: Querschnitt des Randsteins von innen (Fahrbahn) nach aussen: [Anteil der Breite, Anteil der Hoehe ky, Licht].
  const VF_RAND_PROFIL = [[0, 0.45, 0.78], [0.07, 0.85, 0.93], [0.16, 1, 1.0], [0.84, 1, 1.0], [0.93, 0.8, 0.9], [1, 0.35, 0.74]];
  const VF_RAND_GLANZ = 0.24;
  // v1.8.13 BESTELLT: "Add an option where the CH kerbs (Randstreifen) are not raised but like on the real track."
  // Optionen > Virtuell > Strecke und Umgebung: eben = bündig mit der Fahrbahn (nur aufgedruckt, gleiche Farben und
  // Pfeile), ohne Höhenstufe und ohne Rattern. Ab Werk aus (erhabener Randstein wie bisher); gilt ab der nächsten Fahrt.
  const VF_RANDFLACH_STORE = 'omegasim-vf-randflach';
  function vfRandFlach() { try { return localStorage.getItem(VF_RANDFLACH_STORE) === 'an'; } catch (e) { return false; } }
  // v1.8.13 BESTELLT: "Besides rain, add snow in virtual driving (effects like rain, it does not stay lying on the ground)."
  // Schnee ist Regen mit anderer Darstellung: gleiche Front, gleicher (nasser) Griff, aber fallen Flocken, kein Donner,
  // kein Regenrauschen, nasser Glanz nur wie bei leichtem Regen, nichts bleibt liegen. Ab Werk aus.
  const VF_SCHNEE_STORE = 'omegasim-vf-schnee';
  const VF_SCHNEE_GLANZ_MAX = 0.3;
  function vfSchneeAn() { try { return localStorage.getItem(VF_SCHNEE_STORE) === 'an'; } catch (e) { return false; } }
  function vfSchneeSetzen(an) { try { localStorage.setItem(VF_SCHNEE_STORE, an ? 'an' : 'aus'); } catch (e) { /* privat */ } }
  // Schnee faellt nur in der virtuellen Fahrt und nur, solange es "regnet" (weather === 'rain').
  function vfSchneeAktiv() { return !!(typeof VF !== 'undefined' && VF.aktiv && vfSchneeAn() && typeof weather !== 'undefined' && weather === 'rain'); }
  // Gemerkte Pixel (einmal je Sitzung) und wie oft sie erzeugt wurden (Selbsttest).
  const vfTexDaten = { bahn: null, rand: null, boden: null, bodenId: null };
  const vfTexZaehler = { bahn: 0, rand: 0, boden: 0 };
  function vfBodenWahl() {
    // Freie Strecken (nur virtuell) liegen immer auf Rasen.
    // v1.7.32: dort auch RoRe (die Toernerschleife ist eine Rollrennstrecke).
    if (VF.frei || (!VF.aktiv && VF.frei === undefined && typeof vfFreiWahl === 'function' && vfFreiWahl())) {
      try { return localStorage.getItem(VF_BODEN_STORE) === 'rasen' ? 'rasen' : 'rore'; } catch (e) { return 'rore'; }
    }
    // v1.5: Rasen ist der Standard (ohne gespeicherte Wahl).
    // v1.7.34 BESTELLT: "replace the original gras with the new one" und "allow me to choose between the original and the new
    // grass": ohne Wahl der neue Rasen (RoRe), der alte bleibt als "Rasen (klassisch)".
    try { const v = localStorage.getItem(VF_BODEN_STORE); return VF_BOEDEN.some((b) => b.id === v) ? v : 'rore'; } catch (e) { return 'rore'; }
  }
  function vfBodenSetzen(id) { try { localStorage.setItem(VF_BODEN_STORE, id); } catch (e) { /* privat */ } }
  // v1.7.84 BESTELLT: "add an option to hide trees in a fitting menu". Optionen > Darstellung > Bahn und Umgebung, ab Werk an.
  const VF_BAEUME_STORE = 'omegasim-vf-baeume';
  function vfBaeumeAn() { try { return localStorage.getItem(VF_BAEUME_STORE) !== 'aus'; } catch (e) { return true; } }
  // Waehrend der Fahrt sofort: aus = Puffer weg (Grasbueschel bleiben), an = Baeume nachbauen (nur auf Rasen).
  // v1.7.88: drei Stufen: 'an' (Modellbaeume, wie bisher), 'lowpoly' (Baeume von 00amza), 'aus'.
  // v1.7.90: vierte Stufe 'laub' (Laubbaeume "Tree Animate" von RandyGF, CC BY 4.0).
  function vfBaumStil() { try { const v = localStorage.getItem(VF_BAEUME_STORE); return v === 'aus' ? 'aus' : v === 'lowpoly' ? 'lowpoly' : v === 'laub' ? 'laub' : 'modell'; } catch (e) { return 'modell'; } }
  // Stile, deren Baeume aus Modelldateien kommen (gezeichnet von vfKbaumMalen).
  function vfBaumDatei(stil) { return stil === 'lowpoly' || stil === 'laub'; }
  // Waehrend der Fahrt sofort (und beim Start): Baeume der Szene nach dem Stil neu; die Grasbueschel bleiben.
  // v1.7.93: Mauern an der Strecke (vfAutoMauernBauen, 60k-deko.js) bauen oder entfernen - beim Start und sofort beim Umschalten
  // in den Optionen. Ihre Stosskaesten haengen hinter denen der Deko (VF.autoMauerKasten merkt sie zum Entfernen).
  function vfAutoMauernSetzen(gl, tiles, seite) {
    if (VF.autoMauerKasten) { const weg = new Set(VF.autoMauerKasten); VF.dekoKasten = (VF.dekoKasten || []).filter((k) => !weg.has(k)); }
    for (const pu of [VF.autoMauer, VF.autoMauerGitter]) if (pu && gl) { try { gl.deleteBuffer(pu.b); } catch (e) { /* egal */ } }
    VF.autoMauer = null; VF.autoMauerGitter = null; VF.autoMauerKasten = null;
    // v1.8.70: echte Strecke - Mauern, Leitplanken, Reifenstapel und Zaeune aus den Streckendaten (immer, unabhaengig von der
    // Option), mit Stosskaesten wie die automatischen Mauern.
    if (gl && VF.gel && VF.frei && VF.frei.echt && !VF.ar && !VF.marker) {
      try {
        const leicht = (() => { try { return !vfGrafikQual(); } catch (e) { return false; } })();
        const AM = vfEchtMauernBauen(VF.frei.echt, leicht);
        if (AM.daten.length) VF.autoMauer = vfPuffer(gl, AM.daten);
        if (AM.gitter.length) VF.autoMauerGitter = vfPuffer(gl, AM.gitter);
        VF.autoMauerKasten = AM.kasten; VF.dekoKasten = (VF.dekoKasten || []).concat(AM.kasten); VF.echtMauern = AM.zahl;
      } catch (e) { VF.autoMauer = null; VF.autoMauerGitter = null; VF.autoMauerKasten = null; log('Mauern (echt): ' + e.message, 'warn'); }
      return;
    }
    if (!gl || !tiles || (tiles[0] && tiles[0].frei) || VF.ar || VF.marker || typeof vfAutoMauernAn !== 'function' || !vfAutoMauernAn()) return;
    try {
      // v1.7.95: Art (Betonmauer oder Leitplanke, beide mit Fangzaun); das Zaungitter ist ein eigener, halbdurchsichtiger Puffer.
      const AM = vfAutoMauernBauen(VF.pts, VF.nrm, VF.boxBucht ? VF.boxBucht.b : null, vfHalbW(), VF.dekoKasten || [], seite, vfMauernArt());
      if (!AM) return;
      VF.autoMauer = vfPuffer(gl, AM.daten);
      if (AM.gitter && AM.gitter.length) VF.autoMauerGitter = vfPuffer(gl, AM.gitter);
      VF.autoMauerKasten = AM.kasten; VF.dekoKasten = (VF.dekoKasten || []).concat(AM.kasten);
    } catch (e) { VF.autoMauer = null; VF.autoMauerGitter = null; VF.autoMauerKasten = null; log('Mauern: ' + e.message, 'warn'); }
  }
  // Beim Umschalten in den Optionen auch die Baeume neu (sie halten Abstand zu Mauer und Zaun, vfAutoMauernRand).
  function vfAutoMauernUmschalten() { if (VF.aktiv && VF.gl) { vfAutoMauernSetzen(VF.gl, VF.tiles, VF.boxSeite || VF_BOX_SEITE); vfBaeumeUmschalten(); } }
  function vfBaeumeUmschalten() {
    if (!VF.aktiv || !VF.gl) return;
    const gl = VF.gl, stil = vfBaumStil(), rasen = !!(VF.flaeche && VF.flaeche.art && VF.flaeche.art.art === 'rasen');
    // v1.7.116: alte Puffer freigeben (jedes Umschalten liess einen Baumpuffer bis zum Fahrtende liegen)
    try { if (VF.baeume && VF.baeume.b) gl.deleteBuffer(VF.baeume.b); if (VF.weh && VF.weh.baeume && VF.weh.baeume.b) gl.deleteBuffer(VF.weh.baeume.b); } catch (e) {}
    VF.baeume = null; VF.baumOrte = []; VF.kbaumSzene = []; VF.kbaumStil = stil;
    if (VF.weh) VF.weh.baeume = null;
    if (rasen && stil !== 'aus') {
      try {
        const B = vfBaeumeBauen(VF.pts, { nurOrte: vfBaumDatei(stil) });
        VF.baumOrte = B.orte;
        if (vfBaumDatei(stil)) VF.kbaumSzene = vfKbaumOrte(B.orte);
        else {
          const b = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(B.daten), gl.STATIC_DRAW);
          VF.baeume = { b, n: B.daten.length / 6 };
          if (VF.weh) VF.weh.baeume = vfWehPuffer(gl, B.daten, B.gewicht);
        }
      } catch (e) { log('Virtuell: Baeume: ' + e.message, 'warn'); }
    }
    vfKbaumAktualisieren();
  }
  // v1.7.32 BESTELLT: "Mache eine weitere Textur fuer den schwarzen Teil der Strecke, der moeglichst nah am Ideal sein soll
  // (siehe Foto)" - die Carrera-HYBRID-Matte: tiefschwarz, glatter und glaenzender als die Kunststoffteile, nur feine
  // Stossfugen, kaum Kratzer. RoRe (Boden) faehrt immer auf grauem Asphalt.
  const VF_BAHN_STORE = 'omegasim-vf-bahn';
  // v1.7.34 BESTELLT: "Allow me to choose the asphalt track type for all floors" - Asphalt ist eine eigene Fahrbahn fuer jeden Boden.
  const VF_BAHNEN = [{ id: 'kunststoff', name: 'Carrera-Kunststoff' }, { id: 'matte', name: 'Carrera-Matte' }, { id: 'asphalt', name: 'Asphalt' }];
  // v1.7.38 BESTELLT: "Make the plastic track default for built track and asphalt for RoRe (törnerring)". Je Streckenart
  // eine eigene Wahl: gebaute Bahn (Vorgabe Kunststoff, Schluessel wie bisher) und Toernerringe (Vorgabe Asphalt). Ohne
  // Angabe gilt die Strecke der laufenden Fahrt (VF.frei ist dort gesetzt, auch null), sonst die Wahl in der Garage.
  const VF_BAHN_FREI_STORE = 'omegasim-vf-bahn-frei';
  function vfBahnFreiJetzt() { return (typeof VF !== 'undefined' && VF.frei !== undefined) ? !!VF.frei : !!vfFreiWahl(); }
  function vfBahnArt(frei) {
    if (frei === undefined) frei = vfBahnFreiJetzt();
    const std = frei ? 'asphalt' : 'kunststoff';
    try { const v = localStorage.getItem(frei ? VF_BAHN_FREI_STORE : VF_BAHN_STORE); return VF_BAHNEN.some((b) => b.id === v) ? v : std; } catch (e) { return std; }
  }
  // Glanz der Fahrbahn je Art (Flaechenshader: Fresnel-Schimmer und Sonnenglanzpunkt).
  // v1.7.38 BESTELLT: "Carrera-Kunststoff sollte noch glänzender sein und dunkler" (0,42 -> 0,5; dazu mehr Glanz in der
  // Textur und ein dunklerer Grund - zusammen etwas mehr Schimmer, ohne dass die Bahn vom Himmel hell wird).
  // v1.7.81: Kunststoff 0,5 -> 0,62, matt 0,3 -> 0,34 ("the track a bit more reflective").
  function vfBahnGlanz() { const a = vfBahnArt(); return a === 'kunststoff' ? 0.62 : a === 'matte' ? 0.34 : 0.05; }
  // v1.7.38 BESTELLT: "die trapeze sollten schwach durchscheinen". Das Sensormuster der echten Carrera-Hybrid-Teile
  // (tools/make_pattern_sheets.py): Keile nebeneinander laengs der Fahrbahn, quer ueber die ganze Breite, am einen Rand
  // ~5 mm und am anderen ~20 mm breit, die Luecken dieselbe Form kopfueber (Takt 25 mm). Schwarz auf Schwarz - auf der
  // Bahn nur als etwas mattere, eine Spur dunklere Flaeche im Glanz zu sehen. Ergebnis: Deckung 0..1 (Kante geglaettet).
  const VF_TRAPEZ_TAKT_CM = 2.5;
  function vfTrapez(querCm, laengsCm, pxJeCm) {
    const w = 0.5 + 1.5 * Math.max(0, Math.min(1, querCm / 25));
    const P = VF_TRAPEZ_TAKT_CM, ph = ((laengsCm % P) + P) % P - P / 2;
    return Math.max(0, Math.min(1, (w / 2 - Math.abs(ph)) * pxJeCm + 0.5));
  }
  function vfBahnSetzen(id, frei) {
    if (frei === undefined) frei = vfBahnFreiJetzt();
    try { localStorage.setItem(frei ? VF_BAHN_FREI_STORE : VF_BAHN_STORE, id); } catch (e) { /* privat */ }
  }
  function vfBodenArt(id) { return VF_BOEDEN.find((b) => b.id === id) || VF_BOEDEN[0]; }
  // Gleichverteilte Zufallszahlen mit Startwert (mulberry32): dieselbe Strecke sieht jedes Mal gleich aus.
  function vfZufall(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function vfHash(x, y) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  // Glattes Wertrauschen in 1D (n Stuetzstellen) und 2D (nx x ny), Werte -1..1, t/u/v in 0..1.
  function vfRauschen1(rnd, n) {
    const k = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) k[i] = rnd() * 2 - 1;
    return (t) => {
      const x = Math.max(0, Math.min(n - 1e-6, t * n)), i = x | 0, f = x - i, s = f * f * (3 - 2 * f);
      return k[i] + (k[i + 1] - k[i]) * s;
    };
  }
  // Glattes 2D-Rauschfeld (nx x ny Zellen) gleich als w x h Werte (-1..1): je Zeile die Stuetzstellen
  // einmal mischen, je Pixel nur noch eine lineare Mischung. So kostet ein Megapixel wenige ms.
  function vfFeld(rnd, nx, ny, w, h) {
    const k = new Float32Array((nx + 1) * (ny + 1));
    for (let i = 0; i < k.length; i++) k[i] = rnd() * 2 - 1;
    const ci = new Int32Array(w), cw = new Float32Array(w), zk = new Float32Array(nx + 1), out = new Float32Array(w * h);
    for (let x = 0; x < w; x++) { const X = Math.min(nx - 1e-6, x / w * nx), i = X | 0, f = X - i; ci[x] = i; cw[x] = f * f * (3 - 2 * f); }
    for (let y = 0; y < h; y++) {
      const Y = Math.min(ny - 1e-6, y / h * ny), j = Y | 0, f = Y - j, s = f * f * (3 - 2 * f);
      for (let i = 0; i <= nx; i++) { const a = k[j * (nx + 1) + i]; zk[i] = a + (k[(j + 1) * (nx + 1) + i] - a) * s; }
      const z = y * w;
      for (let x = 0; x < w; x++) { const i = ci[x], a = zk[i]; out[z + x] = a + (zk[i + 1] - a) * cw[x]; }
    }
    return out;
  }
  // Ein Holzstueck (Diele oder Fischgraet-Stab) in den Atlas: x quer, y laengs. Jahresringe als
  // "Kathedrale" (Parabelboegen um eine Mitte, die auch neben dem Brett liegen darf, dann laufen die
  // Ringe fast gerade), Fasern je Spalte, Poren als kurze dunkle Striche, Flecken, selten ein Ast.
  // Ringsum eine dunkle Fuge (1-2 px) mit heller Fase daneben: im Atlas, damit sie mit den Mipmaps
  // weich wird statt in der Ferne zu flimmern. Alpha = Glanz (0 in der Fuge).
  // v1.5: ein Rasenstueck, nahtlos in sich (Rauschen mit umlaufendem Gitter, Halme laufen ueber den Rand und kommen auf
  // der anderen Seite wieder herein): neben sich selbst gelegt gibt es keine Kante. Ein Generator, der alle 64 Zeilen
  // zurueckgibt, damit das Erzeugen beim Start nicht ruckelt.
  function* vfGrasStueck(d, AW, x0, y0, w, h, P, rnd) {
    x0 = Math.round(x0); y0 = Math.round(y0); w = Math.round(w); h = Math.round(h);
    const lage = (n, gew) => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = rnd(); return { n, gew, g }; };
    const lagen = [lage(6, 0.45), lage(14, 0.33), lage(40, 0.22)], trocken = lage(5, 1), erdeL = lage(7, 1), fleckL = lage(28, 1);
    const glatt = (t) => t * t * (3 - 2 * t);
    const rausch = (L, u, v) => {
      const n = L.n, x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y), fx = glatt(x - xi), fy = glatt(y - yi);
      const a = L.g[(yi % n) * n + (xi % n)], b = L.g[(yi % n) * n + ((xi + 1) % n)];
      const c = L.g[((yi + 1) % n) * n + (xi % n)], e = L.g[((yi + 1) % n) * n + ((xi + 1) % n)];
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + e) * fx * fy;
    };
    const [dunkel, hell, gelb] = P.ton, a = Math.round(P.glanz * 255);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = x / w, v = y / h;
        let n = 0;
        for (const L of lagen) n += rausch(L, u, v) * L.gew;
        const t = Math.max(0, Math.min(1, (n - 0.25) * 1.9)), tr = Math.max(0, rausch(trocken, u, v) - (P.trockenAb || 0.62)) * 1.6;
        const i = ((y0 + y) * AW + x0 + x) * 4;
        for (let k = 0; k < 3; k++) d[i + k] = (dunkel[k] + (hell[k] - dunkel[k]) * t) * (1 - tr) + gelb[k] * tr;
        // v1.7.81 (Modellanlage): Streugras-Flock. Jedes Pixel eine Faser: meist Grundton, einige hell, einige dunkel,
        // wenige strohgelb; die grossen Flecken werden flacher (Flock liegt gleichmaessiger als echter Rasen).
        if (P.flock) {
          const f = rnd(), k0 = f < 0.16 ? 1.2 : f < 0.32 ? 0.78 : 0.94 + (f - 0.32) * 0.18;
          const m = 0.82 + 0.18 * t;
          for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, d[i + k] * k0 * m);
          if (f > 0.965) { d[i] = d[i] * 0.4 + 150 * 0.6; d[i + 1] = d[i + 1] * 0.4 + 138 * 0.6; d[i + 2] = d[i + 2] * 0.4 + 70 * 0.6; }
        }
        // v1.7.32 (RoRe): Erdflecken und dunkle Bueschel.
        if (P.erde) {
          const e = Math.max(0, Math.min(0.75, (rausch(erdeL, u, v) - 0.58) * 2.2)), fl = rausch(fleckL, u, v);
          for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * (1 - e) + P.erde[k] * e;
          if (fl < 0.38) { const dk = 0.7 + fl * 0.75; d[i] *= dk; d[i + 1] *= dk; d[i + 2] *= dk; }
        }
        d[i + 3] = a;
      }
      if ((y & 63) === 63) yield;
    }
    // Halme: kurze Striche, etwas heller oder dunkler als der Grund, ueber den Rand umlaufend.
    const halme = Math.round(w * h / 22);
    for (let k = 0; k < halme; k++) {
      let x = rnd() * w, y = rnd() * h;
      const lang = 3 + rnd() * 9, wi = rnd() * Math.PI * 2, dx = Math.cos(wi), dy = Math.sin(wi);
      const hk = P.halmKontrast || 1;
      const f = rnd() < 0.55 ? 1 + (0.08 + rnd() * 0.12) * hk : 1 - (0.1 + rnd() * 0.12) * hk;
      for (let s = 0; s < lang; s++, x += dx, y += dy) {
        const xi = ((Math.floor(x) % w) + w) % w, yi = ((Math.floor(y) % h) + h) % h;
        const i = ((y0 + yi) * AW + x0 + xi) * 4;
        d[i] = Math.min(255, d[i] * f); d[i + 1] = Math.min(255, d[i + 1] * f); d[i + 2] = Math.min(255, d[i + 2] * f);
      }
      if ((k & 16383) === 16383) yield;
    }
  }
  function vfHolzStueck(d, AW, x0, y0, w, h, P, rnd) {
    const ton = P.ton[Math.floor(rnd() * P.ton.length)], j = 1 + (rnd() - 0.5) * 0.08;
    const t0 = ton[0] * j, t1 = ton[1] * j, t2 = ton[2] * j, m0 = P.maser[0], m1 = P.maser[1], m2 = P.maser[2];
    const cmB = P.breiteCm, cmL = P.laengeCm, sx = cmB / w, sy = cmL / h;
    const ring = P.ringCm * (0.7 + 0.6 * rnd());
    const cx = cmB * (rnd() * 1.8 - 0.4), cy = cmL * (0.15 + 0.7 * rnd());
    const bogen = rnd() < 0.3 ? 0.0003 : 0.0015 + 0.005 * rnd();      // je cm; klein = gerade Maserung
    const wob = vfRauschen1(rnd, 4), wob2 = vfRauschen1(rnd, 9), wa = cmB * (0.02 + rnd() * 0.06);
    const fleck = vfFeld(rnd, 3, Math.max(3, Math.round(cmL / 10)), w, h);
    const faser = new Float32Array(w);
    let f = 0;
    const breit = vfRauschen1(rnd, 7);   // breite helle/dunkle Streifen quer
    for (let x = 0; x < w; x++) { f = f * 0.6 + (rnd() * 2 - 1) * 0.4; faser[x] = f + 1.2 * breit(x / w); }
    const ast = rnd() < P.ast ? { x: cmB * (0.2 + 0.6 * rnd()), y: cmL * (0.1 + 0.8 * rnd()), r: 0.3 + rnd() * 0.45 } : null;
    // Jeder Jahresring eigen: Staerke und Breite des dunklen Spaetholz-Bands je Ring zufaellig.
    const ringStark = new Float32Array(64), ringBreit = new Float32Array(64);
    for (let i = 0; i < 64; i++) { ringStark[i] = 0.25 + 0.75 * rnd() * rnd() + (rnd() < 0.15 ? 0.4 : 0); ringBreit[i] = 0.18 + 0.25 * rnd(); }
    const porenGrenze = 1 - 0.012 * P.poren, porenPx = Math.max(2, Math.round(0.35 / sy)), poren = new Uint8Array(w);
    let porenZeile = -1;
    for (let y = 0; y < h; y++) {
      const yc = y * sy, tv = y / h;
      const versatz = wob(tv) * wa + wob2(tv) * 0.07 - cx, kat = bogen * (yc - cy) * (yc - cy);
      const ende = y < 2 || y >= h - 2, aussen = y === 0 || y === h - 1, fase = y === 2 || y === h - 3;
      const zeile = ((y0 + y) * AW + x0) * 4, zf = y * w, py = ((y0 + y) / porenPx) | 0;
      if (py !== porenZeile) { porenZeile = py; for (let x = 0; x < w; x++) poren[x] = vfHash(x0 + x, py) > porenGrenze ? 1 : 0; }
      for (let x = 0; x < w; x++) {
        const xc = x * sx;
        let r = (xc + versatz < 0 ? -(xc + versatz) : xc + versatz) + kat, astK = 0;
        if (ast) {
          const ax = (xc - ast.x) / ast.r, ay = (yc - ast.y) / (ast.r * 1.7), q = ax * ax + ay * ay;
          if (q < 25) r += 1.6 / (0.3 + q);
          if (q < 1) astK = 0.55 * (1 - q);
        }
        const rr = r / ring, ri = (rr | 0) & 63, fr = rr - (rr | 0), bb = ringBreit[ri];
        const s = fr < bb ? fr / bb : 0, dunkel = 4 * s * (1 - s) * ringStark[ri];
        const fl = fleck[zf + x], fa = faser[x];
        let k = P.kontrast * dunkel * (0.7 + 0.3 * fa) + 0.07 * fa + 0.05 * fl + astK;
        if (k > 1) k = 1; else if (k < -0.2) k = -0.2;
        let hell = 1 + 0.04 * fl;
        if (poren[x]) hell *= P.poren > 2 ? 0.7 : 0.8;   // v1.8.13: Porenstriche der Laminate kraeftiger
        let g = P.glanz * (0.85 + 0.35 * fl) * (1 - 0.3 * dunkel);
        if (ende || x < 2 || x >= w - 2) { hell *= (aussen || x === 0 || x === w - 1) ? 0.3 : 0.5; g = 0; }
        else if (fase || x === 2 || x === w - 3) hell *= 1.05;
        const i = zeile + x * 4;
        d[i] = (t0 + (m0 - t0) * k) * hell;
        d[i + 1] = (t1 + (m1 - t1) * k) * hell;
        d[i + 2] = (t2 + (m2 - t2) * k) * hell;
        d[i + 3] = g * 255;
      }
    }
  }
  // Bodenatlas fuer eine Art: spalten x zeilen Stuecke (Diele 256 x 1024 px, Stab 128 x 512 px).
  // Gemerkt wird nur die gerade gewaehlte Art. Dazu der Mittelwert (fuer die weite Flaeche ausserhalb
  // der Dielen) und das Texel (0,0), ueber das diese Flaeche ihre Farbe holt.
  // ERZEUGT WIRD IN SCHRITTEN (Generator, ein Holzstueck bzw. eine Bahnspalte je Schritt): so kann es
  // im Leerlauf der Garage laufen (vfTexturenVorbereiten), und der Start laedt nur noch hoch. Startet
  // die Fahrt vorher, rechnet vfBodenTexturDaten/vfBahnTexturDaten den Rest sofort fertig.
  const vfTexLauf = { boden: null, bodenId: null, bahn: null };
  function vfBodenLauf(P) {
    if (!vfTexLauf.boden || vfTexLauf.bodenId !== P.id) {
      vfTexZaehler.boden++;
      vfTexDaten.boden = null; vfTexDaten.bodenId = null;   // die vorige Art freigeben
      vfTexLauf.boden = vfBodenBau(P); vfTexLauf.bodenId = P.id;
    }
    return vfTexLauf.boden;
  }
  function vfBodenTexturDaten(id) {
    const P = vfBodenArt(id);
    if (vfTexDaten.boden && vfTexDaten.bodenId === P.id) return vfTexDaten.boden;
    const L = vfBodenLauf(P);
    while (!L.next().done) { /* naechstes Stueck */ }
    vfTexLauf.boden = null;
    return vfTexDaten.boden;
  }
  // Marmorierter Stein (gnen54), NAHTLOS kachelbar: periodisches Wertrauschen in mehreren Oktaven, Adern als |sin| mit
  // ganzzahliger Frequenz je Kachel, verzerrt vom Rauschen. Zeilen y0..y1 (in Schritten fuer die Garage im Leerlauf).
  function vfSteinRauschen(u, v, n, m, s) {
    const x = u * n, y = v * m, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const g = (a, b) => vfHash(((a % n) + n) % n + s, ((b % m) + m) % m + 7 * s);
    const a0 = g(i, j), a1 = g(i + 1, j), b0 = g(i, j + 1), b1 = g(i + 1, j + 1);
    return (a0 + (a1 - a0) * sx + (b0 - a0 + (b1 - b0 - a1 + a0) * sx) * sy) * 2 - 1;
  }
  function vfSteinTurb(u, v) {
    let t = 0, a = 0.5;
    for (let o = 0, n = 4, m = 2; o < 5; o++, n *= 2, m *= 2, a *= 0.5) t += a * vfSteinRauschen(u, v, n, m, 101 * (o + 1));
    return t;
  }
  function vfSteinZeilen(d, AW, AH, y0, y1, P) {
    const [t0, t1, t2] = P.ton[0], [h0, h1, h2] = P.hell, [a0, a1, a2] = P.ader;
    for (let y = y0; y < y1; y++) {
      const v = y / AH;
      for (let x = 0; x < AW; x++) {
        const u = x / AW, tb = vfSteinTurb(u, v);
        const wolke = 0.5 + 0.6 * vfSteinRauschen(u, v, 3, 2, 909) + 0.35 * tb;
        const a1s = Math.abs(Math.sin(Math.PI * (3 * u + 2 * v) + 5.5 * tb));
        const a2s = Math.abs(Math.sin(Math.PI * (5 * u - 3 * v) + 7.0 * vfSteinTurb(v, u)));
        const ader = Math.pow(1 - a1s, 10) * 0.6 + Math.pow(1 - a2s, 14) * 0.35;
        const hw = Math.max(0, Math.min(1, wolke));
        let r = t0 + (h0 - t0) * hw, g = t1 + (h1 - t1) * hw, b = t2 + (h2 - t2) * hw;
        const k = Math.min(1, ader);
        r += (a0 - r) * k; g += (a1 - g) * k; b += (a2 - b) * k;
        const korn = 1 + (vfHash(x, y) - 0.5) * 0.05;
        const i = (y * AW + x) * 4;
        d[i] = r * korn; d[i + 1] = g * korn; d[i + 2] = b * korn;
        d[i + 3] = P.glanz * (0.85 + 0.3 * hw) * 255;
      }
    }
  }
  function* vfBodenBau(P) {
    const AW = VF_ATLAS_B, AH = VF_ATLAS_H, d = new Uint8ClampedArray(AW * AH * 4);
    const rnd = vfZufall(P.id === 'eiche' ? 1911 : P.id === 'grau' ? 2701 : P.id === 'rasen' ? 5150 : P.id === 'stein' ? 4409 : 3307);
    const w = AW / P.spalten, h = AH / P.zeilen, stuecke = [];
    if (P.art === 'flaeche') {
      for (let y = 0; y < AH; y += 64) { vfSteinZeilen(d, AW, AH, y, Math.min(AH, y + 64), P); yield; }
      stuecke.push([0, 0, 1, 1]);
    }
    for (let r = 0; P.art !== 'flaeche' && r < P.zeilen; r++) {
      for (let s = 0; s < P.spalten; s++) {
        if (P.art === 'rasen') yield* vfGrasStueck(d, AW, s * w, r * h, w, h, P, rnd);
        else vfHolzStueck(d, AW, s * w, r * h, w, h, P, rnd);
        stuecke.push([(s * w + 0.5) / AW, (r * h + 0.5) / AH, ((s + 1) * w - 0.5) / AW, ((r + 1) * h - 0.5) / AH]);
        yield;
      }
    }
    let sr = 0, sg = 0, sb = 0, sa = 0;
    for (let i = 0; i < d.length; i += 64) { sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; sa += d[i + 3]; }
    const n = d.length / 64;
    const mittel = [sr / n / 255, sg / n / 255, sb / n / 255];
    d[3] = Math.round(sa / n);
    const texel = [Math.max(1, d[0]) / 255, Math.max(1, d[1]) / 255, Math.max(1, d[2]) / 255];
    vfTexDaten.boden = { d: new Uint8Array(d.buffer), w: AW, h: AH, stuecke, mittel, ferne: [mittel[0] / texel[0], mittel[1] / texel[1], mittel[2] / texel[2]], art: P };
    vfTexDaten.bodenId = P.id;
  }
  // Fahrbahn: matt schwarzer Kunststoff mit feiner Koernung, leichten Glanzunterschieden (Alpha),
  // einer etwas glatter gefahrenen Spur, Kratzern und Staub. Je Bahnteil (v = 0..1 ueber das Teil)
  // eine Spalte: drei Gebrauchsgrade und das Start/Ziel-Teil mit der karierten Linie wie auf dem Foto.
  // Die Steckfuge liegt an beiden Enden (je 2 px = 0,8 mm dunkel, mit heller Kante daneben).
  function vfBahnLauf() {
    const art = vfBahnArt();
    if (!vfTexLauf.bahn || vfTexLauf.bahnArt !== art) { vfTexZaehler.bahn++; vfTexLauf.bahn = vfBahnBau(art); vfTexLauf.bahnArt = art; }
    return vfTexLauf.bahn;
  }
  function vfBahnTexturDaten() {
    if (vfTexDaten.bahn && vfTexDaten.bahnArt === vfBahnArt()) return vfTexDaten.bahn;
    const L = vfBahnLauf();
    while (!L.next().done) { /* naechste Spalte */ }
    vfTexLauf.bahn = null;
    return vfTexDaten.bahn;
  }
  function* vfBahnBau(art) {
    art = art || 'kunststoff';
    const W = VF_BAHN_TEX, H = VF_BAHN_TEX, SW = VF_BAHN_SPALTE;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const bild = g.createImageData(W, H), d = bild.data, glanz = new Uint8ClampedArray(W * H);
    for (let s = 0; s < 4; s++) {
      const rnd = vfZufall(1009 + s * 7919);
      const fleck = vfFeld(rnd, 8, 14, SW, H), glanzF = vfFeld(rnd, 3, 5, SW, H);
      // Spur: wo die Autos fahren, ist der Kunststoff glatter und ein Hauch Gummi liegt darauf (nur quer).
      const spur = new Float32Array(SW);
      for (let k = 0; k < 5; k++) {
        const m = 0.2 + 0.6 * rnd(), b = 0.015 + 0.04 * rnd(), st = 0.5 + rnd();
        for (let x = 0; x < SW; x++) { const q = (x / SW - m) / b; if (q > -3 && q < 3) spur[x] += st * Math.exp(-q * q); }
      }
      for (let y = 0; y < H; y++) {
        // Fuge, Halbschatten und Fase je VF_TEX_K Zeilen (gleich breit in cm wie bei 1024 px).
        const ry = Math.min(y, H - 1 - y) / VF_TEX_K | 0;
        const fuge = ry === 0, halb = ry === 1, fase = ry === 2;
        for (let x = 0; x < SW; x++) {
          const fi = y * SW + x, sp = spur[x];
          // Korn in zwei Groessen: das alte (je VF_TEX_K Pixel) und ein feines darin, das erst nah sichtbar wird.
          let v = 30 + fleck[fi] * 2.6 + (vfHash(s * 256 + (x / VF_TEX_K | 0), y / VF_TEX_K | 0) - 0.5) * 5
            + (vfHash(s * SW + x + 7001, y + 3001) - 0.5) * 3.5 - sp * 1.6;
          // v1.7.34 BESTELLT: "The plastic track should be much more shiny and plastic like" - glatter Glanz, weniger Korn.
          // v1.7.38: noch dunkler (30 -> 18) und glaenzender (0,66 -> 0,8).
          v = 18 + fleck[fi] * 1.3 + (v - 30 - fleck[fi] * 2.6) * 0.42;
          let gl = 0.8 + 0.14 * glanzF[fi] + 0.06 * (sp > 1 ? 1 : sp);
          let fr = 0.95, fg = 0.98, fb = 1.07;
          // v1.8.13 BESTELLT: "Make the track more realistic, like in the attached photos." Foto der echten Bahn: sehr dunkles
          // Braunschwarz (nicht blaustichig), feines Sandkorn (Spritzstruktur), das im Glanz als Koernung aufblitzt:
          // Korn nur im Glanzkanal (je Pixel 0,45..1,25) und eine Spur im Farbwert; wenige helle Koerner.
          if (art === 'kunststoff') {
            const kn = vfHash(s * SW + x + 4001, y + 8101), kn2 = vfHash(s * SW + x + 6203, y + 2909);
            v = 21 + fleck[fi] * 1.1 + (v - 18 - fleck[fi] * 1.3) * 0.9 + (kn - 0.5) * 7 + (kn2 > 0.985 ? 14 : 0);
            gl = (0.62 + 0.14 * glanzF[fi] + 0.05 * (sp > 1 ? 1 : sp)) * (0.7 + 0.6 * kn2);
            fr = 1.9; fg = 0.95; fb = 0.78;
          }
          if (art === 'matte') {
            // v1.7.32: Matte - tiefschwarz, fein, gleichmaessig glaenzend; nur eine feine Stossfuge.
            v = 15 + fleck[fi] * 1.0 + (vfHash(s * 256 + (x / VF_TEX_K | 0), y / VF_TEX_K | 0) - 0.5) * 2.2 + (vfHash(s * SW + x + 7001, y + 3001) - 0.5) * 1.6 - sp * 0.5;
            gl = 0.55 + 0.18 * glanzF[fi] + 0.06 * (sp > 1 ? 1 : sp);
            if (fuge) { v = 9; gl = 0.25; }
            fr = 0.97; fg = 0.98; fb = 1.03;
          } else if (art === 'asphalt') {
            // v1.7.32 (RoRe): grauer Asphalt mit Splitt - helle und dunkle Koerner, leicht fleckig, matt, ohne Fugen.
            const fein = vfHash(s * SW + x + 9001, y + 5003);
            v = 94 + fleck[fi] * 6 + (vfHash(s * 512 + (x / (2 * VF_TEX_K) | 0), y / (2 * VF_TEX_K) | 0) - 0.5) * 16 + (fein - 0.5) * 22 - sp * 3;
            if (fein > 0.94) v *= 0.55; else if (fein < 0.035) v *= 1.32;
            gl = 0.06 + 0.05 * glanzF[fi];
            fr = 1.0; fg = 1.0; fb = 0.97;
          } else if (fuge) { v = 9; gl = 0; } else if (halb) { v = 16; gl = 0.25; } else if (fase) { v = 36; gl = 0.55; }
          if (art === 'kunststoff' && !fuge && !halb && !fase) {
            const tz = vfTrapez(x / SW * 25, y / H * 43, H / 43);
            if (tz > 0) { v -= 0.6 * tz; gl *= 1 - 0.04 * tz; }   // v1.8.13: Sensormuster noch schwaecher (Streifen im Verfolgerbild)
          }
          const i = (y * W + s * SW + x) * 4;
          d[i] = v * fr; d[i + 1] = v * fg; d[i + 2] = v * fb; d[i + 3] = 255;
          glanz[y * W + s * SW + x] = gl * 255;
        }
      }
      yield;
    }
    g.putImageData(bild, 0, 0);
    const pxB = SW / 25, pxL = H / 43;   // px je cm quer / laengs
    for (let s = 0; s < 4; s++) {
      const rnd = vfZufall(5003 + s * 104729);
      g.save();
      g.beginPath(); g.rect(s * SW, 3 * VF_TEX_K, SW, H - 6 * VF_TEX_K); g.clip();
      g.setTransform(pxB, 0, 0, pxL, s * SW, 0);       // ab hier in cm
      if (s === 3) {
        // Start/Ziel wie auf dem Foto: zwei Reihen weisser Kaestchen, versetzt, mit einer Linie dazwischen.
        // v1.5.84 GEMELDET: "Startgerade hat die Ziellinie an der falschen Stelle (müsste später kommen)". Auf dem
        // echten Teil liegt sie bei 78-84 % (Mitschnitte, siehe handleDashboardBytes); die Mitte steht jetzt bei
        // VF_ZIEL_ANTEIL der Laenge, dort zaehlt auch die Runde (vfZielIdx).
        g.fillStyle = 'rgb(226,227,229)';
        const kb = 0.95, kl = 0.85, y0 = 43 * VF_ZIEL_ANTEIL - kl - 0.175;
        for (let x = 0.3; x < 25; x += kb * 2) { g.fillRect(x, y0, kb, kl); g.fillRect(x + kb, y0 + kl + 0.35, kb, kl); }
        g.fillRect(0.3, y0 + kl + 0.08, 24.4, 0.2);
      }
      // Kratzer: kurz, gut die Haelfte laengs (Autos und Raeder), der Rest kreuz und quer.
      const anzahl = Math.round([16, 32, 55, 32][s] * (art === 'matte' ? 0.3 : art === 'asphalt' ? 0 : 1));
      for (let k = 0; k < anzahl; k++) {
        const x = 0.5 + rnd() * 24, y = 0.4 + rnd() * 42.2;
        const lang = 0.2 + Math.pow(rnd(), 3) * 3.2;
        const w = rnd() < 0.55 ? (rnd() - 0.5) * 1.0 : rnd() * Math.PI;
        const dx = Math.sin(w) * lang, dy = Math.cos(w) * lang;
        const a = 0.05 + Math.pow(rnd(), 2) * (s === 0 ? 0.12 : 0.24);
        g.strokeStyle = 'rgba(150,153,160,' + a.toFixed(3) + ')';
        g.lineWidth = 0.03 + rnd() * 0.05;
        g.beginPath(); g.moveTo(x, y);
        g.quadraticCurveTo(x + dx * 0.5 + (rnd() - 0.5) * 0.3, y + dy * 0.5, x + dx, y + dy);
        g.stroke();
      }
      // Schrammen: Buendel feiner paralleler Linien, eher an den Raendern (dort stossen die Autos an).
      for (let k = 0; k < [1, 2, 4, 2][s]; k++) {
        const x = rnd() < 0.6 ? (rnd() < 0.5 ? 0.6 + rnd() * 3 : 21.4 + rnd() * 3) : 3 + rnd() * 19, y = 1 + rnd() * 40;
        const w = (rnd() - 0.5) * 0.6, lang = 0.6 + rnd() * 1.6, n = 3 + Math.floor(rnd() * 5);
        g.strokeStyle = 'rgba(140,142,148,0.13)';
        g.lineWidth = 0.03;
        for (let q = 0; q < n; q++) {
          const ox = q * 0.09 + rnd() * 0.03;
          g.beginPath(); g.moveTo(x + ox, y); g.lineTo(x + ox + Math.sin(w) * lang, y + Math.cos(w) * lang); g.stroke();
        }
      }
      // Staub und kleine Abplatzer.
      for (let k = 0; k < [40, 70, 120, 70][s]; k++) {
        g.fillStyle = rnd() < 0.8 ? 'rgba(190,190,195,0.18)' : 'rgba(0,0,0,0.35)';
        g.fillRect(0.3 + rnd() * 24.4, 0.4 + rnd() * 42.2, 0.05 + rnd() * 0.07, 0.03 + rnd() * 0.04);
      }
      g.restore();
    }
    const fertig = g.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4);
    for (let p = 0, i = 0; p < W * H; p++, i += 4) {
      out[i] = fertig[i]; out[i + 1] = fertig[i + 1]; out[i + 2] = fertig[i + 2];
      // Kratzer und Staub sind matt: wo es heller wurde, nimmt der Glanz ab.
      out[i + 3] = fertig[i + 1] - d[i + 1] > 5 ? glanz[p] * 0.3 : glanz[p];
    }
    vfTexDaten.bahn = { d: out, w: W, h: H };
    vfTexDaten.bahnArt = art;
  }
  // Randstreifen: weiss mit blauen (links) bzw. roten (rechts) Pfeilen wie auf den Bahnteilen
  // (photos/startgerade.jpg; Masse wie echtRandstreifen in 60-track.js: Pfeil 75 % der Streifenbreite,
  // Laenge 2,3-fach, Takt 3,1-fach). Je Spalte vier Pfeiltakte (128 x 256 px) mit eigenem Schmutz.
  // Die Pfeilspitze zeigt zu wachsendem v (= Fahrtrichtung). Gummiabrieb liegt innen (kleines u).
  function vfRandTexturDaten() {
    if (vfTexDaten.rand) return vfTexDaten.rand;
    vfTexZaehler.rand++;
    const W = VF_RAND_B, H = VF_RAND_H, SB = W / 2, TK = H / 4;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const bild = g.createImageData(W, H), d = bild.data;
    const rnd = vfZufall(7717), fleck = vfFeld(rnd, 4, 24, W, H);
    // Ausgaben (z. B. ManyLaps, BESTELLT: "make them all red and yellow") setzen window.OMEGA_RAND_FARBEN = { grund: [r,g,b],
    // pfeile: ['css-farbe links', 'css-farbe rechts'] }. OmegaSim: weiss mit blauen und roten Pfeilen.
    const RF = (typeof window !== 'undefined' && window.OMEGA_RAND_FARBEN) || null;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p = y * W + x, v = 236 + fleck[p] * 5 + (vfHash(x / VF_TEX_K | 0, (y / VF_TEX_K | 0) + 9000) - 0.5) * 6, i = p * 4;
        if (RF) { d[i] = RF.grund[0] + v - 236; d[i + 1] = RF.grund[1] + v - 236; d[i + 2] = RF.grund[2] + v - 236; d[i + 3] = 255; continue; }
        d[i] = v - 2; d[i + 1] = v - 1; d[i + 2] = v + 1; d[i + 3] = 255;
      }
    }
    g.putImageData(bild, 0, 0);
    const ph = SB * ECHT_PFEIL_H, pl = TK * (ECHT_PFEIL_L / ECHT_TAKT), kerbe = pl * 0.5 / ECHT_PFEIL_L;
    // v1.8.13: Foto: Tuerkisblau und Orangerot, etwas gedeckter
    [[RF ? RF.pfeile[0] : 'rgb(22,142,190)', 0], [RF ? RF.pfeile[1] : 'rgb(214,52,32)', SB]].forEach(([farbe, x0]) => {
      for (let p = 0; p < 4; p++) {
        const cx = x0 + SB / 2, cy = p * TK + TK / 2, l = pl / 2, hh = ph / 2;
        g.fillStyle = farbe;
        g.beginPath();
        [[-hh, -l], [-hh, l - kerbe], [0, l], [hh, l - kerbe], [hh, -l], [0, -l + kerbe]].forEach(([u, v], k) => {
          if (k) g.lineTo(cx + u, cy + v); else g.moveTo(cx + u, cy + v);
        });
        g.closePath(); g.fill();
      }
      // Gummiabrieb innen, Kratzer, grauer Schmutz - je Takt anders.
      g.save();
      g.beginPath(); g.rect(x0, 0, SB, H); g.clip();
      for (let k = 0; k < 9; k++) {
        const x = x0 + Math.pow(rnd(), 2) * SB * 0.5, y = rnd() * H, lang = (20 + rnd() * 110) * VF_TEX_K;
        g.strokeStyle = 'rgba(25,25,28,' + (0.04 + rnd() * 0.12).toFixed(3) + ')';
        g.lineWidth = (1 + rnd() * 3) * VF_TEX_K;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 6, y + lang); g.stroke();
      }
      for (let k = 0; k < 26; k++) {
        const x = x0 + rnd() * SB, y = rnd() * H, w = rnd() < 0.5 ? (rnd() - 0.5) * 0.8 : rnd() * Math.PI, lang = (4 + Math.pow(rnd(), 2) * 36) * VF_TEX_K;
        g.strokeStyle = 'rgba(105,108,115,' + (0.05 + rnd() * 0.16).toFixed(3) + ')';
        g.lineWidth = (0.5 + rnd() * 0.7) * VF_TEX_K;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(w) * lang, y + Math.cos(w) * lang); g.stroke();
      }
      for (let k = 0; k < 8; k++) {
        const r = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        r.addColorStop(0, 'rgba(110,105,95,0.13)'); r.addColorStop(1, 'rgba(110,105,95,0)');
        g.save(); g.translate(x0 + rnd() * SB, rnd() * H); g.scale((10 + rnd() * 30) * VF_TEX_K, (20 + rnd() * 70) * VF_TEX_K);
        g.fillStyle = r; g.fillRect(-1, -1, 2, 2); g.restore();
      }
      g.restore();
    });
    const fertig = g.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4);
    for (let i = 0; i < out.length; i += 4) {
      out[i] = fertig[i]; out[i + 1] = fertig[i + 1]; out[i + 2] = fertig[i + 2];
      out[i + 3] = fertig[i] + fertig[i + 1] + fertig[i + 2] > 600 ? 70 : 45;
    }
    vfTexDaten.rand = { d: out, w: W, h: H };
    return vfTexDaten.rand;
  }
  // Im Leerlauf vorbereiten (aus der Garage gerufen, wenn die Optionen der virtuellen Fahrt offen sind):
  // je Leerlauf-Haeppchen so viele Schritte, wie die Frist erlaubt (ein Schritt ~10-35 ms auf dem Handy).
  // Laeuft die Fahrt schon, macht der Start den Rest selbst.
  let vfVorbereiten = false;
  function vfTexturenVorbereiten() {
    if (vfVorbereiten) return;
    vfVorbereiten = true;
    const ric = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 3000 })
      : (f) => setTimeout(() => f({ timeRemaining: () => 12 }), 80);
    const schritt = (frist) => {
      if (VF.aktiv) { vfVorbereiten = false; return; }
      do {
        const P = vfBodenArt(vfBodenWahl());
        if (!(vfTexDaten.bahn && vfTexDaten.bahnArt === vfBahnArt())) { if (vfBahnLauf().next().done) vfTexLauf.bahn = null; }
        else if (!vfTexDaten.rand) vfRandTexturDaten();
        else if (!(vfTexDaten.boden && vfTexDaten.bodenId === P.id)) { if (vfBodenLauf(P).next().done) vfTexLauf.boden = null; }
        else { vfVorbereiten = false; return; }
      } while (frist.timeRemaining() > 8);
      ric(schritt);
    };
    ric(schritt);
  }
  // Pixel als Textur hochladen: Mipmaps, trilinear oder nur bilinear je Mip-Stufe, anisotrop hoechstens
  // aniso-fach, wenn vorhanden. Gemessen (Software-GL, 1280 x 720, Verfolger, je Bild): 4-fach auf allen
  // drei kostete 14 ms mehr als 1-fach, trilinear auf dem Boden (der den halben Schirm fuellt) 10 ms
  // mehr als bilinear. Also: Boden bilinear und 2-fach (Fugen in der Ferne bleiben lesbar, der
  // Mip-Wechsel faellt auf Holz nicht auf), Randstein trilinear und 2-fach (kleine Flaeche, Pfeile),
  // Fahrbahn bilinear und 1-fach (fast einfarbig).
  function vfTexturHoch(gl, t, wiederholenV, aniso, trilinear) {
    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, t.w, t.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.d);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, trilinear ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR_MIPMAP_NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wiederholenV ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    if (!(aniso > 1)) return tx;
    const an = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic')
      || gl.getExtension('MOZ_EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1));
    return tx;
  }
  // Aus PR 4 von gnen54: v < -0,5 heisst reines Weiss ohne Textur (Randstriche und Baender der freien Strecken;
  // aus der Randstein-Textur gelesen wurden sie in der Ferne hellblau/rosa).
  // Programm fuer Boden, Fahrbahn und Randsteine: Textur mal Eckfarbe, plus Glanz (Fresnel mal Alpha der
  // Textur, Staerke je Flaeche und Bodenart), Nebel wie im Rest der Szene. Gerechnet in mediump (auf
  // Handys halbe Genauigkeit, schneller), nur die Texturkoordinate in highp, wo vorhanden: die Randsteine
  // zaehlen v je Teil bis ~8 hoch, in 16 Bit waeren das 4 Texel Fehler.
  // ZWEI PROGRAMME statt einem mit Verzweigung (Review nach 1.3.131): Performance ist wieder genau der
  // Shader von 1.3.92 (Glanz je Ecke, keine Weltposition, kein Schatten), Quality rechnet linear mit
  // Tonemapping, Glanz je Pixel, Relief und Schattenkarte. Eine Verzweigung auf ein uniform kostete die
  // schwachen Handys die Varyings und Register des teuren Zweigs mit.
  // v1.7.78 BESTELLT: "verbessere die grafik in allen modi, ohne dass sich die performance verschlechtert" und dazu:
  // "nicht, dass alles unbedingt schaerfer sein soll, sondern insgesamt realistischer ... Belichtung, Texturen, Autos -
  // so, wie wenn ich ein huebsches Foto von den echten Autos auf der echten Bahn auf echtem Laminatboden schiesse".
  // (1) Drinnen gibt es keinen Dunst: auf Holz, Laminat und Stein beginnt der Nebel spaeter, waechst langsamer und deckt
  //     hoechstens 55 % (vorher sah das Zimmer aus wie eine neblige Ebene). Draussen (Rasen) bleibt er wie gehabt.
  // (2) Fotolook in den Quality-/Ultra-Shadern (vfFotoGlsl): etwas Kontrast (S-Kurve) und Farbe wie aus einer Kamera,
  //     drinnen ein Hauch waermeres Licht. Nur Rechnen je Pixel, keine Textur und kein Durchgang mehr.
  // Beides wird beim Bau des Programms eingesetzt (eine Fahrt = ein GL-Kontext), es kostet je Bild nichts extra.
  // v1.7.81: auch der Rasen ist jetzt eine Modellanlage im Zimmer (Waende mit Waldpostern) - alle Boeden sind drinnen.
  function vfDrinnen() { return true; }
  // v1.8.95 BESTELLT: "Entferne die Wände des Raumes und nimm stattdessen nur die prozedural generierte Skybox (im gemalten Stil)."
  // Ab Werk steht die Bahn ohne Zimmerwaende unter dem gemalten Himmel (Verlauf, Wolken, Sonne, Baumring am Horizont wie bei den
  // echten Strecken, vfHimmelBaeumeMalen). Der Boden fadet im Nebel in den Horizont und wird in 4000 Einheiten abgeschnitten. Wer
  // das alte Zimmer will, schaltet Optionen > Strecke und Umgebung > Zimmerwaende ein (Store, gilt ab der naechsten Fahrt).
  // Die echten Strecken (VF_FREIE mit himmel) hatten das schon. AR und Marker-AR zeichnen weder Waende noch Himmel: unveraendert.
  const VF_ZIMMER_STORE = 'omegasim-vf-zimmer';
  const VF_HIMMEL_FERN = 4000, VF_HIMMEL_RING_R = 3400;
  // v1.8.105: Ring tiefer (Welt-Einheiten) und schwaecherer Dunst am Fuss (Anstieg 0,7 -> VF_HIMMEL_RING_FUSS), siehe vfHimmelBaeumeMalen
  const VF_HIMMEL_RING_SENK = 50, VF_HIMMEL_RING_FUSS = 0.25;
  function vfZimmerAn() { try { return localStorage.getItem(VF_ZIMMER_STORE) === 'an'; } catch (e) { return false; } }
  // true: Himmel statt Zimmerwaenden (echte Strecken mit himmel, sonst die je Fahrt gesetzte Wahl VF.himmelRaum).
  function vfHimmelStatt() {
    try { return !!(VF && ((VF.frei && VF.frei.himmel) || VF.himmelRaum)); } catch (e) { return false; }
  }
  function vfNebelF() {
    // v1.8.45 BESTELLT: "In Hockenheim, the Sichtweite is too short". Grosse freie Strecken (VF_FREIE.nebel > 1) schieben
    // Beginn und Laenge des Nebels um diesen Faktor hinaus (Hockenheim 2,5: ab 1500, volle Wirkung bei 8000 Einheiten).
    const w = (typeof VF !== 'undefined' && VF && VF.frei && VF.frei.nebel > 1) ? VF.frei.nebel : 1;
    if (w > 1 && vfDrinnen()) return '(clamp((vd - ' + (600 * w).toFixed(1) + ') / ' + (2600 * w).toFixed(1) + ', 0.0, 1.0) * 0.55)';
    // v1.8.95: ohne Zimmer deckt der Nebel den Boden bis 2000 Einheiten voll zu (Horizontfarbe), sonst saehe man seine Kante.
    if (typeof VF !== 'undefined' && VF && VF.himmelRaum) return '(clamp((vd - 200.0) / 1800.0, 0.0, 1.0))';
    return vfDrinnen() ? '(clamp((vd - 600.0) / 2600.0, 0.0, 1.0) * 0.55)' : 'clamp((vd - 250.0) / 900.0, 0.0, 1.0)';
  }
  // Ferne Ebene der Kamera: 1300 Einheiten, grosse freie Strecken bringen ihre eigene mit (VF_FREIE.fern).
  function vfFern() { return (typeof VF !== 'undefined' && VF && VF.frei && VF.frei.fern > 1300) ? VF.frei.fern : ((typeof VF !== 'undefined' && VF && VF.himmelRaum) ? VF_HIMMEL_FERN : 1300); }
  // v1.7.140: Shaderquelle ohne Nebel (AR): der aktuelle Nebelterm und der alte Draussen-Term werden zu 0.0.
  function vfOhneNebel(src, nebel) {
    return String(src).split(nebel || vfNebelF()).join('0.0').replace(/clamp\(\(vd - 250\.0\) \/ 900\.0, 0\.0, 1\.0\)/g, '0.0');
  }
  function vfFotoGlsl() {
    const wb = vfDrinnen() ? 'vec3(1.025, 1.0, 0.965)' : 'vec3(1.0, 1.0, 0.99)';
    return 'vec3 foto(vec3 c){ c = clamp(c, 0.0, 1.0); float l = dot(c, vec3(0.2126, 0.7152, 0.0722));'
      + ' c = mix(vec3(l), c, 1.08); c = clamp(c, 0.0, 1.0); c = mix(c, c * c * (3.0 - 2.0 * c), 0.2); return c * ' + wb + '; }';
  }
  // v1.7.81 BESTELLT: "The kerbs could look a bit better and the track a bit more reflective" (Foto der echten Bahn: satiniertes
  // Schwarz, in dem sich das helle Umfeld breit spiegelt). Drinnen spiegeln sich die hellen Waende (warmes Grau), draussen
  // der Himmel; dazu ein breiter, weicher Glanzhof um den Sonnenpunkt (Satin). In Performance je Ecke, in Quality je Pixel.
  function vfGlanzFarbe() { return vfDrinnen() ? 'vec3(0.88, 0.87, 0.85)' : 'vec3(0.80, 0.86, 0.95)'; }
  const VF_HP = '#ifdef GL_FRAGMENT_PRECISION_HIGH\n#define HP highp\n#else\n#define HP mediump\n#endif\n';
  // v1.7.116: ultra = Quality-Programm mit Ultra-Teil (60m-material.js). Kompiliert er nicht, wie bisher ohne.
  function vfProgrammFlaeche(gl, qual, ultra) {
    if (ultra === undefined) {
      if (qual && VF.ultra && !VF.ultraShaderKaputt) {
        try { return vfProgrammFlaeche(gl, qual, true); }
        catch (e) { VF.ultraShaderKaputt = true; log('Virtuell: Ultra-Flaechenshader kompiliert nicht, Quality statt dessen: ' + String(e && e.message || e).slice(0, 300), 'warn'); }
      }
      ultra = false;
    }
    const ULT = !!(qual && ultra), NL = String.fromCharCode(10);
    if (ULT) gl.getExtension('OES_standard_derivatives');
    const p = gl.createProgram();
    if (!qual) {
      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
        'attribute vec3 p; attribute vec2 uv; attribute vec3 c; uniform mat4 m; uniform vec3 auge; uniform float glanz;'
        + 'varying vec2 vuv; varying vec3 vc; varying float vd; varying float vg; varying float vsd;'
        + 'void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; vc = c; vd = gl_Position.w;'
        + ' vec3 vn_ = normalize(auge - p); float e = 1.0 - max(vn_.y, 0.0); float hy_ = max(normalize(vec3(0.351, 0.902, 0.251) + vn_).y, 0.0);'
        // v1.8.13: weniger Streiflicht-Grau (Foto: Bahn bleibt dunkel, nur breite Lichtflecke), e^4 statt e^3
        + ' hy_ *= hy_; hy_ *= hy_; hy_ *= hy_; vg = glanz * (0.6 * e * e * e * e + 0.3 * hy_ * hy_);' + ' vec2 dd_ = p.xz - auge.xz; vsd = max(dot(dd_, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd_, dd_) + 0.0001);' + '}'));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
        'precision mediump float;\n#ifdef GL_FRAGMENT_PRECISION_HIGH\nvarying highp vec2 vuv;\n#else\nvarying vec2 vuv;\n#endif\n'
        + 'varying vec3 vc; varying float vd; varying float vg; varying float vsd; uniform sampler2D tx; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne;'
        + 'void main(){ vec4 t = vuv.y < -0.5 ? vec4(0.93, 0.93, 0.94, 1.0) : texture2D(tx, vuv); vec3 c = (t.rgb * vc + ' + vfGlanzFarbe() + ' * (vg * t.a)) * sonne;'
        + ' float f = ' + vfNebelF() + '; gl_FragColor = vec4(mix(c, mix(nebel, dunst, vsd * vsd), f), 1.0); }'));
    } else {
      // Quality. Blickvektor und Schattenkoordinaten entstehen im Vertexshader (dort immer highp) und
      // kommen relativ bzw. in [0,1] an: Weltkoordinaten bis ~3000 waren im Pixel (mediump, 10 Bit
      // Mantisse) nur auf Einheiten genau - der Schatten traf daneben, der Glanz flackerte nahe der Kamera.
      // Licht: Boden waagerecht, Sonne (0.35, 0.9, 0.25) normiert -> N.L = 0.9022 (fest, eingesetzt).
      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
        'attribute vec3 p; attribute vec2 uv; attribute vec3 c; uniform mat4 m; uniform mat4 schM; uniform vec3 auge; uniform vec4 lmB;'
        + 'varying vec2 vuv; varying vec3 vc; varying float vd; varying vec3 vv; varying vec3 vsp; varying float vsd; varying vec2 vlm; varying vec2 vwp;'
        + 'void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; vc = c; vd = gl_Position.w; vv = auge - p; vlm = (p.xz - lmB.xy) * lmB.zw; vwp = p.xz;'
        + ' vsp = (schM * vec4(p, 1.0)).xyz * 0.5 + 0.5;' + ' vec2 dd_ = p.xz - auge.xz; vsd = max(dot(dd_, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd_, dd_) + 0.0001);' + '}'));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
        (ULT ? '#extension GL_OES_standard_derivatives : enable' + NL : '') + 'precision mediump float;\n' + VF_HP
        + 'varying HP vec2 vuv; varying HP vec3 vsp; varying vec3 vc; varying float vd; varying vec3 vv; varying float vsd; uniform vec3 dunst;'
        + 'varying HP vec2 vlm; uniform sampler2D lm; uniform float lmAn;'
        // v1.7.26 (Ultra): Wolkenschatten (Wertrauschen, zieht mit der Zeit) und nasse Fahrbahn.
        + 'varying HP vec2 vwp; uniform float nass; uniform float wzeit;'
        + 'HP float h21(HP vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
        + 'float rausch(HP vec2 q){ HP vec2 i = floor(q); vec2 f = fract(q); f = f * f * (3.0 - 2.0 * f);'
        + ' return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }'
        + 'uniform sampler2D tx; uniform vec3 nebel; uniform sampler2D sch; uniform float schatt; uniform float glanz;'
        + 'uniform float belichtung; uniform float bump; uniform HP float bias; uniform HP float biasPixel; uniform vec3 sonne;'
        + (ULT ? '' : 'uniform vec4 qb;')   // v1.8.105: Fahrbahn in Quality (x dunkel, y glatt, z mittlerer Glanz, w Spiegelung)
        + 'vec3 filmic(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }'
        + 'HP float schTiefe(HP vec4 v){ return dot(v, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }'
        + vfSchattenWeichGlsl()   // v1.7.78: weicher Schattenrand
        + vfFotoGlsl()            // v1.7.78: Fotolook
        + (ULT ? vfUltraFlaecheUniforms() : '')
        + 'void main(){'
        + ' vec4 t = vuv.y < -0.5 ? vec4(0.93, 0.93, 0.94, 1.0) : texture2D(tx, vuv);'
        + (ULT ? vfUltraFlaecheGlsl(vfGlanzFarbe()) : ''
        + ' vec3 c = pow(t.rgb, vec3(2.2)) * vc * (1.0 - qb.x) * (vec3(0.32, 0.32, 0.34) + 0.85 * 0.9022);'
        // v1.8.105: Glanzkorn (Sandkorn im Glanzkanal) zum mittleren Glanz hin geglaettet, Spiegelung der Fahrbahn schwaecher.
        + ' float ga = mix(t.a, qb.z, qb.y);'
        + ' float e = 1.0 - max(normalize(vv).y, 0.0); c += ' + vfGlanzFarbe() + ' * (glanz * 0.6 * e * e * e * e * ga * qb.w);'   // v1.8.13: e^4 statt e^3, 0,6
        // v1.7.34: Glanzpunkt der Sonne auf glatten Flaechen (Kunststoff, Holz): Blinn-Phong mit waagerechter Flaeche.
        + ' vec3 hs = normalize(vec3(0.35, 0.9, 0.25) + normalize(vv)); c += vec3(1.0, 0.97, 0.92) * pow(max(hs.y, 0.0), 90.0) * glanz * ga * 3.0;'
        + ' c += vec3(1.0, 0.98, 0.95) * pow(max(hs.y, 0.0), 16.0) * glanz * ga * 0.3;'   // v1.7.81: Satin-Glanzhof
        // v1.7.81: Relief als Faktor statt Summand. Vorher zog es an dunklen Fugen von allen drei Kanaelen gleich viel ab;
        // Gruen und Blau landeten zuerst bei 0 und die Dielenfugen leuchteten rot (Quality, Ultra). So bleibt der Farbton.
        + ' if (bump > 0.01 && vuv.y > -0.5) { float dU = texture2D(tx, vuv + vec2(1.0/512.0, 0.0)).r - t.r; c *= max(1.0 + dU * bump * 2.0, 0.0); }')
        // v1.7.20 (Ultra): eingebranntes Licht (60g-ultra.js), Grauwert 204 = 1.
        + ' if (lmAn > 0.5) { c *= texture2D(lm, vlm).rgb * 1.25;'
        + '   float wo = smoothstep(0.52, 0.78, rausch(vwp * 0.0045 + vec2(wzeit * 0.010, wzeit * 0.006)) * 0.7 + rausch(vwp * 0.013 - vec2(wzeit * 0.004, 0.0)) * 0.3);'
        + '   c *= mix(1.0, 0.72, wo);'
        + '   c *= 1.0 - 0.22 * nass; float fr = pow(1.0 - max(normalize(vv).y, 0.0), 4.0); c += vec3(0.55, 0.60, 0.70) * nass * fr * 0.5; }'
        // max(0): das Relief zieht an dunklen Fugen unter 0, und filmic(x < 0) kippt einzelne Kanaele
        // auf 0 oder 1 (lila Linien am Boden in 1.3.124-1.3.131).
        + (ULT ? VF_ULTRA_FLAECHE_TON : ' c = foto(pow(filmic(max(c, vec3(0.0)) * belichtung), vec3(1.0/2.2))) * sonne;')
        + ' if (schatt > 0.5 && vsp.x > 0.0 && vsp.x < 1.0 && vsp.y > 0.0 && vsp.y < 1.0 && vsp.z > 0.0 && vsp.z <= 1.0) {'
        + '   HP float b = vsp.z - bias;'
        // v1.7.78 GEMELDET: "einige Schatten sind noch eckig ... sie duerfen verschwommen sein, aber bitte nicht kantig, und
        // schon gar nicht im Ultra-Modus". Weiche Scheibe statt 3x3-Gitter (vfSchattenWeich): gleich viele Abtastungen.
        + '   float s = ' + vfSchattenWeich('biasPixel', 2.4) + ';'
        + '   c *= mix(1.0, 0.42, s); }'
        + ' float f = ' + vfNebelF() + '; gl_FragColor = vec4(mix(c, mix(nebel, dunst, vsd * vsd), f), 1.0); }'));
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    ['m', 'auge', 'glanz', 'tx', 'nebel', 'dunst', 'sonne', 'sch', 'schM', 'schatt', 'belichtung', 'bump', 'bias', 'biasPixel', 'lm', 'lmAn', 'lmB', 'nass', 'wzeit', 'qb',
      'nmTx', 'nmAn', 'umwU', 'umwUAn', 'boxMin', 'boxMax', 'umwOrt', 'ueberK', 'abnutz', 'falten', 'staubTx', 'staubBox', 'staubZeit', 'staub', 'dunkel'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return { p, u, qual: !!qual, ultra: ULT, ap: gl.getAttribLocation(p, 'p'), auv: gl.getAttribLocation(p, 'uv'), ac: gl.getAttribLocation(p, 'c') };
  }
  // Letzter Rueckfall, wenn kein Flaechenshader kompiliert: das einfache Eckfarben-Programm (VF.prog)
  // auf denselben Puffern - ohne Texturen, aber die Fahrt laeuft weiter statt abzubrechen.
  function vfProgrammFlaecheEinfach(gl, prog) {
    return { p: prog, einfach: true, qual: false, u: { m: gl.getUniformLocation(prog, 'm'), w: gl.getUniformLocation(prog, 'w'),
             nebel: gl.getUniformLocation(prog, 'nebel'), alf: gl.getUniformLocation(prog, 'alf'),
             dunst: gl.getUniformLocation(prog, 'dunst'), aug: gl.getUniformLocation(prog, 'aug') },
             ap: gl.getAttribLocation(prog, 'p'), auv: -1, ac: gl.getAttribLocation(prog, 'c') };
  }
  // Ecke: x y z u v r g b (8 Zahlen); Viereck aus vier Ecken [x, y, z, u, v] mit einer Farbe.
  function vfViereck(a, e0, e1, e2, e3, c) {
    for (const e of [e0, e1, e2, e0, e2, e3]) a.push(e[0], e[1], e[2], e[3], e[4], c[0], c[1], c[2]);
  }
  // ---- v1.5.84: BOXENGASSE ----
  // Das echte Boxenteil (photos/boxengasse.png): doppelte Gerade, rechts (rote Randsteine) eine Bucht, die in den ersten
  // 20 % weich aufgeht, dann gut eine Fahrbahnhaelfte (VF_BOX_TIEFE x halbe Breite) breit bleibt und in den letzten 20 %
  // zurueckgeht. In der Bucht weisse Parkstriche, an der Fahrbahnkante eine Punktreihe. Seite wie im Editor (-1 = rechts,
  // siehe 60-track.js "Pit bulge").
  let VF_BOX_SEITE = -1;   // Boxenseite: -1 = rechts (Editor), freie Strecken setzen sie um (boxSeite)
  // v1.7.52 GEMELDET: "Die Boxengasse ist im virtuellen fahren breiter als im editor (ueberlagert sich auf der fallbackstrecke
  // mit einem anderen teil)". Die Bucht war 1,1 halbe Breiten tief (Editor 0,95) mit 20 % Rampe (Editor 19 %). Jetzt dieselben
  // Masse wie der Editor (BOX_BUCHT, BOX_RAMPE in 60-track.js), damit beide nicht wieder auseinanderlaufen.
  const VF_BOX_TIEFE = BOX_BUCHT, VF_BOX_RAMPE = BOX_RAMPE;
  // Halbe Fahrbahnbreite: Carrera-Kacheln TRACK_HALF_W (25 cm), freie Strecke aus ihrer JSON ("halb", aus dem Fork
  // gnen54: Toernerschleife in echter Bahnbreite 280/268 mm statt Carrera-25 cm). Ohne Angabe wie bisher.
  function vfHalbW() { return (VF.frei && VF.frei.halb > 0) ? VF.frei.halb : TRACK_HALF_W; }
  function vfBoxForm(u) {
    const sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    return u < VF_BOX_RAMPE ? sm(u / VF_BOX_RAMPE) : u > 1 - VF_BOX_RAMPE ? sm((1 - u) / VF_BOX_RAMPE) : 1;
  }
  // Je Punkt der Mittellinie: wie weit die Fahrbahn auf der Boxenseite ueber die halbe Breite hinausgeht (Einheiten),
  // und der Anteil u im Boxenteil (-1 ausserhalb). Abschnitt i gehoert zum Teil pts[i+1].tile (wie vfBahnGeometrie).
  function vfBoxBucht(pts, tiles) {
    const n = pts.length, b = new Float32Array(n), u = new Float32Array(n).fill(-1);
    let i = 0;
    while (i < n - 1) {
      const T = pts[i + 1].tile;
      let j = i;
      while (j + 1 < n - 1 && pts[j + 2].tile === T) j++;
      if (tiles[T] && tiles[T].type === TILE_TYPE.PIT) {
        const acc = [0];
        for (let k = i; k <= j; k++) acc.push(acc[acc.length - 1] + Math.hypot(pts[k + 1].x - pts[k].x, pts[k + 1].y - pts[k].y));
        const L = acc[acc.length - 1] || 1;
        for (let k = i; k <= j + 1; k++) {
          const uu = acc[k - i] / L; u[k] = uu;
          // v1.5.150: freie Strecken bringen die Bucht-Tiefe je Punkt mit (echte Boxengasse der DXF).
          const tiefe = pts[k].bucht !== undefined ? pts[k].bucht : VF_BOX_TIEFE * vfHalbW() * vfBoxForm(uu);
          b[k] = Math.max(b[k], tiefe);
        }
      }
      i = j + 1;
    }
    // v1.5.150: freie Strecken: die Bucht-Tiefe je Punkt kommt aus der Datei (buchtPkt) und kann ueber
    // ein PIT-Teil hinausgehen (die Gasse der DXF ist laenger). Ueberall anwenden, wo sie definiert ist.
    for (let k = 0; k < n; k++) {
      if (pts[k].bucht !== undefined) b[k] = Math.max(b[k], pts[k].bucht);
    }
    return { b, u };
  }
  // Parkstriche und Punktreihe als Farb-Dreiecke (6 Zahlen je Ecke, wie die Baeume), knapp ueber der Fahrbahn.
  // Je Haelfte 8 Striche quer: in der ersten Haelfte von u 0,26 bis 0,47 kuerzer werdend, in der zweiten gespiegelt.
  function vfBoxStriche(pts, nrm, tiles, bucht) {
    const a = [], y = 0.02, half = vfHalbW(), w = [0.93, 0.93, 0.93];
    const B = bucht || vfBoxBucht(pts, tiles), n = pts.length;
    const quad = (p0, p1, p2, p3) => { for (const e of [p0, p1, p2, p0, p2, p3]) a.push(e[0], y, e[1], w[0], w[1], w[2]); };
    // Punkt bei Anteil uu in einem Boxenteil (Index-Bereich i0..i1): Ort und Laengsrichtung.
    const ort = (i0, i1, uu) => {
      let k = i0;
      while (k < i1 && B.u[k + 1] < uu) k++;
      const f = Math.max(0, Math.min(1, (uu - B.u[k]) / ((B.u[k + 1] - B.u[k]) || 1)));
      const P = pts[k], Q = pts[Math.min(n - 1, k + 1)];
      const x = P.x + (Q.x - P.x) * f, z = P.y + (Q.y - P.y) * f;
      const lx = Q.x - P.x, lz = Q.y - P.y, ll = Math.hypot(lx, lz) || 1;
      return { x, z, lx: lx / ll, lz: lz / ll, nx: nrm[k].x, nz: nrm[k].y };
    };
    let i = 0;
    while (i < n) {
      if (B.u[i] < 0) { i++; continue; }
      let j = i;
      while (j + 1 < n && B.u[j + 1] >= 0 && B.u[j + 1] > B.u[j]) j++;
      const strich = (uu, laenge) => {
        const o = ort(i, j, uu), sd = VF_BOX_SEITE, dicke = half * 0.035, mitte = half + half * 0.6 * VF_BOX_TIEFE;
        const P = (q, l) => [o.x + o.nx * sd * q + o.lx * l, o.z + o.nz * sd * q + o.lz * l];
        quad(P(mitte - laenge / 2, -dicke), P(mitte + laenge / 2, -dicke), P(mitte + laenge / 2, dicke), P(mitte - laenge / 2, dicke));
        const pk = half * 0.05, pq = half + half * 0.07;
        quad(P(pq - pk, -pk), P(pq + pk, -pk), P(pq + pk, pk), P(pq - pk, pk));
      };
      for (let k = 0; k < 8; k++) {
        const t = k / 7, l = half * (0.8 - 0.42 * t);
        strich(0.26 + 0.21 * t, l);           // erste Haelfte: zur Mitte hin kuerzer
        strich(0.74 - 0.21 * t, l);           // zweite Haelfte gespiegelt
      }
      i = j + 1;
    }
    return a;
  }
  // Fahrbahn und Randsteine aus der Mittellinie. Abschnitt i (Punkt i -> i+1) gehoert zum Teil
  // pts[i+1].tile; Punkt i ist dann die Teilegrenze (trackCenterline legt den letzten Punkt eines Teils
  // auf sein Ende). Fahrbahn: v = 0..1 ueber das Teil, eine zufaellige Spalte (Gebrauchsgrad), zufaellig
  // gespiegelt, Helligkeit je Teil leicht anders. Randstein: eine ganze Zahl Pfeiltakte je Teil und
  // Seite (wie im Editor), an beiden Enden ein dunkles Stueck als Steckfuge. Rein (ohne WebGL).
  // Randsteine nur aussen (in Kurven nur an der Aussenseite, Geraden beidseitig). v1.7.38 fuer ManyLaps gebaut; seit 1.7.47
  // (BESTELLT: "kerbs should be inside and outside") ein eigener Schalter window.OMEGA_KERBS = 'aussen', den niemand setzt.
  function vfNurAussenKerbs() { return typeof window !== 'undefined' && window.OMEGA_KERBS === 'aussen'; }
  // Aussenseite eines Teils (Punkte i0..i1+1): +1/-1 in Richtung nrm, 0 = Gerade (Pfeilhoehe unter 4 % der Sehne).
  function vfKurvenAussen(pts, nrm, i0, i1) {
    const a = pts[i0], b = pts[i1 + 1], m = (i0 + i1 + 1) >> 1;
    const sehne = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(sehne > 1e-6)) return 0;
    const cx = (a.x + b.x) / 2 - pts[m].x, cy = (a.y + b.y) / 2 - pts[m].y;   // zur Sehnenmitte = nach innen
    const innen = cx * nrm[m].x + cy * nrm[m].y;
    if (Math.abs(innen) < sehne * 0.04) return 0;
    return innen > 0 ? -1 : 1;
  }
  // Je Punkt der Mittellinie die Seite OHNE Randstein (Innenseite einer Kurve: +1/-1 in Richtung nrm, 0 = beide Seiten
  // haben einen). null ausserhalb der ManyLaps-Ausgabe. Dort ist innen gleich hinter der Fahrbahnkante Rasen: kein
  // Rattern, und "neben der Bahn" beginnt dort, wo sonst der Randstein endet, schon an der Kante.
  function vfOhneKerbBauen(pts, nrm) {
    if (!vfNurAussenKerbs() || !pts || !nrm) return null;
    const n = pts.length, seite = new Int8Array(n);
    let i0 = 0;
    for (let i = 0; i < n - 1; i++) {
      const ende = i === n - 2 || pts[i + 2].tile !== pts[i + 1].tile;
      if (!ende) continue;
      const a = vfKurvenAussen(pts, nrm, i0, i);
      if (a) for (let k = i0; k <= i + 1 && k < n; k++) seite[k] = -a;
      i0 = i + 1;
    }
    return seite;
  }
  // Striche der Buchstaben P, I, T in einem Feld 0..1 (u quer nach rechts, v in Fahrtrichtung, v = 0 zum Fahrer).
  const VF_PIT_GLYPHEN = {
    P: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0.5], [1, 0.5, 0, 0.5]],
    I: [[0.5, 0, 0.5, 1]],
    T: [[0, 1, 1, 1], [0.5, 1, 0.5, 0]],
  };
  function vfPitSchrift(rand, pts, nrm, bucht, seite0, half, um) {
    const n = pts.length; if (n < 10) return;
    // Einfahrt: erster Punkt mit Bucht nach einem ohne
    let e = -1;
    for (let i = 0; i < n; i++) { const a = bucht[(i - 1 + n) % n] || 0, b = bucht[i] || 0; if (b > 0.5 && a <= 0.5) { e = i; break; } }
    if (e < 0) return;
    // 18 Einheiten davor
    let j = e, weg = 0;
    while (weg < 18 && j > e - n) { const p = pts[((j % n) + n) % n], q = pts[(((j - 1) % n) + n) % n]; weg += Math.hypot(p.x - q.x, p.y - q.y); j--; }
    j = ((j % n) + n) % n;
    const p = pts[j], q = pts[(j + 1) % n];
    let tx = q.x - p.x, ty = q.y - p.y; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const nm = nrm[j], seite = seite0;
    // Mitte der Schrift: auf der Haelfte zur Gasse
    const cx = p.x + nm.x * seite * half * 0.5, cy = p.y + nm.y * seite * half * 0.5;
    const rx = -ty, ry = tx;                            // quer zur Fahrt (Richtung fuer "links nach rechts")
    const W = 2.6, H = 6.5, LUECKE = 1.2, STRICH = 0.55, text = 'PIT';
    const breit = text.length * W + (text.length - 1) * LUECKE;
    for (let k = 0; k < text.length; k++) {
      const u0 = -breit / 2 + k * (W + LUECKE);
      for (const s of VF_PIT_GLYPHEN[text[k]]) {
        const pt = (u, v) => [cx + rx * (u0 + u * W) + tx * (v - 0.5) * H, cy + ry * (u0 + u * W) + ty * (v - 0.5) * H];
        // Enden um den halben Strich verlaengert, damit die Ecken geschlossen sind
        const a = pt(s[0], s[1]), b = pt(s[2], s[3]); let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
        const h = STRICH / 2;
        vfBand(rand, [[a[0] - dx * h, a[1] - dy * h], [b[0] + dx * h, b[1] + dy * h]], h, 0.013, um, [1, 1, 1]);
      }
    }
  }
  // v1.8.13: Gummi-Ovale auf dem Randstein (Anfang und Ende des Teils). Nur Aussehen, haengt von der Randhoehe ky ab.
  function vfRandPunkte(rand, tl, sg, off, hw, pts, kw, ky) {
    // v1.8.13: auf flachen Randstreifen liegen die Punkte knapp ueber der Flaeche (aufgedruckt), sonst schwebten sie.
    const flach = vfRandFlach(), hy = ky + (flach ? 0.005 : 0.025), hm = flach ? 0.002 : 0.012;
    const N = 14, ra = kw * 0.24, rb = kw * 0.16, f = [0.05, 0.045, 0.045];
    for (const ende of [0, 1]) {
      const ii = ende ? tl.i1 : tl.i0, sl = Math.hypot(pts[ii + 1].x - pts[ii].x, pts[ii + 1].y - pts[ii].y) || 1;
      const sv = Math.min(0.45, kw * 0.65 / sl), s = ende ? 1 - sv : sv;
      const p = off(ii, (hw(ii, sg) + kw / 2) * sg), q = off(ii + 1, (hw(ii + 1, sg) + kw / 2) * sg);
      const c = [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s], tn = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const tx = (q[0] - p[0]) / tn, ty = (q[1] - p[1]) / tn;
      const E = (a) => [c[0] + tx * Math.cos(a) * ra - ty * Math.sin(a) * rb, c[1] + ty * Math.cos(a) * ra + tx * Math.sin(a) * rb];
      for (let k = 0; k < N; k++) {
        const P0 = E(k / N * 6.2832), P1 = E((k + 1) / N * 6.2832);
        for (const [x, z] of [[c[0], c[1]], P0, P1]) rand.push(x, x === c[0] && z === c[1] ? hy + hm : hy, z, 0.0, -1, f[0], f[1], f[2]);
      }
    }
  }
  function vfBahnGeometrie(pts, nrm, tiles, ao) {
    const strasse = [], rand = [];
    const nurAussen = vfNurAussenKerbs();
    const flach = vfRandFlach();   // v1.8.13: Randstreifen bündig aufgedruckt
    const half = vfHalbW(), kw = TRACK_KERB_W, ky = flach ? 0.012 : 0.09, n = pts.length;
    const rnd = vfZufall(4242 + tiles.length * 31 + Math.round(Math.abs(pts[n - 1].x) * 7));
    const off = (i, d) => [pts[i].x + nrm[i].x * d, pts[i].y + nrm[i].y * d];
    const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const zz = (i) => pts[i].z || 0;   // Hoehe (Bruecke der freien Strecke), sonst 0
    // v1.8.70 (echte Strecke): Asphalttextur kachelbar im Weltmassstab (VF_ECHT_TEX.bahn Einheiten je Wiederholung), u quer
    // ueber die Bahn, v laengs (je Pseudo-Kachel eine ganze Zahl von Wiederholungen, keine Naht), eine Farbe fuer alle Kacheln.
    const echt = !!(typeof VF !== 'undefined' && VF.gel), SB = typeof VF_ECHT_TEX !== 'undefined' ? VF_ECHT_TEX.bahn : 10;
    // v1.5.84: halbe Breite je Punkt und Seite (Boxenbucht auf VF_BOX_SEITE).
    const bucht = vfBoxBucht(pts, tiles).b;
    // Freie Strecken mit echter Boxengasse aus der DXF (aus PR 4 von gnen54): die Gasse ist eine eigene Flaeche
    // (Dreiecke), die Fahrbahn weitet sich dort NICHT zur Bucht - sonst lief der Randstreifen entlang der ganzen
    // Gasse ins Leere (GEMELDET: "Fehlender Randstreifen").
    const gasse = (tiles.find((x) => x && x.gasse) || {}).gasse || null;
    const hw = (i, sg) => half + (!gasse && sg === VF_BOX_SEITE ? bucht[i] : 0);
    // Randkanten der freien Strecken (aus PR 4 von gnen54, "kleiner Haken mit Spitze"): wo eine Kurve innen enger
    // ist als der Abstand der Kante zur Mittellinie, ueberschlaegt sich die versetzte Linie (Schwalbenschwanz). Je
    // Seite und Abstand einmal die ganze Kante rechnen und Schlaufen herausschneiden: schneiden sich zwei nahe
    // Abschnitte, ruecken die Punkte dazwischen auf den Schnittpunkt.
    const kantenCache = {};
    const kante = (sg, extra) => {
      const key = sg + ':' + extra;
      if (kantenCache[key]) return kantenCache[key];
      const E = [];
      for (let i = 0; i < n; i++) E.push(off(i, (hw(i, sg) + extra) * sg));
      for (let j = 0; j + 1 < n; j++) {
        const a = E[j], b = E[j + 1];
        for (let k = j + 2; k + 1 < n && k < j + 60; k++) {
          const c = E[k], d = E[k + 1];
          const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]];
          const den = r[0] * q[1] - r[1] * q[0];
          if (Math.abs(den) < 1e-9) continue;
          const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
          if (t > 0 && t < 1 && u > 0 && u < 1) {
            const x = [a[0] + r[0] * t, a[1] + r[1] * t];
            for (let m = j + 1; m <= k; m++) E[m] = x;
            j = k - 1; break;
          }
        }
      }
      return (kantenCache[key] = E);
    };
    const teile = [];
    for (let i = 0; i < n - 1; i++) {
      const T = pts[i + 1].tile, l = teile[teile.length - 1];
      if (l && l.T === T) l.i1 = i; else teile.push({ T, i0: i, i1: i });
    }
    const takt = kw * ECHT_PFEIL_H * ECHT_TAKT;
    teile.forEach((tl) => {
      const start = !!(tiles[tl.T] && tiles[tl.T].type === TILE_TYPE.START);
      const sp = start ? 3 : Math.floor(rnd() * 3), fu = !start && rnd() < 0.5, fv = !start && rnd() < 0.5;
      const hell = 0.93 + rnd() * 0.14, ctR = [hell, hell, hell * (0.98 + rnd() * 0.04)], ct = echt ? [1, 1, 1] : ctR;
      const acc = [0];
      for (let i = tl.i0; i <= tl.i1; i++) acc.push(acc[acc.length - 1] + Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y));
      const L = acc[acc.length - 1] || 1;
      const uL = (sp * VF_BAHN_SPALTE + 0.5) / VF_BAHN_TEX, uR = ((sp + 1) * VF_BAHN_SPALTE - 0.5) / VF_BAHN_TEX;
      const ua = fu ? uR : uL, ub = fu ? uL : uR;
      const Sk = L / Math.max(1, Math.round(L / SB)), qa = echt ? 0 : ua, qb = echt ? 2 * half / SB : ub;   // v1.8.70
      const freiT = !!(tiles[tl.T] && tiles[tl.T].frei);
      for (let i = tl.i0; i <= tl.i1; i++) {
        let v0 = acc[i - tl.i0] / L, v1 = acc[i - tl.i0 + 1] / L;
        if (fv) { v0 = 1 - v0; v1 = 1 - v1; }
        // Freie Strecken sind EINE Fahrbahn ohne Steckverbindungen (aus PR 4 von gnen54): die dunkle Steckfuge am
        // oberen und unteren Rand jeder Texturspalte nicht mitnehmen, sonst laeuft an jeder Pseudo-Kachel und an
        // Start/Ziel eine dunkle Querfuge ueber die Bahn.
        if (freiT) { v0 = 0.012 + v0 * 0.976; v1 = 0.012 + v1 * 0.976; }
        if (echt) { v0 = acc[i - tl.i0] / Sk; v1 = acc[i - tl.i0 + 1] / Sk; }
        const a = off(i, half), b = off(i + 1, half), c = off(i + 1, -half), d = off(i, -half);
        const z0 = zz(i), z1 = zz(i + 1);
        vfViereck(strasse, [a[0], z0, a[1], qa, v0], [b[0], z1, b[1], qa, v1], [c[0], z1, c[1], qb, v1], [d[0], z0, d[1], qb, v0], ct);
        // Boxenbucht: ein Streifen neben der Fahrbahn, die Textur an der Kante gespiegelt (keine Naht).
        if (!gasse && (bucht[i] > 0 || bucht[i + 1] > 0)) {
          const sd = VF_BOX_SEITE, kante = echt ? (sd > 0 ? 0 : qb) : (sd > 0 ? ua : ub), innen = sd > 0 ? ub : ua;
          const uq = (bb) => echt ? kante + (sd > 0 ? -bb : bb) / SB : kante + (innen - kante) * Math.min(1, bb / (2 * half));
          const e0 = off(i, sd * half), e1 = off(i + 1, sd * half), f1 = off(i + 1, sd * hw(i + 1, sd)), f0 = off(i, sd * hw(i, sd));
          vfViereck(strasse, [e0[0], 0, e0[1], kante, v0], [e1[0], 0, e1[1], kante, v1], [f1[0], 0, f1[1], uq(bucht[i + 1]), v1], [f0[0], 0, f0[1], uq(bucht[i]), v0], ct);
        }
      }
      const aussenSg = nurAussen ? vfKurvenAussen(pts, nrm, tl.i0, tl.i1) : 0;
      for (const sg of [1, -1]) {
        if (aussenSg && sg !== aussenSg) continue;   // ManyLaps: kein Randstein innen
        if (freiT) {
          // Freie Strecke (nur virtuell): statt Carrera-Randstein Asphalt bis zur Kante (die Rumpelzone, so breit
          // wie ein Carrera-Randstein) und ein SCHMALER weisser Strich direkt an der Fahrbahnkante (BESTELLT
          // Gnen54: "Fahrbahnraender nur weiss markiert"). Aus PR 4 von gnen54: reines Weiss (v = -1, siehe
          // Shader), Kanten ohne Schlaufen (kante), und offen nur dort, wo die Boxengasse den Streifen wirklich
          // beruehrt (Ein- und Ausfahrt) - dort laeuft der Strich gestrichelt weiter, die Gerade bleibt sichtbar.
          const lw = kw * 0.3, uk = sg > 0 ? ua : ub, um = (sg > 0 ? 4 : 132) / VF_RAND_B;
          const E0 = kante(sg, 0), EK = kante(sg, kw), EL = kante(sg, lw);
          for (let i = tl.i0; i <= tl.i1; i++) {
            // Mit eigenen Markierungen (gestrichelte Ein-/Ausfahrt aus der DXF) bleibt die Kante an der Muendung offen,
            // auch knapp innerhalb geprueft - dort, wo die Gasse spitz einmuendet (aus dem Fork gnen54).
            const mk_ = !!(VF.frei && VF.frei.markierungen);
            const offen = !!gasse && (mk_ ? [-0.5, 0, 0.5, 1.0] : [0.5, 1.0]).some((f) => vfInGasse(gasse, off(i, (half + kw * f) * sg)) || vfInGasse(gasse, off(i + 1, (half + kw * f) * sg)));
            const iA = E0[i], iB = E0[i + 1], oA = EK[i], oB = EK[i + 1], lA = EL[i], lB = EL[i + 1];
            const zA = zz(i), zB = zz(i + 1);
            if (echt) {
              // v1.8.70: Rumpelzone mit derselben Asphalttextur, u weiter ueber die Kante hinaus
              const uI = (j) => sg > 0 ? -(hw(j, sg) - half) / SB : qb + (hw(j, sg) - half) / SB, uO = (j) => uI(j) + (sg > 0 ? -kw : kw) / SB;
              const w0 = acc[i - tl.i0] / Sk, w1 = acc[i - tl.i0 + 1] / Sk;
              vfViereck(strasse, [iA[0], zA, iA[1], uI(i), w0], [iB[0], zB, iB[1], uI(i + 1), w1], [oB[0], zB, oB[1], uO(i + 1), w1], [oA[0], zA, oA[1], uO(i), w0], ct);
            } else vfViereck(strasse, [iA[0], zA, iA[1], uk, 0.3], [iB[0], zB, iB[1], uk, 0.4], [oB[0], zB, oB[1], uk, 0.4], [oA[0], zA, oA[1], uk, 0.3], ct);
            if (!offen || (i % 2 === 0 && !mk_)) vfViereck(rand, [iA[0], zA + 0.012, iA[1], um, -1], [iB[0], zB + 0.012, iB[1], um, -1], [lB[0], zB + 0.012, lB[1], um, -1], [lA[0], zA + 0.012, lA[1], um, -1], [1, 1, 1]);
            if (zA > 0 || zB > 0) {
              // Bruecke (aus PR 4 von gnen54): Bordwand aussen (grau) bis 1,3 ueber die Fahrbahn, unten so tief wie
              // die Platte - darunter bleibt die Durchfahrt offen; an den flachen Rampenenden reicht sie bis zum
              // Boden. Dazu die Unterseite der Platte.
              const wo = 1.3, dk = 1.0, wf = [0.58, 0.6, 0.63], wi = [0.5, 0.52, 0.55], uw2 = 4 / VF_RAND_B;
              const bA = Math.max(0, zA - dk), bB = Math.max(0, zB - dk);
              const aA = off(i, (half + kw + 0.25) * sg), aB = off(i + 1, (half + kw + 0.25) * sg);
              vfViereck(rand, [oA[0], bA, oA[1], uw2, 0.1], [oB[0], bB, oB[1], uw2, 0.1], [oB[0], zB + wo, oB[1], uw2, 0.2], [oA[0], zA + wo, oA[1], uw2, 0.2], wi);
              vfViereck(rand, [aA[0], bA, aA[1], uw2, 0.1], [aB[0], bB, aB[1], uw2, 0.1], [aB[0], zB + wo, aB[1], uw2, 0.2], [aA[0], zA + wo, aA[1], uw2, 0.2], wf);
              vfViereck(rand, [oA[0], zA + wo, oA[1], uw2, 0.1], [oB[0], zB + wo, oB[1], uw2, 0.1], [aB[0], zB + wo, aB[1], uw2, 0.2], [aA[0], zA + wo, aA[1], uw2, 0.2], wf);
              if (sg > 0) {
                const uA = off(i, -(half + kw)), uB = off(i + 1, -(half + kw));
                vfViereck(rand, [oA[0], bA, oA[1], uw2, 0.1], [oB[0], bB, oB[1], uw2, 0.1], [uB[0], bB, uB[1], uw2, 0.2], [uA[0], bA, uA[1], uw2, 0.2], [0.35, 0.36, 0.38]);
              }
            }
          }
          continue;
        }
        const accS = [0];
        for (let i = tl.i0; i <= tl.i1; i++) {
          const p = off(i, (hw(i, sg) + kw / 2) * sg), q = off(i + 1, (hw(i + 1, sg) + kw / 2) * sg);
          accS.push(accS[accS.length - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]));
        }
        const Ls = accS[accS.length - 1] || 1, nP = Math.max(1, Math.round(Ls / takt)), k0 = Math.floor(rnd() * 4);
        const hb = VF_RAND_B / 2;
        const u0 = (sg > 0 ? 0.5 : hb + 0.5) / VF_RAND_B, u1 = (sg > 0 ? hb - 0.5 : VF_RAND_B - 0.5) / VF_RAND_B, uw = (sg > 0 ? 4 * VF_TEX_K : hb + 4 * VF_TEX_K) / VF_RAND_B;
        // v1.3.124: AO-Streifen an den Randsteinen (ao = VF_AO_INNEN, kleiner = dunkler), nur Quality;
        // ohne ao (Performance, Selbsttest) die Farben von 1.3.92.
        ao = ao || 1;
        const wand = [ct[0] * 0.74 * ao, ct[1] * 0.74 * ao, ct[2] * 0.76 * ao], aussen = [ct[0] * 0.6 * ao, ct[1] * 0.6 * ao, ct[2] * 0.62 * ao];
        for (let i = tl.i0; i <= tl.i1; i++) {
          const j = i - tl.i0, segL = (accS[j + 1] - accS[j]) || 1;
          const va = (k0 + nP * accS[j] / Ls) / 4, vb = (k0 + nP * accS[j + 1] / Ls) / 4;
          const f = Math.min(0.45, VF_FUGE / segL), stuecke = [];
          let t0 = 0, t1 = 1;
          if (j === 0) { stuecke.push([0, f, true]); t0 = f; }
          if (i === tl.i1) t1 = 1 - f;
          stuecke.push([t0, t1, false]);
          if (i === tl.i1) stuecke.push([t1, 1, true]);
          const iA = off(i, hw(i, sg) * sg), iB = off(i + 1, hw(i + 1, sg) * sg), oA = off(i, (hw(i, sg) + kw) * sg), oB = off(i + 1, (hw(i + 1, sg) + kw) * sg);
          for (const [s0, s1, fuge] of stuecke) {
            if (s1 <= s0) continue;
            const i0 = lerp(iA, iB, s0), i1 = lerp(iA, iB, s1), o0 = lerp(oA, oB, s0), o1 = lerp(oA, oB, s1);
            const w0 = va + (vb - va) * s0, w1 = va + (vb - va) * s1;
            // v1.7.81 BESTELLT: "The kerbs could look a bit better". Profil statt flacher Platte (VF_RAND_PROFIL): innen und
            // aussen eine abgerundete Kante, die tiefer liegt und dunkler ist, oben flach - wie der geformte Kunststoff.
            const PR = flach ? [[0, 1, 1], [1, 1, 1]] : VF_RAND_PROFIL;
            for (let r = 0; r + 1 < PR.length; r++) {
              const A = PR[r], B = PR[r + 1], fa = fuge ? VF_FUGE_FARBE : ct, ka = fuge ? 1 : A[2], kb = fuge ? 1 : B[2];
              const pa0 = lerp(i0, o0, A[0]), pa1 = lerp(i1, o1, A[0]), pb0 = lerp(i0, o0, B[0]), pb1 = lerp(i1, o1, B[0]);
              const ua = u0 + (u1 - u0) * A[0], ub = u0 + (u1 - u0) * B[0], ya = ky * A[1], yb = ky * B[1];
              for (const [p, y, u, w, k] of [[pb0, yb, ub, w0, kb], [pb1, yb, ub, w1, kb], [pa1, ya, ua, w1, ka], [pb0, yb, ub, w0, kb], [pa1, ya, ua, w1, ka], [pa0, ya, ua, w0, ka]]) {
                rand.push(p[0], y, p[1], u, w, fa[0] * k, fa[1] * k, fa[2] * k);
              }
            }
            const yi = ky * PR[0][1], ya_ = ky * PR[PR.length - 1][1];
            if (flach) continue;   // v1.8.13: keine Seitenwände, der Streifen liegt bündig
            vfViereck(rand, [i0[0], yi, i0[1], uw, w0], [i1[0], yi, i1[1], uw, w1], [i1[0], 0, i1[1], uw, w1], [i0[0], 0, i0[1], uw, w0], fuge ? VF_FUGE_FARBE : wand);
            vfViereck(rand, [o0[0], ya_, o0[1], uw, w0], [o1[0], ya_, o1[1], uw, w1], [o1[0], -0.05, o1[1], uw, w1], [o0[0], -0.05, o0[1], uw, w0], fuge ? VF_FUGE_FARBE : aussen);
          }
        }
        // v1.8.13 BESTELLT: "Make the track more realistic, like in the attached photos." Schwarze Gummi-Ovale (Steckstifte) am Rand:
        // zwei je Steckstelle, je eines am Anfang und Ende des Teils, 0,65 Randbreiten von der Fuge. Reines Weiss-Muster (v = -1) mal dunkle Farbe.
        vfRandPunkte(rand, tl, sg, off, hw, pts, kw, ky);
      }
    });
    if (gasse) {
      // Boxengasse aus der DXF (aus PR 4 von gnen54): Dreiecke als Asphalt (etwas heller) und die weissen Waende als
      // geglaettete, durchgehende Baender (vorher ein Rechteck je Segment: in Boegen ein Saegezahn).
      const t = gasse.tri, ur = (0.5 * VF_BAHN_SPALTE) / VF_BAHN_TEX, cb = [0.88, 0.88, 0.9], uk = 4 / VF_RAND_B;
      // v1.8.70 (echte Strecke): Gasse mit der Asphalttextur, Koordinaten ab der Ecke der Gasse (kleine Zahlen fuer mediump).
      let gx0 = Infinity, gz0 = Infinity;
      if (echt) for (let j = 0; j + 1 < t.length; j += 2) { gx0 = Math.min(gx0, t[j]); gz0 = Math.min(gz0, t[j + 1]); }
      for (let j = 0; j + 5 < t.length; j += 6) {
        for (const k of [0, 2, 4]) {
          if (echt) strasse.push(t[j + k], 0, t[j + k + 1], (t[j + k] - gx0) / SB, (t[j + k + 1] - gz0) / SB, 0.97, 0.97, 0.97);
          else strasse.push(t[j + k], 0, t[j + k + 1], ur, 0.5, cb[0], cb[1], cb[2]);
        }
      }
      for (const L0 of (gasse.rand || [])) if (L0 && L0.length > 1) vfBand(rand, L0, kw * 0.15, 0.012, uk, [1, 1, 1]);
      // Anfang und Ende des Tankbereichs: fein gestrichelte Querlinie (Gnen54: "sonst stehst du zu weit vorne,
      // versuchst zu tanken und es funktioniert nicht"). Gleiche Schwelle wie vfBoxDurchfahrt (30 % der Tiefe).
      let bMax = 0;
      for (let i = 0; i < n; i++) bMax = Math.max(bMax, bucht[i] || 0);
      const drin = (i) => (bucht[((i % n) + n) % n] || 0) > bMax * 0.3;
      // Nicht auf Strecken mit eigenen Markierungen - dort stand die Querlinie mitten in der Boxeneinfahrt.
      if (bMax > 0 && !(VF.frei && VF.frei.markierungen)) for (let i = 0; i < n; i++) {
        if (!drin(i) || (drin(i - 1) && drin(i + 1))) continue;
        const sg = VF_BOX_SEITE, tief = half + bMax * 1.3, sl = kw * 0.5, lw = kw * 0.12;
        const zi = zz(i), e = [nrm[i].x * sg, nrm[i].y * sg], q = [-e[1] * lw, e[0] * lw];
        for (let d = half + kw; d + sl <= tief; d += sl * 2) {
          const p0 = off(i, d * sg), p1 = off(i, (d + sl) * sg);
          if (!vfInGasse(gasse, [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2])) continue;
          vfViereck(rand, [p0[0] - q[0], zi + 0.014, p0[1] - q[1], uk, -1], [p1[0] - q[0], zi + 0.014, p1[1] - q[1], uk, -1],
            [p1[0] + q[0], zi + 0.014, p1[1] + q[1], uk, -1], [p0[0] + q[0], zi + 0.014, p0[1] + q[1], uk, -1], [1, 1, 1]);
        }
      }
    }
    // Steg zwischen Bahn und Boxengasse (freie Strecken, aus der DXF): ein durchgehendes, geglaettetes helles Band
    // (aus PR 4 von gnen54, "Unschoener Bogen": lose Rechtecke je Segment liefen an den Knicken zickzack).
    const steg = (tiles.find((x) => x && x.steg) || {}).steg;
    if (steg && steg.pts && steg.pts.length > 1) vfBand(rand, steg.pts, (steg.b || 2) / 2, 0.012, 4 / VF_RAND_B, [0.88, 0.88, 0.89]);
    const um = 4 / VF_RAND_B;
    // Startaufstellung einer freien Strecke (25.11., BESTELLT Gnen54: "Markierung fuer die Startaufstellung
    // auf dem virtuellen Heckenhoim"): weisse Klammern, Linien aus der DXF.
    if (VF.frei && VF.frei.gitter && Array.isArray(VF.frei.gitter.linien)) {
      for (const l of VF.frei.gitter.linien) vfBand(rand, [[l[0], l[1]], [l[2], l[3]]], (VF.frei.gitter.b || 0.3) / 2, 0.013, um, [1, 1, 1]);
    }
    // 28.11. (BESTELLT Gnen54, Toernerschleife V3): weitere Markierungen aus der DXF - Linienzuege mit Farbe,
    // wahlweise gestrichelt ("strich": [an, aus] in Einheiten), z. B. Boxen und Ein-/Ausfahrt der Gasse.
    if (VF.frei && VF.frei.markierungen) {
      for (const mk of VF.frei.markierungen) {
        const P = mk.pts || [], hb = (mk.b || 0.37) / 2, fb = mk.farbe || [1, 1, 1];
        if (P.length < 2) continue;
        if (mk.streifen) {
          // v1.8.45 BESTELLT: "Hockenheim kerbs ... in the correct places": Randstein als abwechselnd gefaerbte Streifen (farbe, farbe2) der Laenge streifen.
          const sl = mk.streifen, fb2 = mk.farbe2 || [1, 1, 1];
          let zug = [P[0].slice(0, 2)], rest = sl, k2 = 0;
          const ab = () => { if (zug.length > 1) vfBand(rand, zug, hb, 0.013, um, k2 ? fb2 : fb); };
          for (let i = 1; i < P.length; i++) {
            const a = P[i - 1], b = P[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); let pos = 0;
            while (l - pos > rest) {
              pos += rest; const q = [a[0] + (b[0] - a[0]) * pos / l, a[1] + (b[1] - a[1]) * pos / l];
              zug.push(q); ab(); k2 ^= 1; rest = sl; zug = [q];
            }
            rest -= l - pos; zug.push([b[0], b[1]]);
          }
          ab(); continue;
        }
        if (!mk.strich) { vfBand(rand, P, hb, 0.013, um, fb); continue; }
        const an = mk.strich[0] || 2, aus = mk.strich[1] || 2;
        let zug = [P[0].slice(0, 2)], rest = an, zeichnen = true;
        for (let i = 1; i < P.length; i++) {
          let a = P[i - 1], b = P[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), pos = 0;
          while (l - pos > rest) {
            pos += rest; const q = [a[0] + (b[0] - a[0]) * pos / l, a[1] + (b[1] - a[1]) * pos / l];
            if (zeichnen) { zug.push(q); if (zug.length > 1) vfBand(rand, zug, hb, 0.013, um, fb); }
            zeichnen = !zeichnen; rest = zeichnen ? an : aus; zug = [q];
          }
          rest -= l - pos; if (zeichnen) zug.push([b[0], b[1]]);
        }
        if (zeichnen && zug.length > 1) vfBand(rand, zug, hb, 0.013, um, fb);
      }
    }
    // 28.11. (BESTELLT Gnen54): gefuellte Flaechen aus der DXF, z. B. der Pfeil an der Boxeneinfahrt (V3)
    if (VF.frei && VF.frei.flaechen) for (const fl of VF.frei.flaechen) {
      const fb = fl.farbe || [1, 1, 1];
      for (const d of fl.dreiecke || []) {
        const e = (k) => [d[2 * k], 0.013, d[2 * k + 1], um, -1];
        vfViereck(rand, e(0), e(1), e(2), e(2), fb);
      }
    }
    // "PIT" als Schrift auf der Fahrbahn vor der Boxeneinfahrt freier Strecken (aus dem Fork gnen54, wie auf der
    // Original-Rennrollstrecke - nach einer engen Kurve verpasst man die Einfahrt sonst leicht).
    if (tiles[0] && tiles[0].frei) vfPitSchrift(rand, pts, nrm, bucht, (tiles.find((x) => x && x.seite) || {}).seite || -1, half, 4 / VF_RAND_B);
    return { strasse, rand, teile: teile.length };
  }
  // Liegt ein Kartenpunkt q in der Boxengasse (Dreiecke aus der DXF)? Aus PR 4 von gnen54: fuer Ein- und Ausfahrt,
  // dort bleibt der weisse Randstrich offen ("Boxeneingang und -ausgang frei").
  function vfInGasse(g, q) {
    const t = g.tri;
    for (let j = 0; j + 5 < t.length; j += 6) {
      const ax = t[j], ay = t[j + 1], bx = t[j + 2], by = t[j + 3], cx = t[j + 4], cy = t[j + 5];
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (!d) continue;
      const l1 = ((by - cy) * (q[0] - cx) + (cx - bx) * (q[1] - cy)) / d, l2 = ((cy - ay) * (q[0] - cx) + (ax - cx) * (q[1] - cy)) / d;
      if (l1 >= 0 && l2 >= 0 && l1 + l2 <= 1) return true;
    }
    return false;
  }
  // Linienzug als durchgehendes flaches Band (aus PR 4 von gnen54): erst gleitend gemittelt (die Linien stammen aus
  // dem Raster, Treppchen von ~0,2 Einheiten), dann geglaettet (Chaikin, Enden bleiben), Ecken gemeinsam (Gehrung),
  // reines Weiss/Grau ohne Textur (v = -1, siehe Bahn-Shader).
  function vfBand(ziel, L0, hb, y, u, farbe) {
    let L = L0.map((p) => [p[0], p[1]]);
    if (L.length > 4) {
      const n = L.length;
      L = L.map((p, j) => {
        const r = Math.min(3, j, n - 1 - j); let x = 0, z = 0;
        for (let k = -r; k <= r; k++) { x += L0[j + k][0]; z += L0[j + k][1]; }
        return [x / (2 * r + 1), z / (2 * r + 1)];
      });
    }
    for (let it = 0; it < 3 && L.length > 2; it++) {
      const M = [L[0]];
      for (let j = 0; j + 1 < L.length; j++) {
        const a = L[j], b = L[j + 1];
        M.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      M.push(L[L.length - 1]); L = M;
    }
    const Q = L.map((p, j) => {
      const a = L[Math.max(0, j - 1)], b = L[Math.min(L.length - 1, j + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l * hb, (b[0] - a[0]) / l * hb];
    });
    for (let j = 0; j + 1 < L.length; j++) {
      const a = L[j], b = L[j + 1], qa = Q[j], qb = Q[j + 1];
      vfViereck(ziel, [a[0] - qa[0], y, a[1] - qa[1], u, -1], [b[0] - qb[0], y, b[1] - qb[1], u, -1],
        [b[0] + qb[0], y, b[1] + qb[1], u, -1], [a[0] + qa[0], y, a[1] + qa[1], u, -1], farbe);
    }
  }
  // Ein Holzstueck als Viereck: Ursprung o, Laengsrichtung e (Laenge L), Querrichtung q (Breite B).
  // Atlas-Stueck, Spiegelung und Farbton zufaellig: kein Muster wiederholt sich sichtbar.
  // v1.5.94 (G5): grossflaechige Farbunterschiede im Rasen (Wertrauschen in zwei Groessen, 380 und 110 Einheiten), je
  // Ecke eines Rasenstuecks, damit das Raster der Kacheln verschwindet. Liefert [hell, gelb] in etwa -1..1.
  function vfRasenFleck(x, z) {
    const lage = (S, o) => {
      const gx = x / S + o, gz = z / S - o, ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
      const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz), hsh = (a, b) => vfHash(a + 5000, b + 7000) * 2 - 1;
      const a0 = hsh(ix, iz) + (hsh(ix + 1, iz) - hsh(ix, iz)) * sx, a1 = hsh(ix, iz + 1) + (hsh(ix + 1, iz + 1) - hsh(ix, iz + 1)) * sx;
      return a0 + (a1 - a0) * sz;
    };
    return [lage(380, 0.37) * 0.7 + lage(110, 3.1) * 0.3, lage(520, 7.7)];
  }
  function vfBodenStueck(a, T, rnd, o, e, L, q, B, y) {
    const st = T.stuecke[Math.floor(rnd() * T.stuecke.length)];
    let [u0, v0, u1, v1] = st;
    if (rnd() < 0.5) [u0, u1] = [u1, u0];
    if (rnd() < 0.5) [v0, v1] = [v1, v0];
    // v1.5: Rasen draussen heller und fast ohne Farbunterschied je Stueck (sonst saehe man das Raster).
    const rasen = T.art && T.art.art === 'rasen';
    const hl = (0.92 + rnd() * (rasen ? 0.03 : 0.13)) * (rasen ? 1.0 : VF_BODEN_HELL), w = (rnd() - 0.5) * (rasen ? 0.01 : 0.05), c = [hl * (1 + w), hl, hl * (1 - w)];
    const P = (s, t) => [o[0] + e[0] * L * s + q[0] * B * t, y, o[1] + e[1] * L * s + q[1] * B * t];
    const p0 = P(0, 0), p1 = P(1, 0), p2 = P(1, 1), p3 = P(0, 1);
    if (rasen) {
      // G5: Farbe je Ecke aus dem Fleckenrauschen (heller/dunkler, gelblicher/blaeulicher).
      const ecken = [[p0, u0, v0], [p1, u0, v1], [p2, u1, v1], [p3, u1, v0]].map(([pp, uu, vv]) => {
        const [hh, gg] = vfRasenFleck(pp[0], pp[2]), m = 1 + 0.13 * hh;
        return [pp[0], y, pp[2], uu, vv, c[0] * m * (1 + 0.07 * gg), c[1] * m, c[2] * m * (1 - 0.10 * gg)];
      });
      for (const k of [0, 1, 2, 0, 2, 3]) a.push(...ecken[k]);
      return;
    }
    vfViereck(a, [p0[0], y, p0[2], u0, v0], [p1[0], y, p1[2], u0, v1], [p2[0], y, p2[2], u1, v1], [p3[0], y, p3[2], u1, v0], c);
  }
  // Der Boden: Dielen (Reihen laengs x, Stossfugen je Reihe versetzt, mindestens ein Viertel der
  // Dielenlaenge zur Nachbarreihe) oder Fischgraet (Staebe unter +-45 Grad, exakte Parkettierung:
  // Stab A [0,L]x[0,B], Stab B [L,L+B]x[B-L,B], verschoben um i(B,B) + j(L,-L)). Dielen bis
  // VF_BODEN_RAND um die Strecke, dahinter eine weite Flaeche im Mittelwert der Textur (keine Kante im
  // Nebel). Rein (ohne WebGL); liefert die Zahlen und die Masse fuer den Selbsttest.
  const VF_BODEN_RAND = 650, VF_BODEN_RAND_FG = 420, VF_BODEN_WEIT = 3000;
  const VF_BODEN_HELL = 0.84;   // Zimmerlicht: der Boden etwas dunkler als die Textur
  function vfBodenGeometrie(pts, T, art) {
    const a = [], y = -0.05, cm = TRACK_UNITS_PER_CM;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pts.forEach((p) => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); });
    // Fischgraet hat 18-mal so viele Stuecke je Flaeche: dort ein schmalerer Rand (Ecken je Bild).
    const R = art.art === 'fischgraet' ? VF_BODEN_RAND_FG : VF_BODEN_RAND;
    const x0 = minX - R, x1 = maxX + R, z0 = minY - R, z1 = maxY + R;
    const B = art.breiteCm * cm, L = art.laengeCm * cm, rnd = vfZufall(9001 + pts.length);
    const reihen = [];
    let stuecke = 0;
    if (art.art === 'flaeche') {
      // Nahtlose Kacheln im Raster, gleiche Lage und Farbe (sonst saehe man die Kanten).
      const c = [VF_BODEN_HELL, VF_BODEN_HELL, VF_BODEN_HELL];
      for (let z = z0; z < z1; z += B) {
        for (let x = x0; x < x1; x += L) {
          vfViereck(a, [x, y, z, 0, 0], [x + L, y, z, 1, 0], [x + L, y, z + B, 1, 1], [x, y, z + B, 0, 1], c); stuecke++;
        }
      }
    } else if (art.art === 'fischgraet') {
      const r = Math.SQRT1_2, d1 = [r, r], d2 = [-r, r];
      const W = (A, Bb) => [A * d1[0] + Bb * d2[0], A * d1[1] + Bb * d2[1]];
      // Rahmen-Koordinaten der Bodenecken: A = (x + z) r, B = (z - x) r
      const ecken = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [(x + z) * r, (z - x) * r]);
      const aMin = Math.min(...ecken.map((e) => e[0])) - L, aMax = Math.max(...ecken.map((e) => e[0])) + L;
      const bMin = Math.min(...ecken.map((e) => e[1])) - L, bMax = Math.max(...ecken.map((e) => e[1])) + L;
      const iMin = Math.floor((aMin + bMin) / (2 * B)), iMax = Math.ceil((aMax + bMax) / (2 * B));
      const jMin = Math.floor((aMin - bMax) / (2 * L)), jMax = Math.ceil((aMax - bMin) / (2 * L));
      const drin = (o, e, q) => { const cx = o[0] + (e[0] * L + q[0] * B) / 2, cz = o[1] + (e[1] * L + q[1] * B) / 2; return cx > x0 - L / 2 && cx < x1 + L / 2 && cz > z0 - L / 2 && cz < z1 + L / 2; };
      for (let j = jMin; j <= jMax; j++) {
        for (let i = iMin; i <= iMax; i++) {
          const oa = i * B + j * L, ob = i * B - j * L;
          const oA = W(oa, ob), oB = W(oa + L, ob + B - L);
          if (drin(oA, d1, d2)) { vfBodenStueck(a, T, rnd, oA, d1, L, d2, B, y); stuecke++; }
          if (drin(oB, d2, d1)) { vfBodenStueck(a, T, rnd, oB, d2, L, d1, B, y); stuecke++; }
        }
      }
    } else {
      let vorher = null;
      for (let z = z0; z < z1; z += B) {
        let ver = rnd() * L;
        for (let k = 0; k < 12 && vorher !== null; k++) {
          const dd = Math.abs(ver - vorher) % L;
          if (Math.min(dd, L - dd) >= L * 0.25) break;
          ver = rnd() * L;
        }
        reihen.push(ver);
        vorher = ver;
        for (let x = x0 - ver; x < x1; x += L) { vfBodenStueck(a, T, rnd, [x, z], [1, 0], L, [0, 1], B, y); stuecke++; }
      }
    }
    // Weite Flaeche ausserhalb der Dielen: vier Streifen bis VF_BODEN_WEIT, Farbe = Mittelwert ueber
    // das Texel (0,0) (konstante Koordinate = immer genau dieses Texel, Alpha dort = mittlerer Glanz).
    const F = VF_BODEN_WEIT, uv = [0.5 / T.w, 0.5 / T.h], c = T.ferne.map((x) => x * VF_BODEN_HELL);
    const streifen = (xa, za, xb, zb) => vfViereck(a, [xa, y, za, uv[0], uv[1]], [xb, y, za, uv[0], uv[1]], [xb, y, zb, uv[0], uv[1]], [xa, y, zb, uv[0], uv[1]], c);
    const xa = x0 - L, xb = x1 + L, za = z0 - L, zb = z1 + L;
    streifen(xa - F, za - F, xb + F, za); streifen(xa - F, zb, xb + F, zb + F);
    streifen(xa - F, za, xa, zb); streifen(xb, za, xb + F, zb);
    return { daten: a, stuecke, reihen, breite: B, laenge: L };
  }
  // ---- BAEUME IN DER FERNE (v1.5, nur auf Rasen) -----------------------------------------------------------
  // Ein Band um die Strecke (VF_BAUM_BAND Einheiten ab dem Streckenrand), Nadel- und Laubbaeume in Modellgroesse (1:50,
  // 12 bis 34 Einheiten hoch), Licht fest eingerechnet (Sonne wie im Shader), Farbe je Baum leicht gestreut. Ein
  // Zeichenaufruf mit dem einfachen Farbprogramm (VF.prog); der Nebel laesst die fernen im Horizont verschwimmen.
  const VF_BAUM_N = 420, VF_BAUM_BAND = [140, 820];
  // v1.7.34: Waende eines Zimmers um die Strecke (Holzboeden: hell, Sockelleiste, Fenster, Tuer) oder Betonleitplanken mit
  // rot-weissem Band (Steinboden). Kante = Ende des Bodens minus 15 Einheiten; Hoehe 2,5 m echt (Zimmer) bzw. 0,9 m (Planken).
  // 6 Zahlen je Ecke wie die Baeume (Ort, Farbe mit eingerechnetem Sonnenlicht).
  // v1.7.81 BESTELLT: "mache die Grafik realistischer, ohne dass der Performance-Modus auf Handys (z. B. Samsung A16) leidet".
  // Das Zimmer bekommt Licht statt flacher Farben, alles fest in die Eckfarben gerechnet (gleich viele Zeichenaufrufe):
  // Waende unten an der Sockelleiste und in den Ecken dunkler (Umgebungsverdeckung), unter der Decke etwas dunkler, das
  // Fensterglas hell wie der Himmel draussen (oben blauer, unten heller). Die Lichtflecken am Boden: vfAuflageDaten.
  function vfRaumKasten(pts, art) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pts.forEach((p) => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); });
    const R = (art.art === 'rasen' ? VF_MODELL_RAND : art.art === 'fischgraet' ? VF_BODEN_RAND_FG : VF_BODEN_RAND) - 15;
    const x0 = minX - R, x1 = maxX + R, z0 = minY - R, z1 = maxY + R, cm = TRACK_UNITS_PER_CM;
    const zimmer = art.art !== 'flaeche';
    const seiten = [[[x0, z0], [x1, z0], [0, 1]], [[x1, z0], [x1, z1], [-1, 0]], [[x1, z1], [x0, z1], [0, -1]], [[x0, z1], [x0, z0], [1, 0]]];
    return { x0, x1, z0, z1, cm, zimmer, fenster: zimmer && art.art !== 'rasen', poster: art.art === 'rasen', H: (zimmer ? 250 : 90) * cm, seiten };
  }
  // Fenster je Wand (Anteil der Wandlaenge) und Masse in echten cm; die Sprosse teilt zwei Scheiben.
  // v1.7.81: die Modellanlage (Rasen) steht in einem kleineren Zimmer; die Waende tragen Waldposter (vfPosterGeometrie).
  const VF_MODELL_RAND = 300;
  const VF_FENSTER_T = [0.3, 0.7], VF_FENSTER = { b: 120, unten: 95, oben: 215, rahmen: 5, sprosse: 2 };
  // Wandlicht je Hoehe (echte cm) und je Abstand zur Ecke: Stuetzstellen fuer die Eckfarben.
  const VF_WAND_HOEHE = [[0, 0.74], [12, 0.86], [40, 0.96], [150, 1.0], [250, 0.92]];
  function vfWandHell(yCm) {
    const H = VF_WAND_HOEHE;
    if (yCm <= H[0][0]) return H[0][1];
    for (let i = 1; i < H.length; i++) if (yCm <= H[i][0]) { const f = (yCm - H[i - 1][0]) / (H[i][0] - H[i - 1][0]); return H[i - 1][1] + (H[i][1] - H[i - 1][1]) * f; }
    return H[H.length - 1][1];
  }
  function vfWandEcke(dCm) { return 1 - 0.2 * Math.exp(-Math.max(0, dCm) / 45); }
  function vfWaendeBauen(pts, art) {
    const K = vfRaumKasten(pts, art), cm = K.cm, zimmer = K.zimmer, H = K.H;
    const a = [];
    const S = [0.35, 0.9, 0.25], sl = Math.hypot(S[0], S[2]);
    const quad = (p0, p1, y0, y1, farbe, n, ein, ton) => {
      // p0, p1: [x, z] am Boden; n: Normale nach innen [nx, nz]; ein: Abstand nach innen (Fenster, Leisten).
      // ton(x, y, z): Faktor je Ecke (Wandlicht) oder eine Farbe [r, g, b] je Ecke (Glas); ohne: eine Farbe.
      const k = 0.72 + 0.28 * Math.max(0, (n[0] * S[0] + n[1] * S[2]) / sl);
      const e = ein || 0, ax = p0[0] + n[0] * e, az = p0[1] + n[1] * e, bx = p1[0] + n[0] * e, bz = p1[1] + n[1] * e;
      [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y0, az], [bx, y1, bz], [ax, y1, az]].forEach((q) => {
        const t = ton ? ton(q[0], q[1], q[2]) : 1;
        if (Array.isArray(t)) a.push(q[0], q[1], q[2], t[0], t[1], t[2]);
        else a.push(q[0], q[1], q[2], farbe[0] * k * t, farbe[1] * k * t, farbe[2] * k * t);
      });
    };
    K.seiten.forEach(([p0, p1, n], si) => {
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), ux = (p1[0] - p0[0]) / len, uz = (p1[1] - p0[1]) / len;
      const an = (t) => [p0[0] + ux * t, p0[1] + uz * t];
      // Abstand eines Wandpunkts zur naechsten Ecke dieser Wand (echte cm).
      const eckAbst = (x, z) => Math.min((x - p0[0]) * ux + (z - p0[1]) * uz, len - ((x - p0[0]) * ux + (z - p0[1]) * uz)) / cm;
      const licht = (x, y, z) => vfWandHell(y / cm) * vfWandEcke(eckAbst(x, z));
      if (zimmer) {
        // Wand in Streifen: senkrecht an den Stuetzstellen der Hoehe, waagerecht fein an den Ecken, sonst grob.
        const ts = [0, 15 * cm, 45 * cm, 110 * cm];
        for (let t = 220 * cm; t < len - 220 * cm; t += 220 * cm) ts.push(t);
        ts.push(len - 110 * cm, len - 45 * cm, len - 15 * cm, len);
        const tt = ts.filter((t, i) => t >= 0 && t <= len && (i === 0 || t > ts[i - 1] + 0.01)).sort((x, y) => x - y);
        for (let i = 0; i + 1 < tt.length; i++) {
          for (let j = 0; j + 1 < VF_WAND_HOEHE.length; j++) {
            quad(an(tt[i]), an(tt[i + 1]), VF_WAND_HOEHE[j][0] * cm, VF_WAND_HOEHE[j + 1][0] * cm, [0.86, 0.84, 0.80], n, 0, licht);   // Wand
          }
        }
        const leiste = (x, y, z) => vfWandEcke(eckAbst(x, z));
        // v1.7.93 GEMELDET: "There is this grey bar below the photo wall" - die helle Sockelleiste vor den Waldpostern. Auf Rasen
        // (Modellanlage) keine Sockelleiste; die Poster reichen bis zum Boden (VF_POSTER.unten = 0).
        if (!K.poster) quad(p0, p1, 0, 9 * cm, [0.96, 0.95, 0.93], n, 1.2, (x, y, z) => leiste(x, y, z) * (y < cm ? 0.82 : 1));   // Sockelleiste
        quad(p0, p1, H - 4 * cm, H, [0.93, 0.92, 0.89], n, 0.8, leiste);                                       // Deckenleiste
        // Fenster (zwei je Wand) und eine Tuer auf der ersten Wand. Glas: Himmel draussen, oben blauer, unten heller.
        const F = VF_FENSTER, glas = (x, y) => { const f = Math.max(0, Math.min(1, (y / cm - F.unten) / (F.oben - F.unten))); return [0.90 - 0.16 * f, 0.94 - 0.10 * f, 0.97 - 0.02 * f]; };
        for (const t of (K.fenster ? VF_FENSTER_T : [])) {
          const m = len * t, b = F.b * cm;
          quad(an(m - b / 2), an(m + b / 2), (F.unten - 5) * cm, (F.oben + 5) * cm, [0.93, 0.93, 0.92], n, 0.6);            // Rahmen
          quad(an(m - b / 2 + F.rahmen * cm), an(m + b / 2 - F.rahmen * cm), F.unten * cm, F.oben * cm, null, n, 0.9, glas);  // Glas (Himmel)
          quad(an(m - F.sprosse * cm), an(m + F.sprosse * cm), F.unten * cm, F.oben * cm, [0.93, 0.93, 0.92], n, 1.0);       // Sprosse
        }
        if (si === 0 && K.fenster) {
          const m = len * 0.5, b = 90 * cm;
          quad(an(m - b / 2), an(m + b / 2), 0, 205 * cm, [0.70, 0.55, 0.40], n, 0.7, (x, y) => (y < cm ? 0.8 : 1));         // Tuer (Holz)
        }
      } else {
        // Betonleitplanken mit Fugen alle 3 m und einem rot-weissen Band oben; unten am Boden etwas dunkler.
        quad(p0, p1, 0, H, [0.62, 0.62, 0.60], n, 0, (x, y) => (y < cm ? 0.8 : 1));
        const seg = 300 * cm;
        for (let t = 0; t < len; t += seg) {
          quad(an(t), an(Math.min(len, t + 2 * cm)), 0, H, [0.40, 0.40, 0.39], n, 0.5);
          const rot = Math.floor(t / seg) % 2 === 0;
          quad(an(t), an(Math.min(len, t + seg)), H - 18 * cm, H - 6 * cm, rot ? [0.80, 0.14, 0.12] : [0.95, 0.95, 0.93], n, 0.6);
        }
      }
    });
    return a;
  }
  // ---- v1.7.81: AUFLAGE AM BODEN (Licht der Fenster) ----
  // Ein Puffer, EIN Zeichenaufruf direkt nach dem Boden, in allen Grafikmodi (auch Performance auf dem Handy):
  //   - KEIN Schatten neben der Bahn. GEMELDET: "With the shadow next to the track you make it look like the track is
  //     floating. It is just 2mm thick and sticks to the floor well" (der Saum war nur kurz in Arbeit);
  //   - im Zimmer ein dunkler Saum am Fuss der Waende, ein schwacher Himmelsschein vor jedem Fenster und auf der
  //     Sonnenseite die Sonnenflecken der Scheiben (Fensterkreuz eingerechnet), schraeg nach dem Sonnenstand im Shader.
  // Ecke: x y z, r g b a (vormultipliert: Schatten = Schwarz mit Alpha, Licht = Farbe mit Alpha 0), w (Art: 0 Schatten,
  // 1 Sonne, 2 Himmel; der Vertexshader skaliert Sonne und Himmel je Tageszeit). Gemischt mit ONE, ONE_MINUS_SRC_ALPHA.
  // ---- v1.7.81: WALDPOSTER (Rasen = Modellanlage) ----
  // Wie der Hintergrund einer Modellbahn: an jeder Wand Poster mit Waldfotos (240 x 140 cm, 1,5 cm Fuge dazwischen), unten
  // eine Wiese, die an den Rasen anschliesst. Die "Fotos" malt vfPosterTexturDaten einmal je Sitzung (vier Motive in einem
  // Atlas, Performance in halber Aufloesung). Gezeichnet mit dem Flaechenprogramm (Textur mal Eckfarbe), ein Aufruf.
  const VF_POSTER = { breiteCm: 240, unten: 0, oben: 148, luecke: 1.5, ein: 0.5 };   // v1.7.93: unten 4 -> 0 (bis zum Boden)
  function vfPosterGeometrie(pts, art, foto) {
    const K = vfRaumKasten(pts, art), a = [];
    if (!K.poster) return a;
    const cm = K.cm, P = VF_POSTER, rnd = vfZufall(3131 + pts.length), rand = 2 / 1024;
    const S = [0.35, 0.25], sl = Math.hypot(S[0], S[1]);
    let nr = 0;
    K.seiten.forEach(([p0, p1, n]) => {
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), ux = (p1[0] - p0[0]) / len, uz = (p1[1] - p0[1]) / len;
      const anz = Math.max(1, Math.round(len / (P.breiteCm * cm))), b = len / anz;
      nr += anz;
      const k = 0.80 + 0.2 * Math.max(0, (n[0] * S[0] + n[1] * S[1]) / sl);
      for (let i = 0; i < anz; i++) {
        const t0 = i * b + P.luecke * cm / 2, t1 = (i + 1) * b - P.luecke * cm / 2;
        const motiv = Math.floor(rnd() * 4), spiegel = rnd() < 0.5;
        let ua = (motiv % 2) * 0.5 + rand, ub = (motiv % 2) * 0.5 + 0.5 - rand;
        if (spiegel) { const x = ua; ua = ub; ub = x; }
        let vo = Math.floor(motiv / 2) * 0.5 + rand, vu = vo + 0.5 - 2 * rand;
        // v1.7.86: Foto = ganzes Bild je Poster, Spiegelung im Wechsel.
        if (foto) { const s = (i + nr) % 2; ua = s ? 1 - rand : rand; ub = s ? rand : 1 - rand; vo = rand; vu = 1 - rand; }
        const A = [p0[0] + ux * t0 + n[0] * P.ein, p0[1] + uz * t0 + n[1] * P.ein], B = [p0[0] + ux * t1 + n[0] * P.ein, p0[1] + uz * t1 + n[1] * P.ein];
        const ya = P.unten * cm, yb = P.oben * cm, ea = vfWandEcke(t0 / cm) * k, eb = vfWandEcke((len - t1) / cm) * k, e = Math.min(ea, eb);
        vfViereck(a, [A[0], ya, A[1], ua, vu], [B[0], ya, B[1], ub, vu], [B[0], yb, B[1], ub, vo], [A[0], yb, A[1], ua, vo], [e, e, e]);
      }
    });
    return a;
  }
  // Vier Waldfotos (2 x 2 im Atlas): Himmel mit Wolken, dunstiger Waldrand, drei Lagen Baumkronen aus vielen Laubballen
  // (oben links Licht, unten rechts Schatten), Staemme, Wiese unten; weichgezeichnet und mit Korn wie ein Fotodruck.
  function vfPosterTexturDaten(gross) {
    const W = gross ? 2048 : 1024, H = W / 2, key = 'poster' + W;
    if (vfTexDaten[key]) return vfTexDaten[key];
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const rgb = (c, k) => 'rgb(' + c.map((x) => Math.max(0, Math.min(255, Math.round(x * (k || 1))))).join(',') + ')';
    const mische = (c, d, t) => c.map((x, i) => x + (d[i] - x) * t);
    for (let m = 0; m < 4; m++) {
      const w = W / 2, h = H / 2, ox = (m % 2) * w, oy = Math.floor(m / 2) * h, rnd = vfZufall(8101 + m * 97);
      g.save(); g.beginPath(); g.rect(ox, oy, w, h); g.clip(); g.translate(ox, oy);
      const hg = g.createLinearGradient(0, 0, 0, h * 0.6);
      hg.addColorStop(0, 'rgb(118,166,220)'); hg.addColorStop(1, 'rgb(208,222,234)');
      g.fillStyle = hg; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 10; k++) {
        const cx = rnd() * w, cy = rnd() * h * 0.3, rx = w * (0.08 + rnd() * 0.15), ry = rx * (0.25 + rnd() * 0.2);
        const r = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        r.addColorStop(0, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
        g.save(); g.translate(cx, cy); g.scale(rx, ry); g.fillStyle = r; g.fillRect(-1, -1, 2, 2); g.restore();
      }
      const hor = h * (0.36 + rnd() * 0.12), dunst = [150, 170, 172];
      // Ferner Waldrand im Dunst.
      g.fillStyle = rgb(mische([70, 96, 72], dunst, 0.55));
      for (let x = -10; x < w + 10; x += 5) { g.beginPath(); g.arc(x, hor - rnd() * h * 0.05, h * (0.025 + rnd() * 0.035), 0, Math.PI * 2); g.fill(); }
      g.fillRect(0, hor, w, h - hor);
      // Drei Lagen Kronen, vorn groesser, dunkler und satter.
      const lagen = [{ y: hor + h * 0.07, r: 0.06, d: 0.35 }, { y: hor + h * 0.16, r: 0.085, d: 0.15 }, { y: hor + h * 0.27, r: 0.11, d: 0 }];
      for (const L of lagen) {
        const rr0 = h * L.r;
        for (let x = -rr0; x < w + rr0; x += rr0 * (0.55 + rnd() * 0.35)) {
          const basis = mische([[44, 74, 40], [58, 92, 46], [72, 104, 50], [38, 62, 38], [86, 112, 52]][Math.floor(rnd() * 5)], dunst, L.d);
          const rr = rr0 * (0.75 + rnd() * 0.5), cy = L.y - rnd() * rr * 0.9;
          // Stamm unter der Krone.
          g.fillStyle = rgb(mische([58, 50, 42], dunst, L.d)); g.fillRect(x - rr * 0.05, cy, rr * 0.1, h);
          g.fillStyle = rgb(basis, 0.82); g.beginPath(); g.arc(x, cy, rr, 0, Math.PI * 2); g.fill();
          for (let k = 0; k < 22; k++) {
            const w2 = rnd() * Math.PI * 2, e = Math.sqrt(rnd()) * rr * 0.85, bx = x + Math.cos(w2) * e, by = cy + Math.sin(w2) * e * 0.9;
            const licht = 0.75 + 0.55 * Math.max(0, (-(bx - x) * 0.6 - (by - cy)) / rr) + (rnd() - 0.5) * 0.15;
            g.fillStyle = rgb(basis, licht); g.beginPath(); g.arc(bx, by, rr * (0.12 + rnd() * 0.16), 0, Math.PI * 2); g.fill();
          }
        }
        g.fillStyle = rgb(mische([34, 50, 30], dunst, L.d)); g.fillRect(0, L.y + rr0 * 0.6, w, h);
      }
      // Wiese unten (schliesst an den Rasen an), mit Halmstrichen.
      const wy = h * (0.80 + rnd() * 0.05), wg = g.createLinearGradient(0, wy, 0, h);
      wg.addColorStop(0, 'rgb(92,124,56)'); wg.addColorStop(1, 'rgb(76,108,44)');
      g.fillStyle = wg; g.fillRect(0, wy, w, h - wy);
      for (let k = 0; k < w * 2; k++) {
        const x = rnd() * w, y = wy + rnd() * (h - wy), l = 2 + rnd() * 5;
        g.strokeStyle = rnd() < 0.5 ? 'rgba(130,160,70,0.5)' : 'rgba(50,80,34,0.5)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 2, y - l); g.stroke();
      }
      g.restore();
    }
    // Weichzeichnen (Fotodruck) ueber eine zweite Leinwand, wo der Browser Filter kann.
    try {
      const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
      const g2 = c2.getContext('2d');
      if ('filter' in g2) { g2.filter = 'blur(' + (gross ? 1.2 : 0.7) + 'px)'; g2.drawImage(cv, 0, 0); g.clearRect(0, 0, W, H); g.drawImage(c2, 0, 0); }
    } catch (e) { /* ohne Weichzeichnen */ }
    const src = g.getImageData(0, 0, W, H).data, d = new Uint8Array(W * H * 4), rk = vfZufall(4711);
    for (let i = 0; i < d.length; i += 4) {
      const k = (rk() - 0.5) * 8;
      d[i] = Math.max(0, Math.min(255, src[i] + k)); d[i + 1] = Math.max(0, Math.min(255, src[i + 1] + k)); d[i + 2] = Math.max(0, Math.min(255, src[i + 2] + k)); d[i + 3] = 0;
    }
    return (vfTexDaten[key] = { d, w: W, h: H });
  }
  function vfPosterBauen(gl, pts, art, gross) {
    if (!art || art.art !== 'rasen') return null;
    try {
      const wahl = vfPosterWahl(), foto = !!wahl.bild;
      const daten = vfPosterGeometrie(pts, art, foto);
      if (!daten.length) return null;
      if (!foto) return { puffer: vfPufferF(gl, daten), tx: vfTexturHoch(gl, vfPosterTexturDaten(gross), false, gross ? 4 : 2, true) };
      // v1.7.86: Foto im Hintergrund laden; gezeichnet wird erst mit Textur.
      const P = { puffer: vfPufferF(gl, daten), tx: null, foto: wahl.id };
      vfPosterFotoDaten(wahl, gross).then((d) => { if (VF.gl === gl) P.tx = vfTexturHoch(gl, d, false, gross ? 4 : 2, true); })
        .catch((e) => log('Virtuell: Posterfoto: ' + e.message, 'warn'));
      return P;
    } catch (e) { log('Virtuell: Poster: ' + e.message, 'warn'); return null; }
  }
  // ---- v1.7.86: FOTO-POSTER ----
  // BESTELLT: "Try this background: (Wikimedia: Birches at the edge of the Great Meadow ..., Acadia) but make it optional (not in
  // the garage settings but somewhere else)". Optionen > Darstellung > Bahn und Umgebung > "Waldposter": Gemalt (ab Werk) oder
  // das Foto (img/poster, CC0, Quelle in img/poster/CREDITS.md). Das Foto liegt als 2048 x 1024 vor (Zweierpotenz fuer
  // Mipmaps, die Poster ziehen es auf 240 : 140 zurueck); Performance nimmt es halb so gross. Es laedt im Hintergrund, bis dahin
  // bleiben die Waende leer. Die Poster wechseln die Spiegelung, damit die Nachbarn nicht gleich aussehen.
  const VF_POSTER_STORE = 'omegasim-vf-poster';
  const VF_POSTER_ARTEN = [{ id: 'gemalt', name: 'Gemalt' }, { id: 'birken', name: 'Foto: Birken (Maine)', bild: 'img/poster/birken-acadia.jpg' }];
  function vfPosterWahl() {
    try { const v = localStorage.getItem(VF_POSTER_STORE); return VF_POSTER_ARTEN.find((x) => x.id === v) || VF_POSTER_ARTEN[0]; }
    catch (e) { return VF_POSTER_ARTEN[0]; }
  }
  const vfPosterFotoCache = {};
  function vfPosterFotoDaten(art, gross) {
    const key = art.id + (gross ? 2048 : 1024);
    if (!vfPosterFotoCache[key]) {
      vfPosterFotoCache[key] = new Promise((ok, fehl) => {
        const img = new Image();
        img.onload = () => {
          try {
            const W = gross ? 2048 : 1024, H = W / 2, cv = document.createElement('canvas');
            cv.width = W; cv.height = H;
            const g = cv.getContext('2d', { willReadFrequently: true });
            g.drawImage(img, 0, 0, W, H);
            const src = g.getImageData(0, 0, W, H).data, d = new Uint8Array(W * H * 4);
            for (let i = 0; i < d.length; i += 4) { d[i] = src[i]; d[i + 1] = src[i + 1]; d[i + 2] = src[i + 2]; d[i + 3] = 0; }   // Alpha = Glanz 0
            ok({ d, w: W, h: H });
          } catch (e) { fehl(e); }
        };
        img.onerror = () => fehl(new Error('Posterfoto fehlt'));
        img.src = art.bild;
      });
      vfPosterFotoCache[key].catch(() => { delete vfPosterFotoCache[key]; });
    }
    return vfPosterFotoCache[key];
  }
  // Waehrend der Fahrt umschalten: die Poster neu bauen (nur Rasen, nicht im einfachen Programm).
  function vfPosterNeu() {
    const F = VF.aktiv && VF.gl && VF.flaeche;
    if (!F || F.prog.einfach || !F.posterPts || vfHimmelStatt()) return;
    const alt = F.poster;   // v1.7.116: alten Puffer und Textur freigeben
    try { if (alt && alt.puffer && alt.puffer.b) VF.gl.deleteBuffer(alt.puffer.b); if (alt && alt.tx) VF.gl.deleteTexture(alt.tx); } catch (e) {}
    F.poster = vfPosterBauen(VF.gl, F.posterPts, F.art, F.qual);
  }
  const VF_AUFLAGE_Y = -0.04;
  function vfAuflageDaten(pts, art) {
    const a = [];
    if (!art) return a;
    const K = vfRaumKasten(pts, art), cm = K.cm, y = VF_AUFLAGE_Y;
    const S = [0.35, 0.9, 0.25];
    const e = (x, z, r, g, b, al, w) => a.push(x, y, z, r, g, b, al, w);
    // Viereck aus vier Ecken [x, z, Staerke] mit einer Grundfarbe/Alpha (Staerke 0..1 je Ecke).
    const viereck = (q, rgb, al, w) => { for (const k of [0, 1, 2, 0, 2, 3]) { const p = q[k]; e(p[0], p[1], rgb[0] * p[2], rgb[1] * p[2], rgb[2] * p[2], al * p[2], w); } };
    K.seiten.forEach(([p0, p1, n]) => {
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), ux = (p1[0] - p0[0]) / len, uz = (p1[1] - p0[1]) / len;
      const P = (t, d) => [p0[0] + ux * t + n[0] * d, p0[1] + uz * t + n[1] * d];
      // Dunkler Saum am Fuss der Wand (30 cm).
      const s0 = P(0, 0), s1 = P(len, 0), s2 = P(len, 30 * cm), s3 = P(0, 30 * cm);
      viereck([[s0[0], s0[1], 1], [s1[0], s1[1], 1], [s2[0], s2[1], 0], [s3[0], s3[1], 0]], [0, 0, 0], 0.26, 0);
      if (!K.fenster) return;
      const F = VF_FENSTER, sonnenSeite = n[0] * S[0] + n[1] * S[2] < 0;
      for (const tf of VF_FENSTER_T) {
        const m = len * tf, b = F.b * cm;
        // Himmelsschein: Trapez vor dem Fenster, an der Wand hell, 140 cm weiter innen aus.
        const h0 = P(m - b, 0), h1 = P(m - b / 2, 0), h2 = P(m + b / 2, 0), h3 = P(m + b, 0), i0 = P(m - b * 1.3, 140 * cm), i1 = P(m + b * 1.3, 140 * cm);
        const himmel = [0.085, 0.09, 0.095];
        viereck([[h0[0], h0[1], 0], [h1[0], h1[1], 1], [i0[0], i0[1], 0], [i0[0], i0[1], 0]], himmel, 0, 2);
        viereck([[h1[0], h1[1], 1], [h2[0], h2[1], 1], [i1[0], i1[1], 0], [i0[0], i0[1], 0]], himmel, 0, 2);
        viereck([[h2[0], h2[1], 1], [h3[0], h3[1], 0], [i1[0], i1[1], 0], [i1[0], i1[1], 0]], himmel, 0, 2);
        if (!sonnenSeite) continue;
        // Sonnenflecken: jede Scheibe auf den Boden geworfen (Lichtstrahl -S), Rand weich (3x3 Felder, aussen 0).
        for (const [ta, tb] of [[m - b / 2 + F.rahmen * cm, m - F.sprosse * cm], [m + F.sprosse * cm, m + b / 2 - F.rahmen * cm]]) {
          const boden = (t, yCm) => { const w = P(t, 0), hh = yCm * cm / S[1]; return [w[0] - S[0] * hh, w[1] - S[2] * hh]; };
          const st = [0, 0.12, 0.88, 1], gx = st.map((f) => ta + (tb - ta) * f), gy = st.map((f) => F.unten + (F.oben - F.unten) * f);
          const kern = (i, j) => (i === 0 || i === 3 || j === 0 || j === 3 ? 0 : 1);
          for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
            const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([u, v]) => boden(gx[u], gy[v]).concat(kern(u, v)));
            viereck(q, [0.30, 0.27, 0.20], 0, 1);
          }
        }
      }
    });
    return a;
  }
  // Staerke von Sonnenflecken und Himmelsschein je Tageszeit und Himmel (einmal je Bild, zwei Zahlen).
  function vfAuflageStaerke(z) {
    z = z || vfTz();
    const tab = { mittag: [1, 1], morgen: [0.75, 0.85], abend: [0.6, 0.7], nacht: [0, 0.12] };
    const s = tab[z.id] || tab.mittag, bedeckt = !!z.bedeckt || (typeof vfHimmelArt === 'function' && vfHimmelArt() === 'bewoelkt');
    const regen = typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0;
    return [s[0] * (bedeckt ? 0.08 : 1) * (1 - 0.8 * regen), s[1] * (bedeckt ? 1.1 : 1)];
  }
  function vfProgrammAuflage(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
      'attribute vec3 p; attribute vec4 c; attribute float w; uniform mat4 m; uniform vec2 st; uniform vec3 sonne; varying vec4 vc; varying float vd;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vd = gl_Position.w; float k = w < 0.5 ? 1.0 : (w < 1.5 ? st.x : st.y);'
      + ' vc = vec4(c.rgb * k * sonne, c.a); }'));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
      'precision mediump float; varying vec4 vc; varying float vd;'
      + 'void main(){ float f = ' + vfNebelF() + '; gl_FragColor = vc * (1.0 - f); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = { m: gl.getUniformLocation(p, 'm'), st: gl.getUniformLocation(p, 'st'), sonne: gl.getUniformLocation(p, 'sonne') };
    return { p, u, ap: gl.getAttribLocation(p, 'p'), ac: gl.getAttribLocation(p, 'c'), aw: gl.getAttribLocation(p, 'w') };
  }
  function vfAuflageBauen(gl, pts, art) {
    try {
      const d = vfAuflageDaten(pts, art);
      if (!d.length) return null;
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
      return { b, n: d.length / 8, prog: vfProgrammAuflage(gl) };
    } catch (e) { log('Virtuell: Auflage: ' + e.message, 'warn'); return null; }
  }
  function vfAuflageMalen(gl, pv, F) {
    const A = F.auflage, P = A.prog;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(P.u.m, false, F.pv);
    const z = vfTz(), st = vfAuflageStaerke(z);
    gl.uniform2f(P.u.st, st[0], st[1]);
    gl.uniform3f(P.u.sonne, z.sonne[0], z.sonne[1], z.sonne[2]);
    gl.bindBuffer(gl.ARRAY_BUFFER, A.b);
    gl.enableVertexAttribArray(P.ap); gl.enableVertexAttribArray(P.ac); gl.enableVertexAttribArray(P.aw);
    gl.vertexAttribPointer(P.ap, 3, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(P.ac, 4, gl.FLOAT, false, 32, 12);
    gl.vertexAttribPointer(P.aw, 1, gl.FLOAT, false, 32, 28);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, A.n);
    if (cull) gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(P.ap); gl.disableVertexAttribArray(P.ac); gl.disableVertexAttribArray(P.aw);
    gl.useProgram(F.prog.p);
  }
  // v1.7.81 BESTELLT: "For the grass version, please abandon the low-poly optics and go for model build visuals. The trees should
  // look like miniatures, the grass as well or printed on. There can be posters at the walls which are photographs of forests."
  // Modellbaeume wie auf einer Anlage (Fotos des Nutzers): in Gruppen dicht an der Strecke statt weit draussen; Laubbaeume
  // aus mehreren klumpigen Schaumstoff-Ballen (jede Ecke eigene Helligkeit = Flock-Koernung, unten dunkler), Nadelbaeume aus
  // gezackten Kegeln, duenne graubraune Staemme. Sie wehen nicht (Gewicht 0): ein Modellbaum steht still. Ein Zeichenaufruf
  // wie bisher; je Laubbaum ~180 Dreiecke, VF_MODELLBAUM.n Baeume (vorher 420 einfache).
  const VF_MODELLBAUM = { n: 230, weit: 120, gruppe: [2, 6] };
  const VF_LAUB = [[0.16, 0.29, 0.12], [0.22, 0.36, 0.13], [0.36, 0.48, 0.15], [0.28, 0.34, 0.13], [0.20, 0.33, 0.16]];
  function vfBaeumeBauen(pts, opt) {
    const nurOrte = !!(opt && opt.nurOrte);   // v1.7.88: nur die Orte (Low-Poly-Baeume)
    const n = pts.length, rnd = vfZufall(4242 + n), a = [], orte = [], gewicht = [];
    const K = vfRaumKasten(pts, { art: 'rasen' });
    // Performance (Handys wie Galaxy A16): weniger Klumpen je Krone und weniger Ecken, etwa 30k statt 60k Dreiecke.
    const leicht = (() => { try { return !vfGrafikQual(); } catch (e) { return false; } })();
    // v1.7.95: stehen Mauern an der Strecke, bleiben die Baeume hinter Mauer und Zaun (nur gebaute Strecken haben sie).
    const rand = vfHalbW() + TRACK_KERB_W + ((typeof vfAutoMauernRand === 'function' && !(typeof VF !== 'undefined' && VF.tiles && VF.tiles[0] && VF.tiles[0].frei)) ? vfAutoMauernRand() : 0);
    const bucht = (typeof VF !== 'undefined' && VF.boxBucht && VF.boxBucht.b && VF.boxBucht.b.length === n) ? VF.boxBucht.b : null;
    const S = [0.35, 0.9, 0.25], sl = Math.hypot(S[0], S[1], S[2]);
    const sonne = [S[0] / sl, S[1] / sl, S[2] / sl];
    // Abstand zur Bahn (Mittellinie minus Rand, auf der Boxenseite samt Bucht).
    const frei = (x, z, r) => {
      for (let i = 0; i < n; i++) {
        const dx = x - pts[i].x, dz = z - pts[i].y, m = rand + r + 1.5 + (bucht ? bucht[i] : 0);
        if (dx * dx + dz * dz < m * m) return false;
      }
      return true;
    };
    let y0Akt = 0, hAkt = 1;
    // Normale je Ecke fuer weiche Schattierung (Schaumstoff statt Facetten): G = { b: Ballenmitte, k: Kronenmitte } oder
    // { achse: [x, z], neig } fuer Kegel. Ohne G die Flaechennormale (Stamm, Kegelboden).
    let G = null;
    const eckNormale = (q) => {
      let v;
      if (G.achse) v = [q[0] - G.achse[0], 0, q[2] - G.achse[1]], v[1] = Math.hypot(v[0], v[2]) * G.neig + 0.001;
      else {
        const a = [q[0] - G.b[0], q[1] - G.b[1], q[2] - G.b[2]], b = [q[0] - G.k[0], q[1] - G.k[1], q[2] - G.k[2]];
        const la = Math.hypot(a[0], a[1], a[2]) || 1, lb = Math.hypot(b[0], b[1], b[2]) || 1;
        v = [a[0] / la + b[0] / lb, a[1] / la + b[1] / lb, a[2] / la + b[2] / lb];
      }
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const dreieck = (p0, p1, p2, farbe, mitte) => {
      const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], v = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
      let nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(nn[0], nn[1], nn[2]) || 1; nn = nn.map((x) => x / l);
      const c = [(p0[0] + p1[0] + p2[0]) / 3 - mitte[0], (p0[1] + p1[1] + p2[1]) / 3 - mitte[1], (p0[2] + p1[2] + p2[2]) / 3 - mitte[2]];
      if (nn[0] * c[0] + nn[1] * c[1] + nn[2] * c[2] < 0) nn = nn.map((x) => -x);
      const lichtF = 0.48 + 0.6 * Math.max(0, nn[0] * sonne[0] + nn[1] * sonne[1] + nn[2] * sonne[2]);
      for (const q of [p0, p1, p2]) {
        // Weiches Licht (umlaufend, damit die Schattenseite nicht schwarz wird), Flock-Koernung je Ecke, Verdeckung unten.
        let licht = lichtF;
        if (G) { const e = eckNormale(q), s = e[0] * sonne[0] + e[1] * sonne[1] + e[2] * sonne[2]; licht = 0.42 + 0.68 * Math.max(0, (s + 0.35) / 1.35); }
        const korn = (G ? 0.80 : 0.9) + rnd() * (G ? 0.38 : 0.2), unten = 0.72 + 0.28 * Math.max(0, Math.min(1, (q[1] - y0Akt) / (hAkt - y0Akt || 1)));
        const k = licht * korn * unten;
        a.push(q[0], q[1], q[2], farbe[0] * k, farbe[1] * k, farbe[2] * k);
        gewicht.push(0);
      }
    };
    // Klumpiger Ballen: Kugel aus 6 x 3 Ecken, jede Ecke mit eigenem Radius (gemeinsame Ecken, keine Risse).
    let krR = 1;   // Kronenradius des aktuellen Baums (kleine Klumpen bekommen weniger Ecken)
    const ballen = (x, yc, z, r, ry, farbe, krone) => {
      const ring = r < krR * 0.4 || leicht ? 5 : 7, lagen = 3, E = [];
      G = { b: [x, yc, z], k: krone || [x, yc, z] };
      for (let j = 0; j <= lagen; j++) {
        E.push([]);
        for (let i = 0; i < ring; i++) {
          const th = j / lagen * Math.PI, ph = (i + (j % 2) * 0.5) / ring * Math.PI * 2, k = j === 0 || j === lagen ? 1 : 0.78 + rnd() * 0.42;
          E[j].push([x + Math.sin(th) * Math.cos(ph) * r * k, yc + Math.cos(th) * ry * (j === 0 ? 0.9 + rnd() * 0.25 : 1), z + Math.sin(th) * Math.sin(ph) * r * k]);
        }
      }
      const P = (j, i) => E[j][((i % ring) + ring) % ring];
      for (let j = 0; j < lagen; j++) for (let i = 0; i < ring; i++) {
        if (j > 0) dreieck(P(j, i), P(j, i + 1), P(j + 1, i + 1), farbe, [x, yc, z]);
        if (j < lagen - 1) dreieck(P(j, i), P(j + 1, i + 1), P(j + 1, i), farbe, [x, yc, z]);
      }
      G = null;
    };
    const stamm = (x, z, h, r0, r1, farbe) => {
      for (let i = 0; i < 5; i++) {
        const w0 = i / 5 * Math.PI * 2, w1 = (i + 1) / 5 * Math.PI * 2;
        const p0 = [x + Math.cos(w0) * r0, 0, z + Math.sin(w0) * r0], p1 = [x + Math.cos(w1) * r0, 0, z + Math.sin(w1) * r0];
        const p2 = [x + Math.cos(w1) * r1, h, z + Math.sin(w1) * r1], p3 = [x + Math.cos(w0) * r1, h, z + Math.sin(w0) * r1];
        dreieck(p0, p1, p2, farbe, [x, h / 2, z]); dreieck(p0, p2, p3, farbe, [x, h / 2, z]);
      }
    };
    const kegel = (x, z, y0, y1, r, farbe) => {
      const seg = leicht ? 8 : 10, R = [];
      for (let i = 0; i < seg; i++) R.push(r * (i % 2 ? 0.62 + rnd() * 0.15 : 0.9 + rnd() * 0.25));
      for (let i = 0; i < seg; i++) {
        const w0 = i / seg * Math.PI * 2, w1 = (i + 1) / seg * Math.PI * 2, ra = R[i], rb = R[(i + 1) % seg];
        const b0 = [x + Math.cos(w0) * ra, y0 - (i % 2 ? 0 : r * (0.12 + rnd() * 0.2)), z + Math.sin(w0) * ra];
        const i1 = (i + 1) % seg, b1 = [x + Math.cos(w1) * rb, y0 - (i1 % 2 ? 0 : r * (0.12 + rnd() * 0.2)), z + Math.sin(w1) * rb];
        G = { achse: [x, z], neig: r / Math.max(0.01, y1 - y0) };
        dreieck(b0, b1, [x, y1, z], farbe, [x, (y0 + y1) / 2, z]);
        G = null;
        dreieck(b0, [x, y0 + (y1 - y0) * 0.15, z], b1, [farbe[0] * 0.7, farbe[1] * 0.7, farbe[2] * 0.7], [x, y1, z]);   // Unterseite
      }
    };
    const baum = (x, z, hoch) => {
      const r = hoch * 0.3;
      orte.push([x, z, hoch]);
      if (nurOrte) return;
      if (rnd() < 0.28) {
        // Nadelbaum: kurzer Stamm, fuenf gezackte Kegel uebereinander.
        const g = rnd() < 0.5 ? [0.10, 0.21, 0.11] : [0.13, 0.26, 0.13], j = 0.88 + rnd() * 0.24, f = [g[0] * j, g[1] * j, g[2] * j];
        y0Akt = 0; hAkt = hoch;
        stamm(x, z, hoch * 0.25, hoch * 0.035, hoch * 0.025, [0.30, 0.24, 0.19]);
        y0Akt = hoch * 0.12;
        for (let k = 0; k < 5; k++) {
          const t = k / 5, yb = hoch * (0.14 + 0.16 * k), yt = yb + hoch * (0.36 - 0.03 * k);
          kegel(x, z, yb, Math.min(hoch, yt), r * (0.95 - 0.75 * t), f);
        }
        return;
      }
      // Laubbaum: Stamm mit Verjuengung, ein dunkler Kern und 12 bis 17 kleine Klumpen auf der Kronenoberflaeche, oben mehr
      // (wie gezupfter Schaumstoff-Flock: unruhiger Umriss statt glatter Kugeln).
      const g = VF_LAUB[Math.floor(rnd() * VF_LAUB.length)], j = 0.9 + rnd() * 0.2;
      const kb = hoch * (0.32 + rnd() * 0.12);   // Kronenansatz
      y0Akt = 0; hAkt = hoch;
      stamm(x, z, kb + hoch * 0.15, hoch * 0.04, hoch * 0.018, [0.33, 0.29, 0.24]);
      y0Akt = kb; hAkt = hoch;
      const yc = (kb + hoch) / 2, ry = (hoch - kb) / 2, anz = (leicht ? 7 : 12) + Math.floor(rnd() * (leicht ? 4 : 6)), kr = [x, yc, z];
      const ex = r * (0.85 + rnd() * 0.3), ez = r * (0.85 + rnd() * 0.3);
      krR = r;
      ballen(x, yc, z, r * 0.72, ry * 0.78, [g[0] * j * 0.8, g[1] * j * 0.8, g[2] * j * 0.8], kr);
      for (let k = 0; k < anz; k++) {
        // Richtung auf der Kronenhuelle, nach oben gewichtet (unten sitzt kaum Laub).
        const w = rnd() * Math.PI * 2, cy = Math.min(1, -0.45 + 1.45 * Math.sqrt(rnd())), sy = Math.sqrt(1 - cy * cy);
        const e = 0.72 + rnd() * 0.2, v = 0.9 + rnd() * 0.2, f = [g[0] * j * v, g[1] * j * v, g[2] * j * v], br = r * ((leicht ? 0.32 : 0.26) + rnd() * 0.12);
        ballen(x + Math.cos(w) * sy * ex * e, yc + cy * ry * 0.82 * e, z + Math.sin(w) * sy * ez * e, br, br * (0.75 + rnd() * 0.2), f, kr);
      }
    };
    // Gruppen: Ort an der Bahn (Punkt, Seite, Abstand), darum 2 bis 6 Baeume.
    const M = VF_MODELLBAUM;
    // v1.8.63 BESTELLT: "Fuege bei Zolder auch an den richtigen Stellen ... Baeume ... ein." Freie Strecken mit baeume 'osm': Baeume nur an den
    // Orten aus den OSM-Waeldern (Karteneinheiten, mit Mindestabstand zur Bahn schon in der Datei), keine zufaelligen Gruppen am Rand.
    const osmOrte = (typeof VF !== 'undefined' && VF.frei && VF.frei.baeume === 'osm' && VF.frei.baeumeOrte) ? VF.frei.baeumeOrte : null;
    if (osmOrte) {
      for (let i = 0; i < osmOrte.length && orte.length < M.n * 2; i++) {
        if (leicht && i % 2) continue;
        const x = osmOrte[i][0], z = osmOrte[i][1], hoch = osmOrte[i][2] || 18, r = hoch * 0.3;
        if (x < K.x0 + r + 3 || x > K.x1 - r - 3 || z < K.z0 + r + 3 || z > K.z1 - r - 3) continue;
        if (!frei(x, z, r * 0.8)) continue;
        if (orte.some((o) => Math.hypot(o[0] - x, o[1] - z) < (o[2] * 0.3 + r) * 0.55)) continue;
        baum(x, z, hoch);
      }
      return { daten: a, anzahl: orte.length, orte, gewicht };
    }
    let versuche = 0;
    while (orte.length < M.n && versuche++ < M.n * 12) {
      const i = Math.floor(rnd() * n), q = pts[(i + 1) % n], p = pts[i];
      let nx = q.y - p.y, nz = -(q.x - p.x); const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const sg = rnd() < 0.5 ? -1 : 1, d = rand + 6 + Math.pow(rnd(), 1.5) * M.weit;
      const gx = p.x + nx * d * sg, gz = p.y + nz * d * sg;
      const anz = M.gruppe[0] + Math.floor(rnd() * (M.gruppe[1] - M.gruppe[0] + 1));
      for (let k = 0; k < anz && orte.length < M.n; k++) {
        const hoch = 10 + rnd() * 20, r = hoch * 0.3, w = rnd() * Math.PI * 2, e = 3 + rnd() * 12;
        const x = gx + Math.cos(w) * e, z = gz + Math.sin(w) * e;
        if (x < K.x0 + r + 3 || x > K.x1 - r - 3 || z < K.z0 + r + 3 || z > K.z1 - r - 3) continue;
        if (!frei(x, z, r * 0.8)) continue;
        if (orte.some((o) => Math.hypot(o[0] - x, o[1] - z) < (o[2] * 0.3 + r) * 0.55)) continue;
        // v1.7.64: kein Baum in einer Tribuene oder Mauer (Deko-Editor).
        if (typeof VF !== 'undefined' && VF.dekoOrte && VF.dekoOrte.some((o) => Math.hypot(o[0] - x, o[1] - z) < o[2] + 6)) continue;
        baum(x, z, hoch);
      }
    }
    return { daten: a, anzahl: orte.length, orte, gewicht };
  }
  // ---- v1.5.94 (G4): WEHENDES GRAS UND BAEUME ----
  // Grasbueschel am Streckenrand (hinter den Randsteinen, nur auf Rasen) und die Baumkronen wiegen sich im Wind. Ein eigenes
  // Farbprogramm mit einem Gewicht je Ecke (0 = steht fest, mehr = schwingt weiter); nur Quality.
  // Je Mittellinienpunkt und Seite VF_GRAS.je Bueschel mit je 4 Halmen, Abstand zum Rand 0,4 bis 7 Einheiten, nie naeher
  // als der Rand an irgendeinem Teil der Strecke (Haarnadeln, enge Kurven).
  // v1.7.81 (Modellanlage): Bueschel aus feinen Fasern wie aufgeklebte Static-Grass-Tufts (7 statt 4 Halme, halb so breit).
  const VF_GRAS = { je: 3, halme: 7, hoch: [0.4, 0.95], ab: [0.4, 7], breit: [0.03, 0.025] };
  function vfGrasBueschel(pts, nrm, bucht) {
    const a = [], n = pts.length, rnd = vfZufall(5557 + n);
    const rand = vfHalbW() + TRACK_KERB_W, frei = rand + 0.25, frei2 = frei * frei;
    const S = [0.35, 0.9, 0.25], sl = Math.hypot(S[0], S[1], S[2]);
    // v1.7.52 GEMELDET: "es waechst gras durch" (in der Boxenbucht). Die Pruefung kannte die Bucht nicht: Bueschel von den
    // Nachbarpunkten (laengs verstreut) lagen in der Bucht. Jetzt auf der Boxenseite jeder Punkt mit Rand plus Buchttiefe.
    const zuNah = (x, z) => {
      for (let i = 0; i < n; i++) {
        const b = bucht ? bucht[i] : 0;
        if (!b && i % 2) continue;
        const dx = x - pts[i].x, dz = z - pts[i].y, q = dx * dx + dz * dz;
        if (q < frei2) return true;
        if (b > 0 && (dx * nrm[i].x + dz * nrm[i].y) * VF_BOX_SEITE > 0) { const r = frei + b; if (q < r * r) return true; }
      }
      return false;
    };
    let bueschel = 0;
    for (let i = 0; i < n; i++) for (const sg of [1, -1]) for (let k = 0; k < VF_GRAS.je; k++) {
      const extra = (bucht && sg === VF_BOX_SEITE) ? bucht[i] : 0;
      const d = (rand + extra + VF_GRAS.ab[0] + Math.pow(rnd(), 1.6) * (VF_GRAS.ab[1] - VF_GRAS.ab[0])) * sg;
      const j = (rnd() - 0.5) * 2;   // laengs verstreut zwischen den Punkten
      const ni = Math.min(n - 1, i + 1), lx = pts[ni].x - pts[i].x, lz = pts[ni].y - pts[i].y;
      const x = pts[i].x + nrm[i].x * d + lx * j * 0.5, z = pts[i].y + nrm[i].y * d + lz * j * 0.5;
      if (zuNah(x, z)) continue;
      bueschel++;
      const g = 0.85 + rnd() * 0.3;
      for (let b = 0; b < VF_GRAS.halme; b++) {
        const w = rnd() * Math.PI, h = VF_GRAS.hoch[0] + rnd() * (VF_GRAS.hoch[1] - VF_GRAS.hoch[0]), br = VF_GRAS.breit[0] + rnd() * VF_GRAS.breit[1];
        const cx = Math.cos(w) * br, cz = Math.sin(w) * br, ox = (rnd() - 0.5) * 0.35, oz = (rnd() - 0.5) * 0.35;
        const neig = [(rnd() - 0.5) * 0.5 * h, (rnd() - 0.5) * 0.5 * h];
        const licht = 0.75 + 0.3 * Math.abs(Math.sin(w) * S[0] / sl - Math.cos(w) * S[2] / sl);
        const fu = [0.09 * g * licht, 0.20 * g * licht, 0.05 * g * licht], fo = [0.30 * g * licht, 0.50 * g * licht, 0.15 * g * licht];
        a.push(x + ox - cx, -0.04, z + oz - cz, fu[0], fu[1], fu[2], 0);
        a.push(x + ox + cx, -0.04, z + oz + cz, fu[0], fu[1], fu[2], 0);
        a.push(x + ox + neig[0], h, z + oz + neig[1], fo[0], fo[1], fo[2], 0.22 + rnd() * 0.12);
      }
    }
    return { daten: a, bueschel };
  }
  function vfProgrammWehen(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
      'attribute vec3 p; attribute vec3 c; attribute float k; uniform mat4 m; uniform float zeit; uniform float wind; uniform vec3 aug;'
      + 'varying vec3 vc; varying float vd; varying float vsd;'
      + 'void main(){ float ph = zeit * 1.6 + p.x * 0.045 + p.z * 0.06; float sw = sin(ph) + 0.35 * sin(ph * 2.3 + 1.3);'
      + ' vec3 q = p + vec3(sw, 0.0, cos(ph * 0.8) * 0.5) * (k * wind);'
      + ' gl_Position = m * vec4(q, 1.0); vc = c; vd = gl_Position.w;' + ' vec2 dd_ = q.xz - aug.xz; vsd = max(dot(dd_, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd_, dd_) + 0.0001);' + '}'));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
      'precision mediump float; varying vec3 vc; varying float vd; varying float vsd; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne;'
      + 'void main(){ float f = ' + vfNebelF() + '; gl_FragColor = vec4(mix(vc * sonne, mix(nebel, dunst, vsd * vsd), f), 1.0); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    ['m', 'zeit', 'wind', 'aug', 'nebel', 'dunst', 'sonne'].forEach((x) => { u[x] = gl.getUniformLocation(p, x); });
    return { p, u, ap: gl.getAttribLocation(p, 'p'), ac: gl.getAttribLocation(p, 'c'), ak: gl.getAttribLocation(p, 'k'), pv: new Float32Array(16) };
  }
  // 6 Zahlen je Ecke (Baeume) plus Gewicht -> 7 Zahlen je Ecke, ein Puffer.
  function vfWehPuffer(gl, daten6, gewicht) {
    const n = daten6.length / 6, a = new Float32Array(n * 7);
    for (let i = 0; i < n; i++) { for (let j = 0; j < 6; j++) a[i * 7 + j] = daten6[i * 6 + j]; a[i * 7 + 6] = gewicht[i] || 0; }
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
    return { b, n };
  }
  function vfWehenMalen(gl, pv) {
    const W = VF.weh, P = W.prog, u = P.u;
    gl.useProgram(P.p);
    for (let i = 0; i < 16; i++) P.pv[i] = pv[i];
    gl.uniformMatrix4fv(u.m, false, P.pv);
    vfTzSetzen(gl, u);
    gl.uniform1f(u.zeit, (performance.now() / 1000) % 1000);
    // Im Regen weht es staerker.
    gl.uniform1f(u.wind, 0);   // v1.7.81: Modellanlage im Zimmer - Grasbueschel und Baeume stehen still
    gl.enableVertexAttribArray(P.ap); gl.enableVertexAttribArray(P.ac); gl.enableVertexAttribArray(P.ak);
    for (const pu of [W.baeume, W.gras]) {
      if (!pu || !pu.n) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, pu.b);
      gl.vertexAttribPointer(P.ap, 3, gl.FLOAT, false, 28, 0);
      gl.vertexAttribPointer(P.ac, 3, gl.FLOAT, false, 28, 12);
      gl.vertexAttribPointer(P.ak, 1, gl.FLOAT, false, 28, 24);
      gl.drawArrays(gl.TRIANGLES, 0, pu.n);
    }
    gl.disableVertexAttribArray(P.ap); gl.disableVertexAttribArray(P.ac); gl.disableVertexAttribArray(P.ak);
    gl.useProgram(VF.prog);
  }
  // ---- v1.7.88: LOW-POLY-BAEUME (00amza, CC BY 4.0) ----
  // BESTELLT: "add these trees" (Sketchfab "Tree low poly lowpoly" von 00amza, CC BY 4.0, img/baeume/lowpoly/LIZENZ.txt).
  // Umgewandelt mit tools/fbx_baum.py: zwei Baeume, je ~815 Dreiecke, Hoehe 1, Blaetter als Karten mit Alpha. Gezeichnet mit
  // eigenem Programm (Textur, Alphatest, Licht beidseitig fuer die Karten, Nebel wie die Szene) und Instanzen: je Baumart ein
  // Zeichenaufruf (ANGLE_instanced_arrays, auf Android-WebGL praktisch immer da; ohne: ein Aufruf je Baum). Quellen der
  // Instanzen: die Orte der Szene (Baeume = Low-Poly, auf Rasen; Performance jeder zweite) und Baeume aus dem Deko-Editor.
  // v1.7.90 BESTELLT: "Tree as autogenerated trees (selectable against the low poly and other model)" und "Stadium and tire
  // wall as deko". Seitdem allgemein fuer Modelle aus Dateien: Format 1 (baum.json/.bin/.png, tools/fbx_baum.py) und Format 2
  // (modell.json/.bin mit mehreren Texturen, tools/gltf_modell.py und tools/reifenstapel.py; Teile mit variante, tex und
  // stufe 'q' Quality / 'p' Performance). Alle Modelle auf Hoehe 1 normiert, die Instanz skaliert. Je Modell, Variante und
  // Material ein Zeichenaufruf. wind: Schwanken der Krone im Shader (Anteil der Hoehe), statt der Morph-Ziele des Originals.
  const VF_KMODELLE = {
    lowpoly: { pfad: 'img/baeume/lowpoly/', basis: 'baum' },
    laub: { pfad: 'img/baeume/animate/', basis: 'modell', wind: 0.012 },
    stadion: { pfad: 'img/deko/stadion/', basis: 'modell' },
    // v1.8.45: Szenerie des Hockenheimrings (SidewalkNZ, CC BY 4.0), tools/strecken/hockenheim_szene.py; Karteneinheiten / 100, Instanz mit Skalierung 100.
    hockszene: { pfad: 'img/strecken/hockenheim/', basis: 'szene' },
    // v1.8.63: Szenerie von Circuit Zolder aus OpenStreetMap (ODbL), tools/strecken/zolder_szene.py; Gebaeude, Leitplanken, Zaeune; Palettentextur.
    zoldszene: { pfad: 'img/strecken/zolder/', basis: 'szene' },
    reifen: { pfad: 'img/deko/reifen/', basis: 'modell' },
    // v1.8.13 BESTELLT: "Build in the Shell petrol pump": Deko-GLB, Laufzeit-Lader dekoGlbLaden (60k2), mit Bodenschatten.
    tanksaeule: { pfad: 'img/deko/tanksaeule/', glb: true, schatten: true },
  };
  const vfKmodellP = {};
  function vfBildPixel(src) {
    return new Promise((ok, fehl) => {
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
        ok({ d: new Uint8Array(g.getImageData(0, 0, img.width, img.height).data), w: img.width, h: img.height });
      };
      img.onerror = () => fehl(new Error(src)); img.src = src;
    });
  }
  // Daten eines Modells (ohne Kennung: die Low-Poly-Baeume): { meta, teile, nVar, ecken, idx, tex (erste), texs, wdh }.
  function vfKbaumDaten(id) {
    id = id || 'lowpoly';
    const K = VF_KMODELLE[id];
    if (!K) return Promise.reject(new Error('Modell ' + id));
    if (!vfKmodellP[id] && K.glb) {
      vfKmodellP[id] = dekoGlbLaden(id).then((g) => g.modell);   // v1.8.13: Deko-GLB (60k2-deko-glb.js)
      vfKmodellP[id].catch(() => { delete vfKmodellP[id]; });
    }
    if (!vfKmodellP[id]) {
      vfKmodellP[id] = Promise.all([
        fetch(K.pfad + K.basis + '.json').then((r) => { if (!r.ok) throw new Error(K.basis + '.json ' + r.status); return r.json(); }),
        fetch(K.pfad + K.basis + '.bin').then((r) => { if (!r.ok) throw new Error(K.basis + '.bin ' + r.status); return r.arrayBuffer(); }),
      ]).then(([meta, bin]) => {
        const texturen = meta.texturen || [{ datei: K.basis + '.png', wdh: false }];
        const teile = meta.teile.map((T, i) => Object.assign({ variante: i, tex: 0 }, T));   // Format 1: jeder Baum eine Variante
        return Promise.all(texturen.map((x) => vfBildPixel(K.pfad + x.datei))).then((texs) => ({
          id, meta, teile, nVar: meta.varianten || teile.length,
          ecken: new Float32Array(bin, 0, meta.ecken * 8), idx: new Uint16Array(bin, meta.ecken * 32, meta.indizes),
          tex: texs[0], texs, wdh: texturen.map((x) => !!x.wdh) }));
      });
      vfKmodellP[id].catch(() => { delete vfKmodellP[id]; });
    }
    return vfKmodellP[id];
  }
  function vfKbaumProgramm(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
      'attribute vec3 p; attribute vec3 n; attribute vec2 uv; attribute vec4 inst; attribute float ih; uniform mat4 m; uniform vec3 aug; uniform vec4 einzeln; uniform float einzelnH; uniform float instAn;'
      + ' uniform float wind; uniform float zeit; uniform float schatten; uniform vec2 schR;'
      + 'varying vec2 vuv; varying float vl; varying float vd; varying float vsd;'
      + 'void main(){ vec4 I = instAn > 0.5 ? inst : einzeln; float H0 = instAn > 0.5 ? ih : einzelnH; float c = cos(I.z), s = sin(I.z);'
      // v1.8.70: H0 = Gelaendehoehe der Instanz (echte Strecken), sonst 0
      + ' vec3 q = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) * I.w + vec3(I.x, H0, I.y);'
      // v1.7.90: Krone schwankt (oben am meisten), Phase je Baum aus seinem Ort.
      + ' float ph = I.x * 0.071 + I.y * 0.053;'
      + ' q.xz += wind * I.w * p.y * p.y * vec2(sin(zeit * 1.3 + ph) + 0.35 * sin(zeit * 3.1 + ph * 1.7), 0.6 * cos(zeit * 1.1 + ph * 1.3));'
      + ' vec3 nn = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);'
      + ' vl = (0.5 + 0.55 * abs(dot(nn, vec3(0.35, 0.86, 0.36)))) * (0.7 + 0.35 * p.y);'
      // v1.8.13: Bodenschatten: Punkt entlang der Sonnenrichtung (schR = Sonne xz / y) auf den Boden geklappt.
      + ' if (schatten > 0.5) { q.xz -= (q.y - H0) * schR; q.y = H0 + 0.04; }'
      + ' gl_Position = m * vec4(q, 1.0); vuv = uv; vd = gl_Position.w;'
      + ' vec2 dd_ = q.xz - aug.xz; vsd = max(dot(dd_, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd_, dd_) + 0.0001); }'));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
      'precision mediump float; uniform sampler2D tx; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform highp float schatten;'
      + 'varying vec2 vuv; varying float vl; varying float vd; varying float vsd;'
      + 'void main(){ float f = ' + vfNebelF() + ';'
      + ' if (schatten > 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 0.5 * clamp(max(sonne.r, max(sonne.g, sonne.b)), 0.0, 1.0) * (1.0 - f)); return; }'
      + ' vec4 t = texture2D(tx, vuv); if (t.a < 0.5) discard;'
      + ' gl_FragColor = vec4(mix(t.rgb * vl * sonne, mix(nebel, dunst, vsd * vsd), f), 1.0); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    ['m', 'aug', 'einzeln', 'einzelnH', 'instAn', 'tx', 'nebel', 'dunst', 'sonne', 'wind', 'zeit', 'schatten', 'schR'].forEach((x) => { u[x] = gl.getUniformLocation(p, x); });
    return { p, u, ap: gl.getAttribLocation(p, 'p'), an: gl.getAttribLocation(p, 'n'), auv: gl.getAttribLocation(p, 'uv'), ai: gl.getAttribLocation(p, 'inst'), aih: gl.getAttribLocation(p, 'ih'), pv: new Float32Array(16) };
  }
  // Orte der Szene [x, z, hoch] -> Instanzen; Performance (Handy) nimmt jeden zweiten.
  function vfKbaumOrte(orte) {
    const leicht = (() => { try { return !vfGrafikQual(); } catch (e) { return false; } })();
    return orte.filter((o, i) => !leicht || i % 2 === 0).map((o) => [o[0], o[1], o[2] * 0.95]);
  }
  // Instanzpuffer neu aus VF.kbaumSzene ([x, z, hoch], Modell nach VF.kbaumStil) und VF.kbaumDeko ([x, z, winkelGrad, hoch,
  // variante, modell]; modell null = Baum im gewaehlten Stil). Laedt fehlende Modelle im Hintergrund; nur der letzte Aufruf gilt.
  let vfKbaumLauf = 0;
  function vfKbaumAktualisieren() {
    const gl = VF.gl;
    if (!gl) return Promise.resolve(null);   // beim Aufbau ist VF.aktiv noch nicht gesetzt
    const lauf = ++vfKbaumLauf;
    const stil = VF.kbaumStil === 'laub' ? 'laub' : 'lowpoly';
    const quellen = {};
    const dazu = (id, e) => { (quellen[id] = quellen[id] || []).push(e); };
    // v1.8.70: sechste Zahl = Bodenhoehe der Instanz (echte Strecke: Gelaende g; die Szenerie-Modelle haben ihre Hoehe schon).
    const hB = (x, z, id) => (VF.gel && !(VF_KMODELLE[id] && VF_KMODELLE[id].basis === 'szene')) ? vfGelG(x, z) : 0;
    (VF.kbaumSzene || []).forEach((o, i) => dazu(stil, [o[0], o[1], ((i * 137.508) % 360) * Math.PI / 180, o[2], i, hB(o[0], o[1], stil)]));
    (VF.kbaumDeko || []).forEach((o) => dazu(o[5] || stil, [o[0], o[1], o[2] * Math.PI / 180, o[3], o[4] || 0, hB(o[0], o[1], o[5] || stil)]));
    const weg = () => { if (VF.kbaum) VF.kbaum.liste.forEach((L) => L.inst.forEach((I) => { if (I.b) gl.deleteBuffer(I.b); })); VF.kbaum = null; };
    const ids = Object.keys(quellen);
    if (!ids.length) { weg(); return Promise.resolve(null); }
    const stufe = (() => { try { return vfGrafikQual() ? 'q' : 'p'; } catch (e) { return 'q'; } })();
    return Promise.all(ids.map((id) => vfKbaumDaten(id).catch((e) => { log('Virtuell: Modell ' + id + ': ' + e.message, 'warn'); return null; }))).then((DD) => {
      if (VF.gl !== gl || lauf !== vfKbaumLauf) return null;
      if (!VF.kbaumGpu || VF.kbaumGpu.gl !== gl) VF.kbaumGpu = { gl, prog: vfKbaumProgramm(gl), ext: gl.getExtension('ANGLE_instanced_arrays'), m: {} };
      const G = VF.kbaumGpu;
      weg();
      const liste = [];
      DD.forEach((D, k) => {
        if (!D) return;
        const id = ids[k];
        if (!G.m[id]) {
          const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, D.ecken, gl.STATIC_DRAW);
          const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, D.idx, gl.STATIC_DRAW);
          const tx = D.texs.map((T, i) => {
            const x = vfTexturHoch(gl, T, D.wdh[i], 2, true);
            if (D.wdh[i]) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);   // Rinde: u und v wiederholt
            return x;
          });
          G.m[id] = { vbo, ibo, tx };
        }
        const listen = Array.from({ length: D.nVar }, () => []);
        quellen[id].forEach((e) => { listen[(e[4] | 0) % D.nVar].push(e[0], e[1], e[2], e[3], e[5] || 0); });
        const inst = listen.map((arr) => {
          const f = new Float32Array(arr);
          if (!f.length) return { b: null, a: f, n: 0 };
          const bb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bb); gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW);
          return { b: bb, a: f, n: f.length / 5 };
        });
        liste.push(Object.assign({ id, teile: D.teile.filter((T) => !T.stufe || T.stufe === stufe), inst, wind: VF_KMODELLE[id].wind || 0, schatten: !!VF_KMODELLE[id].schatten }, G.m[id]));
      });
      VF.kbaum = liste.length ? { prog: G.prog, ext: G.ext, liste } : null;
      return VF.kbaum;
    });
  }
  const VF_KBAUM_SCHATTEN_SEITE = 0x0405;   // gl.BACK (1029): Flaechen der Sonnenseite
  function vfKbaumMalen(gl, pv) {
    const K = VF.kbaum;
    if (!K || !K.liste.some((L) => L.inst.some((I) => I.n))) return;
    const P = K.prog, u = P.u, ext = K.ext;
    gl.useProgram(P.p);
    for (let i = 0; i < 16; i++) P.pv[i] = pv[i];
    gl.uniformMatrix4fv(u.m, false, P.pv);
    vfTzSetzen(gl, u);
    gl.uniform1f(u.zeit, (performance.now() / 1000) % 3600);
    gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.tx, 0);
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    gl.enableVertexAttribArray(P.ap); gl.enableVertexAttribArray(P.an); gl.enableVertexAttribArray(P.auv);
    const sonne = vfSonne();
    gl.uniform2f(u.schR, sonne[0] / sonne[1], sonne[2] / sonne[1]);
    K.liste.forEach((L) => {
      gl.uniform1f(u.wind, L.wind);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, L.ibo);
      const teile = (nurForm) => L.teile.forEach((T) => {
        const I = L.inst[T.variante];
        if (!I || !I.n) return;
        gl.bindTexture(gl.TEXTURE_2D, L.tx[T.tex] || L.tx[0]);
        const o = T.ecke0 * 32;
        gl.bindBuffer(gl.ARRAY_BUFFER, L.vbo);
        gl.vertexAttribPointer(P.ap, 3, gl.FLOAT, false, 32, o); gl.vertexAttribPointer(P.an, 3, gl.FLOAT, false, 32, o + 12); gl.vertexAttribPointer(P.auv, 2, gl.FLOAT, false, 32, o + 24);
        if (ext && P.ai >= 0) {
          gl.uniform1f(u.instAn, 1);
          gl.bindBuffer(gl.ARRAY_BUFFER, I.b);
          gl.enableVertexAttribArray(P.ai); gl.vertexAttribPointer(P.ai, 4, gl.FLOAT, false, 20, 0);
          ext.vertexAttribDivisorANGLE(P.ai, 1);
          if (P.aih >= 0) { gl.enableVertexAttribArray(P.aih); gl.vertexAttribPointer(P.aih, 1, gl.FLOAT, false, 20, 16); ext.vertexAttribDivisorANGLE(P.aih, 1); }
          ext.drawElementsInstancedANGLE(gl.TRIANGLES, T.indizes, gl.UNSIGNED_SHORT, T.index0 * 2, I.n);
          ext.vertexAttribDivisorANGLE(P.ai, 0); gl.disableVertexAttribArray(P.ai);
          if (P.aih >= 0) { ext.vertexAttribDivisorANGLE(P.aih, 0); gl.disableVertexAttribArray(P.aih); }
        } else {
          gl.uniform1f(u.instAn, 0);
          if (P.ai >= 0) gl.vertexAttrib4f(P.ai, 0, 0, 0, 1);
          if (P.aih >= 0) gl.vertexAttrib1f(P.aih, 0);
          const A = I.a;
          for (let k = 0; k < I.n; k++) { gl.uniform4f(u.einzeln, A[k * 5], A[k * 5 + 1], A[k * 5 + 2], A[k * 5 + 3]); gl.uniform1f(u.einzelnH, A[k * 5 + 4]); gl.drawElements(gl.TRIANGLES, T.indizes, gl.UNSIGNED_SHORT, T.index0 * 2); }
        }
      });
      gl.uniform1f(u.schatten, 0); teile();
      // v1.8.13: Bodenschatten (Modelle mit schatten: true, alle Grafikstufen): dieselben Dreiecke auf den Boden geklappt, nur
      // die der Sonne zugewandten (sonst zaehlt jede Flaeche doppelt), halbdurchsichtig, ohne Tiefe zu schreiben.
      if (L.schatten) {
        gl.uniform1f(u.schatten, 1);
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -6);
        gl.enable(gl.CULL_FACE); gl.cullFace(VF_KBAUM_SCHATTEN_SEITE);
        teile();
        gl.cullFace(gl.BACK); gl.disable(gl.CULL_FACE);
        gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true); gl.disable(gl.BLEND); gl.uniform1f(u.schatten, 0);
      }
    });
    gl.disableVertexAttribArray(P.ap); gl.disableVertexAttribArray(P.an); gl.disableVertexAttribArray(P.auv);
    if (cull) gl.enable(gl.CULL_FACE);
    gl.useProgram(VF.prog);
  }
  // ---- v1.5.94 (G2): UMGEBUNGSKARTE ----
  // Der Himmel (Verlauf, Wolken, Sonne) wird in eine kleine Wuerfelkarte gemalt, unten der Boden; der Lack spiegelt sie.
  // Alle VF_UMW.alle s neu, damit ziehende Wolken und Regen mitkommen. Kosten: 6 x 64 x 64 Pixel Himmelsshader.
  const VF_UMW = { groesse: 64, alle: 2 };
  // Seiten der Wuerfelkarte: Blickrichtung, rechts, oben (WebGL-Konvention der Wuerfelkarten).
  const VF_UMW_SEITEN = [
    [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]];
  function vfUmweltUnten() {
    const s = vfTz().sonne, rasen = VF.flaeche && VF.flaeche.art && VF.flaeche.art.art === 'rasen';
    const b = rasen ? [0.16, 0.27, 0.10] : [0.42, 0.31, 0.21];
    return [b[0] * s[0], b[1] * s[1], b[2] * s[2]];
  }
  function vfUmweltMalen(gl, dt) {
    if (VF.umwKaputt) return;
    if (!VF.umw) {
      const N = VF.ultra ? (navigator.maxTouchPoints > 0 ? 128 : 256) : VF_UMW.groesse, tex = gl.createTexture();   // v1.7.26: Ultra feiner; v1.7.116: Rechner 256 (Fenster im Lack)
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
      for (let i = 0; i < 6; i++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fb = gl.createFramebuffer();
      VF.umw = { tex, fb, N, uhr: 1e9, fertig: false };
    }
    const U = VF.umw;
    // v1.7.26 (Ultra): Spiegelungen mit Boden, Strecke und Baeumen - eine Seite je Bild (vfUltraUmwelt).
    if (vfUltraAn() && !U.ultraKaputt && VF.flaeche) {
      if (!VF.himmelProg) { VF.himmelProg = vfProgrammHimmel(gl); VF.himmel = vfHimmel(gl); }
      try { if (vfUltraUmwelt(gl, U)) return; } catch (e) { U.ultraKaputt = true; gl.bindFramebuffer(gl.FRAMEBUFFER, VF.zielFb || null); }
    }
    U.uhr += dt;
    if (U.uhr < VF_UMW.alle) return;
    U.uhr = 0;
    if (!VF.himmelProg) { VF.himmelProg = vfProgrammHimmel(gl); VF.himmel = vfHimmel(gl); }
    const H = VF.himmelProg, z = vfTz(), d = VF.dunstF || z.horizont, un = vfUmweltUnten();
    gl.bindFramebuffer(gl.FRAMEBUFFER, U.fb);
    gl.viewport(0, 0, U.N, U.N);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(H.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, VF.himmel.b);
    gl.enableVertexAttribArray(H.ap);
    gl.vertexAttribPointer(H.ap, 3, gl.FLOAT, false, 12, 0);
    gl.uniform3f(H.horizont, z.horizont[0], z.horizont[1], z.horizont[2]); gl.uniform3f(H.zenit, z.zenit[0], z.zenit[1], z.zenit[2]);
    gl.uniform3f(H.dunst, d[0], d[1], d[2]); gl.uniform3f(H.unten, un[0], un[1], un[2]); gl.uniform1f(H.umwelt, 1);
    vfHimmelWetter(gl, H); gl.uniform1f(H.zeit, (performance.now() / 1000) % 10000);
    gl.uniform2f(H.halb, 1, 1);
    for (let i = 0; i < 6; i++) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, U.tex, 0);
      if (i === 0 && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { VF.umwKaputt = true; break; }
      const [f, r, o] = VF_UMW_SEITEN[i];
      gl.uniform3f(H.fwd, f[0], f[1], f[2]); gl.uniform3f(H.right, r[0], r[1], r[2]); gl.uniform3f(H.up, o[0], o[1], o[2]);
      gl.drawArrays(gl.TRIANGLES, 0, VF.himmel.n);
    }
    gl.disableVertexAttribArray(H.ap);
    gl.enable(gl.DEPTH_TEST);
    if (VF.umwKaputt) { VF.umw = null; return; }
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, U.tex);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    U.fertig = true;
  }
  // ---- v1.5.94 (G7): SICHTFELD MIT TEMPO, WACKELN AUF RANDSTEINEN (abschaltbar) ----
  // In den Kameras hinter und auf dem Auto wird das Sichtfeld mit dem Tempo weiter (bis VF_SICHT.plus Grad bei
  // VF_SICHT.kmh angezeigten km/h, gedaempft), und auf dem Randstein ruckelt das Bild leicht senkrecht. Die Kamera selbst
  // bleibt unberuehrt: geaendert wird eine Kopie (feste Arrays, keine Allokation je Bild).
  const VF_SICHT_STORE = 'omegasim-vf-sicht-tempo';
  const VF_SICHT = { plus: 9, kmh: 260, wackeln: 0.06 };   // v1.8.80: kmhPacejka (340) entfallen, Tacho wie GT3
  function vfSichtTempoAn() { try { return localStorage.getItem(VF_SICHT_STORE) !== 'aus'; } catch (e) { return true; } }
  function vfKameraEffekt(k, dt) {
    const id = vfKameraId();
    if (!VF.sichtAn || !(id === 'verfolger' || id === 'nah' || id === 'haube')) { VF.fovPlus = 0; return k; }
    const kmh = vfAnzeigeKmh(physEngine.state.speedKmh);   // v1.8.80: angezeigtes Tempo, ohne Weg-Faktor
    // v1.8.12 GEMELDET: "Autos fuehlen sich auf dem Handy viel schneller an". In Pacejka (Tempofaktor 3,4) lag der Tacho
    // schon bei normaler Fahrt (~230) an der Sichtfeld-Grenze von 260, das Bild war ab dem Start voll geweitet.
    // v1.8.80: der Tacho zeigt in Pacejka das Modelltempo wie GT3, also gilt dieselbe Grenze (VF_SICHT.kmh).
    const ziel = VF_SICHT.plus * Math.pow(Math.min(1, kmh / VF_SICHT.kmh), 1.3);
    VF.fovPlus = (VF.fovPlus || 0) + (ziel - (VF.fovPlus || 0)) * Math.min(1, dt * 3);
    const E = VF.kEff || (VF.kEff = { auge: [0, 0, 0], ziel: [0, 0, 0] });
    let ruck = 0;
    if (VF.kerbJetzt && kmh > 5) ruck = (Math.random() - 0.5) * VF_SICHT.wackeln * Math.min(1, kmh / 150) * (id === 'haube' ? 0.6 : 1);
    for (let i = 0; i < 3; i++) { E.auge[i] = k.auge[i]; E.ziel[i] = k.ziel[i]; }
    E.auge[1] += ruck; E.ziel[1] += ruck * 0.5;
    E.fov = k.fov + VF.fovPlus; E.nah = k.nah; E.fern = k.fern; E.oben = k.oben;
    return E;
  }
  function vfPufferF(gl, a) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
    return { b, n: a.length / 8 };
  }
  // Alles fuer die Flaechen einer Fahrt: Programm, drei Texturen, drei Puffer. Einmal beim Start.
  // qual (Quality): eigenes Programm, Boden trilinear 8-fach anisotrop, Fahrbahn/Randstein 4-fach,
  // AO an den Randsteinen (v1.3.124). Performance: die Filter von 1.3.92 (siehe vfTexturHoch, gemessen).
  // Scheitert ein Shader, geht es eine Stufe tiefer weiter (Quality -> Performance -> Eckfarben).
  function vfFlaechenBauen(gl, pts, nrm, tiles, qual) {
    let prog = null;
    if (qual) { try { prog = vfProgrammFlaeche(gl, true); } catch (e) { prog = null; } }
    if (!prog) {
      try { prog = vfProgrammFlaeche(gl, false); }
      catch (e) { if (VF.prog && VF.gl === gl) prog = vfProgrammFlaecheEinfach(gl, VF.prog); else throw e; }
    }
    const q = prog.qual;
    const art = vfBodenArt(vfBodenWahl());
    const TB = vfBodenTexturDaten(art.id);
    const bahn = vfBahnGeometrie(pts, nrm, tiles, q ? VF_AO_INNEN : 1);
    // v1.8.70 (echte Strecke): Boden als Gelaende (unterteilte Rasenkacheln), Bahn und Raender angehoben, Belag als Auflage.
    const echt = !!VF.gel, boden = echt ? vfGelBodenGeometrie(pts, TB, art) : vfBodenGeometrie(pts, TB, art);
    if (echt) vfEchtBahnNach(bahn, pts, nrm, tiles);
    return {
      prog, art, qual: q, pv: new Float32Array(16), schM: new Float32Array(16),
      // v1.5.88: Fahrbahn und Randstein unter flachem Blick (Motorhaube) anisotrop: Quality 8-fach, Performance 2-fach.
      txBahn: echt ? vfEchtTextur(gl, 'bahn', q) : vfTexturHoch(gl, vfBahnTexturDaten(), false, q ? 8 : 2, q), txRand: vfTexturHoch(gl, vfRandTexturDaten(), true, q ? 8 : 2, true),
      txBoden: vfTexturHoch(gl, TB, false, q ? 8 : 2, q),
      strasse: vfPufferF(gl, bahn.strasse), rand: vfPufferF(gl, bahn.rand), boden: vfPufferF(gl, boden.daten), glanzBahn: echt ? 0.05 : vfBahnGlanz(),
      bahnQ: (q && !prog.ultra && !echt) ? vfQualBahn() : null,   // v1.8.105: Fahrbahn in Quality dunkler und glatter
      belag: echt ? vfEchtBelagPuffer(gl, q) : null, bodenDreiecke: boden.dreiecke || boden.daten.length / 24,   // v1.8.70
      auflage: (prog.einfach || echt || vfHimmelStatt()) ? null : vfAuflageBauen(gl, pts, art),   // v1.8.95: ohne Zimmer kein Fensterlicht und kein Wandfuss-Schatten   // v1.7.81: Fensterlicht, Schatten am Wandfuss
      poster: (prog.einfach || vfHimmelStatt()) ? null : vfPosterBauen(gl, pts, art, q),   // v1.8.45: mit Himmel keine Poster   // v1.7.81: Waldposter an den Waenden (Rasen)
      posterPts: pts,   // v1.7.86: zum Umschalten der Poster waehrend der Fahrt
      // v1.7.116 (Ultra, 60m-material.js): Normalen-/Rauheitskarten, Zimmerkasten und Fenster.
      nm: prog.ultra ? vfUltraNormalKarten(gl, art, TB) : null, raum: (prog.ultra && !vfHimmelStatt()) ? vfUltraRaum(pts, art) : null,
    };
  }
  // Je Bild: Boden (ohne Tiefe schreiben, liegt unter allem), Fahrbahn, Randsteine. Keine Allokation.
  function vfFlaechenMalen(gl, pv, auge) {
    const F = VF.flaeche;
    if (!F) return;
    const P = F.prog, u = P.u;
    gl.useProgram(P.p);
    for (let i = 0; i < 16; i++) F.pv[i] = pv[i];
    gl.uniformMatrix4fv(u.m, false, F.pv);
    vfTzSetzen(gl, u);
    if (P.einfach) {
      gl.uniformMatrix4fv(u.w, false, VF_EINS);
      gl.uniform1f(u.alf, 1.0);
    } else {
      gl.uniform3f(u.auge, auge[0], auge[1], auge[2]);
      gl.uniform1i(u.tx, 0);
    }
    if (P.qual) {
      // Quality: Schattenkarte (Textur-Einheit 1), Tonemapping, Regler aus der Konsole (v1.3.124).
      const hatSch = !!(VF.schatte && VF.schM);
      gl.uniform1f(u.schatt, hatSch ? 1 : 0);
      if (hatSch) { for (let i = 0; i < 16; i++) F.schM[i] = VF.schM[i]; gl.uniformMatrix4fv(u.schM, false, F.schM); }
      else gl.uniformMatrix4fv(u.schM, false, VF_EINS);
      gl.uniform1i(u.sch, 1);
      gl.uniform1f(u.belichtung, VF_BELICHTUNG);
      gl.uniform1f(u.bias, VF_SCHATTEN_BIAS);
      gl.uniform1f(u.biasPixel, VF.schatte ? VF_SCHATTEN_PCF / VF.schatte.size : 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, VF.schatte ? VF.schatte.tex : null);
      // v1.7.20 (Ultra): eingebranntes Licht auf Einheit 3.
      const lmAn = !!(VF.lm && vfUltraAn());
      gl.uniform1f(u.lmAn, lmAn ? 1 : 0);
      gl.uniform1i(u.lm, 3);
      if (VF.lm) gl.uniform4f(u.lmB, VF.lm.b[0], VF.lm.b[1], VF.lm.b[2], VF.lm.b[3]);
      gl.uniform1f(u.nass, lmAn ? vfRegenStaerke() : 0); gl.uniform1f(u.wzeit, (performance.now() / 1000) % 3600);   // v1.7.26
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, lmAn ? VF.lm.tex : null);
      gl.activeTexture(gl.TEXTURE0);
      if (P.ultra) vfUltraFlaecheSetzen(gl, F, u);   // v1.7.116
    }
    gl.enableVertexAttribArray(P.ap); gl.enableVertexAttribArray(P.ac);
    if (P.auv >= 0) gl.enableVertexAttribArray(P.auv);
    const nmK = F.nm || {};
    const zeichne = (pu, tx, glanz, bump, nm, ab, st, dk, qb) => {
      if (!P.einfach) gl.uniform1f(u.glanz, glanz);
      if (P.qual) gl.uniform1f(u.bump, bump);
      if (P.qual && !P.ultra) { if (qb) gl.uniform4f(u.qb, qb[0], qb[1], qb[2], qb[3]); else gl.uniform4f(u.qb, 0, 0, 0, 1); }   // v1.8.105
      if (P.ultra) vfUltraFlaecheTeil(gl, F, u, nm, ab || 0, st || 0, dk || 0);
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.bindBuffer(gl.ARRAY_BUFFER, pu.b);
      gl.vertexAttribPointer(P.ap, 3, gl.FLOAT, false, 32, 0);
      if (P.auv >= 0) gl.vertexAttribPointer(P.auv, 2, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(P.ac, 3, gl.FLOAT, false, 32, 20);
      gl.drawArrays(gl.TRIANGLES, 0, pu.n);
    };
    // Erst Fahrbahn und Randsteine (schreiben Tiefe), dann der Boden: seine Pixel unter der Bahn fallen
    // im Tiefentest weg, bevor sie gerechnet werden. Damit er nirgends durch die Bahn schimmert (auch
    // nicht bei 16-Bit-Tiefe), liegt er 0,5 mm tiefer UND wird per polygonOffset nach hinten geschoben;
    // er schreibt selbst keine Tiefe. Glanz je Flaeche wie 1.3.92, der Boden nach seiner Art.
    zeichne(F.strasse, F.txBahn, F.glanzBahn || 0.16, F.bahnQ ? VF_BUMP_BAHN * VF_QUAL_BAHN.bump : VF_BUMP_BAHN, nmK.bahn, VF_MATERIAL.bahn.abnutz, VF_MATERIAL.bahn.staub, VF_MATERIAL.bahn.dunkel, F.bahnQ);   // v1.7.34: Glanz je Fahrbahnart
    zeichne(F.rand, F.txRand, VF_RAND_GLANZ, 0, nmK.rand, VF_MATERIAL.rand.abnutz, VF_MATERIAL.rand.staub, VF_MATERIAL.rand.dunkel);   // v1.7.81: geformter Kunststoff glaenzt (vorher 0,10)
    // v1.6.60: in AR kein Boden - dort ist der echte Fussboden zu sehen (v1.6.67: auch in der Marker-AR).
    if (!VF.ar && !VF.marker) {
      gl.depthMask(!!VF.zielFb || !!VF.gel);   // Fotolook (60l): Tiefe auch fuer den Boden; v1.8.70: echte Strecke (Huegel verdecken)
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(2, 16);
      zeichne(F.boden, F.txBoden, F.art.glanz, F.art.art === 'rasen' ? 0 : VF_BUMP_BODEN, nmK.boden, F.art.art === 'rasen' ? VF_MATERIAL.rasen.abnutz : VF_MATERIAL.boden.abnutz);   // v1.5: Rasen ohne Relief (Halme waeren helle Striche)
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.depthMask(true);
      // v1.8.70: Auslaufzonen (Kies, Asphalt, Beton) knapp ueber dem Rasen, nach vorn geschoben.
      if (F.belag && F.belag.length) {
        if (P.qual) gl.uniform1f(u.lmAn, 0);
        gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -4);
        for (const B of F.belag) zeichne(B.pu, B.tx, B.glanz, 0, null, 0);
        gl.disable(gl.POLYGON_OFFSET_FILL);
        if (P.qual) gl.uniform1f(u.lmAn, VF.lm && vfUltraAn() ? 1 : 0);
      }
      // v1.7.81: Waldposter (senkrecht, schreiben Tiefe; die Wand dahinter faellt im Tiefentest weg). Ohne Lichtbild.
      if (F.poster && F.poster.tx) { if (P.qual) gl.uniform1f(u.lmAn, 0); if (P.ultra) gl.uniform1f(u.falten, 0); zeichne(F.poster.puffer, F.poster.tx, 0, 0, null, 0); }
    }
    gl.disableVertexAttribArray(P.ap); gl.disableVertexAttribArray(P.ac);
    if (P.auv >= 0) gl.disableVertexAttribArray(P.auv);
    // v1.7.81: Auflage (ein Zeichenaufruf, alle Modi), wie der Boden hinter der Bahn und ohne Tiefe; in AR nicht.
    if (F.auflage && !VF.ar && !VF.marker) {
      gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 8);
      vfAuflageMalen(gl, pv, F);
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true);
    }
  }
  // Das Auto: Unterbau, Kabine, vier Raeder, um den Ursprung, vorn = +z.
  function vfAutoBauen(gl, farbe) {
    const a = [];
    const box = (x0, x1, y0, y1, z0, z1, f) => {
      const s = (k) => [f[0] * k, f[1] * k, f[2] * k];
      const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      const fl = [[4, 5, 6, 7, 1.0], [1, 0, 3, 2, 0.55], [0, 4, 7, 3, 0.75], [5, 1, 2, 6, 0.75], [3, 7, 6, 2, 1.15], [0, 1, 5, 4, 0.4]];
      fl.forEach(([p, q, r, u, k]) => [p, q, r, p, r, u].forEach((i) => a.push(v[i][0], v[i][1], v[i][2], ...s(k))));
    };
    const L = VF_AUTO.L, B = VF_AUTO.B, H = VF_AUTO.H;
    box(-B / 2, B / 2, 0.6, H * 0.75, -L / 2, L / 2, farbe);
    box(-B * 0.36, B * 0.36, H * 0.75, H * 1.25, -L * 0.22, L * 0.15, [0.10, 0.12, 0.16]);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) =>
      box(sx * B / 2 - 0.5, sx * B / 2 + 0.5, 0, 1.6, sz * L * 0.32 - 1.0, sz * L * 0.32 + 1.0, [0.05, 0.05, 0.06]));
    return vfPuffer(gl, a);
  }
  // ---- RC STUNT COPTER (v1.6.27, Issue #15) ---------------------------------------------------
  // Der Hubschrauber hat kein auto.json/auto.bin; sein Modell wird hier aus farbigen Kasten gebaut
  // (wie der weisse Kasten, aber als Hubschrauber). Er liegt in der gleichen Pufferform wie vfAutoBauen
  // (6 Zahlen je Ecke: Lage + Farbe) und wird in vfMalen ueber die eigene Weltmatrix vfHubLage gezeichnet.
  // Forward = +z (wie das Auto), oben = +y. Massstaebe in Modell-Einheiten, der Rumpf ist ~2,3 lang.
  function vfHubschrauberBauen(gl, farbe) {
    const a = [];
    const box = (x0, x1, y0, y1, z0, z1, f) => {
      const s = (k) => [f[0] * k, f[1] * k, f[2] * k];
      const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      const fl = [[4, 5, 6, 7, 1.0], [1, 0, 3, 2, 0.55], [0, 4, 7, 3, 0.75], [5, 1, 2, 6, 0.75], [3, 7, 6, 2, 1.15], [0, 1, 5, 4, 0.4]];
      fl.forEach(([p, q, r, u, k]) => [p, q, r, p, r, u].forEach((i) => a.push(v[i][0], v[i][1], v[i][2], ...s(k))));
    };
    const dunkel = [0.10, 0.12, 0.16], glas = [0.18, 0.22, 0.27], rotor = [0.05, 0.05, 0.06];
    const metall = [0.42, 0.44, 0.48], kufe = [0.20, 0.20, 0.22];
    // Rumpf: Kabine, Nase, Cockpit-Fenster.
    box(-0.60, 0.60, 0.70, 1.70, -1.10, 1.10, farbe);
    box(-0.50, 0.50, 0.90, 1.55, 1.10, 1.75, farbe);
    box(-0.42, 0.42, 1.22, 1.58, 0.30, 1.55, glas);
    // Heckausleger (Boom) und Seitenleitwerk.
    box(-0.16, 0.16, 1.02, 1.34, -4.30, -1.05, farbe);
    box(-0.05, 0.05, 1.02, 2.05, -4.62, -4.10, metall);
    box(-0.05, 0.05, 1.38, 1.72, -4.46, -4.30, dunkel);
    // Hauptrotor-Mast.
    box(-0.08, 0.08, 1.70, 2.02, -0.08, 0.08, metall);
    // Heckrotor (stehend, seitlich am Leitwerk) - bleibt stehen (Nur der Hauptrotor dreht sich).
    box(-0.05, 0.05, 1.40, 1.68, -4.44, -4.28, metall);
    // Kufen: zwei Schienen + Streben.
    box(-0.85, -0.74, 0.10, 0.18, -1.00, 0.90, kufe);
    box(0.74, 0.85, 0.10, 0.18, -1.00, 0.90, kufe);
    box(-0.72, -0.66, 0.18, 0.72, -0.78, -0.70, kufe);
    box(-0.72, -0.66, 0.18, 0.72, 0.62, 0.70, kufe);
    box(0.66, 0.72, 0.18, 0.72, -0.78, -0.70, kufe);
    box(0.66, 0.72, 0.18, 0.72, 0.62, 0.70, kufe);
    const pu = vfPuffer(gl, a); pu.daten = a; return pu;   // v1.7.95: Daten fuer das Wrack
  }
  // Die drehenden Hauptrotorblätter (flaches Kreuz) als eigener Puffer, damit sie sich drehen können.
  function vfHubRotorBauen(gl) {
    const a = [];
    const box = (x0, x1, y0, y1, z0, z1, f) => {
      const s = (k) => [f[0] * k, f[1] * k, f[2] * k];
      const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      const fl = [[4, 5, 6, 7, 1.0], [1, 0, 3, 2, 0.55], [0, 4, 7, 3, 0.75], [5, 1, 2, 6, 0.75], [3, 7, 6, 2, 1.15], [0, 1, 5, 4, 0.4]];
      fl.forEach(([p, q, r, u, k]) => [p, q, r, p, r, u].forEach((i) => a.push(v[i][0], v[i][1], v[i][2], ...s(k))));
    };
    const rotor = [0.05, 0.05, 0.06];
    box(-2.30, 2.30, 2.00, 2.09, -0.09, 0.09, rotor);   // Blatt laengs (x)
    box(-0.09, 0.09, 2.00, 2.09, -2.30, 2.30, rotor);   // Blatt quer (z)
    const pu = vfPuffer(gl, a); pu.daten = a; return pu;   // v1.7.95: Daten fuer das Wrack
  }
  // v1.6.27 (Issue #15): Das TREX-700-Modell (img/vf/hub.bin, aus tools/blend_to_vf.py) nachladen.
  // Der Kasten (vfHubschrauberBauen) ist der sofortige Fallback; sobald die Daten da sind, werden Rumpf
  // und Rotor ersetzt. Die Daten sind schon in App-Koordinaten und -Einheiten (siehe hub.json): je Ecke
  // x y z r g b (Float32), Body und Rotor getrennt, damit der Rotor weiter um die Hochachse dreht.
  let vfHubModell = null;
  function vfHubModellLaden(gl) {
    if (vfHubModell && vfHubModell.gl === gl) return;   // schon fuer diesen Grafikkontext
    vfHubModell = { gl };
    fetch('img/vf/hub.bin').then((r) => { if (!r.ok) throw new Error('hub.bin ' + r.status); return r.arrayBuffer(); })
      .then((bin) => {
        if (bin.byteLength < 8) throw new Error('hub.bin zu kurz');
        const dv = new DataView(bin);
        const bodyEcken = dv.getUint32(0, true), rotorEcken = dv.getUint32(4, true);
        if (bin.byteLength < 8 + (bodyEcken + rotorEcken) * 24) throw new Error('hub.bin unvollstaendig');
        const bodyF = new Float32Array(bin, 8, bodyEcken * 6);
        const rotorF = new Float32Array(bin, 8 + bodyEcken * 24, rotorEcken * 6);
        if (!VF.aktiv || VF.gl !== gl) return;
        // v1.6.58 GEMELDET: "Beim RC Heli dreht sich der Heckrotor nicht." Er steckt im Rumpf (hub.bin hat nur Rumpf und
        // Hauptrotor). Seine Blaetter liegen seitlich am Heckende (Dreiecksmitte x > 0,17, z < -3,25, Modelleinheiten):
        // die kommen in einen eigenen Puffer und drehen um die Querachse durch die Nabe (VF_HUB_HECK_NABE).
        const rumpf = [], heck = [];
        for (let i = 0; i < bodyF.length; i += 18) {
          const cx = (bodyF[i] + bodyF[i + 6] + bodyF[i + 12]) / 3, cz = (bodyF[i + 2] + bodyF[i + 8] + bodyF[i + 14]) / 3;
          const ziel = cx > 0.17 && cz < -3.25 ? heck : rumpf;
          for (let k = 0; k < 18; k++) ziel.push(bodyF[i + k]);
        }
        VF.auto = vfPuffer(gl, heck.length ? rumpf : bodyF);
        VF.hubHeck = heck.length ? vfPuffer(gl, heck) : null;
        VF.hubRotor = vfPuffer(gl, rotorF);
        // v1.7.95: die Ecken bleiben fuer das Wrack (vfHubWrackBauen) im Speicher.
        VF.auto.daten = heck.length ? rumpf : bodyF; if (VF.hubHeck) VF.hubHeck.daten = heck; VF.hubRotor.daten = rotorF;
        VF.hubTrex = true;
      }).catch(() => { /* Kasten bleibt */ });
  }
  // Weltmatrix des Hubschraubers: x/y in der Bahnebene, z = Hoehe (Welt +y), dazu Gier (h),
  // Nicken (um die Querachse) und Rollen (um die Laengsachse) - wie das Auto, nur mit Hoehe.
  function vfHubLage(x, y, h, z, roll, pitch) {
    // Vorzeichen: +pitch (Eingabe vor) neigt die Nase nach vorn (vfRx senkt +z), +roll (Eingabe rechts)
    // rollt nach rechts, also rechts tiefer. Im Modell ist +x die LINKe Seite (Modell +z = vorn, +y = oben,
    // rechtshaendig), vfRz(+roll) hebt deshalb die linke Seite - das ist genau das "rechts tiefer".
    return vfKette(vfT(x, z, y), vfRy(Math.PI - h * Math.PI / 180), vfRx(pitch), vfRz(roll));
  }
  // Matrizen (spaltenweise, wie WebGL sie will).
  function vfPerspektive(fovy, asp, n, f) {
    const t = 1 / Math.tan(fovy / 2);
    return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0];
  }
  function vfBlick(e, z, u) {
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const f = norm(sub(z, e)), s = norm(kreuz(f, u)), v = kreuz(s, f);
    return [s[0], v[0], -f[0], 0, s[1], v[1], -f[1], 0, s[2], v[2], -f[2], 0,
            -(s[0] * e[0] + s[1] * e[1] + s[2] * e[2]), -(v[0] * e[0] + v[1] * e[1] + v[2] * e[2]), f[0] * e[0] + f[1] * e[1] + f[2] * e[2], 1];
  }
  function vfMal(a, b) {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  }
  // a * b nach o (Float32Array(16), fest je Programm): fuer die Matrizen je Teil und Bild.
  function vfMalIn(o, a, b) {
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
  // ---- HOEHE (aus PR 4 von gnen54: Toernerschleife 2.0 mit Bruecke) ----------------------------------
  // Die Mittellinie traegt je Punkt eine Hoehe z (sonst 0). Gebraucht wird sie nur an erhoehten Stuecken; dort liegen
  // Bruecke und Unterfuehrung am selben Kartenort. Unterschieden wird ueber die Fahrtrichtung: wer laengs der Bruecke
  // faehrt (oder rueckwaerts), ist oben; die Strasse darunter kreuzt schraeg. Das eigene Auto nimmt seinen Bahnpunkt
  // (VF.idx), das ist eindeutig.
  function vfHoeheVorbereiten() {
    const P = VF.pts, n = P ? P.length : 0, seg = [];
    for (let i = 0; i + 1 < n; i++) {
      if (!((P[i].z || 0) > 0 || (P[i + 1].z || 0) > 0)) continue;
      const dx = P[i + 1].x - P[i].x, dy = P[i + 1].y - P[i].y, l = Math.hypot(dx, dy) || 1;
      seg.push({ i, ax: P[i].x, ay: P[i].y, ex: dx / l, ey: dy / l, l, z0: P[i].z || 0, z1: P[i + 1].z || 0 });
    }
    // v1.8.70: echte Strecke - keine Bruecke, aber VF.hoehe gesetzt (leer), damit alle Stellen mit "VF.hoehe ? vfHz(...)" die
    // Gelaendehoehe nehmen (vfHz und vfHzSpieler fragen dann das Raster).
    VF.hoehe = seg.length ? seg : (VF.gel ? [] : null);
  }
  const VF_HZ_NULL = { z: 0, p: 0 };
  function vfHzSeg(sg, x, y, vor) {
    const t = Math.max(0, Math.min(1, ((x - sg.ax) * sg.ex + (y - sg.ay) * sg.ey) / sg.l));
    const p = Math.atan2(sg.z1 - sg.z0, sg.l);
    return { z: sg.z0 + (sg.z1 - sg.z0) * t, p: vor ? p : -p };
  }
  function vfHz(x, y, h) {
    if (VF.gel) return vfGelHz(x, y, h);   // v1.8.70: echte Strecke
    if (!VF.hoehe) return VF_HZ_NULL;
    const r = h * Math.PI / 180, fx = Math.sin(r), fy = -Math.cos(r);
    let best = null, bq = vfHalbW() + TRACK_KERB_W + VF_AUTO.B;
    for (const sg of VF.hoehe) {
      const t = ((x - sg.ax) * sg.ex + (y - sg.ay) * sg.ey) / sg.l;
      if (t < -0.3 || t > 1.3) continue;
      const q = Math.abs((x - sg.ax) * -sg.ey + (y - sg.ay) * sg.ex);
      const c = fx * sg.ex + fy * sg.ey;
      if (q < bq && Math.abs(c) > 0.6) { bq = q; best = { sg, vor: c > 0 }; }
    }
    return best ? vfHzSeg(best.sg, x, y, best.vor) : VF_HZ_NULL;
  }
  // Eigenes Auto: ueber den Bahnpunkt (auch quer stehend auf der Bruecke eindeutig).
  function vfHzSpieler() {
    if (VF.gel) return vfGelHz(VF.x, VF.y, VF.h);   // v1.8.70: echte Strecke
    if (!VF.hoehe || !VF.pts) return VF_HZ_NULL;
    const i = VF.idx || 0, n = VF.pts.length;
    let best = null, bd = Infinity;
    for (const sg of VF.hoehe) {
      const d = Math.min(Math.abs(sg.i - i), n - Math.abs(sg.i - i));
      if (d < bd) { bd = d; best = sg; }
    }
    if (!best || bd > 2) return VF_HZ_NULL;
    const r = VF.h * Math.PI / 180;
    return vfHzSeg(best, VF.x, VF.y, Math.sin(r) * best.ex - Math.cos(r) * best.ey >= 0);
  }
  // Weltlage des Autos: Drehung um y, sodass lokal +z in Fahrtrichtung (sin h, -cos h) zeigt. Auf der Bruecke
  // (VF.hoehe) dazu die Hoehe und die Neigung der Rampe.
  function vfLage(x, y, h) {
    const th = Math.PI - h * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
    const H = VF.hoehe ? (x === VF.x && y === VF.y ? vfHzSpieler() : vfHz(x, y, h)) : VF_HZ_NULL;
    const m = [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, H.z, y, 1];
    const mp = H.p ? vfMal(m, vfRx(-H.p)) : m;
    // v1.8.70: Querneigung (H.r > 0 = rechte Seite hoeher). Lokal +x ist links, vfRz(+a) hebt die linke Seite.
    return H.r ? vfMal(mp, vfRz(-H.r)) : mp;
  }
  const VF_EINS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const VF_OBEN = [0, 1, 0], VF_WEISS = [1, 1, 1], VF_GLAS_TINT = [0.18, 0.22, 0.27];
  // v1.8.13 BESTELLT (Luuke42/omegasim #22, gnen54): "die Scheiben der Fahrzeuge sind zu dunkel. So kann man nicht gescheit
  // fahren. Ein guter Wert sind 18% Toenung." Deckkraft der getoenten Scheiben von aussen gesehen (Alpha der Glasteile);
  // bisher fest 86 %. Vorgabe bleibt 86 %, Optionen > Darstellung > Scheibentoenung.
  const VF_SCHEIBE_STORE = 'omegasim-vf-scheibentoenung';
  const VF_SCHEIBE_WERTE = [0.18, 0.35, 0.6, 0.86];
  // v1.8.13: Vorgabe bleibt das bisherige Glas (86 %), 18 % ist waehlbar.
  const VF_SCHEIBE_VORGABE = 0.86;
  function vfScheibenToenung() {
    try { const v = parseFloat(localStorage.getItem(VF_SCHEIBE_STORE)); return VF_SCHEIBE_WERTE.indexOf(v) >= 0 ? v : VF_SCHEIBE_VORGABE; } catch (e) { return VF_SCHEIBE_VORGABE; }
  }

  // ---- Fahren (rein, fuer den Selbsttest ohne Bild) -------------------------------------------
  // Ein Schritt: Tempo (ECHTE km/h des Modellautos, wie physEngine.state.speedKmh - die Anzeige ist
  // das mal REAL_SCALE), Lenkbefehl (-1..1), dt (s). Liefert die neue Lage.
  // v1.1.3 GEMELDET: "Die Tasten funktionieren, aber das Auto bewegt sich nicht." Hier stand zusaetzlich
  // "/ REAL_SCALE" - das Auto fuhr 74-mal zu langsam und schien zu stehen.
  function vfSchritt(lage, kmh, lenk, dt, grip) {
    const v = Math.abs(kmh) / 3.6 * 100 * TRACK_UNITS_PER_CM * Math.sign(kmh || 1);   // Einheiten/s
    const delta = Math.max(-1, Math.min(1, lenk)) * VF_RAD_GRAD * Math.PI / 180;
    let w = Math.abs(v) > 1e-6 ? v * Math.tan(delta) / VF_ACHSE : 0;               // rad/s (Einspurmodell)
    const aMax = VF_MU * (grip === undefined ? 1 : grip) * 9.81 * 100 * TRACK_UNITS_PER_CM;   // Einheiten/s^2
    const wMax = Math.abs(v) > 1 ? aMax / Math.abs(v) : Infinity;                 // Haftgrenze
    w = Math.max(-wMax, Math.min(wMax, w));
    const h = lage.h + w * dt * 180 / Math.PI;
    const r = h * Math.PI / 180;
    return { x: lage.x + Math.sin(r) * v * dt, y: lage.y - Math.cos(r) * v * dt, h, w };
  }
  // ---- FAHRMODELL WIE IN ACC (v1.1.3) --------------------------------------------------------
  // BESTELLT: "besseres Handling (eher wie Assetto Corsa Competizione)". Ein dynamisches Einspurmodell
  // eines GT3 in Originalgroesse - die Physik der App rechnet ohnehin in GT3-Tempo (Anzeige = echtes
  // Tempo mal REAL_SCALE), und die Gierrate ist bei massstabsgleicher Verkleinerung dieselbe, also
  // laeuft das Modell in Originalgroesse und nur der Weg wird verkleinert.
  //   Reifen: Pacejka Fy = D sin(C atan(B a)), D aus Reibwert mal Radlast
  //   Radlast: statisch plus Laengsverlagerung m * ax * h / L (Bremsen belastet vorn, Gas hinten)
  //   Reibkreis: Antrieb nimmt hinten Seitenkraft, Bremsen vorn (75 %) und hinten (25 %); ABS und
  //   Traktionskontrolle lassen jeweils einen Rest. Hinten mehr Griff (breitere Reifen, Abtrieb), so
  //   bleibt das Auto am Limit leicht untersteuernd, wie ein GT3 ab Werk.
  // Daraus folgen von selbst: Untersteuern am Kurveneingang mit zu viel Tempo, Trail-Braking (leicht
  // bremsen dreht das Auto ein), Uebersteuern unter Vollgas am Ausgang, Gegenlenken faengt es.
  // Unter 3 m/s rein kinematisch (kein Rutschen im Stand).
  const VF_GT3 = { m: 1300, Iz: 2300, a: 1.20, b: 1.50, h: 0.38, muV: 1.60, muH: 2.05, BV: 9.0, BH: 11.0, C: 1.35,
                   lenkGrad: 16, bremsVorn: 0.75, antriebMax: 7.0, tc: 0.60, abs: 0.80, lastEmpf: 0.15, yawDamp: 1.5 };
  // z: { vy (m/s, rechts +), r (rad/s, rechts +) }, vx (m/s), ax (m/s^2 Laengsbeschleunigung, aus der
  // Laengs-G der App), antrieb (0..1 Gasanteil), lenk (-1..1), mu (Griff-Faktor).
  // P: Fahrprofil (VF_GT3 oder vfPhysikAus() eines Autos). kV/kH: Abtrieb je Achse in N je (m/s)^2.
  // muVorn (v1.5.101, H5): zusaetzlicher Faktor nur fuer den Griff der Vorderachse (dreckige Luft hinter einem Auto).
  function vfDynamik(z, vx, ax, antrieb, lenk, dt, mu, P, muVorn) {
    P = P || VF_GT3;
    // v1.8.13 BESTELLT: LibreCorsa als Zweispurmodell (vier Reifen, Gierdynamik), siehe vfLcDynamik.
    if (P.zweispur) { const n = Math.max(1, Math.ceil(dt / 0.004)); for (let i = 0; i < n; i++) vfLcDynamik(z, vx, ax, antrieb, lenk, dt / n, mu, P, muVorn); return z; }
    const g = 9.81, L = P.a + P.b;
    const delta = Math.max(-1, Math.min(1, lenk)) * P.lenkGrad * Math.PI / 180;
    // v1.5.155: Scheitelwinkel je Achse (Schraeglauf bei maximaler Seitenkraft) - daraus die
    // Reifenausnutzung fuer das Quietschen: 1 = am Scheitel, darueber rutscht die Achse
    // (Unter-/Uebersteuern).
    const spV = Math.tan(Math.PI / (2 * P.C)) / P.BV, spH = Math.tan(Math.PI / (2 * P.C)) / P.BH;
    if (vx < 3) {
      z.vy = 0; z.r = vx * Math.tan(delta) / L; z.aV = 0; z.aH = 0; z.nutzung = 0;
      return z;
    }
    const f = mu === undefined ? 1 : mu;
    const dFz = P.m * Math.max(-12, Math.min(8, ax)) * P.h / L;
    // Abtrieb waechst mit dem Quadrat des Tempos (gedeckelt bei 90 m/s).
    const va = Math.min(vx, 90) * Math.min(vx, 90);
    // Lastempfindlichkeit: der Reibwert sinkt mit der Radlast. Das haelt ein Auto unter Last
    // gutmuetig, weil die entlastete Achse relativ mehr Griff behaelt.
    const fz0V = P.m * g * P.b / L, fz0H = P.m * g * P.a / L;
    const fzV = Math.max(800, fz0V - dFz + (P.kV || 0) * va), fzH = Math.max(800, fz0H + dFz + (P.kH || 0) * va);
    const maxV = P.muV * f * (muVorn === undefined ? 1 : muVorn) * fzV * (1 - P.lastEmpf * (fzV / fz0V - 1));
    const maxH = P.muH * f * fzH * (1 - P.lastEmpf * (fzH / fz0H - 1));
    const brems = ax < 0 ? P.m * -ax : 0;
    // ABS und Traktionskontrolle wie im GT3: beide lassen dem Reifen einen Rest Seitenkraft.
    const fxV = Math.min(P.abs * maxV, P.bremsVorn * brems);
    // v1.6.25 Drift: Driftwinkel-Grenze - ab P.driftGrenze Grad Schwimmwinkel (letzter Takt) nimmt die Traktionsgrenze
    // ab (bis 30 %), die Hinterachse bekommt wieder Seitenfuehrung. So dreht sich das Auto unter Vollgas nicht ein.
    let tcE = P.tc;
    if (P.driftGrenze) { const be = Math.abs(Math.atan2(z.vy, vx)) * 180 / Math.PI; tcE = P.tc * Math.max(0.3, Math.min(1, 1 - (be - P.driftGrenze) / 15)); }
    const fxH = Math.min((ax < 0 ? P.abs : tcE) * maxH,
      ax < 0 ? (1 - P.bremsVorn) * brems : Math.max(0, antrieb) * P.m * P.antriebMax);
    const dV = Math.sqrt(maxV * maxV - fxV * fxV);
    let dH = Math.sqrt(maxH * maxH - fxH * fxH);
    // v1.6.37 Drift GEMELDET: "it shouldn't automatically revert back if I don't accelerate". Ohne Gas bekam die
    // Hinterachse sofort ihren vollen Seitengriff zurueck und schnappte gerade. Jetzt (P.griffTau): ist der Wagen quer
    // (Schwimmwinkel > 8 Grad) und das Gas weg, bleibt der Hintergriff bei P.gleitOhneGas und kehrt nur mit der
    // Zeitkonstante P.griffTau zurueck; weniger Griff (Gas, Grenze) gilt sofort.
    if (P.griffTau) {
      let soll = maxH > 0 ? dH / maxH : 1;
      if (P.gleitOhneGas && antrieb <= 0.15 && Math.abs(Math.atan2(z.vy, vx)) > 0.14) soll *= P.gleitOhneGas;
      const ist = z.griffH === undefined ? soll : z.griffH;
      z.griffH = (soll < ist || antrieb > 0.15) ? soll : ist + (soll - ist) * Math.min(1, dt / P.griffTau);
      dH = maxH * z.griffH;
    }
    const schritte = Math.max(1, Math.ceil(dt / 0.002));
    const h = dt / schritte;
    const lmax = P.lenkGrad * Math.PI / 180;
    for (let i = 0; i < schritte; i++) {
      // v1.6.25 Drift: RC-Gyro im Ratenmodus - lenkt gegen die Gierrate, Verstaerkung waechst ab P.gyroV m/s mit dem Tempo.
      const dl = P.gyro ? Math.max(-lmax, Math.min(lmax, delta - P.gyro * Math.max(1, vx / (P.gyroV || 10)) * z.r)) : delta;
      const aV = Math.atan2(z.vy + P.a * z.r, vx) - dl;
      const aH = Math.atan2(z.vy - P.b * z.r, vx);
      const fyV = -dV * Math.sin(P.C * Math.atan(P.BV * aV));
      const fyH = -dH * Math.sin(P.C * Math.atan(P.BH * aH));
      z.vy += h * ((fyV * Math.cos(dl) + fyH) / P.m - vx * z.r);
      z.r += h * ((P.a * fyV * Math.cos(dl) - P.b * fyH) / P.Iz - (P.yawDamp || 0) * z.r);
      z.lenkGyro = dl;
      z.aV = aV; z.aH = aH;
    }
    z.vy = Math.max(-vx, Math.min(vx, z.vy));
    z.r = Math.max(-5, Math.min(5, z.r));
    z.nutzung = Math.max(Math.abs(z.aV) / spV, Math.abs(z.aH) / spH);
    return z;
  }
  // ---- LIBRECORSA ZWEISPURMODELL (v1.8.13, WIP) ----------------------------------------------------------
  // BESTELLT: "Uebersteuern im virtuellen Fahren und Reifenquietschen sollen moeglich sein, und zwar im LibreCorsa-Modus.
  // Es soll sich moeglichst wie Assetto Corsa Competizione anfuehlen." Bis 1.8.12 war LibreCorsa das Einspurmodell von
  // vfDynamik (zwei Achsen, ein Reifen je Achse). Jetzt vier Reifen (Zweispur), der Rest der Fahrt (Laengsbewegung, Tempo)
  // bleibt wie bei den anderen Gefuehlen aus der App-Physik:
  //   - Radlast je Rad: statisch plus Abtrieb je Achse, Laengsverlagerung (Bremsen belastet vorn, Gas und Gaswegnehmen
  //     verschieben Last) und Querverlagerung ueber die Spur (Wanklast, Anteil vorn P.rollV, mit 0,06 s Aufbauverzoegerung,
  //     damit ein Lastwechsel nicht schlagartig kommt). Die Radlast steuert den Griff mit Lastempfindlichkeit (P.lastEmpf):
  //     das entlastete Innenrad hat relativ mehr, die Achse insgesamt aber weniger Griff als die Summe der statischen Raeder.
  //   - Schraeglauf je Rad aus Schwimmwinkel und Gierrate (Radgeschwindigkeit am Radort), Ackermann-Einschlag vorn,
  //     Reifenkurve nach Pacejka (Spitze und Abfall: ueber dem Scheitel nimmt die Seitenkraft ab) mit Einlaufverzoegerung
  //     (Relaxationslaenge P.relax: die Reifenkraft folgt dem Schraeglauf erst nach einer Laenge Weg).
  //   - Kombinierter Schlupf je Rad (Reibellipse): Seitenkraft mal Wurzel aus 1 minus (Laengskraft / Spitzenkraft) im Quadrat,
  //     mit Rest 18 % beim durchdrehenden oder blockierenden Rad (Gleitreibung).
  //   - Heckantrieb: Antriebskraft min(Fmax, Leistung / Tempo), je Hinterrad die Haelfte, Sperre (P.sperre: ein Teil des
  //     Ueberschusses eines durchdrehenden Rades geht ans andere). Gaswegnehmen: Motorbremse nur hinten.
  //   - ABS und Traktionskontrolle in Stufen 0..10 wie die Fahrhilfen im ACC (Optionen > Virtuell): ABS-Stufe begrenzt die
  //     Bremskraft je Rad auf 1,25 - 0,07 s mal die Spitzenkraft (Stufe 0 = blockiert), TC-Stufe die Antriebskraft je
  //     Hinterrad auf 1,30 - 0,12 s mal die Spitzenkraft (Stufe 0 = Durchdrehen frei; ab etwa Stufe 4 bleibt Seitengrip).
  //   - Randstein: ein Rad-Seiten-Stoss entlastet die Raeder der Randsteinseite kurz (Heck schnappt) und rattert.
  // Ergebnis: Leistungsuebersteuern am Kurvenausgang bei niedriger TC, Lastwechsel-Uebersteuern beim Gaswegnehmen in
  // schnellen Kurven, Gegenlenken faengt es. Ausgabe je Rad in z.rad[0..3] (VL, VR, HL, HR): Schraeglauf, Schlupf,
  // Gleitgeschwindigkeit der Aufstandsflaeche (fuer das Quietschen), Ausnutzung. LC-ZWEISPUR-ANFANG
  const VF_LC_TC_STORE = 'omegasim-vf-lc-tc', VF_LC_ABS_STORE = 'omegasim-vf-lc-abs';
  const VF_LC_STUFE_VORGABE = 5;   // v1.8.45: 5 statt 4 (BESTELLT: besser kontrollierbar)
  let vfLcStufenCache = null;
  function vfLcStufen() {
    if (vfLcStufenCache === null) {
      const lies = (k) => { try { const v = localStorage.getItem(k); const n = v === null ? NaN : +v; return n >= 0 && n <= 10 ? Math.round(n) : VF_LC_STUFE_VORGABE; } catch (e) { return VF_LC_STUFE_VORGABE; } };
      vfLcStufenCache = { tc: lies(VF_LC_TC_STORE), abs: lies(VF_LC_ABS_STORE) };
    }
    return vfLcStufenCache;
  }
  function vfLcStufeSetzen(art, n) {
    n = Math.max(0, Math.min(10, Math.round(n)));
    try { localStorage.setItem(art === 'tc' ? VF_LC_TC_STORE : VF_LC_ABS_STORE, String(n)); } catch (e) { /* privat */ }
    vfLcStufenCache = null;
    return n;
  }
  function vfLcTcCap(s) { return 1.30 - 0.12 * s; }
  function vfLcAbsCap(s) { return 1.25 - 0.07 * s; }
  function vfLcRad() { return { x: 0, y: 0, al: 0, alL: 0, fz: 0, d: 0, fx: 0, fy: 0, kap: 0, gleit: 0, nutz: 0, sq: 0, spur: 0 }; }
  function vfLcDynamik(z, vx, ax, antrieb, lenk, dt, mu, P, muVorn) {
    const g = 9.81, L = P.a + P.b, tw = P.spur || 1.64, hs = tw / 2;
    const dMax = P.lenkGrad * Math.PI / 180, delta = Math.max(-1, Math.min(1, lenk)) * dMax;
    if (!z.rad) z.rad = [vfLcRad(), vfLcRad(), vfLcRad(), vfLcRad()];
    const R = z.rad;
    R[0].x = P.a; R[0].y = -hs; R[1].x = P.a; R[1].y = hs; R[2].x = -P.b; R[2].y = -hs; R[3].x = -P.b; R[3].y = hs;
    const CH = P.CH || P.C, spV = Math.tan(Math.PI / (2 * P.C)) / P.BV, spH = Math.tan(Math.PI / (2 * CH)) / P.BH;
    if (vx < 3) {
      z.vy = 0; z.r = vx * Math.tan(delta) / L; z.aV = 0; z.aH = 0; z.nutzung = 0; z.ayS = 0;
      for (let i = 0; i < 4; i++) { const w = R[i]; w.al = 0; w.alL = 0; w.kap = 0; w.gleit = 0; w.nutz = 0; w.sq = 0; w.fx = 0; w.fy = 0; }
      return z;
    }
    const f = mu === undefined ? 1 : mu, fV = f * (muVorn === undefined ? 1 : muVorn);
    const stf = vfLcStufen(), tcCap = vfLcTcCap(stf.tc), absCap = vfLcAbsCap(stf.abs);
    // Laengs: Last aus der App-Beschleunigung; ohne Gas wirkt die Motorbremse (Verzoegerung wie ein GT3 im Schub).
    const schub = antrieb < 0.05 && ax > -3;
    const axE = schub ? Math.min(ax, -(P.motorBremse + 0.0007 * vx * vx)) : ax;
    const dFz = P.m * Math.max(-12, Math.min(8, axE)) * P.h / L;
    const va = Math.min(vx, 90) * Math.min(vx, 90);
    const fz0V = P.m * g * P.b / L, fz0H = P.m * g * P.a / L;
    const fzV = Math.max(800, fz0V - dFz + (P.kV || 0) * va), fzH = Math.max(800, fz0H + dFz + (P.kH || 0) * va);
    const brems = ax < 0 ? P.m * -ax : 0;
    const antr = Math.max(0, antrieb) * Math.min(P.fAntrieb, P.leistung / Math.max(vx, 5));
    const ebr = schub ? P.m * P.motorBremse : 0;
    const gripH = P.muH * f, gripV = P.muV * fV;
    const h = dt, lagK = 1 - Math.exp(-h / 0.06);
    // Randstein: Seitenwahl vom Rahmen (z.kerbSeite +1 rechts, -1 links, 0 keine); Anstieg loest den Stoss aus.
    const ks = z.kerbSeite || 0;
    if (ks && !z.kerbVor) z.kerbStoss = 1;
    z.kerbVor = ks;
    z.kerbStoss = (z.kerbStoss || 0) * Math.exp(-h / 0.12);
    if (ks) z.kerbPh = ((z.kerbPh || 0) + h * 26) % 1;
    const kerbF = (seite, hinten) => {
      if (!ks || seite !== ks) return 1;
      return Math.max(0.4, 1 + P.kerbAmp * Math.sin(z.kerbPh * 6.2832) - (hinten ? P.kerbStossH : P.kerbStossV) * (z.kerbStoss || 0));
    };
    // Querverlagerung aus der verzoegerten Querbeschleunigung.
    z.ayS = (z.ayS || 0) + (vx * z.r - (z.ayS || 0)) * lagK;
    const dQ = P.m * z.ayS * P.h / tw, sV = P.rollV;
    const fzW = [fzV / 2 + sV * dQ, fzV / 2 - sV * dQ, fzH / 2 + (1 - sV) * dQ, fzH / 2 - (1 - sV) * dQ];
    const fz0W = [fz0V / 2, fz0V / 2, fz0H / 2, fz0H / 2];
    const seitenW = [-1, 1, -1, 1];
    const dl = [0, 0, 0, 0];
    {   // Ackermann (rechts = +): das kurveninnere Rad schlaegt mehr ein
      const tn = Math.tan(delta);
      dl[0] = Math.atan(L * tn / (L + hs * tn)); dl[1] = Math.atan(L * tn / (L - hs * tn));
    }
    let Fy = 0, Mz = 0, Fxy = 0, Fyy = 0;
    for (let i = 0; i < 4; i++) {
      const w = R[i], vorn = i < 2;
      let fz = fzW[i] * kerbF(seitenW[i], !vorn);
      fz = Math.max(0.08 * fz0W[i], fz);
      const sens = Math.max(0.45, 1 - P.lastEmpf * (fz / fz0W[i] - 1));
      const D = (vorn ? gripV : gripH) * fz * sens;
      w.fz = fz; w.d = D;
      const vxw = vx - z.r * w.y, vyw = z.vy + z.r * w.x;
      const vb = Math.hypot(vxw, vyw);
      w.al = Math.atan2(vyw, vxw) - dl[i];
      w.alL += (w.al - w.alL) * (1 - Math.exp(-Math.max(2, vxw) * h / P.relax));
      w.vb = vb;
    }
    // Laengskraefte je Rad: Bremse vorn und hinten (ABS-Deckel), hinten Antrieb mit TC-Deckel und Sperre.
    const bV = P.bremsVorn * brems / 2, bH = (1 - P.bremsVorn) * brems / 2;
    for (let i = 0; i < 2; i++) { const w = R[i]; w.fxw = -Math.min(bV, absCap * w.d); w.fxSoll = -bV; }
    const dA = antr / 2;
    let fl = Math.min(dA, tcCap * R[2].d), fr = Math.min(dA, tcCap * R[3].d);
    const ueber = (dA - fl) + (dA - fr);
    if (ueber > 0) { fl += Math.min(Math.max(0, tcCap * R[2].d - fl), P.sperre * ueber); fr += Math.min(Math.max(0, tcCap * R[3].d - fr), P.sperre * ueber); }
    const hinten = [fl, fr];
    for (let i = 2; i < 4; i++) {
      const w = R[i];
      w.fxSoll = hinten[i - 2] - ebr / 2;
      const brk = Math.min(bH, absCap * w.d);
      w.fxw = (antr > 0 ? hinten[i - 2] : -ebr / 2) - brk;
      w.fxSoll -= bH;
    }
    for (let i = 0; i < 4; i++) {
      const w = R[i], vorn = i < 2, D = w.d;
      const gleiten = Math.abs(w.fxw) > D;                       // durchdrehendes oder blockierendes Rad
      const fxE = Math.max(-D, Math.min(D, w.fxw));
      const kx = Math.abs(fxE) / Math.max(1, D);
      const lat = gleiten ? 0.18 : Math.max(0.18, Math.sqrt(Math.max(0, 1 - kx * kx)));
      const B = vorn ? P.BV : P.BH;
      const fy = -D * Math.sin((vorn ? P.C : CH) * Math.atan(B * w.alL)) * lat;
      const fxK = gleiten ? Math.sign(fxE) * D * 0.92 : fxE;
      w.fx = fxK; w.fy = fy;
      // Schlupf und Gleitgeschwindigkeit der Aufstandsflaeche (fuer das Quietschen)
      const r0 = Math.min(0.999, kx);
      w.kap = gleiten ? 0.127 + Math.min(0.5, (Math.abs(w.fxw) / Math.max(1, D) - 1) * 0.9) : Math.tan(Math.asin(r0) / 1.65) / 11;
      w.gleit = Math.hypot(w.kap * w.vb, w.vb * Math.sin(w.al));
      w.nutz = Math.hypot(Math.abs(w.alL) / (vorn ? spV : spH), kx);
      w.sq = Math.hypot(Math.abs(w.alL) / 0.096, w.kap / 0.12);   // Quietschmass: Schraeglauf 5,5 Grad oder Laengsschlupf 0,12 = 1
      const c = Math.cos(dl[i]), s = Math.sin(dl[i]);
      const fxb = fxK * c - fy * s, fyb = fxK * s + fy * c;
      Fy += fyb; Mz += w.x * fyb - w.y * fxb;
      Fxy += -fy * s; Fyy += fy * c;
    }
    z.vy += h * (Fy / P.m - vx * z.r);
    z.r += h * (Mz / P.Iz - (P.yawDamp || 0) * z.r);
    // Reibung der Reifen entlang der Bewegungsrichtung (Rutschen kostet Tempo), nur der Teil aus Seitenkraeften
    const vbg = Math.hypot(vx, z.vy);
    z.scrub = Math.max(0, -(Fxy * vx + Fyy * z.vy) / (P.m * Math.max(1, vbg)));
    z.vy = Math.max(-vx, Math.min(vx, z.vy));
    z.r = Math.max(-5, Math.min(5, z.r));
    z.lenkGyro = delta;
    z.aV = (R[0].al + R[1].al) / 2; z.aH = (R[2].al + R[3].al) / 2;
    z.nutzung = Math.max(Math.abs(z.aV) / spV, Math.abs(z.aH) / spH);
    return z;
  }
  // LC-ZWEISPUR-ENDE
  // ---- DAS AUTO AUS SPEED DREAMS (v1.1.9) ------------------------------------------------------
  // BESTELLT: "Baue das v5r Auto aus Speeddreams ein. Das Auto soll auch Lichter und Bremslichter haben
  // und sich beim Lenken, Gas geben und Bremsen entsprechend verhalten durch Neigung ueber simulierte
  // Stossdaempfer." Der Vulture V5R (ls1-vulture-v5r, Free Art License 1.3 fuer Modell und Texturen,
  // Fahrzeugdaten GPL-2.0-or-later), umgewandelt mit tools/sd_auto.py nach
  // img/autos/v5r/: Modell ohne Innenraum, Rad, Lichtorte und die Fahrzeugdaten aus der .xml. Laengen in
  // Metern, im Auto +x links, +y oben, +z vorn; gezeichnet mal VF_AUTO.L / Laenge (so lang wie der Kasten).
  const VF_AUTO_STORE = 'omegasim-vf-auto';
  const VF_MODELL_PFADE = { v5r: 'img/autos/v5r/', lynx220: 'img/autos/lynx220/', fmcgt4: 'img/autos/fmcgt4/', boxer96: 'img/autos/boxer96/', kaefer: 'img/autos/kaefer/', spider: 'img/autos/spider/', caravelle: 'img/autos/caravelle/', audirs5: 'img/autos/audirs5/', cavallo360: 'img/autos/cavallo360/', nsx: 'img/autos/nsx/', spirit300: 'img/autos/spirit300/', archerr9: 'img/autos/archerr9/', morley900: 'img/autos/morley900/', vortexgt: 'img/autos/vortexgt/', kongei: 'img/autos/kongei/', carson96: 'img/autos/carson96/', fmccentre04: 'img/autos/fmccentre04/', saxxon: 'img/autos/saxxon/', p992gt3r: 'img/autos/p992gt3r/', mustanggt3: 'img/autos/mustanggt3/', formel26: 'img/autos/formel26/',
    // PR von gnen54 (07.12.2026): Porsche 911 GT3 und Mercedes-AMG GT, Karosserien von Vehicle World (Freigabe der
    // Designerin am 07.12.2026), siehe img/autos/gt3/LIZENZ.txt und img/autos/amggt/LIZENZ.txt.
    gt3: 'img/autos/gt3/', amggt: 'img/autos/amggt/' };
  // v1.6.27 (Issue #15): der RC Stunt Copter in der Garage. Er ist KEIN Auto: er hat kein
  // auto.json/auto.bin (VF_MODELL_PFADE), sondern wird als eigener Hubschrauber gebaut und
  // mit zwei Sticks geflogen. Ueberall, wo ein Auto-Modell oder ein Fahrprofil gebraucht wird,
  // weicht der Code auf den Helikopter-Zweig aus (vfHubschrauber()).
  const VF_HELIKOPTER = 'hubschrauber';
  // v1.7.132: das RC Flugzeug fliegt im selben Zweig (vfHubschrauber() ist auch fuer das Flugzeug wahr, VF.flieger
  // unterscheidet), hat aber ein Modell (img/autos/rcflug/, nicht in VF_MODELL_PFADE: kein NPC-Auto).
  const VF_FLUGZEUG = 'rcflug';
  function vfHubschrauber() { const w = vfAutoWahl(); return w === VF_HELIKOPTER || w === VF_FLUGZEUG; }
  function vfFlugzeug() { return vfAutoWahl() === VF_FLUGZEUG; }
  function vfModellPfad(auto) {
    auto = auto || vfAutoWahl();
    if (auto === VF_HELIKOPTER) return '';
    if (auto === VF_FLUGZEUG) return 'img/autos/rcflug/';
    return VF_MODELL_PFADE[auto] || 'img/autos/v5r/';
  }
  // v1.5.150: FREIE STRECKEN nur fuer die virtuelle Fahrt (BESTELLT Gnen54: "eine nicht fuer Carrera gedachte
  // Strecke, rein fuer virtuelles Fahren", aus gnen54/omegasim). Die Datei bringt die Mittellinie (Einheiten
  // wie der Editor, Abstand ~2,86) und Pseudo-Kacheln (START / STRAIGHT / PIT), damit Runden, Randsteine,
  // Boxenbucht und NPCs unveraendert funktionieren. Erzeugt aus der DXF InDeQ-Ring-V1a von Gnen54.
  const VF_STRECKE_STORE = 'omegasim-vf-strecke';
  // Aus PR 4 von gnen54: dieselbe Strecke auch mit Bruecke (die Bahn kreuzt sich, Hoehe z je Punkt).
  const VF_FREIE = { indeq: { name: 'Törnerschleife 2.0', pfad: 'img/strecken/indeq-ring.json' },
    indeqBruecke: { name: 'Törnerschleife 2.0 mit Brücke', pfad: 'img/strecken/indeq-bruecke.json' },
    // Dritte Variante der Toernerschleife (aus dem Fork gnen54, Toernerschleife_V3.dxf): Startplaetze, Boxen,
    // Pfeil und gestrichelte Ein-/Ausfahrt als Markierungen aus der DXF.
    toerner3: { name: 'Törnerschleife V3', pfad: 'img/strecken/toerner3.json' },
    // v1.8.13 BESTELLT: "Add Hockenheim as a virtual track (like the Toernerring)". Mittellinie aus dem 3D-Modell
    // "Hockenheimring" von SidewalkNZ (CC BY 4.0, siehe img/strecken/LIZENZ.txt; tools/strecken/hockenheim_*.py),
    // Fahrbahnbreite aus dem Modell, WIP.
    // v1.8.45 BESTELLT: "Reuse the hockenheim scenery and improve the track", "Hockenheim kerbs and buildings should be in the
    // correct places", "Sichtweite ... Go for a skybox instead with trees on the horizon". szene = Modell aus VF_KMODELLE (Gebaeude,
    // Tribuenen, Leitplanken des Sketchfab-Modells, in Karteneinheiten eingebacken), himmel 'baeume' = Himmel mit gemaltem
    // Baumring am Horizont statt der Zimmerwaende, fern = ferne Ebene, nebel = Faktor fuer Nebelbeginn und -laenge.
    // v1.8.80: massstab = Einheiten je echtem Meter (Strecke in echter Groesse, siehe vfMassstabFaktor).
    hockenheim: { name: 'Hockenheimring (WIP)', pfad: 'img/strecken/hockenheim.json', szene: 'hockszene', himmel: 'baeume', fern: 7500, nebel: 2.5, massstab: 1.845 },
    // v1.8.45 BESTELLT: "Rebuild Zolder from openstreetmap." Mittellinie aus den OSM-Wegen highway=raceway
    // (c) OpenStreetMap contributors, ODbL (img/strecken/LIZENZ.txt; tools/strecken/zolder_build_json.py), nur Streckenverlauf.
    // Himmel mit Baumring, Sichtweite und Nebel wie Hockenheim (grosse Strecke).
    // v1.8.63 BESTELLT: "Fuege bei Zolder auch an den richtigen Stellen Gebaeude und Baeume, sowie Randstreifen und Mauern ein."
    // szene = Gebaeude, Leitplanken und Zaeune aus OSM (zoldszene); baeume 'osm' = Baeume nur an den OSM-Waldorten (zolder.json baeume) statt
    // zufaellig am Streckenrand; Randsteine (markierungen) nach Kruemmung und Boxenmauer (steg) stehen in zolder.json.
    // v1.8.70 BESTELLT: "Hockenheim und Zolder über openmaps so machen, dass die Strecke wie die echte aussieht (Belag, Steigung,
    // Schräglage, Randstreifen, Mauern)." Beide JSON tragen seitdem echt-Daten (Hoehe, Querneigung, Belag, Mauern;
    // tools/strecken/echt_bau.py), gezeichnet und gefahren ueber 60d3-echt-strecke.js.
    zolder: { name: 'Circuit Zolder (WIP)', pfad: 'img/strecken/zolder.json', szene: 'zoldszene', baeume: 'osm', himmel: 'baeume', fern: 7500, nebel: 2.5, massstab: 1.845 } };
  // v1.6.23 BESTELLT: "Wenn ich auf virtuell geschaltet habe, moechte ich bei der Streckenwahl auch die Rollrennstrecken
  // auswaehlen koennen (Toernerring, Toernerring mit Bruecke; jeweils mit Fahrtrichtungsoption)."
  // Die Strecken-Kachel auf FAHREN blaettert im Modus Virtuell durch: gebaute Bahn, dann die freien Strecken.
  function vfStreckenListe() { return ['', ...Object.keys(VF_FREIE)]; }
  function vfStreckeWechseln(dir) {
    const l = vfStreckenListe(), j = Math.max(0, l.indexOf(vfFreiWahl()));
    const n = l[(j + (dir || 1) + l.length) % l.length];
    try { localStorage.setItem(VF_STRECKE_STORE, n); } catch (e) { /* egal */ }
    if (n) vfFreiLaden(n).catch(() => {});
    return n;
  }
  // v1.7.22: Strecke direkt setzen ('' = gebaute Bahn), freie Strecke vorladen.
  function vfStreckeSetzen(k) {
    const n = vfStreckenListe().indexOf(k) >= 0 ? k : '';
    try { localStorage.setItem(VF_STRECKE_STORE, n); } catch (e) { /* egal */ }
    if (n) vfFreiLaden(n).then(() => { if (typeof konsoleFahrenZeichnen === 'function') konsoleFahrenZeichnen(); }, () => {});
    return n;
  }
  function vfFreiWahl() { try { const v = localStorage.getItem(VF_STRECKE_STORE) || ''; return VF_FREIE[v] ? v : ''; } catch (e) { return ''; } }
  const vfFreiCache = {};
  function vfFreiLaden(k) {
    if (vfFreiCache[k]) return Promise.resolve(vfFreiCache[k]);
    return fetch(VF_FREIE[k].pfad).then((r) => { if (!r.ok) throw new Error(VF_FREIE[k].pfad + ' ' + r.status); return r.json(); }).then((d) => {
      // PIT-Kacheln bringen die Tiefe ihrer Bucht mit (halbe Bahnbreiten, echte Boxengasse).
      // Aus PR 4 von gnen54: der Steg zwischen Bahn und Gasse (steg) und die echte Boxengasse der DXF als Dreiecke
      // mit Waenden (boxDreiecke, boxRand) haengen an der PIT-Kachel (vfBahnGeometrie zeichnet sie).
      const tiles = d.kacheln.map((ty) => ({ type: TILE_TYPE[ty] !== undefined ? TILE_TYPE[ty] : TILE_TYPE.STRAIGHT, frei: true,
        bucht: ty === 'PIT' ? d.boxBucht : undefined, seite: ty === 'PIT' ? (d.boxSeite || -1) : undefined,
        steg: ty === 'PIT' && d.steg ? d.steg : undefined,
        gasse: ty === 'PIT' && Array.isArray(d.boxDreiecke) ? { tri: d.boxDreiecke, rand: d.boxRand || [] } : undefined }));
      // buchtPkt: Tiefe der Boxengasse je Punkt (Karteneinheiten jenseits der halben Bahn) - die feste Tiefe
      // mit S-Rampe ueberschlug sich sonst in der Kurve vor der Gasse (GEMELDET Gnen54).
      const bp = Array.isArray(d.buchtPkt) ? d.buchtPkt : null;
      // v1.8.70: echte Strecken (d.echt) tragen in q[3] die Gelaendehoehe, keine Bruecke - die Bahn bleibt flach (z = 0) und
      // wird ueber das Hoehenraster angehoben (60d3-echt-strecke.js).
      const pts = d.pts.map((q, i) => ({ x: q[0], y: q[1], tile: q[2], z: d.echt ? 0 : (q[3] || 0), bucht: bp ? (bp[i] || 0) : undefined }));
      // geschlossen wie trackCenterline: letzter Punkt = erster (sonst fehlt das letzte Stueck Bahn).
      pts.push({ x: pts[0].x, y: pts[0].y, tile: pts[pts.length - 1].tile, z: pts[0].z, bucht: pts[0].bucht });
      // Fahrtrichtung wie trackCenterline: Richtung (sin h, -cos h), h in Grad.
      pts.forEach((p, i) => {
        const m = pts.length - 1, a = pts[(i - 1 + m) % m], c = pts[(i + 1) % m];
        p.heading = Math.atan2(c.x - a.x, -(c.y - a.y)) * 180 / Math.PI;
      });
      // Startaufstellung und Markierungen aus der DXF (aus dem Fork gnen54)
      const gitter = d.gitter && Array.isArray(d.gitter.plaetze) && d.gitter.plaetze.length ? d.gitter : null;
      vfFreiCache[k] = { name: d.name, tiles, pts, seite: d.boxSeite || -1, halb: d.halb > 0 ? d.halb : 0, gitter,
        szene: VF_FREIE[k].szene || '', himmel: VF_FREIE[k].himmel || '', fern: VF_FREIE[k].fern || 0, nebel: VF_FREIE[k].nebel || 1,
        baeume: VF_FREIE[k].baeume || '', baeumeOrte: Array.isArray(d.baeume) ? d.baeume : null,   // v1.8.63: Baumorte aus OSM
        massstab: VF_FREIE[k].massstab > 0 ? VF_FREIE[k].massstab : 0,   // v1.8.80: Einheiten je echtem Meter (vfMassstabFaktor)
        markierungen: Array.isArray(d.markierungen) ? d.markierungen : null, flaechen: Array.isArray(d.flaechen) ? d.flaechen : null,
        echt: vfEchtDaten(d) };   // v1.8.70: Gelaende, Querneigung, Belag, Mauern (vfEchtDaten, sonst null)
      return vfFreiCache[k];
    });
  }
  // Fuer Fahren, Zaehlen und NPCs die an der Schliessstelle gekuerzte Mittellinie: die freie Strecke
  // schliesst die Schleife mit einem letzten Punkt gleich dem ersten (sonst klafft beim Zeichnen ein
  // Loch), aber der doppelte Punkt liesse die Zeitnahme an Start/Ziel pendeln (eine "Runde" von 0,3 s).
  // Also die Punkte abnehmen, die am Anfang noch einmal ankommen (innerhalb einer halben Bahnbreite).
  function vfSchliessstelle(pts) {
    const n = pts.length;
    if (n < 8) return pts;
    const p0 = pts[0], l = Math.hypot(pts[1].x - p0.x, pts[1].y - p0.y) || 1;
    const dx = (pts[1].x - p0.x) / l, dy = (pts[1].y - p0.y) / l;
    let ende = n;
    while (ende > n - 24) {
      const p = pts[ende - 1], q = pts[ende - 2];
      const vor = (p.x - p0.x) * dx + (p.y - p0.y) * dy;
      const quer = Math.abs((p.x - p0.x) * -dy + (p.y - p0.y) * dx);
      const sl = Math.hypot(p.x - q.x, p.y - q.y) || 1;
      const gleich = ((p.x - q.x) * dx + (p.y - q.y) * dy) / sl > 0.7;
      if (vor > -0.3 && quer < vfHalbW() && gleich) ende--; else break;
    }
    return ende < n ? pts.slice(0, ende) : pts;
  }
  // ---- PFLICHT-BOXENDURCHFAHRT (aus PR 4 von gnen54: "Zwang Boxengasse anfahren", "Pflicht-Boxendurchfahrt, kein
  // Tanken etc.") ----
  // Im Rennen (Runden, Langstrecke) muss so oft durch die Boxengasse gefahren werden; gezaehlt wird, wer mindestens
  // 60 % der Bucht befahren hat. Fehlt eine, gibt es im Ergebnis die Zeitstrafe aus dem Renn-Setup (racePitPenaltyS).
  const VF_PFLICHTBOX_STORE = 'omegasim-vf-pflichtbox';
  function vfPflichtBox() { try { return Math.max(0, Math.min(3, parseInt(localStorage.getItem(VF_PFLICHTBOX_STORE), 10) || 0)); } catch (e) { return 0; } }
  function vfPflichtGilt() { return !!(VF.boxN && (VF.modus === 'laps' || VF.modus === 'endurance') && vfPflichtBox() > 0); }
  // Boxenservice (Tanken, Reparieren, Reifen) nur in der Boxengasse, wenn die Strecke eine hat (aus PR 4 von
  // gnen54: "mitten auf der Strecke ... immer noch tanken und reparieren"). Gefragt von 70-race.js.
  function vfBoxOrtOk() { try { return !VF.aktiv || !VF.boxN || !!VF.inBox; } catch (e) { return true; } }
  // Je Bild: ist das Auto in der Bucht (tiefer als 30 % der Bucht und ueber die halbe Bucht hinaus)? Von-bis statt
  // Einzelpunkte: bei hohem Tempo springt der Index mehrere Punkte je Bild.
  function vfBoxDurchfahrt(o, zus) {
    if (!VF.boxN) return;
    // v1.6.58 GEMELDET: "Der Pit Button funktioniert nicht ... sodass ich irgendwann einen leeren Tank habe". Der Service
    // beginnt nur in der Bucht, und "in der Bucht" hiess: mehr als halb so tief drin wie die Bucht breit ist. Wer neben der
    // Bucht am Fahrbahnrand hielt, bekam nur "In die Boxengasse fahren". Jetzt genuegt es, mit dem Auto in die Bucht zu
    // ragen (ueber den Fahrbahnrand hinaus, auf Hoehe der Bucht).
    const drin = zus > VF.boxMax * 0.3 && Math.abs(o.quer) > vfHalbW() * 0.85;
    VF.inBox = drin;
    if (drin) { if (!VF.boxBesucht) VF.boxBesucht = { von: o.idx, bis: o.idx }; else VF.boxBesucht.bis = o.idx; return; }
    if (!VF.boxBesucht) return;
    const n = VF.pts.length, strecke = ((VF.boxBesucht.bis - VF.boxBesucht.von) % n + n) % n + 1;
    const genug = strecke >= VF.boxN * 0.6 && strecke < n / 2;
    VF.boxBesucht = null;
    if (!genug) return;
    VF.boxDurch = (VF.boxDurch || 0) + 1;
    if (vfPflichtGilt()) showHudToast(t('Boxendurchfahrt') + ' ' + Math.min(VF.boxDurch, vfPflichtBox()) + '/' + vfPflichtBox());
  }
  const VF_FEDER_STORE = 'omegasim-vf-feder';
  const VF_FEDER_WERTE = [1, 2, 3, 5, 8];
  // v1.5.10 BESTELLT: "Vorschau vom Auto, Farbwahl". Lackfarbe der virtuellen Fahrt (WIP): eine eigene Wahl, unabhaengig
  // von der echten Fahrzeugfarbe. Die Karosserie wird umgefaerbt (Helligkeit des Texels mal Farbe, die Texturen behalten ihre
  // Details); Scheiben, Raeder und Leuchten bleiben unveraendert. '' = die Farbe des Modells.
  // Die Vorschaubilder (img/autos/<modell>/vorschau.jpg) sind Seitenansichten in der Originalfarbe
  // (tools/vorschau_bilder.py), eines je Auto.
  const VF_LACK_STORE = 'omegasim-vf-lack';
  const VF_LACK_FARBEN = [
    { id: 'auto', v: '', n: 'Original' },
    { id: 'rot', v: '#c8102e', n: 'Rot' }, { id: 'blau', v: '#0057b8', n: 'Blau' }, { id: 'weiss', v: '#e8e8e8', n: 'Weiß' },
    { id: 'schwarz', v: '#1b1b1b', n: 'Schwarz' }, { id: 'gelb', v: '#f5a800', n: 'Gelb' }, { id: 'violett', v: '#7a1f7a', n: 'Violett' },
    { id: 'gruen', v: '#0a7a3d', n: 'Grün' }, { id: 'orange', v: '#d35400', n: 'Orange' },
  ];
  function vfLack() {
    try { const v = localStorage.getItem(VF_LACK_STORE); return v && VF_LACK_FARBEN.some((f) => f.v === v) ? v : ''; } catch (e) { return ''; }
  }
  function vfLackSetzen(hex) { try { localStorage.setItem(VF_LACK_STORE, hex || ''); } catch (e) { /* egal */ } }
  function vfLackId(hex) { const f = VF_LACK_FARBEN.find((x) => x.v === (hex || '')); return f ? f.id : 'auto'; }
  // v1.6.85 (Issue #17): alternate liveries of the Speed Dreams cars. A livery is an alternate body
  // texture that shares the base paint's UV layout, so the app swaps the body texture for it. The
  // livery and the colour tint (Lackfarbe) are mutually exclusive: picking one clears the other.
  const VF_LIVREE_STORE = 'omegasim-vf-livree';
  // Per car the livery id and its display label (proper names, not translated). The texture names
  // live in auto.json under "livree" (written by tools/sd_auto.py).
  const VF_LIVREES = {
    cavallo360: [['bee', 'Bee'], ['tsubashi', 'Tsubashi']],
    nsx: [['amami', 'Amami'], ['tribal', 'Tribal']],
    // v1.7.10: Carrera-HYBRID-Look (tools/p992_livree.py): schwarz mit rotem Streifen ist die Grundlackierung (Original).
    // v1.7.97 BESTELLT (Foto Porsche #24): "create this livery for the porsche without brand names" - Orange / Grau.
    // v1.8.95 BESTELLT (Fotos): "Replace the liveries of the ford and porsche cars with these." Rot / Silber, Blau / Silber
    // und Weiss / Rot sind ersetzt durch Rot / Gold (Drache), Gelb / Schwarz und Weiss / Rot / Schwarz.
    p992gt3r: [['loewe', 'Orange / Grau'], ['drache', 'Rot / Gold'], ['gelb', 'Gelb / Schwarz'], ['wrs', 'Weiß / Rot / Schwarz']],
    // v1.7.95 BESTELLT: "Also build this livery" - Indigo (tools/mustang_livree.py, ohne Nummern und Schriftzuege).
    // v1.8.95 BESTELLT (Fotos #55, #88, #64, #44): dazu Hellblau / Weiss, Schwarz / Gold, Weiss / Rot / Blau, Gelb / Schwarz.
    mustanggt3: [['indigo', 'Indigo'], ['hellblau', 'Hellblau / Weiß'], ['gold', 'Schwarz / Gold'], ['bunt', 'Weiß / Rot / Blau'], ['gelb', 'Gelb / Schwarz']],
    // v1.7.115 BESTELLT: "Add the F1 car" - eigene Lackierungen ohne Marken und Logos (tools/f1_auto.py), Original nachtblau.
    formel26: [['papaya', 'Papaya / Blau'], ['rosso', 'Rot / Weiß'], ['silber', 'Silber / Türkis']],
    // v1.8.105 BESTELLT (vier Fotos): "Und füge für den Audi RS5 noch die Lackierungen aus den Bildern hinzu (alle anderen
    // ausblenden)" - tools/audirs5_livree.py, nur Farbflaechen (keine Schriftzuege, Logos, Ringe oder Startnummern).
    audirs5: [['weiss', 'Weiß / Rot'], ['schwarz', 'Schwarz / Rot'], ['rot', 'Rot / Weiß'], ['blau', 'Blau / Neongelb']],
    spirit300: [['GTR', 'GTR'], ['sport', 'Sport']],
    // v1.6.96: die elf Lackierungen des Archer R-9 (Namen aus Speed Dreams, die Texturen liegen
    // in auto.json unter "livree"; sie ersetzen die Karosserietextur).
    archerr9: [['dango', 'Dango'], ['dearly', 'Dearly'], ['eclipse', 'Eclipse'], ['imas', 'Imas'],
               ['march', 'March'], ['march2', 'March 2'], ['taiyaki', 'Taiyaki'], ['tsubashi', 'Tsubashi'],
               ['tsubashi2', 'Tsubashi 2'], ['uguu', 'Uguu'], ['yuyuko', 'Yuyuko']],
  };
  // v1.8.95 BESTELLT: "Indigo sollte der Default beim mustang sein. Orange/grau sollte der Default beim Porsche sein. Dafuer
  // sollten auch die Vorschaubilder angezeigt werden." Die Vorgabe gilt, solange fuer das Auto nichts gewaehlt ist (auch
  // fuer NPCs); vorschau.webp dieser Autos zeigt die Vorgabe, vorschau_<id>.webp die anderen Lackierungen und
  // vorschau_original.webp die Grundlackierung (tools/vorschau_bilder.py).
  // v1.8.105: beim Audi RS5 ist Weiss / Rot die Vorgabe (vorschau.webp).
  const VF_LIVREE_VORGABE = { mustanggt3: 'indigo', p992gt3r: 'loewe', audirs5: 'weiss' };
  // v1.8.95 BESTELLT: "for each livery, you can replace a solid color." Bei diesen Autos ersetzt jede Lackierung im
  // Farbraster eine einfarbige Lackfarbe aehnlichen Tons (Lackierung -> Farbe-id in VF_LACK_FARBEN).
  const VF_LIVREE_STATT_FARBE = {
    mustanggt3: { indigo: 'violett', hellblau: 'blau', gold: 'schwarz', bunt: 'weiss', gelb: 'gelb' },
    p992gt3r: { loewe: 'orange', drache: 'rot', gelb: 'gelb', wrs: 'weiss' },
  };
  // v1.8.105 BESTELLT: "Zeige für den Mustang und Porsche nur die custom liveries und nicht die soliden Farben (die kannst du
  // einfach droppen)." Autos in VF_NUR_LIVREES bieten nur ihre Lackierungen an: keine Lackfarben, kein "Original" (die
  // Grundlackierung) - im Farbraster des Auto-Popups, in der Garage (Pfeile und Palette) und beim Zeichnen (eine gespeicherte
  // Lackfarbe faerbt sie nicht um). Eine alte Wahl (Lackfarbe, Original oder eine fehlende Lackierung) faellt auf die
  // Vorgabe (VF_LIVREE_VORGABE) zurueck. Allgemein: fuer ein weiteres Auto (als naechstes der Audi RS5) seine id hier
  // eintragen, dazu seine Lackierungen in VF_LIVREES und die Vorgabe in VF_LIVREE_VORGABE.
  // v1.8.105 BESTELLT: "Und füge für den Audi RS5 noch die Lackierungen aus den Bildern hinzu (alle anderen ausblenden)" -
  // der Audi zeigt nur seine vier Lackierungen (keine Lackfarben, kein Original mit der alten Grundtextur).
  const VF_NUR_LIVREES = ['mustanggt3', 'p992gt3r', 'audirs5'];
  function vfNurLivrees(auto) { return VF_NUR_LIVREES.indexOf(auto) >= 0 && !!(VF_LIVREES[auto] && VF_LIVREES[auto].length) && !!VF_LIVREE_VORGABE[auto]; }
  // Die Lackfarben (mit Farbe, ohne Original), die fuer dieses Auto waehlbar sind.
  function vfLackFarbenFuer(auto) {
    if (vfNurLivrees(auto)) return [];   // v1.8.105
    const weg = Object.values(VF_LIVREE_STATT_FARBE[auto] || {});
    return VF_LACK_FARBEN.filter((f) => f.v && weg.indexOf(f.id) < 0);
  }
  // Selected livery id for a car ('' if none). Stored as "<car>:<id>" so switching cars resets it.
  // v1.8.95: "<car>:" = fuer dieses Auto ausdruecklich keine Lackierung (Original oder eine Lackfarbe). Steht im Speicher
  // ein anderes Auto (oder nichts), gilt die Vorgabe; eine nicht mehr vorhandene Lackierung (Porsche rot/blau/weiss) faellt
  // ebenfalls auf die Vorgabe. Fuer das eigene Auto mit einer alten Lackfarbe (vor v1.8.95 gespeichert) bleibt die Farbe;
  // ist diese Farbe bei dem Auto durch eine Lackierung ersetzt (VF_LIVREE_STATT_FARBE), gilt diese Lackierung, damit Bild
  // und Auswahl in der Garage zusammenpassen.
  function vfLivree(auto) {
    auto = auto || vfAutoWahl();
    const l = VF_LIVREES[auto];
    if (!l) return '';
    const vorgabe = VF_LIVREE_VORGABE[auto] || '';
    const stattLack = () => {
      if (!vorgabe || auto !== vfAutoWahl() || !vfLack()) return '';
      const st = VF_LIVREE_STATT_FARBE[auto] || {}, c = vfLackId(vfLack());
      return Object.keys(st).find((k) => st[k] === c) || '';
    };
    try {
      const v = localStorage.getItem(VF_LIVREE_STORE) || '';
      // v1.8.105: nur Lackierungen - gespeichert eine gueltige Lackierung dieses Autos, sonst die Vorgabe (auch fuer eine
      // alte Lackfarbe oder Original).
      if (vfNurLivrees(auto)) { const id = v.startsWith(auto + ':') ? v.slice(auto.length + 1) : ''; return l.some(([x]) => x === id) ? id : vorgabe; }
      if (!v.startsWith(auto + ':')) return (vorgabe && auto === vfAutoWahl() && vfLack()) ? stattLack() : vorgabe;
      const id = v.slice(auto.length + 1);
      if (!id) return stattLack();
      return l.some(([x]) => x === id) ? id : vorgabe;
    } catch (e) { return vorgabe; }
  }
  function vfLivreeSetzen(id) { try { localStorage.setItem(VF_LIVREE_STORE, vfAutoWahl() + ':' + (id || '')); } catch (e) { /* egal */ } }
  // v1.6.85 (Issue #17): die Auswahl in der Zeile "Lackfarbe" ist Original, dann die Lackfarben und
  // (wenn das Auto welche hat) die Lackierungen. Farbe und Lackierung schließen sich gegenseitig aus
  // (die eine Auswahl löscht die andere), deshalb hat jede Option entweder v (Farbe) oder livree (id).
  function vfLackOptionen(auto) {
    const farbListe = vfLackFarbenFuer(auto);   // v1.8.95: ohne die durch Lackierungen ersetzten Farben
    const livreeListe = VF_LIVREES[auto] || [];
    if (vfNurLivrees(auto)) return livreeListe.map(([id, name]) => ({ v: '', livree: id, n: name }));   // v1.8.105: ohne Original
    return [
      { v: '', livree: '', n: 'Original' },
      ...farbListe.map((f) => ({ v: f.v, livree: '', n: f.n })),
      ...livreeListe.map(([id, name]) => ({ v: '', livree: id, n: name })),
    ];
  }
  // Der Index der aktuellen Wahl (Farbe oder Lackierung) in vfLackOptionen(auto).
  // v1.8.105: direkt in der Liste gesucht (gleiches Ergebnis wie bisher, gilt auch ohne Original bei VF_NUR_LIVREES).
  function vfLackIndex(auto) {
    const livAkt = vfLivree(auto), opts = vfLackOptionen(auto);
    const i = livAkt ? opts.findIndex((o) => o.livree === livAkt) : opts.findIndex((o) => !o.livree && o.v === vfLack());
    return i >= 0 ? i : 0;
  }
  // Die Farbe der Karosserie: Der Shader faerbt sie um (Helligkeit des Texels mal Lackfarbe, uniform lack = 1), statt zu
  // multiplizieren - sonst wuerde Rot auf einem gelben Auto Orange. Ohne Farbe bleibt das Modell, wie es ist.
  // v1.5.104: Beim Umfaerben ist die Helligkeit des Texels begrenzt (Shader, min(...)): helle Grundlacke (gelber
  // Kaefer und Spider) wurden sonst ausgewaschen, Rot wurde Rosa und Blau Tuerkis. v1.6.112: die Grenze von 0,82
  // auf 0,62 gesenkt - der Filmc-Tonemapper hob dunkle Lackfarben sonst stark an (Schwarz wurde Grau, Rot Rosa),
  // und die Umgebungsreflexion wusch sie zusaetzlich aus.
  function vfLackTint(hex) { return hex ? vfHex(hex) : VF_WEISS; }
  // Eine gespeicherte Wahl, die es nicht mehr gibt (z. B. 'porsche', 1.3.94-1.3.131, entfernt), faellt
  // still auf den Vulture V5.R zurueck - kein 404 beim Laden und kein Absturz.
  // v1.6.23: die Liste der virtuellen Autos (Garage und Autos-Kachel auf FAHREN im Modus Virtuell).
  // v1.6.27 BESTELLT: "Der Helikopter sollte nur im freien Training waehlbar sein." Ausserhalb des Trainings steht er
  // nicht in der Liste, und eine gespeicherte Wahl faehrt dort als Vulture (vfAutoWahl) - gespeichert bleibt sie.
  function vfHeliErlaubt() { const rm = typeof $ === 'function' ? $('race-mode') : null; return !!(rm && rm.value === 'practice'); }
  function vfAutoListe() {
    // v1.8.78 BESTELLT: "autos neu sortieren: flugzeug heli am ende; gt3 am anfang, dann f1, dann gen54 danach, dann die speeddreams".
    // Reihenfolge: GT3/DTM-Modellautos, Formel, Gnen54-Eigenbauten, alle Speed-Dreams-Autos, ganz am Ende (nur im Training)
    // der RC Stunt Copter und das RC Flugzeug. Die Vorgabe vfAutoWahl() ist weiter 'v5r' (per Id, nicht per Index).
    return [
            // v1.6.103: "Porsche 992 GT3 R" von vecarz (Sketchfab, CC BY-NC-SA 4.0), umgewandelt mit tools/glb_auto.py,
            // siehe img/autos/p992gt3r/LIZENZ.txt. WIP: Fahrdaten geschaetzt.
            { v: 'p992gt3r', name: t('Porsche 992 GT3 R (vecarz, WIP)') },
            // v1.7.90 BESTELLT: "Mustang as a car" - "Mustang GT3-77" von toddeppe (Sketchfab, CC BY 4.0), aus dem USDZ mit
            // tools/usdz_glb.py und tools/glb_auto.py, siehe img/autos/mustanggt3/LIZENZ.txt. WIP: Fahrdaten geschaetzt.
            { v: 'mustanggt3', name: t('Mustang GT3 (toddeppe, WIP)') },
            // v1.6.27: "2019 Audi RS5 DTM" von Dave Love (Sketchfab, CC BY 4.0), umgewandelt mit tools/glb_auto.py, siehe
            // img/autos/audirs5/LIZENZ.txt. WIP: Fahrdaten geschaetzt.
            { v: 'audirs5', name: t('Audi RS5 DTM 2019 (Dave Love, WIP)') },
            // v1.7.115 BESTELLT: "Add the F1 car" - "NEW F1 CAR 2026 NEW CAR" von Abu Saif (Sketchfab, CC BY 4.0), mit
            // tools/f1_auto.py vereinfacht (1,6 Mio. -> 167 000 Dreiecke), eigene UVs und Lackierungen, siehe
            // img/autos/formel26/LIZENZ.txt. WIP: Fahrdaten geschaetzt (800 kg, viel Abtrieb).
            { v: 'formel26', name: t('Formel 2026 (Abu Saif, WIP)') },
            // PR von gnen54 (07.12.2026): Eigenbauten auf Karosserien von Vehicle World (Freigabe 07.12.2026), siehe
            // img/autos/gt3/LIZENZ.txt und img/autos/amggt/LIZENZ.txt. WIP: Fahrdaten geschaetzt.
            { v: 'gt3', name: t('Porsche 911 GT3 (Gnen54, WIP)') },
            { v: 'amggt', name: t('Mercedes-AMG GT (Gnen54, WIP)') },
            // Eigenbau von Gnen54 (CC BY 4.0), WIP: Fahrdaten geschaetzt, siehe img/autos/kaefer/LIZENZ.txt
            { v: 'kaefer', name: t('VW Käfer 1303 RS mit Boxster-Motor (Gnen54, WIP)') },
            // v1.5.104: Eigenbau von Gnen54 auf der Modiplay-MP1-Karosserie (Freigabe Sturmkind, nicht kommerziell),
            // PR 3 auf Luuke42/omegasim. WIP: Fahrdaten geschaetzt (Lister Storm LMP), siehe img/autos/spider/LIZENZ.txt
            { v: 'spider', name: t('Spider NG1 (Gnen54, WIP)') },
            // v1.5.150: Eigenbau von Gnen54 auf der Vehicle-World-Karosserie (schriftliche Freigabe),
            // siehe img/autos/caravelle/LIZENZ.txt. WIP: Fahrdaten geschaetzt.
            { v: 'caravelle', name: t('VW Caravelle Oettinger (Gnen54, WIP)') },
            { v: 'v5r', name: 'Vulture V5.R (Speed Dreams)' }, { v: 'lynx220', name: 'Lynx 220 (Jaguar XJ220, Speed Dreams)' },
            { v: 'fmcgt4', name: 'FMC GT4 (Ford GT40 Mk1, Speed Dreams)' }, { v: 'boxer96', name: 'Boxer 96 (Porsche 911 GT3, Speed Dreams)' },
            // v1.6.85 (Issue #17): die drei weiteren Speed-Dreams-Autos (Modell und Texturen Free Art
            // License 1.3, Fahrzeugdaten GPL-2.0-or-later), umgewandelt mit
            // tools/sd_auto.py, siehe img/autos/<id>/LIZENZ.txt. Jeweils zwei Alternativ-Lackierungen,
            // wählbar in der Garage in der Farbwahl („Lackfarbe“) - Fahrdaten aus der .xml, kein WIP noetig.
            { v: 'cavallo360', name: 'Cavallo 360 (Ferrari 360 Modena, Speed Dreams)' },
            { v: 'nsx', name: 'Murasama NSX (Honda/Acura NSX 1991, Speed Dreams)' },
            { v: 'spirit300', name: 'Spirit 300 (Lotus M250, Speed Dreams)' },
            // v1.6.96 BESTELLT: der Archer R-9 (Aston Martin DBR9) aus Speed Dreams, Modell und Texturen
            // Free Art License 1.3, Fahrzeugdaten GPL-2.0-or-later,
            // umgewandelt mit tools/sd_auto.py, siehe img/autos/archerr9/LIZENZ.txt. Elf Liveries.
            { v: 'archerr9', name: 'Archer R-9 (Aston Martin DBR9, Speed Dreams)' },
            // v1.6.99 BESTELLT: sechs weitere Speed-Dreams-Autos (Modell und Texturen Free Art License 1.3,
            // Fahrzeugdaten GPL-2.0-or-later; beim Kongei CC-BY fuer das Originalmodell), umgewandelt mit
            // tools/sd_auto.py, siehe img/autos/<id>/LIZENZ.txt. Jeweils zwei Alternativ-Lackierungen beim
            // Morley R900 und Kongei KK8S, eine beim FMC Centre RS1; Fahrdaten aus der .xml, kein WIP noetig.
            { v: 'morley900', name: 'Morley R900 (Speed Dreams)' },
            { v: 'vortexgt', name: 'Vortex GT (Speed Dreams)' },
            { v: 'kongei', name: 'Kongei KK8S (Koenigsegg CC8S, Speed Dreams)' },
            { v: 'carson96', name: 'Boxer 96 Carson Tuners Edition (Porsche 911, Speed Dreams)' },
            { v: 'fmccentre04', name: 'FMC Centre RS1 (Speed Dreams)' },
            { v: 'saxxon', name: 'Saxxon Hatcho RS2 (Speed Dreams)' }]
      // v1.6.27 (Issue #15) und v1.7.132: RC Stunt Copter und RC Flugzeug, nur im Training, jetzt ganz am Ende.
      .concat(vfHeliErlaubt() ? [{ v: 'hubschrauber', name: t('RC Stunt Copter') + ' (' + t('nur Training') + ', WIP)' },
        { v: VF_FLUGZEUG, name: t('RC Flugzeug') + ' (' + t('nur Training') + ', WIP)' }] : []);
  }
  function vfAutoName(id) { const a = vfAutoListe().find((x) => x.v === id); return a ? a.name : id; }
  // Name der gewaehlten Strecke der virtuellen Fahrt (freie Strecke oder die gebaute Bahn).
  function vfStreckeName() { const k = vfFreiWahl(); return k ? t(VF_FREIE[k].name) : t('Gebaute Bahn'); }
  function vfAutoWahl() {
    try {
      const v = localStorage.getItem(VF_AUTO_STORE);
      if (v === VF_HELIKOPTER || v === VF_FLUGZEUG) return vfHeliErlaubt() ? v : 'v5r';
      return (v && Object.prototype.hasOwnProperty.call(VF_MODELL_PFADE, v)) ? v : 'v5r';
    } catch (e) { return 'v5r'; }
  }
  // Schaltung (Automatik/Manuell) fuer die virtuelle Fahrt. Manuell schaltet der Fahrer mit I/K.
  const VF_SCHALTUNG_STORE = 'omegasim-vf-schaltung';
  function vfSchaltungAuto() { try { return localStorage.getItem(VF_SCHALTUNG_STORE) !== 'manuell'; } catch (e) { return true; } }
  // Geist: eine Kopie des Autos, die nach der ersten Runde die aufgezeichnete Linie abfaehrt.
  const VF_GEIST_STORE = 'omegasim-vf-geist';
  function vfGeistAn() { try { return localStorage.getItem(VF_GEIST_STORE) !== 'aus'; } catch (e) { return true; } }
  // Fester Motorklang fuer die Eigenbauten von Gnen54 (aus PR 4 von gnen54: "der Motorsound soll fest dem Fahrzeug
  // zugeordnet sein, die Anwahl gesperrt"). Die gespeicherte Wahl gilt dort nicht.
  // v1.6.39 BESTELLT: "Bitte virtuelle Autos mit den Motorsounds fest verknuepfen mit passenden Sounds." Jetzt jedes Auto:
  // Vulture V5.R = Corvette C5-R (das Vorbild), FMC GT4 = Ford GT40, Boxer 96 = Porsche 911 GT3 (Boxer-6), Lynx 220 =
  // Jaguar XJ220 mit V6-Biturbo (naechster Klang: Ferrari 296 GT3, V6), Audi RS5 DTM = sein eigener Reihen-4-Turbo.
  const VF_MOTOR_FEST = { kaefer: 'boxster986', spider: 'listerstorm', caravelle: 'boxster986',
    v5r: 'c5r', fmcgt4: 'gt40', boxer96: 'p992gt3r', lynx220: 'f296gt3', audirs5: 'rs5dtm',
    // v1.6.103: der Porsche 992 GT3 R nutzt denselben Boxer-6-Klang wie der Boxer 96 (Porsche 911 GT3).
    p992gt3r: 'p992gt3r',
    // v1.6.85 (Issue #17): Ferrarireihe (V8) bzw. V6 wie der Lynx 220 / Jaguar XJ220.
    // v1.6.92 BESTELLT: die drei neuen Speed-Dreams-Autos mit ihrem eigenen Motorklang
    // (sd_cavallo/sd_nsx/sd_spirit) statt der Ersatzmotoren.
    cavallo360: 'sd_cavallo', nsx: 'sd_nsx', spirit300: 'sd_spirit',
    // v1.6.96 BESTELLT: der Archer R-9 mit seinem eigenen V12 (sd_archer).
    archerr9: 'sd_archer',
    // v1.6.99 BESTELLT: sechs weitere Speed-Dreams-Autos. Der Morley R900 nennt in der .xml als engine
    // sample v8-ears68.wav - dieselbe Aufnahme wie sd_v8muscle. Der Vortex GT, Kongei KK8S und die
    // Carson Tuners Edition bekommen ihren eigenen Klang (sd_vortex/sd_kongei/sd_carson). FMC Centre 04
    // und Saxxon Hatcho (2,0 l Reihen-4) haben ihre Aufnahme (ford2c.wav/206_engine.wav) nur in der
    // geteilten data/sound, die hier nicht vorliegt - sie laufen mit dem Ford-Reihenmotor (capri_zakspeed).
    morley900: 'sd_v8muscle', vortexgt: 'sd_vortex', kongei: 'sd_kongei', carson96: 'sd_carson',
    fmccentre04: 'capri_zakspeed', saxxon: 'capri_zakspeed',
    // v1.7.90: Mustang GT3 (5,4 l V8) mit dem V8-Muscle-Klang wie der Morley R900.
    mustanggt3: 'sd_v8muscle',
    // v1.7.115: der Formelwagen mit dem gerechneten Formel-1-Motor nach dem Reglement 2026 (V6-Turbo-Hybrid).
    formel26: 'f1_2026',
    // PR von gnen54 (07.12.2026): GT3 = Boxer 96 tiefer gestimmt, AMG GT = AMG-GT3-Aufnahme tiefer gestimmt.
    gt3: 'sd_boxer_dunkel', amggt: 'amg_gt3_dunkel' };
  function vfMotorFest() { return VF_MOTOR_FEST[vfAutoWahl()] || ''; }
  // Die echte Neigung eines GT1 ist klein (0,5 Grad Rollen bei 1,5 g) und bei Modellgroesse unsichtbar.
  // Der Faktor vergroessert nur den AUSSCHLAG; Federraten, Daempfer und Zeitverhalten bleiben die echten.
  function vfFederSicht() {
    try { const v = +localStorage.getItem(VF_FEDER_STORE); return VF_FEDER_WERTE.indexOf(v) >= 0 ? v : 1; } catch (e) { return 1; }
  }
  // NPCs im virtuellen Fahren (v1.1.46): wie viele andere Autos mitfahren (0-3), und ihre Skins werden
  // zufaellig ohne Zuruecklegen aus den echten Modellen gezogen - nie der weisse Kasten. Sie folgen der
  // Mittellinie mit leichtem Querversatz und drosseln ihr Tempo nach der Kurvigkeit voraus.
  // Seit v1.2.32 mit dem Tempo der Garagenstufe 1 und einem eigenen Fahrzeugmodell (siehe unten).
  const VF_NPC_STORE = 'omegasim-vf-npc';
  const VF_NPC_POOL = ['v5r', 'fmcgt4', 'boxer96', 'lynx220'];
  // v1.2.32 GEMELDET: "Die NPCs sind außerdem zu schnell und haben eine starke Neigung (sollte
  // auf Stufe 1 sein)." Gemessen auf Balkonia (1.2.31, 8 s Fahrt, drei NPCs):
  //   - Geradentempo 3,2 Modell-km/h (VF_NPC_BASE), mal 1,03 bis 3,3. Das ist 80 % Gas, mehr als
  //     die Garagenstufe "schnell" (65 %); Stufe 1 (mittel) ist ghostCfg.speed = 55 % und damit
  //     0,55 x 4 = 2,2 km/h (die Gegenprobe aus 90b-sim.js: halbes Gas rund 55 cm/s).
  //   - Beschleunigung 2,5 und Bremsen 6,0 km/h je s fest. Das eigene Auto (dasselbe Fahrzeugmodell)
  //     braucht mit Vollgas 5,7 s von 0 auf 2,2 km/h (im Mittel 0,4 km/h je s) und verzoegert voll
  //     gebremst mit 1,0 km/h je s: die NPCs zogen am Kurvenausgang sechsmal so schnell davon.
  //   - In der Kurve 2,1 km/h: auf einem Radius von 34 Einheiten sind das 6,9 g Querbeschleunigung
  //     im GT3-Mass. Das eigene Auto schafft mit dem Reifenmodell (vfDynamik, VF_GT3) 1,3 bis 1,5 g.
  //   - Die Querbeschleunigung fuer die Federung kam aus dem Sprung der Fahrtrichtung zwischen zwei
  //     Mittellinienpunkten durch dt: 0 in einem Bild, bis 225 m/s^2 (23 g) im naechsten. Daraus
  //     rollte der Aufbau bis 0,59 rad (34 Grad) - die "starke Neigung". Das eigene Auto rollt bei
  //     1,5 g um 0,5 Grad (siehe vfFederSicht).
  // Jetzt: Garagenstufe 1 als Geradentempo, Gas und Bremse ueber ein eigenes, stummes Fahrzeugmodell
  // wie beim eigenen Auto, Kurventempo aus der Kruemmung mit hoechstens VF_NPC_QUER_MAX, und die
  // Querbeschleunigung aus derselben Kruemmung (stetig, ohne Spruenge). Die Neigung zeichnet weiter
  // mit 1x (nicht mit "Neigung sichtbar" des eigenen Autos).
  const VF_NPC_STUFE = 1;          // Garagenstufe (GHOST_TEMPO_STUFEN): 1 = mittel, wie ein neuer NPC
  const VF_NPC_QUER_MAX = 13.0;    // m/s^2 im GT3-Mass (1,3 g): knapp unter dem eigenen Auto (gemessen 13,1-14,7)
  const VF_NPC_BREMS = 0.8;        // Modell-km/h je s fuer die Bremspunkte: 80 % der gemessenen Vollbremsung
  // v1.3.94: Kalibrierung nach unten - die virtuellen NPCs waren fuer die meisten zu schnell. 0,85
  // heisst 15 % langsamer als die Garagenstufe 1 (wie ein frischer, vorsichtiger Fahrer).
  const VF_NPC_KALIBRIER = 0.85;
  // v1.3.94 Startaufstellung: ein Feld hinter der Startlinie, zwei Reihen (links/rechts), Abstand
  // zwischen den Reihen. Die Autos spawnen direkt auf ihren Startplaetzen statt verstreut.
  const VF_GRID_REIHE = Math.max(2, Math.round((typeof TRACK_SAMPLES_PER_TILE !== 'undefined' ? TRACK_SAMPLES_PER_TILE : 8) * 1.5));
  function vfGitterPlatz(i) {
    const g = VF.frei && VF.frei.gitter, p = g && g.plaetze[i];
    if (!p || !VF.pts || !VF.nrm) return null;
    let best = 0, bd = Infinity;
    for (let j = 0; j < VF.pts.length; j++) { const d = Math.hypot(VF.pts[j].x - p[0], VF.pts[j].y - p[1]); if (d < bd) { bd = d; best = j; } }
    // Liegt der naechste Punkt vor dem Platz, den davor nehmen - sonst steht der NPC ueber der Klammer.
    const m = VF.pts.length, nx = VF.pts[(best + 1) % m], tx = nx.x - VF.pts[best].x, ty = nx.y - VF.pts[best].y;
    if ((p[0] - VF.pts[best].x) * tx + (p[1] - VF.pts[best].y) * ty < 0) best = (best - 1 + m) % m;
    const q = VF.pts[best], n = VF.nrm[best];
    return { idx: best, x: p[0], y: p[1], offset: (p[0] - q.x) * n.x + (p[1] - q.y) * n.y };
  }
  function vfGridKachel(start, reihe) {
    return ((start - reihe * VF_GRID_REIHE) % VF.pts.length + VF.pts.length) % VF.pts.length;
  }
  // So weit (s) voraus liest der NPC sein Zieltempo: die Bremse wirkt verhaeltnisgleich zum Fehlbetrag,
  // also traf er mit 0,3 s zu spaet ein (gemessen 15,6 m/s^2 statt 13 am Kurveneingang).
  const VF_NPC_VORAUS_S = 0.5;
  var vfNpcFest = null;   // v1.7.8: Meisterschaft/Karriere legen die Zahl fest (3), sonst die Wahl in der Garage
  // v1.7.78 BESTELLT: "NPC-Schwierigkeitsmodi einfuegen (aktuell sind sie sehr langsam), nenn aktuellen Modus leicht, dann noch
  // mittel (schneller) und dynamisch (mit Rubber Banding)". Faktor auf den Fahrweg je Teilschritt: Leicht 1 (wie bisher),
  // Mittel 1,12, Dynamisch 1,06 mal Gummiband nach dem Abstand zum Spieler (vorn bis 0,8, hinten bis 1,3, geglaettet).
  const VF_NPC_STUFE_STORE = 'omegasim-vf-npc-stufe';
  // Eigene Uebersetzungen: "Mittel" steht im Woerterbuch schon als Statistik-Begriff ("Mean").
  const VF_NPC_STUFEN = [{ id: 'leicht', name: 'Leicht', en: 'Easy', es: 'Fácil' }, { id: 'mittel', name: 'Mittel', en: 'Medium', es: 'Medio' },
    { id: 'dynamisch', name: 'Dynamisch', en: 'Dynamic', es: 'Dinámico' }];
  function vfNpcStufe() { try { const v = localStorage.getItem(VF_NPC_STUFE_STORE); return VF_NPC_STUFEN.some((x) => x.id === v) ? v : 'leicht'; } catch (e) { return 'leicht'; } }
  function vfNpcStaerke(npc, runde) {
    const st = vfNpcStufe();
    if (st === 'mittel') return 1.12;
    if (st !== 'dynamisch') return 1;
    const L = runde > 0 ? runde : 1;
    const luecke = ((npc.weg || 0) - (VF.weg || 0)) / L;      // > 0: der NPC liegt vorn (in Runden)
    const ziel = Math.max(0.8, Math.min(1.3, 1.06 * (1 - 0.45 * Math.max(-0.6, Math.min(0.6, luecke)))));
    npc.gummi = npc.gummi === undefined ? ziel : npc.gummi + (ziel - npc.gummi) * 0.04;
    return npc.gummi;
  }
  // ---- v1.7.86: DRIVATARE IM VIRTUELLEN FAHREN ----
  // BESTELLT: "Tell me how the drivatar works and implement it also in the virtual driving". Je virtuellem NPC ein Drivatar
  // der Strecke (dvFuerStrecke, schnellster zuerst; NPC 1 bekommt den schnellsten). Statt der NPC-Staerke gilt dann je Teil k
  // ein Wegfaktor f = e[k] / h[k]: h = Zeit der Person auf Teil k, e = Zeit, die der NPC dort ohne Faktor braucht. Weil der
  // Faktor den Fahrweg je Zeit streckt, braucht der NPC auf Teil k dann genau h[k]. e kommt anfangs aus der Tempokurve der
  // NPC-Spur (Bogen durch Zieltempo, ohne Beschleunigung) und wird je Runde nachgemessen: die Zeit auf dem Teil mal dem
  // Faktor, der dort galt (Summe f * dt), halb alt, halb neu. Der Faktor gleitet (0,3 s), damit das Auto nicht springt.
  // Nicht unter Gelb und in der Einfuehrungsrunde (1); nur gebaute Strecken in normaler Richtung (sonst passen die Teile
  // nicht). Schalter in der Garage bei den NPCs, ab Werk an (ohne passenden Drivatar aendert sich nichts).
  const VF_DV_STORE = 'omegasim-vf-drivatar';
  const VF_DV_GRENZE = [0.5, 2.0];
  function vfDvAn() { try { return localStorage.getItem(VF_DV_STORE) !== 'aus'; } catch (e) { return true; } }
  function vfDvListe(tiles, gegen, frei) {
    if (!vfDvAn() || frei || gegen || typeof dvFuerStrecke !== 'function' || !tiles || tiles.length < 3) return [];
    try { return dvFuerStrecke(tiles); } catch (e) { return []; }
  }
  function vfDvZustand(x, tiles) {
    const z = typeof dvTeile === 'function' ? dvTeile(x, tiles) : null, n = tiles.length;
    if (!z || z.length !== n) return null;
    const h = [];
    for (let k = 0; k < n; k++) h.push((k + 1 < n ? z[k + 1] : x.ms) - z[k]);
    if (h.some((v) => !(v > 0))) return null;
    return { x, h, e: null, kachel: -1, basis: 0, ok: false, f: 1, runden: 0 };
  }
  // Grundzeit je Teil (ms) aus der Tempokurve der NPC-Spur: Abschnitt i gehoert zu Teil pts[i+1].tile.
  function vfDvGrundzeit(npc, B, pts, n) {
    const e = new Array(n).fill(0), K = vfPfadK(), m = pts.length;
    for (let i = 0; i < m; i++) {
      const T = pts[(i + 1) % m].tile;
      if (!(T >= 0 && T < n)) continue;
      const ds = (B.bogen[i + 1] !== undefined ? B.bogen[i + 1] : B.runde) - B.bogen[i];
      const v = Math.max(0.05, B.v[i] * (npc.faktor || 1)) * K;
      if (ds > 0) e[T] += ds / v * 1000;
    }
    const mittel = e.reduce((a, b) => a + b, 0) / n || 1000;
    return e.map((x) => (x > 0 ? x : mittel));
  }
  function vfDvFaktor(npc, dt, B, pts) {
    const Z = npc.dv, n = Z.h.length;
    if (!Z.e) Z.e = vfDvGrundzeit(npc, B, pts, n);
    const roh = pts[npc.idx] ? pts[npc.idx].tile : -1;
    const k = roh >= 0 && roh < n ? roh : Z.kachel;
    if (!(dt > 0)) { Z.kachel = k; Z.basis = 0; Z.ok = false; return Z.f; }   // Start, Wiedereinsetzen: Teil nicht werten
    if (k !== Z.kachel) {
      const weiter = Z.kachel >= 0 && (Z.kachel + 1) % n === k;
      if (Z.ok && weiter && Z.basis > 0) {
        const alt = Z.e[Z.kachel], b = Z.basis * 1000;
        if (b > alt / 3 && b < alt * 3) Z.e[Z.kachel] = alt * 0.5 + b * 0.5;
        if (k === 0) Z.runden++;
      }
      Z.ok = weiter;
      Z.kachel = k; Z.basis = 0;
    }
    const gelb = (typeof flagState !== 'undefined') && flagState !== 'green';
    const formation = (typeof raceFormationLap !== 'undefined') && raceFormationLap;
    const ziel = (gelb || formation || !(k >= 0)) ? 1 : Math.max(VF_DV_GRENZE[0], Math.min(VF_DV_GRENZE[1], Z.e[k] / Z.h[k]));
    Z.f += (ziel - Z.f) * (1 - Math.exp(-dt / 0.3));
    Z.basis += Z.f * dt;
    return Z.f;
  }
  function vfNpcAnzahl() {
    if (typeof vfNpcFest === 'number') return vfNpcFest;
    try { const v = +localStorage.getItem(VF_NPC_STORE); return (v >= 0 && v <= 3) ? v : 3; } catch (e) { return 3; }
  }
  // Handling-Modus (v1.1.52): das Fahrmodell wie in ACC, und eine zweite, insgesamt schnellere
  // Abstimmung. "GT3" bleibt das praezise Modell aus den Autodaten; "Schnell" gibt mehr Grip
  // (muV/muH), mehr Einschlag (lenkGrad), eine schnellere Gierantwort (weniger Daempfung) und ein
  // hoeheres Tempo (Weg und Tacho, Faktor vfTempoFaktor).
  const VF_HANDLING_STORE = 'omegasim-vf-handling';
  // v1.3.5: 'gran' heisst Gran Hybrismo (wie Gran Turismo Sport), neu 'acc' Assetto Carrera (wie
  // ACC). Die Kennung 'gran' bleibt, damit eine gespeicherte Wahl weiter gilt.
  // v1.6.25 (Issue #9) BESTELLT: "Schnell" heisst "Pacejka" - die Kennung 'schnell' bleibt (gespeicherte Wahl).
  const VF_HANDLING_MODI = [{ id: 'gt3', name: 'GT3' }, { id: 'schnell', name: 'Pacejka (wie echte CH Autos, WIP)' },
                            { id: 'librecorsa', name: 'LibreCorsa GT3 (WIP)' }, { id: 'drift', name: 'Drift (WIP)' },
                            { id: 'rcdrift', name: 'RC DRIFT (WIP)' }];
  // v1.5.25: Gran Hybrismo und Assetto Carrera sind entfernt; eine gespeicherte Wahl faehrt als LibreCorsa GT3.
  const VF_HANDLING_ENTFERNT = { gran: 'librecorsa', acc: 'librecorsa' };
  // Abtrieb fuer Profile ohne eigene Werte (VF_GT3 hat kein kV/kH): N je (m/s)^2 je Achse, etwa
  // 19 % des Gewichts bei 216 km/h. Bis 1.3.4 rechnete Gran mit (P.kV || 0) * 1,5 - beim
  // Standardauto also mit null Abtrieb.
  const VF_ABTRIEB_GRUND = { kV: 0.28, kH: 0.40 };
  // BESTELLT: Latenz. Korrektur nach 1.2.66: vfHandling() wird je Bild gefragt (vfSchritt,
  // Gran-Modus) - localStorage.getItem ist ein synchroner Speicherzugriff und auf schwachen
  // Handys je Bild spuerbar. Gelesen wird einmal (und neu beim Start einer Fahrt), geschrieben
  // nur ueber vfHandlingSetzen(), das den Zwischenspeicher mitzieht.
  let vfHandlingCache = null;
  function vfHandling() {
    if (vfHandlingCache === null) {
      let v = null;
      try { v = localStorage.getItem(VF_HANDLING_STORE); } catch (e) { /* privat */ }
      if (VF_HANDLING_ENTFERNT[v]) v = VF_HANDLING_ENTFERNT[v];
      vfHandlingCache = VF_HANDLING_MODI.some((m) => m.id === v) ? v : 'gt3';
    }
    return vfHandlingCache;
  }
  function vfHandlingSetzen(id) {
    try { localStorage.setItem(VF_HANDLING_STORE, id); } catch (e) { /* privat */ }
    vfHandlingCache = null;
  }
  function vfHandlingName(id) { const m = VF_HANDLING_MODI.find((x) => x.id === id); return m ? t(m.name) : t('GT3'); }
  // v1.6.25 (Issue #9): Pacejka soll Rundenzeiten wie mit dem echten Auto ergeben. Der Tempofaktor ist die eine
  // Abgleichzahl dafuer (bis 1.6.24 fest 1,15 fuer "Schnell"); abgeglichen wird sie mit Rundenzeiten je Strecke, echt
  // und virtuell, sobald der Nutzer sie liefert (offen in Issue #9).
  // v1.7.121 BESTELLT: "calibrate the virtual 'wie echte autos' driving mode with the times you have" (Ziel: echte
  // Autos, Balkonia gut 16 s). Die Laengsbewegung von physEngine (rund 0,34 km/h je s Beschleunigung, 0,75 km/h je s
  // Bremsen) ist auf diesen kurzen Strecken fast nur Beschleunigung; der Tempofaktor skaliert Weg, Beschleunigung und
  // Bremsen, der Griff die Kurven. Abgeglichen mit einer Punktmassen-Runde ueber die Spur (gemessene Laengs- und
  // Querwerte, Ideallinie aus den 28 s des Nutzers von 1.6.56) auf die echten Zeiten: Balkonia 15,9 s (Gold 16),
  // Imolina 4,65 s (echt 4,64), Macaolo 11,4 s (echt 11,3). Werkzeug: omegasim-werkzeug/pacejka-kalibrierung.
  // v1.7.130 BESTELLT: "virtuell pacejka speed kalibrieren mit neuen zeiten". Neue Zeiten auf denselben eigenen Strecken,
  // echt (propacejka) und virtuell (vf-schnell, Mustang, mit 6 / 3,25): SatAz2 SGL4RG2JG2 echt 7,72 s, virtuell 6,61 s;
  // SGL4RGJG echt 8,04 s, virtuell 6,62 s. Virtuell war also rund 19 % zu schnell. Mit der Punktmassen-Runde (Mustang und
  // C5R gemessen) machen Tempo 4,5 und Griff 2,3 beide Strecken um den Faktor 1,20 langsamer (vorhergesagt 7,9 und 8,0 s).
  // v1.7.132 GEMELDET: "racing with pacejka in virtual still feels too fast" (gewaehlt: nur auf den Geraden langsamer). Tempo
  // 3,4 und Griff 2,5 geben dieselben Rundenzeiten (Punktmassen-Runde, je Strecke hoechstens 1,2 % Abweichung), aber rund
  // 10 % weniger Spitzentempo und Beschleunigung; die Kurven sind etwas schneller.
  // v1.8.105 BESTELLT: "Calibrate again the virtual handling 'pacejka like real cars' since you should have enough times
  // now." Online-Listen vom 08.12.2026: drei Strecken mit echten (propacejka) und virtuellen (vf-schnell) Zeiten, die
  // lange SGQ2RHLGRGJGR2W2R2L3R3GRG mit 3,4 / 2,5 gefahren, die zwei kurzen eigenen mit 6 / 3,25 (per Punktmassen-Runde
  // auf 3,4 / 2,5 umgerechnet). Virtuell war im Mittel (beste Runde und Median der fuenf besten) rund 5,5 % langsamer als
  // echt (1,03 / 0,98 / 1,10 bei der besten Runde). Die Punktmassen-Runde zeigt: der Tempofaktor wirkt auf diesen Bahnen
  // kaum auf die Rundenzeit (3,4 -> 3,8 nur 1 %), die Kurven bestimmen sie. Daher nur der Griff: 2,5 -> 2,8 macht alle
  // vier Messstrecken 5 % schneller, Geraden, Spitzentempo, Deckel und Anzeige bleiben wie in 1.7.132 gewaehlt. NPCs folgen
  // ueber vfNpcQuerMax, Strecken in echter Groesse behalten ihren Weg-Faktor (vfMassstabFaktor), nur die Kurven werden
  // dort ebenso griffiger. Werkzeug und Tabelle: omegasim-werkzeug/pacejka-kalibrierung (README, Abschnitt 1.8.105).
  const VF_PACEJKA_TEMPO = 3.4, VF_PACEJKA_GRIFF = 2.8;
  // v1.8.80 BESTELLT: "Hast du die reale Geschwindigkeit so angepasst, dass die angezeigten KMH und Beschleunigung natürlich
  // sind (nicht innerhalb von 1s 5 Gänge hochschalten) und sich das Auto nur eben nicht maßstabsgetreu sondern schneller
  // bewegt (virtuell: pajecka wie echte CH autos)?"
  // Ursache: der Tempofaktor (3,4) ging bis 1.8.77 in Weg UND Anzeige ein. Tacho, Anzeigegang, Drehzahl, Motorton,
  // Sichtfeld, Rumpeln und Tutorial liefen also mit dem 3,4-fachen Modelltempo, die angezeigte Beschleunigung war 3,4-mal
  // die von GT3: 0-100 in 0,63 s statt 2,6 s, Gang 2 bis 6 in 1,6 s. Jetzt ist VF.tempoFaktor NUR der Weg-Faktor (wie
  // schnell sich das Auto auf der Bahn bewegt, vfPfadK, NPCs, Stoesse, Querdynamik). Alles Angezeigte rechnet mit dem
  // Modelltempo mal TACHO_SCALE wie in GT3 (vfAnzeigeKmh): dieselbe Beschleunigung, dieselben Schaltpunkte, dieselbe
  // Hoechstgeschwindigkeit des Autos. Die Rundenzeiten auf den kleinen Bahnen bleiben (Weg unveraendert).
  // Freie Strecken in echter Groesse (VF_FREIE massstab, Hockenheim und Zolder): dort waere ein Weg mit 3,4-fachem Tempo
  // gegenueber dem Tacho absurd. Der Weg-Faktor ist dort der, mit dem das Auto genau so schnell faehrt, wie der Tacho zeigt.
  function vfMassstabFaktor(frei) {
    const m = frei && frei.massstab;
    // angezeigte km/h -> m/s -> Einheiten je s, geteilt durch Modell-km/h -> Einheiten je s (vfPfadK ohne Faktor)
    return m > 0 ? TACHO_SCALE * m / (100 * TRACK_UNITS_PER_CM) : 0;
  }
  // frei: Strecke der Fahrt (VF_FREIE-Eintrag aus vfFreiCache, null = gebaute Bahn); ohne Angabe VF.frei.
  function vfTempoFaktor(frei) {
    if (vfHandling() !== 'schnell') return 1.0;
    const fr = frei !== undefined ? frei : (typeof VF !== 'undefined' && VF ? VF.frei : null);
    return vfMassstabFaktor(fr) || VF_PACEJKA_TEMPO;
  }
  // Angezeigtes Tempo (Tacho, HUD, Sichtfeld, Rumpeln, Tutorial) aus dem Modelltempo: in allen Modi ohne Weg-Faktor.
  function vfAnzeigeKmh(kmhModell) { return Math.abs(kmhModell || 0) * TACHO_SCALE; }
  // Modell-km/h (physEngine) -> Bahneinheiten je s auf der Fahrspur, mit dem Tempofaktor der Fahrt. NPCs und Stoesse
  // rechnen damit wie das eigene Auto (Weg = km/h mal Tempofaktor), sonst kroechen sie in Pacejka hinterher.
  function vfPfadK() { return 100 * TRACK_UNITS_PER_CM / 3.6 * (VF.tempoFaktor || 1); }
  // Quergriff der NPCs: in Pacejka mit demselben Griff-Faktor wie das eigene Auto.
  function vfNpcQuerMax() { return VF_NPC_QUER_MAX * (vfHandling() === 'schnell' ? VF_PACEJKA_GRIFF : 1); }
  // v1.8.70 BESTELLT: "beim virtuellen fahren pacejka fahren die autos >400kmh. Das sollte wie bei den kleinen autos
  // gedeckelt sein und die normale Übersetzung haben - nur halt anders skaliert sein".
  // Ursache: in Pacejka laufen Weg, Tacho, Telemetrie und Anzeigegang mit Modelltempo mal Tempofaktor (3,4), physEngine
  // selbst aber deckelt nur das Modelltempo auf topSpeedKmh (4,0). Angezeigt wurden also bis zu 4,0 * 68,1 * 3,4 = 926 km/h.
  // Auf den kleinen Strecken begrenzt die Beschleunigung (Balkonia hoechstens rund 224 km/h), auf langen Geraden (freie
  // Strecken Hockenheim und Zolder, grosse eigene Bahnen) lief das Auto weit ueber 400, und der Anzeigegang stand ab
  // 272 km/h im letzten Gang am Begrenzer. Der Massstab der freien Strecken (1,845 Einheiten je Meter) geht nicht ein.
  // Jetzt: das Tempo MIT Faktor (das, was Weg, Tacho und Anzeigegang sehen) laeuft wie in den anderen Modi gegen die
  // Hoechstgeschwindigkeit des Autos, die physEngine im letzten Gang erreicht (Schub = Widerstand, vfDeckelKmh). Darunter
  // bleibt alles wie bisher: der Zuwachs wird erst ab VF_DECKEL_AB (75 %) dieser Grenze weich auf null gefuehrt
  // (v1.8.80: entfallen, siehe vfTempoDeckeln)
  // (Smoothstep). Die Punktmassen-Runde zeigt auf den Abgleich-Strecken hoechstens 0,02 % langsamere Runden. Die Gaenge
  // (vfAnzeigeAntrieb) schalten damit bei denselben angezeigten km/h wie in GT3 und erreichen den letzten Gang unter dem
  // Begrenzer. Gilt fuer das eigene Auto (vfSpielerSchritt) und die NPCs (vfNpcSteuern); die echte Fahrt bleibt unberuehrt.
  // Hoechstgeschwindigkeit des Motors e im letzten Gang bei Vollgas, in Modell-km/h (ohne Tempofaktor): Nullstelle von
  // Schub minus Widerstand (dieselben Formeln wie physEngine.update). Je Motor zwischengespeichert.
  function vfDeckelKmh(e, drag) {
    const cfg = e.config, top = cfg.topSpeedKmh || 4, gears = cfg.gears;
    if (!gears || !gears.length || typeof e.thrustAt !== 'function' || typeof e.resistAt !== 'function') return top;
    const A = e.accelScale(), g = gears.length - 1, dk = drag > 0 ? drag : 1;
    const C = e.vfDeckel;
    if (C && C.top === top && C.gears === gears && C.A === A && C.dk === dk && C.rs === cfg.rpmScale && C.rr === cfg.ratioRef) return C.v;
    const f = (v) => e.thrustAt(v, g, 1, A) - e.resistAt(v, A, true, g, dk);
    let lo = 0.3 * top, hi = 1.3 * top, v = top;
    if (!(f(lo) > 0)) v = lo;
    else {
      let gef = false;
      for (let x = lo + 0.01 * top; x <= hi + 1e-9; x += 0.01 * top) { if (!(f(x) > 0)) { hi = x; lo = x - 0.01 * top; gef = true; break; } }
      if (gef) { for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; } v = lo; } else v = hi;
    }
    e.vfDeckel = { top, gears, A, dk, rs: cfg.rpmScale, rr: cfg.ratioRef, v };
    return v;
  }
  // Ein Schritt des Deckels: vorher = Modelltempo vor dem Physikschritt. Nur in Pacejka (Tempofaktor > 1) und vorwaerts.
  // v1.8.80: die Anzeige rechnet nicht mehr mit dem Tempofaktor (vfAnzeigeKmh). Die Grenze ist daher wieder die
  // Hoechstgeschwindigkeit des Autos im MODELLtempo (angezeigt = die des Autos, 272 km/h), nicht mehr ein Drittel davon,
  // und der weiche Uebergang ab 75 % entfaellt (die angezeigte Beschleunigung soll wie in GT3 sein). Auf den kleinen Bahnen
  // begrenzt die Beschleunigung, der Deckel greift dort nie: die Rundenzeiten sind die abgeglichenen von 1.7.132. Was bleibt,
  // ist die harte Grenze: das Modelltempo steigt nie ueber die Hoechstgeschwindigkeit (Gefaelle, Stoss).
  function vfTempoDeckeln(e, vorher) {
    const tf = VF.tempoFaktor || 1, st = e && e.state;
    if (!st || !(tf > 1.0001) || !(st.speedKmh > 0)) return;
    const vMax = Math.min(vfDeckelKmh(e, st.setupDrag), (e.config.topSpeedKmh || 4) * (st.setupVmax || 1));
    if (st.speedKmh > vMax) st.speedKmh = Math.max(vMax, Math.min(st.speedKmh, Math.max(0, vorher || 0)));
  }
  // Grafik der virtuellen Fahrt: Performance (wie bisher, fuer schwache Handys) oder Quality (besseres
  // Licht, Tonemapping, Schatten, Vignette). v1.5.90 BESTELLT: "Virtuelles Fahren Standardeinstellungen ändern: Licht
  // aus, qualität (nicht performance)". Ohne eigene Wahl gilt Quality; die Bildraten-Wache (vfWacheMessen) schaltet auf
  // schwachen Geraeten Effekte ab. Wer Performance gewaehlt hat, behaelt es.
  const VF_GRAFIK_STORE = 'omegasim-vf-grafik';
  // v1.7.17: dazu Ultra (WIP, 60g-ultra.js) - Quality plus Rauch-Sprites, Reifenspuren und mehr Aufloesung.
  const VF_GRAFIK_MODI = [{ id: 'perf', name: 'Performance' }, { id: 'qual', name: 'Quality' }, { id: 'ultra', name: 'Ultra (WIP)' }];
  function vfGrafik() {
    try { const v = localStorage.getItem(VF_GRAFIK_STORE); return v === 'perf' ? 'perf' : v === 'ultra' ? 'ultra' : 'qual'; } catch (e) { return 'qual'; }
  }
  function vfGrafikQual() { return vfGrafik() !== 'perf'; }
  function vfGrafikSetzen(id) {
    try { localStorage.setItem(VF_GRAFIK_STORE, id); } catch (e) { /* egal */ }
  }
  // ---- RC STUNT COPTER: STEUER-OPTIONEN (v1.6.27, Issue #15) ---------------------------------
  // Aus dem RC-Spiel (invertRoll, gyroAssist): Rollen/Nicken umkehrbar und eine Gyro-Stabilisierung,
  // die den Helikopter ohne Eingang von selbst aufrichtet. Gespeichert unter eigenen Schluesseln.
  const VF_HUB_INVERT_ROLL_STORE = 'omegasim-vf-hub-invert-roll';
  const VF_HUB_INVERT_PITCH_STORE = 'omegasim-vf-hub-invert-pitch';
  const VF_HUB_GYRO_STORE = 'omegasim-vf-hub-gyro';
  function vfHubInvertRoll() { try { return localStorage.getItem(VF_HUB_INVERT_ROLL_STORE) === 'an'; } catch (e) { return false; } }
  function vfHubInvertPitch() { try { return localStorage.getItem(VF_HUB_INVERT_PITCH_STORE) === 'an'; } catch (e) { return false; } }
  function vfHubGyro() { try { return localStorage.getItem(VF_HUB_GYRO_STORE) !== 'aus'; } catch (e) { return true; } }
  function vfHubSetzen(key, an) { try { localStorage.setItem(key, an ? 'an' : 'aus'); } catch (e) { /* egal */ } }
  // v1.5 (WIP, Plan Paket 4 "Tageszeit"): Farbstimmung der virtuellen Fahrt. Himmel (Horizont, Zenit), Nebel
  // und die Farbe des Lichts auf allem Beleuchteten; selbstleuchtende Teile (Lichter) bleiben, wie sie sind.
  // Die Sonnenrichtung bleibt fest (die Schattenkarte haengt an ihr). Keine Nacht: es gibt keine Lichtkegel.
  // Mittag ist genau das bisherige Bild.
  const VF_TZ_STORE = 'omegasim-vf-tageszeit';
  const VF_TAGESZEITEN = [
    { id: 'mittag', name: 'Mittag', sonne: [1, 1, 1], horizont: [0.66, 0.78, 0.90], zenit: [0.18, 0.36, 0.66] },
    { id: 'morgen', name: 'Morgen', sonne: [1.0, 0.93, 0.86], horizont: [0.88, 0.80, 0.74], zenit: [0.34, 0.50, 0.78] },
    { id: 'abend', name: 'Abend', sonne: [0.98, 0.72, 0.52], horizont: [0.96, 0.62, 0.42], zenit: [0.22, 0.24, 0.48] },
    // v1.7.70 BESTELLT: "add the option to select 'night' apart from day, morning, and evening". Mondlicht (blaeulich,
    // dunkel), Sterne im Himmel, Licht der Autos ist an, Flutlichter leuchten voll.
    { id: 'nacht', name: 'Nacht', sonne: [0.26, 0.29, 0.40], horizont: [0.07, 0.09, 0.15], zenit: [0.012, 0.02, 0.05], dunkel: 0.82, nacht: 1 },
  ];
  // v1.7.70 BESTELLT: "a cloudy option that is a separate choice from time of day (as opposed to the clear blue sky version;
  // can be a skybox - use what works best for performance)". Die Wolken rechnet der Himmels-Shader schon (Rauschen, nur im
  // Himmel); Bewoelkt dreht ihre Dichte hoch, faerbt Himmel grau und daempft die Sonne - keine Textur, kein zusaetzlicher
  // Durchgang. Klar = das bisherige Bild.
  const VF_HIMMEL_STORE = 'omegasim-vf-himmel';
  const VF_HIMMEL = [{ id: 'klar', name: 'Klar' }, { id: 'bewoelkt', name: 'Bewölkt' }];
  function vfHimmelArt() { try { return localStorage.getItem(VF_HIMMEL_STORE) === 'bewoelkt' ? 'bewoelkt' : 'klar'; } catch (e) { return 'klar'; } }
  function vfHimmelSetzen(id) { try { localStorage.setItem(VF_HIMMEL_STORE, id); } catch (e) { /* egal */ } }
  // Tageszeit mit Bewoelkung verrechnet (eigene Kopie, id bleibt die der Tageszeit).
  function vfTzMitHimmel(z, art) {
    if (art !== 'bewoelkt') return z;
    const hell = (v) => (v[0] + v[1] + v[2]) / 3, grau = [0.60, 0.63, 0.67];
    const lh = hell(z.horizont) / 0.78, lz = hell(z.zenit) / 0.40;
    const mix = (a, b, f) => a.map((x, i) => x + (b[i] - x) * f);
    const ls = hell(z.sonne);
    return Object.assign({}, z, {
      horizont: mix(z.horizont, grau.map((g) => g * Math.min(1.1, lh)), 0.85),
      zenit: mix(z.zenit, grau.map((g) => g * 0.86 * Math.min(1.1, lz)), 0.93),
      sonne: mix(z.sonne, [ls, ls, ls], 0.5).map((x) => x * 0.74),
      wolken: 1, bedeckt: 1 });
  }
  // v1.7.74 BESTELLT: "Das Autolicht soll nachts auch heller werden". Dunkelheit fuer die Scheinwerfer: 0 am Mittag,
  // Morgen 0,15, Abend 0,35, Nacht 1, bewoelkt +0,2.
  function vfNachtLicht() {
    const z = vfTz();
    const b = z.id === 'nacht' ? 1 : z.id === 'abend' ? 0.35 : z.id === 'morgen' ? 0.15 : 0;
    return Math.min(1, b + (z.bedeckt ? 0.2 : 0));
  }
  // Wolken, Regen-Grau, Nacht und Sterne fuer den Himmels-Shader (alle drei Stellen: Bild, Umgebungskarte, Ultra).
  function vfHimmelWetter(gl, H) {
    const z = vfTz();
    gl.uniform1f(H.wolken, z.wolken !== undefined ? z.wolken : VF_WOLKEN);
    gl.uniform1f(H.regen, Math.max(vfRegenStaerke(), z.bedeckt ? 0.62 : 0));
    if (H.dunkel) gl.uniform1f(H.dunkel, z.dunkel || 0);
    if (H.nacht) gl.uniform1f(H.nacht, z.nacht || 0);
  }
  function vfTageszeit() {
    let v = 'mittag';
    try { v = localStorage.getItem(VF_TZ_STORE) || 'mittag'; } catch (e) { v = 'mittag'; }
    return VF_TAGESZEITEN.find((x) => x.id === v) || VF_TAGESZEITEN[0];
  }
  function vfTageszeitSetzen(id) { try { localStorage.setItem(VF_TZ_STORE, id); } catch (e) { /* egal */ } }
  // Je Fahrt einmal gelesen (VF.tz), nicht je Bild.
  function vfTz() { return VF.tz || VF_TAGESZEITEN[0]; }
  // v1.5.94 (G3) BESTELLT ("Dunst zur Sonne"): in der Ferne Richtung Sonne heller und waermer. Die Dunstfarbe mischt den
  // Horizont mit warmem Sonnenlicht; die Shader nehmen sie je nach Blickrichtung zur Sonne (vsd) statt des Nebels.
  function vfDunstFarbe(z) {
    const h = z.horizont, s = z.sonne, w = [1.0, 0.90, 0.74];
    return [0, 1, 2].map((i) => Math.min(1, h[i] * 0.55 + w[i] * s[i] * 0.5));
  }
  function vfTzSetzen(gl, u) {
    const z = vfTz();
    if (u.nebel) gl.uniform3f(u.nebel, z.horizont[0], z.horizont[1], z.horizont[2]);
    if (u.dunst) { const d = VF.dunstF || z.horizont; gl.uniform3f(u.dunst, d[0], d[1], d[2]); }
    if (u.aug && VF.augeJetzt) gl.uniform3f(u.aug, VF.augeJetzt[0], VF.augeJetzt[1], VF.augeJetzt[2]);
    if (u.sonne) gl.uniform3f(u.sonne, z.sonne[0], z.sonne[1], z.sonne[2]);
    // v1.5: Lackreflexe (Modell-Shader Quality) spiegeln denselben Himmel.
    if (u.horizont) gl.uniform3f(u.horizont, z.horizont[0], z.horizont[1], z.horizont[2]);
    if (u.zenit) gl.uniform3f(u.zenit, z.zenit[0], z.zenit[1], z.zenit[2]);
  }
  // v1.3.124: Grafik-Feinschliff (BESTELLT). Regler (Konsole) fuer die Bildqualitaet im Quality-Modus.
  // VF_BELICHTUNG: Gesamthelligkeit. VF_BUMP_BODEN/BAHN: Relief-Staerke (0 = aus, wenn der Boden
  // verrauscht wirkt). VF_AO_INNEN: Dunkelheit neben den Randsteinen (kleiner = dunkler).
  // VF_SCHATTEN_BIAS_*: Schatten-Bias; erhoehen bei Streifen ("acne"), senken, wenn Schatten abheben.
  // Beim Laden gelesen: ohne try warf ein gesperrter Speicher (privater Modus, file:// in manchen
  // WebViews) hier, mitten im gemeinsamen Skript, und ein Tippfehler in der Konsole ("0,5") wurde NaN
  // und schwaerzte den ganzen Shader. Ungueltiges faellt auf die Vorgabe zurueck.
  function vfReglerLesen(schluessel, vorgabe) {
    try { const v = localStorage.getItem(schluessel); const z = v === null || v === '' ? NaN : +v; return Number.isFinite(z) ? z : vorgabe; }
    catch (e) { return vorgabe; }
  }
  const VF_BELICHTUNG = vfReglerLesen('omegasim-vf-belichtung', 1.0);
  const VF_BUMP_BODEN = vfReglerLesen('omegasim-vf-bump-boden', 1.0);
  const VF_BUMP_BAHN = vfReglerLesen('omegasim-vf-bump-bahn', 0.6);
  // v1.8.105 BESTELLT: "Grafik bei High macht, dass die Strecke etwas zu rau aussieht und zu hell". Ursache: in Quality (High)
  // spiegelt die Fahrbahn den Himmel mit dem Glanzkanal der Textur je Pixel (Sandkorn 0,7..1,3), das Korn blitzte in der
  // ganzen Spiegelung als helles Rauschen; dazu fehlte die Abdunklung, die Ultra hat (VF_MATERIAL.bahn.dunkel). Nur die
  // Carrera-Fahrbahn in Quality: Grundfarbe um dunkel dunkler wie in Ultra, Glanzkorn zu glatt Teilen zum mittleren Glanz
  // der Textur (wie gl2S in Ultra), Himmelsspiegelung mal spiegel, Relief mal bump. Performance und Ultra bleiben, kein
  // zusaetzlicher Texturzugriff (ein vec4-Uniform je Zeichenaufruf).
  const VF_QUAL_BAHN = { dunkel: 0.25, glatt: 0.75, spiegel: 0.7, bump: 0.5 };
  // Mittlerer Glanz (Alphakanal) der Fahrbahntextur, je Bahnart einmal (jedes 7. Pixel reicht).
  const vfQualBahnMittel = {};
  function vfQualBahn() {
    const art = vfBahnArt();
    if (vfQualBahnMittel[art] === undefined) {
      let m = 0.64;
      try { const d = vfBahnTexturDaten().d; let s = 0, n = 0; for (let i = 3; i < d.length; i += 28) { s += d[i]; n++; } if (n) m = s / n / 255; } catch (e) { /* Vorgabe */ }
      vfQualBahnMittel[art] = m;
    }
    return [VF_QUAL_BAHN.dunkel, VF_QUAL_BAHN.glatt, vfQualBahnMittel[art], VF_QUAL_BAHN.spiegel];
  }
  const VF_AO_INNEN = vfReglerLesen('omegasim-vf-ao-innen', 0.6);
  const VF_SCHATTEN_BIAS = vfReglerLesen('omegasim-vf-schatten-bias', 0.0015);
  // v1.5.151: PCF-Kernradius in Texeln (statt der festen 0.0004 in UV). Der Kern wird im Draw-Pfad mit der
  // Kartengroesse skaliert (biasPixel = VF_SCHATTEN_PCF / size), damit die Kante bei 512 und bei 1024 gleich
  // weich ist. 1.0 = 3x3-Kern auf den Texelzentren (sauber, keine Rundungsties); der alte Regler
  // 'omegasim-vf-schatten-bias-pixel' (0.0004) war kleiner als ein Texel und liess die Kante eckig.
  // v1.5.152: das Auto nutzt einen 5x5-Kern (25 Abtastungen, gleicher Radius) - die Selbstschatten des Autos
  // liegen nah an der Kamera und brauchen die breitere Kante; der Boden bleibt beim 3x3-Kern.
  const VF_SCHATTEN_PCF = vfReglerLesen('omegasim-vf-schatten-pcf', 1.0);
  // Studienmodus: FOV aus Bildschirm/Abstand, Zoom der Fahrer-Kamera aus, fester NPC-Seed. Nur aktiv,
  // wenn der Nutzer die Schluessel in der Konsole setzt (siehe Bestellung). Das JSON-Log (Bildzeiten)
  // ist entfernt: es lief nie (sein Zaehler stieg nur in ihm selbst) und kostete je Bild ein shift().
  const VF_STUDIE = (() => { try { return localStorage.getItem('omegasim-vf-studie') === '1'; } catch (e) { return false; } })();
  const VF_STUDIE_FOV = (() => { try { const v = JSON.parse(localStorage.getItem('omegasim-vf-studie-fov') || 'null'); return v && v.bildHoeheCm > 0 ? v : null; } catch (e) { return null; } })();
  const VF_STUDIE_ZOOM_AUS = (() => { try { return localStorage.getItem('omegasim-vf-studie-zoomaus') === '1'; } catch (e) { return false; } })();
  const VF_SEED = (() => { try { const v = +localStorage.getItem('omegasim-vf-seed'); return Number.isFinite(v) ? v : null; } catch (e) { return null; } })();
  function vfStudieFov() {
    if (!VF_STUDIE_FOV) return null;
    const vf = (VF_STUDIE_FOV.bildHoeheCm / VF_STUDIE_FOV.abstandCm);
    return (2 * Math.atan(vf / 2)) * 180 / Math.PI;
  }
  function vfStudieSeed() {
    if (!VF_SEED) return 4242;
    return VF_SEED;
  }
  // Bogenlaengen der Mittellinie (geschlossene Schleife): bogen[i] = Laenge bis Punkt i, bogen[n] = Runde.
  function vfNpcBogen(pts) {
    const bogen = [0];
    for (let i = 1; i <= pts.length; i++) {
      const a = pts[i - 1], b = pts[i % pts.length];
      bogen[i] = bogen[i - 1] + Math.hypot(b.x - a.x, b.y - a.y);
    }
    return { bogen, runde: bogen[pts.length] };
  }
  // Geradentempo der Garagenstufe in Modell-km/h: dieselbe Rechnung wie ghostStufeFaktor() fuer ein
  // echtes NPC-Auto (Stufe relativ zur Vorgabe ghostCfg.speed), als Anteil des Vollgastempos.
  function vfNpcStufenTempo(stufe) {
    const st = typeof GHOST_TEMPO_STUFEN !== 'undefined' ? GHOST_TEMPO_STUFEN[stufe === undefined ? VF_NPC_STUFE : stufe] : null;
    const basis = (typeof ghostCfg !== 'undefined' && ghostCfg.speed) || 0.55;
    const anteil = st && !st.max ? st.speed / 0.55 * basis : basis;
    const top = (physEngine && physEngine.config && physEngine.config.topSpeedKmh) || 4;
    return Math.max(0.2, Math.min(1, anteil)) * top * VF_NPC_KALIBRIER;
  }
  // Das Fahrzeugmodell eines NPC: eine eigene, stumme Instanz wie in startGhost() (90-ghosts.js) und
  // 61-simlinie.js - die Abstimmung des eigenen Autos, aber Automatik, ohne Boxenlimiter, ohne Tank-
  // und Reifeneinfluss, trocken, ohne Meldungen, Ruckeln und Schaltton.
  function vfNpcMotor() {
    const e = new CarreraPhysicsEngine();
    Object.assign(e.config, physEngine.config);
    e.config.gears = physEngine.config.gears;
    Object.assign(e.config, { autoShift: true, speedLimitFactor: 1, fuelWeightEffect: 0, tyreEffect: 0, gripScale: 1, aquaplaning: 0 });
    e.spieler = 9;
    e.meldung = () => {}; e.ruck = () => {}; e.schaltTon = () => {};
    if (typeof e.calibrateAccel === 'function') e.calibrateAccel();
    e.state.driveMode = 'forward';
    e.state.currentGear = 0;
    return e;
  }
  // Kruemmung einer geschlossenen Linie je Punkt (rad je Einheit, + = rechts), gemessen zwischen den
  // Sehnen ueber 3 Punkte davor und danach. Von Punkt zu Punkt gemessen gab es auf Balkonia an der
  // Schliessstelle einen Knick mit Radius 3 (Bahnradien sonst 17, 34, 56, 73): dort haette der NPC fast
  // angehalten. Ueber sechs Punkte bleibt ein Kreisbogen exakt, ein Knick wird geglaettet.
  function vfNpcKruemmung(pts) {
    const n = pts.length, W = 3, k = new Array(n);
    const dir = (a, b) => Math.atan2(b.x - a.x, -(b.y - a.y));
    for (let i = 0; i < n; i++) {
      const a = pts[(i - W + n) % n], p = pts[i], b = pts[(i + W) % n];
      let d = dir(p, b) - dir(a, p);
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const s = Math.hypot(p.x - a.x, p.y - a.y) + Math.hypot(b.x - p.x, b.y - p.y);
      k[i] = s > 1e-6 ? d / (s / 2) : 0;
    }
    return k;
  }
  // Die Fahrspur eines NPC: die Mittellinie um seinen Querversatz verschoben, mit eigener Bogenlaenge,
  // Kruemmung und erlaubtem Tempo je Punkt. Eigene Spur statt Mittellinie, weil auf der Innenbahn der
  // Radius kleiner ist (Haarnadel 17 Einheiten, Versatz 3: 18 % mehr Querbeschleunigung).
  //   Kurve:  a_quer = v_GT3 * Gierrate = REAL_SCALE * v^2 * k (v in Modell-m/s, k in 1/m Modell)
  //           also v_E^2 = VF_NPC_QUER_MAX * 100 * TRACK_UNITS_PER_CM / (REAL_SCALE * k)   (Einheiten/s)
  //   Bremse: rueckwaerts um die Runde (zweimal, wegen Start/Ziel) v_i^2 <= v_(i+1)^2 + 2 * a * ds
  function vfNpcBahn(npc, pts, nrm) {
    if (npc.bahn && npc.bahn.quelle === pts && npc.bahn.offset === npc.offset) return npc.bahn;
    const n = pts.length, q = npc.offset || 0;
    const lauf = pts.map((p, i) => ({ x: p.x + nrm[i].x * q, y: p.y + nrm[i].y * q }));
    // Die Schliessstelle: auf Balkonia liegt der letzte Punkt der Mittellinie 0,44 Einheiten vor dem
    // ersten (sonst 2,4 bis 2,9 Einheiten Abstand) und nicht genau auf der Linie. Dort sprang die
    // Fahrtrichtung um 4,9 Grad in einem Bild. Ein Punkt mit so kurzem Nachbarabschnitt kommt auf die
    // Mitte seiner Nachbarn.
    const ds = (i) => { const a = lauf[i], b = lauf[(i + 1) % n]; return Math.hypot(b.x - a.x, b.y - a.y); };
    const median = lauf.map((_, i) => ds(i)).sort((x, y) => x - y)[n >> 1];
    for (let i = 0; i < n; i++) {
      if (Math.min(ds(i), ds((i - 1 + n) % n)) < median * 0.35) {
        const a = lauf[(i - 1 + n) % n], b = lauf[(i + 1) % n];
        lauf[i] = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      }
    }
    const bogen = vfNpcBogen(lauf);
    const kr = vfNpcKruemmung(lauf);
    const K = vfPfadK();                                     // Modell-km/h -> Einheiten je s (mit Tempofaktor)
    const vGerade = vfNpcStufenTempo();
    const v = kr.map((k) => {
      const a = Math.abs(k);
      return a > 1e-6 ? Math.min(vGerade, Math.sqrt(vfNpcQuerMax() * 100 * TRACK_UNITS_PER_CM / (REAL_SCALE * a)) / K) : vGerade;
    });
    const aB = VF_NPC_BREMS * K;
    for (let r = 2 * n - 1; r >= 0; r--) {
      const i = r % n, j = (i + 1) % n;
      const uj = v[j] * K, ds = bogen.bogen[i + 1] - bogen.bogen[i];
      const vi = Math.sqrt(uj * uj + 2 * aB * ds) / K;
      if (vi < v[i]) v[i] = vi;
    }
    npc.bahn = { quelle: pts, offset: npc.offset, lauf, bogen: bogen.bogen, runde: bogen.runde, kr, v, vGerade };
    return npc.bahn;
  }
  // Punkt auf der Spur bei Bogenlaenge s (gewickelt), Suche ab Punkt j0.
  function vfNpcPunkt(B, s, j0) {
    const n = B.lauf.length;
    s = ((s % B.runde) + B.runde) % B.runde;
    let j = Math.max(0, Math.min(n - 1, j0 || 0));
    while (j < n - 1 && B.bogen[j + 1] <= s) j++;
    while (j > 0 && B.bogen[j] > s) j--;
    const f = Math.max(0, Math.min(1, (s - B.bogen[j]) / Math.max(1e-9, B.bogen[j + 1] - B.bogen[j])));
    const p = B.lauf[j], q = B.lauf[(j + 1) % n];
    return { j, f, x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f };
  }
  // Gelbe Flagge / Einfuehrungsrunde: Zieltempo der NPCs in Modell-km/h deckeln. Die Geister rechnen
  // unter ghostTick mit Faktoren (yellowFactor, formationPace); hier dasselbe in Modell-km/h.
  function vfGelbZiel() {
    const top = (physEngine && physEngine.config && physEngine.config.topSpeedKmh) || 4;
    const f = (typeof yellowFactor === 'function') ? yellowFactor() : 0.27;
    return Math.max(0.1, top * f);
  }
  function vfFormationZiel() {
    const top = (physEngine && physEngine.config && physEngine.config.topSpeedKmh) || 4;
    const f = (typeof formationPace === 'function') ? formationPace() : 0.35;
    return Math.max(0.1, top * f);
  }
  // ---- v1.7.115: BOXENSTOPPS DER VIRTUELLEN NPCs (WIP) ----------------------------------------------------------------
  // BESTELLT (04.12.2026): "Can you implement NPC pit stops in virtual driving? there should be virtual npc options like there
  // are normal npc options. you can also put the difficulty option there". Hintergrund ist Issue #25 (gnen54): "Abhaengig vom
  // Reifenverschleiss und Benzinverbrauch sollten die NPCs an die Box fahren, um eine Chancengleichheit zum aktiven Fahrer
  // zu gewaehrleisten."
  //   - Tank und Reifen je NPC mit den Raten des eigenen Autos: Sprit |Gas| * dt * fuelDrainPerSec (Prozent, wie
  //     fuelTankTick), Reifen tyreWearRate * Mischung * tyreEffect * Arbeit * dt (wie 40-physics.js; Arbeit aus Quer- und
  //     Laengsausnutzung mal Tempo durch Hoechsttempo). Die NPCs fahren die Mischung des Spielers. Abgefahrene Reifen kosten
  //     in Kurven Tempo (Griff 1 - tyreWearPenalty * Verschleiss, das Kurventempo mit der Wurzel daraus).
  //   - Entscheidung einmal je Runde am Entscheidungspunkt vor der Boxengasse (vfNpcBoxNoetig): Tank reicht nicht bis ins
  //     Ziel und nicht mehr fuer eine weitere Runde mit Reserve; Reifen ueber 70 % oder in der naechsten Runde ueber 90 %,
  //     ausser sie halten bis ins Ziel; Pflicht-Boxendurchfahrt gleichmaessig ueber das Rennen verteilt. Nie in Derby und
  //     Knockout, unter Gelb oder in der Einfuehrungsrunde. Sprit aus (Verbrauch 0) und Reifen aus (tyreEffect 0) zaehlen nicht.
  //   - Fahrt: an den Rand auf der Boxenseite, ab der Bucht mit dem Tempolimit der Box (PIT_SPEED_FACTOR), Halt auf dem
  //     eigenen Platz in der Bucht (je NPC einer), Standzeit wie beim Spieler (Tanken PIT_FUEL_PER_SEC und Reifen
  //     PIT_TYRE_CHANGE_S parallel, ein gutes Boxenspiel, dazu die Erholung PIT_ERHOL_BASE), aufgebockt mit Radwechsel, dann
  //     mit Tempolimit raus und erst zurueck auf die eigene Spur, wenn sie frei ist (vfNpcVerkehrPlanen).
  //   - Kein Speicher je Schritt: der Zustand steht in npc.box (einmal je Fahrt angelegt), die Orte je Spur in npc.box.geo.
  const VF_NPC_BOX_STORE = 'omegasim-vf-npc-box';
  // v1.8.78 BESTELLT: "in der virtuellen garage bitte tankverbrauch einstellen lassen, sonst hält er in zolder nichtmal eine runde".
  // Tankverbrauch der virtuellen Fahrt: Aus / 0,5x / 1x / 2x. Der echte Regler (setting-fuel-drain, % je Sekunde bei Vollgas)
  // gilt fuer das echte Fahren unveraendert; in der virtuellen Fahrt (VF.aktiv) multipliziert vfSpritFaktor() ihn mit der
  // Stufe und mit einem Streckenfaktor: der Regler ist auf kurze Carrera-Bahnen mit Runden von wenigen Sekunden gedacht,
  // Zolder oder Hockenheim brauchen rund 100 s je Runde und leerten den Tank in einer Runde. Darum gilt der Verbrauch bis
  // VF_SPRIT_REF_E Zeicheneinheiten Rundenlaenge (rund 645 m) unveraendert und sinkt darueber im Verhaeltnis der Laenge
  // (Tank je Runde bleibt wie auf der Referenzbahn). Zolder (7340 E): Faktor 0,16, rund 8 Runden je Tank bei 1x.
  const VF_SPRIT_STORE = 'omegasim-vf-sprit';
  const VF_SPRIT_REF_E = 1200, VF_SPRIT_MIN = 0.04;
  const VF_SPRIT_STUFEN = [{ id: 'aus', f: 0, name: 'Aus' }, { id: 'halb', f: 0.5, name: '0,5x' }, { id: 'eins', f: 1, name: '1x' }, { id: 'zwei', f: 2, name: '2x' }];
  function vfSpritStufe() {
    try { const v = localStorage.getItem(VF_SPRIT_STORE); const s = VF_SPRIT_STUFEN.find((x) => x.id === v); if (s) return s; } catch (e) { /* egal */ }
    return VF_SPRIT_STUFEN[2];   // Vorgabe 1x
  }
  // Laenge der gefahrenen Mittellinie in Zeicheneinheiten (je VF.pts einmal gerechnet).
  function vfBahnLaengeE() {
    const P = VF.pts;
    if (!P || P.length < 3) return 0;
    if (VF.sprLen && VF.sprLen.pts === P) return VF.sprLen.L;
    let L = 0;
    for (let i = 1; i < P.length; i++) L += Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
    L += Math.hypot(P[0].x - P[P.length - 1].x, P[0].y - P[P.length - 1].y);
    VF.sprLen = { pts: P, L };
    return L;
  }
  function vfSpritStreckenFaktor() {
    const L = vfBahnLaengeE();
    return L > VF_SPRIT_REF_E ? Math.max(VF_SPRIT_MIN, VF_SPRIT_REF_E / L) : 1;
  }
  // Faktor auf den echten Verbrauchsregler: 1 ausserhalb der virtuellen Fahrt (echtes Fahren, BLE, unveraendert).
  function vfSpritFaktor() {
    if (typeof VF === 'undefined' || !VF || !VF.aktiv) return 1;
    return vfSpritStufe().f * vfSpritStreckenFaktor();
  }
  const VF_NPC_BOX = { reifenMax: 0.7, reifenNaechste: 0.9, reserve: 0.35, ziel: 0.15, spiel: 0.85, rand: 0.6, langsam: 0.12 };
  function vfNpcBoxAn() { try { return localStorage.getItem(VF_NPC_BOX_STORE) !== 'aus'; } catch (e) { return true; } }
  function vfNpcSpritAn() { return fuelDrainPerSec > 0 && vfSpritFaktor() > 0 && !(typeof vfDriftOhneSprit === 'function' && vfDriftOhneSprit()); }
  function vfNpcReifenAn() { return VF.npcVerschleiss > 0 && tyreSimOn(); }
  // Einmal je Fahrt (vfNpcStarten): Schalter, Verschleissrate der Mischung des Spielers, Starttank wie der Spieler.
  function vfNpcBoxRennen() {
    VF.npcBoxAn = vfNpcBoxAn() && VF.modus !== 'derby' && VF.modus !== 'knockout';
    VF.npcBoxOrt = null;
    let eff = 0, mix = 1, rate = 0, strafe = 0, tank = 100;
    try {
      eff = Math.max(0, physEngine.config.tyreEffect || 0);
      mix = mischungWert(tyres, 'verschleiss');
      rate = physEngine.config.tyreWearRate || 0;
      strafe = (physEngine.config.tyreWearPenalty || 0) * Math.min(1, eff);
    } catch (e) { eff = 0; }
    try { tank = (typeof setupStartTankL === 'function' ? setupStartTankL() : raceFuelStartL) / FUEL_TANK_LITERS * 100; } catch (e) { tank = 100; }
    VF.npcVerschleiss = rate * mix * eff;
    VF.npcReifenStrafe = strafe;
    VF.npcStartTank = Math.max(5, Math.min(100, tank || 100));
  }
  function vfNpcBoxStart(npc, platz) {
    npc.tank = VF.npcStartTank > 0 ? VF.npcStartTank : 100;
    npc.reifen = 0; npc.boxDurch = 0; npc.stopps = 0; npc.zeit = 0;
    npc.messTank = -1; npc.messReifen = 0; npc.messZeit = 0; npc.messWeg = 0; npc.proRundeTank = 0; npc.proRundeReifen = 0; npc.rundenZeit = 0;
    npc.boxPlatz = platz || 0;
    npc.box = { phase: '', grund: '', name: '', rest: 0, dauer: 0, reifenS: 0, tankZiel: 0, wechsel: false, von: 0, frei: false, hub: 0, geo: null,
      anim: { hub: 0, raus: [0, 0, 0, 0], weg: [false, false, false, false] } };
  }
  function vfNpcBoxVor(s, ziel, R) { let d = (ziel - s) % R; if (d < 0) d += R; return d; }
  // Die Boxengasse auf der Mittellinie (einmal je Strecke): der laengste Lauf tiefer als die halbe Bucht (m0, len) und die
  // Rampen davor und danach (ein, aus). Ohne Boxengasse halten die NPCs am Rand kurz hinter der Ziellinie.
  function vfNpcBoxOrt(pts) {
    if (VF.npcBoxOrt && VF.npcBoxOrt.pts === pts) return VF.npcBoxOrt;
    const n = pts.length, bb = VF.boxBucht && VF.boxN && VF.boxBucht.b && VF.boxBucht.b.length === n ? VF.boxBucht.b : null;
    const halb = (VF.boxMax || 0) * 0.5;
    let m0 = 0, len = 0, ein = 0, aus = 0;
    if (bb) {
      for (let i = 0; i < n; i++) {
        if (!(bb[i] > halb) || bb[(i - 1 + n) % n] > halb) continue;
        let l = 0;
        while (l < n && bb[(i + l) % n] > halb) l++;
        if (l > len) { len = l; m0 = i; }
      }
    }
    if (len) {
      ein = m0;
      for (let g = 0; g < n && bb[(ein - 1 + n) % n] > 1e-4; g++) ein = (ein - 1 + n) % n;
      aus = (m0 + len - 1) % n;
      for (let g = 0; g < n && bb[(aus + 1) % n] > 1e-4; g++) aus = (aus + 1) % n;
    } else {
      m0 = ((VF.zielIdx || 0) + 4) % n; len = 6;
      ein = (m0 - 6 + n) % n; aus = (m0 + len + 6) % n;
    }
    VF.npcBoxOrt = { pts, m0, len, ein, aus, bucht: !!(bb && len) };
    return VF.npcBoxOrt;
  }
  // Je NPC-Spur (Bogenlaenge der eigenen Spur): Entscheidungspunkt, Einfahrt, Halteplatz, Ausfahrt.
  function vfNpcBoxGeo(npc, B, pts) {
    const X = npc.box;
    if (X.geo && X.geo.B === B && X.geo.O === VF.npcBoxOrt && VF.npcBoxOrt && VF.npcBoxOrt.pts === pts) return X.geo;
    const O = vfNpcBoxOrt(pts), R = B.runde, n = B.lauf.length, L = VF_AUTO.L, K = vfPfadK();
    const a = (i) => B.bogen[((i % n) + n) % n];
    const m0 = a(O.m0), m1 = a(O.m0 + O.len - 1), bucht = vfNpcBoxVor(m0, m1, R);
    const abst = Math.min(L * 1.5, bucht / 3), platz = Math.max(0, Math.min(2, npc.boxPlatz || 0));
    const stop = ((m0 + bucht / 2 + (platz - 1) * abst) % R + R) % R;
    const top = (physEngine && physEngine.config && physEngine.config.topSpeedKmh) || 4;
    const vG = (B.vGerade || top) * (npc.faktor || 1) * K, vL = top * PIT_SPEED_FACTOR * K, aB = VF_NPC_BREMS * K;
    const vor = Math.min(R * 0.4, Math.max(0, (vG * vG - vL * vL) / (2 * aB)) * 1.4 + L * 4);
    const ein = a(O.ein);
    X.geo = { B, O, R, ein, aus: a(O.aus), stop, vor, entscheid: ((ein - vor) % R + R) % R };
    return X.geo;
  }
  // Wie viele Runden der NPC noch faehrt (Unendlich ohne Ende) und wie weit das Rennen ist (0..1).
  function vfNpcRestRunden(npc) {
    if (VF.modus === 'laps' && VF.limit > 0) return Math.max(0, VF.limit - (npc.weg || 0) / (VF.npcRunde || 1));
    if ((VF.modus === 'endurance' || VF.modus === 'qualifying') && VF.limit > 0) {
      return npc.rundenZeit > 0 ? Math.max(0, (VF.limit * 60 - (VF.modusZeit || 0)) / npc.rundenZeit) : Infinity;
    }
    return Infinity;
  }
  function vfNpcFortschritt(npc) {
    if (VF.modus === 'laps' && VF.limit > 0) return (npc.weg || 0) / (VF.npcRunde || 1) / VF.limit;
    if (VF.modus === 'endurance' && VF.limit > 0) return (VF.modusZeit || 0) / (VF.limit * 60);
    return 0;
  }
  // Die Entscheidung (rein, fuer den Selbsttest): '' = weiterfahren, sonst der Grund ('tank', 'reifen', 'pflicht').
  function vfNpcBoxNoetig(npc, rest) {
    if (!VF.npcBoxAn || !npc || !npc.box || VF.rennenEnde || npc.raus) return '';
    if (VF.modus === 'derby' || VF.modus === 'knockout') return '';
    if (typeof flagState !== 'undefined' && flagState !== 'green') return '';
    if (typeof raceFormationLap !== 'undefined' && raceFormationLap) return '';
    const P = VF_NPC_BOX;
    if (vfNpcSpritAn()) {
      const f = npc.proRundeTank;
      if (f > 0) {
        const reicht = npc.tank / f;                      // Runden, die der Tank noch hergibt
        if (reicht < rest + P.ziel && reicht < 1 + P.reserve) return 'tank';
      } else if (npc.tank < 3 && rest > 0.5) return 'tank';
    }
    if (vfNpcReifenAn()) {
      const w = Math.max(0, npc.proRundeReifen || 0);
      const haelt = npc.reifen + w * rest < 0.95;         // reicht bis ins Ziel (letzte Runde): kein Stopp
      if (!haelt && rest > 0.5 && (npc.reifen >= P.reifenMax || npc.reifen + w > P.reifenNaechste)) return 'reifen';
    }
    if (vfPflichtGilt()) {
      const pfl = vfPflichtBox(), fertig = npc.boxDurch || 0;
      if (fertig < pfl && (vfNpcFortschritt(npc) >= (fertig + 1) / (pfl + 1) || rest <= pfl - fertig + 0.5)) return 'pflicht';
    }
    return '';
  }
  // Was die Crew macht: Tank auf das, was bis ins Ziel reicht (mit Reserve, hoechstens voll), Reifen, wenn sie abgefahren
  // sind. Beides parallel wie beim Spieler; ohne Arbeit (nur Pflicht) eine Durchfahrt ohne Halt.
  function vfNpcBoxDienst(npc, rest) {
    const X = npc.box;
    let ziel = npc.tank;
    if (vfNpcSpritAn()) {
      const f = npc.proRundeTank;
      ziel = f > 0 && isFinite(rest) ? Math.min(100, Math.max(npc.tank, f * (rest + 0.6))) : 100;
    }
    const wechsel = vfNpcReifenAn() && npc.reifen > 0.05;
    const tankS = Math.max(0, ziel - npc.tank) / PIT_FUEL_PER_SEC, reifenS = wechsel ? PIT_TYRE_CHANGE_S : 0;
    const arbeit = Math.max(tankS, reifenS) * VF_NPC_BOX.spiel;
    X.tankZiel = ziel; X.wechsel = wechsel; X.reifenS = reifenS * VF_NPC_BOX.spiel;
    X.dauer = arbeit > 0.05 ? arbeit + PIT_ERHOL_BASE : 0;
    X.rest = X.dauer;
    return X.dauer;
  }
  // Am Entscheidungspunkt: die letzte Runde messen (Sprit, Reifen, Zeit), dann entscheiden.
  function vfNpcBoxEntscheiden(npc, X) {
    // v1.7.116: nach einem Stopp beginnt die Messung am Halteplatz, also vor weniger als einer Runde; auf eine Runde hochrechnen.
    const mw = (npc.weg || 0) - (npc.messWeg || 0), k = mw > 0.3 * (VF.npcRunde || 1) ? (VF.npcRunde || 1) / mw : 1;
    if (npc.messTank >= 0) {
      npc.proRundeTank = Math.max(0, npc.messTank - npc.tank) * k;
      npc.proRundeReifen = Math.max(0, npc.reifen - npc.messReifen) * k;
      npc.rundenZeit = Math.max(0, npc.zeit - npc.messZeit) * k;
    }
    npc.messTank = npc.tank; npc.messReifen = npc.reifen; npc.messZeit = npc.zeit; npc.messWeg = npc.weg || 0;
    const rest = vfNpcRestRunden(npc);
    const grund = vfNpcBoxNoetig(npc, rest);
    if (!grund) return '';
    X.grund = grund; X.phase = 'anfahrt'; X.von = npc.versatz || 0; X.frei = false;
    X.name = npc.dv && npc.dv.x ? npc.dv.x.fahrer : (typeof vfAutoName === 'function' ? vfAutoName(npc.auto) : String(npc.auto || ''));
    vfNpcBoxDienst(npc, rest);
    return grund;
  }
  // Zieltempo in der Box (je Teilschritt): Tempolimit ab der Bucht, Bremsweg davor, Halt auf dem Platz.
  function vfNpcBoxZiel(npc, X, G, ziel, v, top, K) {
    if (npc.tank <= 0 && vfNpcSpritAn()) ziel = Math.min(ziel, top * 0.2);            // Tank leer: Notlauf bis zur Box
    if (VF.npcReifenStrafe > 0 && npc.reifen > 0 && npc.bahn && npc.bahn.v[npc.idx] < npc.bahn.vGerade * 0.98) {
      ziel *= Math.sqrt(Math.max(0.2, 1 - VF.npcReifenStrafe * npc.reifen));
    }
    const ph = X.phase;
    if (!ph || ph === 'zurueck') return ziel;
    const vL = top * PIT_SPEED_FACTOR, aB = VF_NPC_BREMS * K;
    if (ph === 'anfahrt') { const d = vfNpcBoxVor(npc.s, G.ein, G.R), u = vL * K; return Math.min(ziel, Math.sqrt(u * u + 2 * aB * d) / K); }
    if (ph === 'stand') return 0;
    if (ph === 'rein' && X.dauer > 0) {
      const d = vfNpcBoxVor(npc.s, G.stop, G.R);
      return Math.min(ziel, vL, Math.max(vL * VF_NPC_BOX.langsam, Math.sqrt(2 * aB * d) / K));
    }
    return Math.min(ziel, vL);
  }
  // Verbrauch und Phasen je Teilschritt; gibt den Weg zurueck (am Halteplatz gekappt, im Stand 0).
  function vfNpcBoxWeg(npc, X, G, e, d, h, gas) {
    const ph = X.phase;
    if (ph !== 'stand') {
      if (vfNpcSpritAn()) npc.tank = Math.max(0, npc.tank - Math.abs(gas) * h * fuelDrainPerSec * vfSpritFaktor());   // v1.8.78: wie der Spieler
      if (vfNpcReifenAn()) {
        const v = Math.max(0, e.state.speedKmh || 0), top = e.config.topSpeedKmh || 4;
        const arbeit = Math.min(1, (Math.min(1, Math.abs(npc.ay || 0) / vfNpcQuerMax()) + Math.abs(e.state.longUse || 0)) * v / top);
        npc.reifen = Math.min(1, npc.reifen + VF.npcVerschleiss * arbeit * h);
      }
    }
    npc.zeit += h;
    if (ph === 'stand') {
      e.state.speedKmh = 0;
      X.rest -= h;
      vfNpcBoxHub(X, h);
      if (X.rest <= 0) {
        npc.tank = Math.max(npc.tank, X.tankZiel);
        if (X.wechsel) npc.reifen = 0;
        npc.stopps++;
        npc.messTank = npc.tank; npc.messReifen = npc.reifen; npc.messZeit = npc.zeit; npc.messWeg = npc.weg || 0;
        X.phase = 'raus'; X.rest = 0;
      }
      return 0;
    }
    if (!ph) {
      if (d > 0 && d >= vfNpcBoxVor(npc.s, G.entscheid, G.R)) vfNpcBoxEntscheiden(npc, X);
      return d;
    }
    if (ph === 'anfahrt') { if (d >= vfNpcBoxVor(npc.s, G.ein, G.R)) X.phase = 'rein'; return d; }
    if (ph === 'rein') {
      const zu = vfNpcBoxVor(npc.s, G.stop, G.R);
      if (d < zu) return d;
      npc.boxDurch++;
      if (X.dauer > 0) { X.phase = 'stand'; X.rest = X.dauer; e.state.speedKmh = 0; return zu; }
      X.phase = 'raus';
      return d;
    }
    if (ph === 'raus') { vfNpcBoxHub(X, h); if (d >= vfNpcBoxVor(npc.s, G.aus, G.R)) X.phase = 'zurueck'; }
    return d;
  }
  // Quer: an den Rand der Boxenseite, in der Bucht ihrer Form nach, nach der Ausfahrt zurueck auf die Spur (wenn frei).
  function vfNpcBoxQuer(npc, X, j, dt) {
    const G = X.geo;
    if (!G) return;
    const seite = VF.boxSeite || VF_BOX_SEITE, halb = vfHalbW(), off = npc.offset || 0;
    const rand = Math.max(0, Math.min(halb * VF_NPC_BOX.rand, halb - VF_AUTO.B * 0.55));
    const bb = G.O.bucht && VF.boxBucht ? (VF.boxBucht.b[j] || 0) : 0;
    const ziel = seite * (rand + bb) - off;
    if (X.phase === 'anfahrt') {
      const u = Math.max(0, Math.min(1, 1 - vfNpcBoxVor(npc.s, G.ein, G.R) / Math.max(1e-6, G.vor)));
      npc.versatz = X.von + (ziel - X.von) * u * u * (3 - 2 * u);
    } else if (X.phase === 'zurueck') {
      if (X.frei) {
        const sp = 2 * Math.max(1, Math.abs(off || 3)) / VF_NPC_ABSTAND.spurS, dv = -(npc.versatz || 0);
        npc.versatz = (npc.versatz || 0) + Math.sign(dv) * Math.min(Math.abs(dv), sp * Math.max(0, dt || 0));
      }
      if (Math.abs(npc.versatz || 0) < 1e-3) { npc.versatz = 0; npc.versatzZiel = 0; X.phase = ''; X.grund = ''; X.hub = 0; }
    } else npc.versatz = ziel;
    npc.versatzZiel = 0;
  }
  // Wagenheber: hoch, solange die Reifen gewechselt werden (weich in 0,4 s wie beim Spieler), danach wieder runter.
  function vfNpcBoxHub(X, h) {
    const zeit = X.dauer - X.rest;
    const ziel = X.phase === 'stand' && X.wechsel && zeit < X.reifenS ? 1 : 0;
    X.hub += Math.sign(ziel - X.hub) * Math.min(Math.abs(ziel - X.hub), h / 0.4);
  }
  // Fuer vfModellZeichnen: Hub und Raeder wie vfBoxAnim beim eigenen Auto (Paare PIT_RAD_PAARE nacheinander), ohne neuen
  // Speicher (npc.box.anim). null, wenn nichts zu zeigen ist.
  function vfNpcBoxAnim(npc) {
    const X = npc && npc.box;
    if (!X || !X.phase || !(X.hub > 0 || X.phase === 'stand')) return null;
    const A = X.anim;
    A.hub = X.hub * VF_BOX_HUB;
    for (let i = 0; i < 4; i++) { A.raus[i] = 0; A.weg[i] = false; }
    const zeit = X.dauer - X.rest;
    let sicht = A.hub > 0;
    if (X.phase === 'stand' && X.wechsel && X.reifenS > 0 && zeit < X.reifenS) {
      const anteil = Math.max(0, Math.min(0.999, zeit / X.reifenS)) * PIT_RAD_PAARE.length;
      const nr = Math.floor(anteil), u = (anteil - nr) / PIT_RAD_AB_ANTEIL, paar = PIT_RAD_PAARE[nr];
      if (u <= 1) {
        for (let k = 0; k < paar.length; k++) {
          const i = paar[k];
          A.raus[i] = u < 0.35 ? u / 0.35 : u > 0.65 ? Math.max(0, (1 - u) / 0.35) : 1;
          A.weg[i] = u >= 0.45 && u <= 0.55;
          if (A.raus[i] > 0) sicht = true;
        }
      }
    }
    return sicht ? A : null;
  }
  // HUD: welche NPCs gerade in der Box sind ("BOX"-Marke).
  function vfNpcBoxText() {
    if (!VF.npcBoxAn || !VF.npcs) return '';
    let s = '';
    for (const n of VF.npcs) {
      const X = n.box;
      if (!X || !X.phase || X.phase === 'zurueck' || n.koAus || n.derbyAus) continue;
      s += (s ? ' · ' : '') + X.name + ' BOX' + (X.phase === 'stand' && X.rest > 0 ? ' ' + Math.ceil(X.rest) + ' s' : '');
    }
    return s;
  }
  // Ein NPC-Schritt (rein, fuer den Selbsttest): Zieltempo aus der Spur ein Stueck voraus, Gas und
  // Bremse wie in 61-simlinie.js auf das eigene Fahrzeugmodell, dann auf der Spur weiter. Liefert die
  // neue Lage und die Groessen zum Zeichnen (Querbeschleunigung ay und Laengsbeschleunigung ax in m/s^2
  // im GT3-Mass, wie beim eigenen Auto VF.ay/VF.ax). Die frueheren Argumente bogen/runde (Mittellinie)
  // werden nicht mehr gebraucht: jeder NPC rechnet auf seiner eigenen Spur.
  function vfNpcSteuern(npc, dt, pts, nrm) {
    const B = vfNpcBahn(npc, pts, nrm);
    const n = pts.length, K = vfPfadK();
    if (npc.s === undefined || npc.s === null || !isFinite(npc.s)) npc.s = B.bogen[npc.idx || 0];
    let weg = 0;                                         // Einheiten in diesem Schritt
    // v1.7.78: Schwierigkeit; v1.7.86: ein NPC mit Drivatar faehrt stattdessen im Rhythmus der Person.
    const staerke = npc.dv ? vfDvFaktor(npc, dt, B, pts) : vfNpcStaerke(npc, B.runde);
    // v1.7.115: Boxenstopps (vfNpcBoxWeg). In der Boxengasse ohne Staerke-Faktor (das Tempolimit gilt fuer alle), und
    // ein Drivatar misst dort nicht nach (die Box ist nicht sein Rhythmus).
    const X = VF.npcBoxAn && npc.box ? npc.box : null;
    const G = X ? vfNpcBoxGeo(npc, B, pts) : null;
    if (X && X.phase && npc.dv) npc.dv.ok = false;
    if (dt > 0) {
      if (!npc.motor) {
        npc.motor = vfNpcMotor();
        // Ein NPC, der schon faehrt (Selbsttest), behaelt sein Tempo. Nur speedKmh zu setzen reicht
        // nicht: Gang und Drehzahl stuenden noch im Stand, und der erste Gang bremste den Motor in
        // 0,5 s von 2,2 auf 1,7 km/h. Also mit Vollgas bis dorthin hochfahren (hoechstens 15 s).
        if (npc.kmh > 0) {
          for (let i = 0; i < 300 && npc.motor.state.speedKmh < npc.kmh; i++) npc.motor.update({ throttle: 1, brake: 0, steering: 0, headlights: false }, 0.05);
          npc.motor.state.speedKmh = npc.kmh;
        }
      }
      const e = npc.motor;
      const top = e.config.topSpeedKmh || 4;
      // In Teilschritten von hoechstens 50 ms wie vfBild: ein grosser Schritt (Selbsttest 0,5 s) liess
      // das Modell mit Gas 0 in einem Zug von 2,2 auf 1,69 km/h fallen.
      const teile = Math.max(1, Math.ceil(dt / 0.05)), h = dt / teile;
      const gelb = (typeof flagState !== 'undefined') && flagState !== 'green';
      const formation = (typeof raceFormationLap !== 'undefined') && raceFormationLap;
      for (let t = 0; t < teile; t++) {
        const v = Math.max(0, e.state.speedKmh || 0);
        const voraus = vfNpcPunkt(B, npc.s + v * K * VF_NPC_VORAUS_S, npc.idx);
        let ziel = Math.min(B.v[npc.idx], B.v[voraus.j]) * (npc.faktor || 1);
        // Gelbe Flagge / Einfuehrungsrunde: Zieltempo deckeln (wie die Geister unter ghostTick).
        if (gelb) ziel = Math.min(ziel, vfGelbZiel());
        else if (formation) ziel = Math.min(ziel, vfFormationZiel());
        // v1.7.4: Abstand zum Auto davor in derselben Spur (vfNpcVerkehrPlanen): darunter dessen Tempo, je enger desto
        // langsamer (Folgeabstand = halbe Wagenlaenge plus 0,45 s Fahrweg, wie LibreCorsa-NPCs mit Zeitluecke).
        if (npc.vorder) {
          const soll = VF_AUTO.L * VF_NPC_ABSTAND.min + Math.max(0, v) * K * VF_NPC_ABSTAND.zeit;
          const lu = npc.vorder.luecke;
          if (lu < soll) ziel = Math.min(ziel, npc.vorder.kmh * Math.max(0, Math.min(1, lu / soll)));
        }
        if (X) ziel = vfNpcBoxZiel(npc, X, G, ziel, v, top, K);
        const fehl = ziel - v;
        const throttle = fehl > 0 ? Math.min(1, fehl / (top * 0.06)) : 0;
        const brake = fehl < -top * 0.01 ? Math.min(1, -fehl / (top * 0.05)) : 0;
        const vVor = e.state.speedKmh;
        e.update({ throttle, brake, steering: 0, headlights: false }, h);
        vfTempoDeckeln(e, vVor);   // v1.8.70: in Pacejka dieselbe Hoechstgeschwindigkeit wie das eigene Auto
        const inBox = X && (X.phase === 'rein' || X.phase === 'stand' || X.phase === 'raus');
        let d = Math.max(0, e.state.speedKmh || 0) * K * h * (inBox ? 1 : staerke);
        if (X) d = vfNpcBoxWeg(npc, X, G, e, d, h, throttle);
        npc.s = (((npc.s + d) % B.runde) + B.runde) % B.runde;
        npc.weg = (npc.weg || 0) + d;
        weg += d;
      }
      npc.kmh = Math.max(0, e.state.speedKmh || 0);
      npc.ax = (e.state.gLong || 0) * 15;              // wie das eigene Auto (vfBild)
    } else {
      npc.ax = 0;
    }
    const vE = npc.kmh * K;
    const hier = vfNpcPunkt(B, npc.s, npc.idx);
    npc.idx = hier.j;
    npc.x = hier.x; npc.y = hier.y;
    // v1.7.115: auf dem Weg in die Box und zurueck legt vfNpcBoxQuer den Versatz fest.
    if (X && X.phase) vfNpcBoxQuer(npc, X, hier.j, dt);
    // v1.7.4: Spurwechsel zum Ueberholen/Ausweichen (npc.versatz quer zur eigenen Spur, vfNpcVerkehrPlanen).
    if (npc.versatz && nrm && nrm[hier.j]) { npc.x += nrm[hier.j].x * npc.versatz; npc.y += nrm[hier.j].y * npc.versatz; }
    // Fahrtrichtung aus der Spur 1,5 Einheiten davor und dahinter: stetig, statt von Punkt zu Punkt
    // um bis zu 6 Grad zu springen.
    const a = vfNpcPunkt(B, npc.s - 1.5, hier.j), b = vfNpcPunkt(B, npc.s + 1.5, hier.j);
    npc.h = Math.atan2(b.x - a.x, -(b.y - a.y)) * 180 / Math.PI;
    npc.raddreh = ((npc.raddreh || 0) + weg / (0.335 * VF_EINHEITEN_JE_M)) % (Math.PI * 2);
    // Querbeschleunigung aus der Kruemmung, zwischen zwei Punkten eingeblendet: Gierrate = k * v_E.
    const k = B.kr[hier.j] + (B.kr[(hier.j + 1) % n] - B.kr[hier.j]) * hier.f;
    npc.ay = npc.kmh * (VF.tempoFaktor || 1) * REAL_SCALE / 3.6 * k * vE;
    // Vorderraeder: Einschlag des Einspurmodells, delta = atan(Radstand * k), Radstand des Modells
    // in Streckeneinheiten (Laenge wie gezeichnet, VF_AUTO.L).
    const d = npc.modell && npc.modell.d;
    const achse = d ? (d.a + d.b) * VF_EINHEITEN_JE_M : VF_ACHSE;
    const grenze = (npc.P ? npc.P.lenkGrad : 21) * Math.PI / 180;
    npc.lenkWinkel = Math.max(-grenze, Math.min(grenze, Math.atan(achse * k)));
    return npc;
  }
  // ---- v1.7.4: NPCs RESPEKTIEREN DEN SPIELER ------------------------------------------------------------------------
  // GEMELDET: "virtuelle NPCs schieben mich weg -> machen, dass NPCs Abstand halten (entweder wie im echten Fahren oder
  // wie bei LibreCorsa), ausweichen; auch NPC-Neigung auf min setzen, wenn ich sie hinten anstupse, sollen sie
  // rausfliegen." Bisher kannte jeder NPC nur seine Spur: kein Abstand, kein Ausweichen, und bei Kontakt wurde nur der
  // Spieler weggeschoben. Jetzt je Bild (vfNpcVerkehrPlanen): alle Autos auf einer gemeinsamen Laengsachse (Bogenlaenge
  // der Mittellinie) und quer zur Mittellinie; je NPC das naechste Auto VOR ihm in seiner Breite -> Folgeabstand
  // (vfNpcSteuern). Ist es langsamer und die andere Spur frei, wechselt er hinueber (npc.versatz, 1,2 s) und spaeter
  // zurueck. Faehrt ein NPC auf, weicht ER (Kontakt in vfVerkehr). Stoesst der Spieler einen NPC kraeftig von hinten an,
  // fliegt der NPC heraus (vfNpcRaus): er dreht sich neben der Bahn aus und setzt nach 2,6 s auf seiner Spur neu an.
  const VF_NPC_ABSTAND = { zeit: 0.45, min: 0.5, voraus: 6, breite: 1.15, ueberhol: 2.5, spurS: 1.2 };
  const VF_NPC_RAUS = { vnMs: 2.5, ms: 2600 };
  const VF_NPC_NEIGUNG = 0.5;   // sichtbare Neigung der NPCs (das eigene Auto: Optionen "Neigung sichtbar", ab 1)
  function vfNpcVerkehrPlanen(dt) {
    const R = VF.npcRunde || 1, L = VF_AUTO.L, Bq = VF_AUTO.B * VF_NPC_ABSTAND.breite;
    const autos = [];
    if (VF.aktiv && !VF.hubschrauber && VF.pts && VF.pts[VF.idx] && VF.nrm[VF.idx]) {
      const p = VF.pts[VF.idx], nr = VF.nrm[VF.idx];
      autos.push({ wer: null, s: VF.npcBogen[VF.idx] || 0, q: (VF.x - p.x) * nr.x + (VF.y - p.y) * nr.y, kmh: Math.max(0, physEngine.state.speedKmh || 0) });
    }
    for (const n of VF.npcs) {
      if (n.koAus || n.derbyAus || n.raus) continue;
      autos.push({ wer: n, s: VF.npcBogen[n.idx] || 0, q: (n.offset || 0) + (n.versatz || 0), kmh: n.kmh || 0 });
    }
    const vorn = (a, b) => { let d = (b.s - a.s) % R; if (d < 0) d += R; return d; };   // wie weit b vor a liegt
    for (const n of VF.npcs) {
      n.vorder = null;
      if (n.koAus || n.derbyAus || n.raus) continue;
      const ich = autos.find((a) => a.wer === n);
      if (!ich) continue;
      let best = null;
      for (const a of autos) {
        if (a === ich || Math.abs(a.q - ich.q) >= Bq) continue;
        const d = vorn(ich, a);
        if (d > L * VF_NPC_ABSTAND.voraus) continue;
        if (!best || d < best.d) best = { d, kmh: a.kmh, spieler: !a.wer };
      }
      if (best) n.vorder = { luecke: best.d - L, kmh: best.kmh, spieler: best.spieler };
      const spurFrei = (q, vor, hinter) => !autos.some((a) => a !== ich && Math.abs(a.q - q) < Bq && (vorn(ich, a) < L * vor || vorn(a, ich) < L * hinter));
      // v1.7.115: in der Box kein Ueberholen; zurueck auf die eigene Spur erst, wenn sie vorn und hinten frei ist.
      if (n.box && n.box.phase) {
        if (n.box.phase === 'raus' || n.box.phase === 'zurueck') n.box.frei = spurFrei(n.offset || 0, 1.5, 4);
        n.versatzZiel = 0;
        continue;
      }
      // Ausweichen, wenn das Auto davor langsamer ist als das, was der NPC hier fahren will (auch aus dem Stand: ein
      // stehender Spieler mitten auf der Bahn). Ziele quer: die andere Spur und weiter aussen, aber auf dem Asphalt.
      const will = (n.bahn && n.bahn.v ? n.bahn.v[n.idx] : (n.kmh || 0)) * (n.faktor || 1);
      if (!n.versatzZiel && best && best.d < L * VF_NPC_ABSTAND.ueberhol && best.kmh < will * 0.9) {
        const rand = vfHalbW() - VF_AUTO.B / 2 - 0.4;
        const ziele = [-(n.offset || 0), 7, -7, n.offset || 0].filter((q) => Math.abs(q) <= rand && Math.abs(q - ich.q) > 0.5)
          .sort((p, q) => Math.abs(p - ich.q) - Math.abs(q - ich.q));
        const frei = ziele.find((q) => spurFrei(q, 3, 1.5));
        if (frei !== undefined) n.versatzZiel = frei - (n.offset || 0);
      } else if (n.versatzZiel && (!best || best.d > L * 3) && spurFrei(n.offset || 0, 2, 1.5)) n.versatzZiel = 0;
      const sp = 2 * Math.max(1, Math.abs(n.offset || 3)) / VF_NPC_ABSTAND.spurS;
      const dv = (n.versatzZiel || 0) - (n.versatz || 0);
      n.versatz = (n.versatz || 0) + Math.sign(dv) * Math.min(Math.abs(dv), sp * Math.max(0, dt || 0));
    }
  }
  // v1.7.10: Motorstimmen der NPCs (vfNpcStimmeTick, 80-sound.js): Lautstaerke nach Abstand (voll bis 2 Wagenlaengen,
  // still ab 14), Seite nach der Lage quer zum eigenen Auto. Ausgeschiedene NPCs verstummen.
  function vfNpcStimmen() {
    if (typeof vfNpcStimmeTick !== 'function' || !VF.npcs) return;
    const h = VF.h * Math.PI / 180, latX = Math.cos(h), latY = Math.sin(h), L = VF_AUTO.L;
    for (const n of VF.npcs) {
      if (n.koAus || n.derbyAus) { if (n.stimme) vfNpcStimmeStopp(n); continue; }
      const dx = n.x - VF.x, dy = n.y - VF.y, d = Math.hypot(dx, dy);
      const nah = Math.max(0, Math.min(1, 1 - (d - 2 * L) / (12 * L)));
      const pan = d > 0.01 ? (dx * latX + dy * latY) / d : 0;
      vfNpcStimmeTick(n, VF_MOTOR_FEST[n.auto] || '', nah, pan);
    }
  }
  // ---- GETEILTER BILDSCHIRM (v1.7.24, WIP) ---------------------------------------------------------------------------
  // BESTELLT: "Split screen layout: side by side, only if two gamepads are connected, then automatically show split screen
  // and give both players the same car and drive feel." Beim Start einer virtuellen Fahrt mit zwei Gamepads (gemappte
  // zaehlen; Windows listet ein Pad manchmal zweimal) fahren zwei Spieler nebeneinander: links Spieler 1, rechts Spieler 2.
  //   - Eingabe: der Zwei-Spieler-Modus der echten Fahrt (zweiSpieler, padsFuerSpieler): Pad 1 faehrt Spieler 1, Pad 2
  //     (Belegung bindings2) Spieler 2 ueber p2Steer/p2Throttle. Waehrend der Fahrt an, danach zurueck.
  //   - Motor: physEngine2 mit der Einstellung von Spieler 1 (gleiches Auto, gleiches Fahrgefuehl), gerechnet in
  //     physicsStepVon(Platz 2) im 45-ms-Takt (vfPaket); sein Motorton ist die zweite Stimme (stimmeZwei).
  //   - Fahrzeug: derselbe Schritt wie Spieler 1 (vfSpielerSchritt), mit dem Zustand von Spieler 2: vfSplitTausch tauscht
  //     die Felder in VF_SPLIT_FELDER, steerX/throttleY mit p2Steer/p2Throttle und physEngine mit physEngine2 - und gleich
  //     danach zurueck. So gelten Fahrphysik, Drift, Bruecke, Abseits und Randstein unveraendert fuer beide.
  //   - Bild: zwei Haelften mit eigener Kamera (vfAnsichtMalen); jede zeigt auch das andere Auto; Schatten je Haelfte.
  //   - Runden von Spieler 2 an der Ziellinie (VF.zielIdx), Anzeige rechts unten; Beruehrung schiebt beide auseinander.
  //   - Ohne NPCs, ohne Box fuer Spieler 2, nicht in AR, Studie, Challenge/Rennen der App, Helikopter und Tutorial.
  const VF_SPLIT_FELDER = ['x', 'y', 'h', 'idx', 'dyn', 'dp', 'dpKmh', 'lenkIst', 'lhV', 'lenkWinkel', 'physRest', 'teilschritte', 'raddreh', 'feder',
    'pitch', 'ax', 'ay', 'tyreTemp', 'handbremse', 'rueckGas', 'rueckLief', 'rueckHalt', 'abseits', 'abseitsSeit', 'kerbJetzt', 'kerbSeit', 'wandSeit',
    'spurLetzt', 'driftHitze', 'rauchSoll', 'splits', 'kam', 'dreh', 'drehLos', 'stick', 'stickL', 'tasten', 'fahrer', 'fahrerZoom', 'tv', 'kEff', 'fovPlus'];
  // v1.7.140 GEMELDET: "Mit 2 USB-Gamepads geht es nicht, einmal war nur 1 Auto da". Zwei billige USB-Pads melden oft EIN
  // Pad mit mapping 'standard' und eines ohne (oder umgekehrt): die alte Zaehlung nahm dann nur die gemappten (= 1) und
  // startete keinen geteilten Bildschirm. Jetzt zaehlt ein ungemapptes Pad mit, wenn kein gemapptes dieselbe Hersteller-/
  // Produktnummer hat (Windows listet NUR dasselbe Pad doppelt: gemappt und roh, mit gleicher Nummer).
  function vfPadKennung(p) {
    const id = String((p && p.id) || '');
    let m = /vendor:\s*([0-9a-f]{4}).*product:\s*([0-9a-f]{4})/i.exec(id) || /^([0-9a-f]{4})-([0-9a-f]{4})-/i.exec(id);
    return m ? (m[1] + ':' + m[2]).toLowerCase() : '';
  }
  function vfPadZahlListe(l) {
    l = (l || []).filter(Boolean);
    const g = l.filter((p) => p.mapping === 'standard'), roh = l.filter((p) => p.mapping !== 'standard');
    if (!g.length) return roh.length;
    const bekannt = g.map(vfPadKennung);
    // Ein rohes Pad ohne lesbare Nummer gilt (wie bisher) als Doppelgaenger eines gemappten.
    const eigene = roh.filter((p) => { const k = vfPadKennung(p); return k && bekannt.indexOf(k) < 0; });
    return g.length + eigene.length;
  }
  function vfPadZahl() {
    let l = [];
    try { l = typeof padsSortiert === 'function' ? padsSortiert() : Array.from(navigator.getGamepads ? navigator.getGamepads() : []).filter(Boolean); } catch (e) { l = []; }
    return vfPadZahlListe(l);
  }
  function vfSplitMoeglich(opts) {
    opts = opts || {};
    if (opts.ar || opts.marker || opts.studie || opts.extern || VF.hubschrauber) return false;
    if (typeof vfTutLaeuft === 'function' && vfTutLaeuft()) return false;
    return vfPadZahl() >= 2;
  }
  // v1.7.140 GEMELDET: "einmal war nur 1 Auto da". Der Browser listet ein Pad erst, wenn darauf eine Taste gedrueckt wurde:
  // beim Start der Fahrt war das zweite Pad oft noch unsichtbar, der geteilte Bildschirm wurde nie gestartet. Jetzt (alle
  // 0,7 s, aus vfBild) steigt Spieler 2 auch waehrend der Fahrt ein, sobald ein zweites Pad auftaucht; die NPCs weichen
  // dann (wie beim Start mit zwei Pads), Spieler 2 beginnt eine Reihe hinter Spieler 1.
  function vfSplitSpaet(jetzt) {
    if (VF.p2 || VF.splitSpaetNein || !VF.aktiv || VF.laedt || VF.ampel || !VF.modell || !VF.tprog) return false;
    if (VF.splitSpaetAt && jetzt - VF.splitSpaetAt < 700) return false;
    VF.splitSpaetAt = jetzt;
    if (!vfSplitMoeglich({ ar: VF.ar, marker: VF.marker, studie: VF.studie, extern: VF.extern })) return false;
    try {
      for (const n of (VF.npcs || [])) { if (n.stimme) vfNpcStimmeStopp(n); }
      VF.npcs = [];
      vfNpcFest = 0;
      VF.splitWunsch = true;
      vfSplitStarten(VF.idx);
      return !!VF.p2;
    } catch (e) {
      VF.splitSpaetNein = true; vfSplitAufraeumen();
      log('Virtuell: geteilter Bildschirm (spaet): ' + e.message, 'warn');
      return false;
    }
  }
  // Nach einem Fehler beim Einrichten: Zwei-Spieler-Zustand zuruecknehmen (sonst bliebe zweiSpieler an und Pad 2 steuerte ins Leere).
  function vfSplitAufraeumen() {
    const P = VF.p2;
    if (P && P.getauscht) vfSplitTausch();
    if (P) zweiSpieler = P.zweiVorher;
    p2Steer = 0; p2Throttle = 0;
    if (P && P.hud && P.hud.remove) P.hud.remove();
    if (VF.schicht) { VF.schicht.classList.remove('vf-split'); const l = VF.schicht.querySelector('.vf-p1-marke'); if (l) l.remove(); const h = VF.schicht.querySelector('.vf-p2hud'); if (h) h.remove(); }
    VF.p2 = null; VF.splitWunsch = false;
  }
  function vfSplitKlon(v) { return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v; }
  function vfSplitStarten(start) {
    // Spieler 2 eine Reihe hinter Spieler 1, seitlich versetzt (wie die erste NPC-Reihe).
    const i2 = vfGridKachel(start, 1), p = VF.pts[i2], n = VF.nrm[i2], quer = Math.min(5.5, vfHalbW() * 0.5);
    const S = {};
    VF_SPLIT_FELDER.forEach((k) => { S[k] = vfSplitKlon(VF[k]); });
    Object.assign(S, { x: p.x + n.x * quer, y: p.y + n.y * quer, h: p.heading, idx: i2, dyn: { vy: 0, r: 0 }, dp: null, lenkIst: 0, physRest: 0,
      raddreh: 0, feder: null, pitch: 0, ax: 0, ay: 0, abseits: false, kam: null, splits: [], stick: null, tasten: {}, spurLetzt: null, driftHitze: 0 });
    VF.p2 = { s: S, idxVor: undefined, rundeAb: 0, letzte: null, beste: null, runden: 0, zweiVorher: typeof zweiSpieler !== 'undefined' ? zweiSpieler : false,
      kontaktAt: 0, getauscht: false };
    // Gleiches Auto, gleiches Fahrgefuehl: die Einstellung von Spieler 1 ohne die eigene Ueberlagerung von Spieler 2.
    Object.assign(physEngine2.config, physEngine.config);
    if (Array.isArray(physEngine.config.gears)) physEngine2.config.gears = physEngine.config.gears.map((g) => Object.assign({}, g));
    if (typeof physEngine2.reset === 'function') physEngine2.reset();
    if (typeof physEngine2.calibrateAccel === 'function') { try { physEngine2.calibrateAccel(); } catch (e) { /* egal */ } }
    physEngine2.state.speedKmh = 0;
    p2Steer = 0; p2Throttle = 0;
    zweiSpieler = true;
    try { const z = zusatzPlatz(2); z.lastTime = null; } catch (e) { /* egal */ }
    if (VF.schicht) {
      VF.schicht.classList.add('vf-split');
      const d = document.createElement('div');
      d.className = 'vf-p2hud vf-kachel';
      d.setAttribute('data-i18n-skip', '');
      d.innerHTML = '<div class="vf-p2-kopf">' + t('Spieler') + ' 2 <span class="wip-tag">WIP</span></div>'
        + '<div class="vf-p2-werte"><b class="vf-p2-tempo">0</b><span>km/h</span><b class="vf-p2-gang">N</b></div>'
        + '<div class="vf-p2-zeiten"><span>' + t('Runde') + ' <b class="vf-p2-runde">0</b></span><span>' + t('Letzte') + ' <b class="vf-p2-letzte">–</b></span>'
        + '<span>' + t('Beste') + ' <b class="vf-p2-beste">–</b></span></div>';
      VF.schicht.appendChild(d);
      const l = document.createElement('div'); l.className = 'vf-p1-marke'; l.setAttribute('data-i18n-skip', ''); l.textContent = t('Spieler') + ' 1';
      VF.schicht.appendChild(l);
      VF.p2.hud = d;
    }
    showHudToast(t('Zwei Controller: geteilter Bildschirm (WIP)'));
  }
  // Tauscht Spieler 2 in VF hinein (und beim zweiten Ruf wieder heraus).
  function vfSplitTausch() {
    const P = VF.p2;
    if (!P) return;
    const S = P.s;
    for (const k of VF_SPLIT_FELDER) { const a = VF[k]; VF[k] = S[k]; S[k] = a; }
    const sx = steerX; steerX = p2Steer; p2Steer = sx;
    const ty = throttleY; throttleY = p2Throttle; p2Throttle = ty;
    const e = physEngine; physEngine = physEngine2; physEngine2 = e;
    P.getauscht = !P.getauscht;
  }
  // Aus vfPaket (45 ms): Motor von Spieler 2 rechnen (nicht waehrend Laden, Ampel, Pause), zweite Stimme starten.
  function vfSplitTakt() {
    if (!VF.p2 || VF.laedt || VF.ampel || VF.p2.getauscht) return;
    try { physicsStepVon(zusatzPlatz(2)); } catch (e) { /* beim Laden */ }
    try {
      if (typeof stimmeZwei !== 'undefined' && !stimmeZwei.nodes && typeof sampleEngine !== 'undefined' && sampleEngine.car && typeof stimmeZweiAusgang === 'function')
        startSampleEngineIn(stimmeZwei, sampleEngine.car, stimmeZweiAusgang);
    } catch (e) { /* ohne Ton */ }
  }
  // Aus vfBild: Spieler 2 einen Schritt fahren lassen, Runde zaehlen, Beruehrung, Anzeige.
  function vfSplitSchritt(dt) {
    const P = VF.p2;
    if (!P) return;
    vfSplitTausch();
    try {
      vfSpielerSchritt(dt, physEngine.state, 2);
      vfSplitRunde(P);
    } finally { vfSplitTausch(); }
    vfSplitKontakt(P);
    vfSplitHud(P);
  }
  // Runde von Spieler 2: Ueberfahrt der Ziellinie (VF.zielIdx) vorwaerts; die erste startet die Uhr.
  function vfSplitRunde(P) {
    const n = VF.pts.length, z = VF.zielIdx || 0, alt = P.idxVor, neu = VF.idx;
    P.idxVor = neu;
    if (alt === undefined) return false;
    const d = ((neu - alt) % n + n) % n;
    if (d === 0) return false;
    // Weg seit der letzten Ueberfahrt (rueckwaerts zieht ab): eine Runde zaehlt erst nach mindestens halber Strecke,
    // sonst gaebe Zuruecksetzen ueber die Linie und wieder vorwaerts eine Runde.
    if (d > n / 2) { P.weg = (P.weg || 0) - (n - d); return false; }
    P.weg = (P.weg || 0) + d;
    const k = ((z - alt) % n + n) % n;
    if (k === 0 || k > d) return false;
    if (P.rundeAb && P.weg < n * 0.5) return false;
    P.weg = 0;
    const jetzt = rennZeitJetzt();
    if (P.rundeAb) {
      P.letzte = jetzt - P.rundeAb;
      if (P.beste === null || P.letzte < P.beste) P.beste = P.letzte;
      P.runden++;
      padRumble(0.2, 0.2, 80, 'meldung', 2);
    }
    P.rundeAb = jetzt;
    return true;
  }
  // Beruehrung der beiden Spielerautos: auseinanderschieben, beide etwas bremsen, Crash-Ton.
  function vfSplitKontakt(P) {
    const o = P.s, dx = o.x - VF.x, dy = o.y - VF.y, d = Math.hypot(dx, dy), min = VF_AUTO.B * 1.05;
    if (!(d < min) || d < 1e-6) return false;
    const ueber = (min - d) / 2, ux = dx / d, uy = dy / d;
    VF.x -= ux * ueber; VF.y -= uy * ueber; o.x += ux * ueber; o.y += uy * ueber;
    physEngine.state.speedKmh *= 0.9; physEngine2.state.speedKmh *= 0.9;
    if (VF.dp) VF.dp.vx *= 0.9;
    if (o.dp) o.dp.vx *= 0.9;
    const jetzt = rennZeitJetzt();
    if (jetzt - P.kontaktAt > 400) {
      P.kontaktAt = jetzt;
      if (typeof playCrashFxStaerke === 'function') playCrashFxStaerke(3);
      vfUltraFunken((VF.x + o.x) / 2, (VF.y + o.y) / 2, 14, 0.6);   // v1.7.26
      padRumble(0.5, 0.5, 60, 'crash', 1); padRumble(0.5, 0.5, 60, 'crash', 2);
    }
    return true;
  }
  function vfSplitHud(P) {
    const d = P.hud;
    if (!d) return;
    const jetzt = performance.now();
    if (P.hudAt && jetzt - P.hudAt < 90) return;
    P.hudAt = jetzt;
    const st = physEngine2.state || {};
    const zeit = (ms) => (ms === null || ms === undefined ? '–' : (typeof vfZeitAcc === 'function' ? vfZeitAcc(ms, 3) : (ms / 1000).toFixed(3)));
    const set = (sel, v) => { const e = d.querySelector(sel); if (e && e.textContent !== v) e.textContent = v; };
    set('.vf-p2-tempo', String(Math.round(vfAnzeigeKmh(st.speedKmh))));   // v1.8.80: ohne Weg-Faktor
    set('.vf-p2-gang', st.gearLabel !== undefined ? String(st.gearLabel) : (st.driveMode === 'reverse' ? 'R' : String((st.anzGang !== undefined ? st.anzGang : (st.currentGear || 0)) + 1)));
    set('.vf-p2-runde', String(P.runden));
    set('.vf-p2-letzte', zeit(P.letzte));
    set('.vf-p2-beste', zeit(P.beste));
  }
  // Das andere Spielerauto in der Szene (Spieler 2 in der linken, Spieler 1 in der rechten Haelfte).
  function vfSplitAndererMalen(gl, pv, blick, auge) {
    if (!VF.p2 || !VF.modell || !VF.tprog) return;
    const o = VF.p2.s;
    const bremst = !!(physEngine2.outputs && physEngine2.outputs.lights && physEngine2.outputs.lights.brake);
    vfModellZeichnen(gl, pv, blick, VF.modell, VF.tprog, o.x, o.y, o.h, o.feder, o.lenkWinkel, o.raddreh, VF.radModell,
      vfLichtMitHupe(!!headlightsOn), bremst, vfFederSicht(), o.pitch || 0, auge, vfLack(), null);
  }
  function vfSplitEnde() {
    const P = VF.p2;
    if (!P) return;
    if (P.getauscht) vfSplitTausch();
    zweiSpieler = P.zweiVorher;
    p2Steer = 0; p2Throttle = 0;
    try { if (typeof stimmeZweiStoppen === 'function') stimmeZweiStoppen(); } catch (e) { /* egal */ }
    try { physEngine2.reset(); } catch (e) { /* egal */ }
    VF.p2 = null; VF.splitWunsch = false;
  }
  // ---- v1.7.10: PROBEFAHRT IM VIRTUELLEN TUTORIAL (WIP) ---------------------------------------------------------------
  // BESTELLT: "Erweitere das virtuelle Tutorial um das eigentliche Fahren (mit Vulture auf der Fallback Strecke). Dabei
  // kurz fahren, lenken, normaler Fahrmodus, dann Drift Modus, dann Helikopter. Weiterhin nur Text." Nach den Karten von
  // K_VIRTUELL (51b-tutorial.js) startet vfTutStarten eine Trainingsfahrt ohne NPCs auf Balkonia (VF_ERSATZ_CODE) mit
  // dem Vulture. Eine Karte oben in der Mitte sagt den Schritt an; jeder Schritt prueft, was der Fahrer wirklich tut
  // (vfTutTick aus vfBild). Der Helikopter braucht eine eigene Fahrt (er ist ein eigenes "Auto", nur im Training).
  // Auto, Fahrgefuehl und Renntyp werden vorher gesichert und am Ende (auch bei Abbruch mit Options/Esc) zurueckgestellt.
  const VF_TUT_SCHRITTE = [
    { ton: 'vt_gas', id: 'gas', titel: 'Losfahren', text: 'Gib Gas, bis der Tacho 60 km/h zeigt: Gamepad R2, Tastatur Pfeil hoch, am Handy die rechte Fläche nach oben schieben.',
      fertig: (z) => z.kmh >= 60 },
    { ton: 'vt_lenk', id: 'lenk', titel: 'Lenken', text: 'Lenke einmal deutlich nach links und einmal nach rechts: Gamepad linker Stick, Tastatur Pfeile links und rechts, am Handy die linke Fläche oder Neigen.',
      fertig: (z) => z.links && z.rechts },
    { ton: 'vt_runde', id: 'runde', titel: 'Normales Fahren', text: 'Das ist der normale Fahrmodus (GT3). Fahr bis über Start/Ziel und bleib auf der Bahn. Bremsen: Gamepad L2, Tastatur Pfeil runter, am Handy die rechte Fläche nach unten.',
      fertig: (z) => z.linie },
    { ton: 'vt_drift', id: 'drift', titel: 'Drift-Modus', text: 'Jetzt der Drift-Modus: das Heck bricht leichter aus. In der Kurve einlenken, Gas geben und den Drift mit Gegenlenken halten, bis der Balken voll ist.',
      hand: 'drift', dauer: 1.5, fertig: (z) => z.drift >= 1.5 },
    { ton: 'vt_heli', id: 'heli', titel: 'Helikopter', text: 'Zum Schluss der RC Stunt Copter: linker Stick steigen und drehen, rechter Stick neigen und rollen. Flieg tief durch das erste Tor.',
      heli: true, fertig: (z) => z.tore >= 1 },
  ];
  let vfTut = null;
  function vfTutLaeuft() { return !!vfTut; }
  function vfTutSichern() {
    const ls = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const rm = $('race-mode');
    return { auto: ls(VF_AUTO_STORE), hand: ls(VF_HANDLING_STORE), renntyp: rm ? rm.value : null };
  }
  function vfTutZurueck(s) {
    if (!s) return;
    const setz = (k, v) => { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* privat */ } };
    setz(VF_AUTO_STORE, s.auto);
    setz(VF_HANDLING_STORE, s.hand);
    vfHandlingCache = null;
    const rm = $('race-mode');
    if (rm && s.renntyp !== null) rm.value = s.renntyp;
  }
  // Startet die Fahrt fuer den aktuellen Schritt (Auto oder Helikopter). Training, keine NPCs, Balkonia.
  function vfTutFahrt() {
    const s = VF_TUT_SCHRITTE[vfTut.i];
    try { localStorage.setItem(VF_AUTO_STORE, s && s.heli ? VF_HELIKOPTER : 'v5r'); } catch (e) { /* privat */ }
    vfHandlingSetzen((s && s.hand) || 'gt3');
    const rm = $('race-mode');
    if (rm) rm.value = 'practice';
    vfNpcFest = 0;
    const p = codeToTrack(VF_ERSATZ_CODE);
    vfTut.heli = !!(s && s.heli);
    vfTut.karte = null;
    return virtuellStarten({ tiles: p && p.tiles });
  }
  function vfTutStarten() {
    if (VF.aktiv || vfTut) return false;
    vfTut = { i: 0, vorher: vfTutSichern(), z: null, wechsel: false, fertigAb: 0 };
    vfTutSchrittNeu();
    if (!vfTutFahrt()) { vfTutEnde(false); return false; }
    return true;
  }
  function vfTutSchrittNeu() {
    vfTut.z = { kmh: 0, links: false, rechts: false, linie: false, drift: 0, tore: 0, rundeAb: VF.rundeAb || null };
    vfTut.karte = null;
  }
  // Die Karte in der Fahrt (in VF.schicht, neu nach jedem Neustart der Fahrt).
  function vfTutKarte() {
    if (!VF.schicht) return null;
    if (vfTut.karte && vfTut.karte.isConnected) return vfTut.karte;
    const s = VF_TUT_SCHRITTE[vfTut.i];
    const d = document.createElement('div');
    d.className = 'vf-tut';
    d.setAttribute('data-i18n-skip', '');
    // v1.7.38: standardmaessig zugeklappt (nur Kopfzeile am oberen Rand); der Knopf klappt auf, der Zustand gilt fuer
    // die weiteren Schritte dieser Probefahrt (vfTut.offen).
    const offen = !!vfTut.offen;
    d.classList.toggle('vf-tut-zu', !offen);
    d.innerHTML = '<div class="vf-tut-kopf"><span class="vf-tut-nr"></span><b class="vf-tut-titel"></b> <span class="wip-tag">WIP</span>'
      + '<button type="button" class="vf-tut-klapp" aria-expanded="' + offen + '" aria-label="' + t(offen ? 'Einklappen' : 'Ausklappen') + '" title="' + t(offen ? 'Einklappen' : 'Ausklappen') + '">' + (offen ? '▴' : '▾') + '</button></div>'
      + '<div class="vf-tut-text"></div><i class="vf-tut-bar"><i></i></i>'
      + '<div class="vf-tut-knoepfe"><button type="button" class="vf-tut-weiter">' + t('Nächster Schritt') + ' ▶</button>'
      + '<button type="button" class="vf-tut-ende">' + t('Tutorial beenden') + '</button></div>';
    d.querySelector('.vf-tut-nr').textContent = s ? (vfTut.i + 1) + ' / ' + VF_TUT_SCHRITTE.length : '';
    d.querySelector('.vf-tut-titel').textContent = s ? t(s.titel) : t('Probefahrt');
    d.querySelector('.vf-tut-text').textContent = s ? t(s.text) : t('Geschafft! Deine Einstellungen sind wieder da.');
    d.querySelector('.vf-tut-bar').hidden = !(s && s.dauer);
    d.querySelector('.vf-tut-knoepfe').hidden = !s;
    d.querySelector('.vf-tut-weiter').addEventListener('click', (e) => { e.stopPropagation(); vfTutWeiter(); });
    d.querySelector('.vf-tut-klapp').addEventListener('click', (e) => { e.stopPropagation(); vfTutKlappen(d); });
    d.querySelector('.vf-tut-ende').addEventListener('click', (e) => { e.stopPropagation(); setTimeout(() => vfTutEnde(true), 0); });
    VF.schicht.appendChild(d);
    vfTut.karte = d;
    // v1.7.28: der Schritt wird vorgelesen (Clip; Spanisch ueber die Geraetestimme).
    if (typeof tutSprechenEcht === 'function') {
      const ton = s ? s.ton : 'vt_fertig', text = s ? s.text : 'Geschafft! Deine Einstellungen sind wieder da.';
      Promise.resolve(typeof tutClipsLaden === 'function' ? tutClipsLaden() : null).then(() => { if (vfTut && vfTut.karte === d) tutSprechenEcht(ton, text); });
    }
    return d;
  }
  function vfTutKlappen(d) {
    if (!vfTut) return;
    vfTut.offen = !vfTut.offen;
    d.classList.toggle('vf-tut-zu', !vfTut.offen);
    const b = d.querySelector('.vf-tut-klapp');
    if (b) {
      const ti = t(vfTut.offen ? 'Einklappen' : 'Ausklappen');
      b.textContent = vfTut.offen ? '▴' : '▾'; b.title = ti; b.setAttribute('aria-label', ti); b.setAttribute('aria-expanded', String(vfTut.offen));
    }
  }
  // Aus vfBild, je Bild: Zustand messen, Schritt pruefen.
  function vfTutTick(dt) {
    if (!vfTut || !VF.aktiv || VF.laedt) return;
    const karte = vfTutKarte();
    const s = VF_TUT_SCHRITTE[vfTut.i];
    if (!s) {   // fertig: die Abschlusskarte kurz zeigen, dann aufraeumen
      if (!vfTut.fertigAb) vfTut.fertigAb = performance.now();
      else if (performance.now() - vfTut.fertigAb > 2500) { vfTut.fertigAb = Infinity; setTimeout(() => vfTutEnde(true), 0); }
      return;
    }
    const z = vfTut.z, st = (typeof physEngine !== 'undefined' && physEngine && physEngine.state) || {};
    z.kmh = vfAnzeigeKmh(st.speedKmh);   // v1.8.80: angezeigtes Tempo
    const l = VF.lenkIst || 0;
    if (l < -0.5) z.links = true;
    if (l > 0.5) z.rechts = true;
    if (VF.rundeAb && VF.rundeAb !== z.rundeAb) z.linie = true;
    if (VF.dp && VF.dp.vx > 4) {
      const winkel = Math.atan2(Math.abs(VF.dp.vy || 0), VF.dp.vx) * 180 / Math.PI;
      z.drift = winkel > 12 ? z.drift + dt : Math.max(0, z.drift - dt * 0.5);
    } else z.drift = Math.max(0, z.drift - dt * 0.5);
    z.tore = VF.hubTore ? VF.hubTore.naechstes : 0;
    if (s.dauer && karte) { const b = karte.querySelector('.vf-tut-bar > i'); if (b) b.style.width = Math.round(Math.min(1, z.drift / s.dauer) * 100) + '%'; }
    if (s.fertig(z)) vfTutWeiter();
  }
  function vfTutWeiter() {
    if (!vfTut) return;
    const war = VF_TUT_SCHRITTE[vfTut.i];
    vfTut.i++;
    const s = VF_TUT_SCHRITTE[vfTut.i];
    if (typeof vfHubBling === 'function' && war) { try { vfHubBling(true); } catch (e) { /* ohne Ton */ } }
    if (vfTut.karte) { vfTut.karte.remove(); vfTut.karte = null; }
    vfTutSchrittNeu();
    if (!s) return;
    if (!!s.heli !== vfTut.heli) {
      // Helikopter: eigene Fahrt. Erst nach dem Bild beenden (vfBild laeuft gerade), dann neu starten.
      vfTut.wechsel = true;
      setTimeout(() => {
        if (!vfTut) return;
        virtuellBeenden();
        vfTut.wechsel = false;
        if (!vfTutFahrt()) vfTutEnde(false);
      }, 0);
    } else vfHandlingSetzen(s.hand || 'gt3');
  }
  // Ende (fertig, abgebrochen oder Fahrt beendet): Einstellungen zurueck, nach FAHREN.
  function vfTutEnde(fahrtBeenden) {
    if (!vfTut) return;
    if (typeof tutVerstummen === 'function') tutVerstummen();   // v1.7.28
    const vorher = vfTut.vorher;
    vfTut = null;
    if (fahrtBeenden && VF.aktiv) virtuellBeenden();
    vfTutZurueck(vorher);
    vfNpcFest = null;
    if (typeof konsoleZeige === 'function') { try { konsoleZeige('fahren'); } catch (e) { /* egal */ } }
    else if (typeof showTab === 'function') showTab('fahren');
  }
  // Aus virtuellBeenden: wer die Fahrt selbst beendet (Options, Esc), beendet auch das Tutorial.
  function vfTutFahrtZu() { if (vfTut && !vfTut.wechsel) setTimeout(() => vfTutEnde(false), 0); }
  function vfNpcStimmenAus() { if (VF.npcs && typeof vfNpcStimmeStopp === 'function') VF.npcs.forEach(vfNpcStimmeStopp); }
  function vfNpcRaus(npc, fwdX, fwdY, latX, latY, lat, kmh) {
    const K = vfPfadK(), vU = Math.max(0, kmh || 0) * K;
    const seite = lat > 0.05 ? 1 : lat < -0.05 ? -1 : (npc.offset || 0) >= 0 ? 1 : -1;
    npc.raus = { bis: rennZeitJetzt() + VF_NPC_RAUS.ms, vx: (fwdX * 0.75 + latX * seite * 0.45) * vU, vy: (fwdY * 0.75 + latY * seite * 0.45) * vU,
      wr: seite * (240 + vU * 6) };
    npc.kmh = 0; npc.vorder = null; npc.versatz = 0; npc.versatzZiel = 0;
    if (npc.motor && npc.motor.state) npc.motor.state.speedKmh = 0;
    if (npc.box) { npc.box.phase = ''; npc.box.grund = ''; npc.box.hub = 0; }   // v1.7.115: Stopp abgebrochen
  }
  function vfNpcRausSchritt(npc, dt) {
    const r = npc.raus;
    if (!r) return;
    if (rennZeitJetzt() >= r.bis) {
      // Wieder einsetzen: auf der eigenen Spur am naechsten Punkt, aus dem Stand.
      const o = vfOrt(VF.pts, VF.nrm, npc.x, npc.y, npc.idx || 0);
      npc.idx = o.idx; npc.s = null; npc.raus = null; npc.kmh = 0;
      if (npc.motor && npc.motor.state) npc.motor.state.speedKmh = 0;
      vfNpcSteuern(npc, 0, VF.pts, VF.nrm);
      return;
    }
    const b = Math.exp(-1.6 * dt), w = Math.exp(-1.2 * dt);
    npc.x += r.vx * dt; npc.y += r.vy * dt;
    r.vx *= b; r.vy *= b;
    npc.h = (npc.h + r.wr * dt) % 360; r.wr *= w;
    npc.kmh = 0; npc.ax = 0; npc.ay = 0;
  }
  // NPCs anlegen: Anzahl aus der Garage, Skins zufaellig ohne Zuruecklegen aus den echten Modellen.
  function vfNpcStarten(gl, start) {
    const nAnzahl = vfNpcAnzahl();
    VF.npcs = [];
    if (nAnzahl <= 0 || !VF.tprog) return;
    const pool = VF_NPC_POOL.slice();
    // v1.3.124 Studienmodus: fester Seed, damit dieselben NPCs jede Fahrt antreten.
    const rng = VF_STUDIE ? vfZufall(vfStudieSeed()) : null;
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor((rng ? rng() : Math.random()) * (i + 1)); const t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    const bogen = vfNpcBogen(VF.pts);
    VF.npcBogen = bogen.bogen; VF.npcRunde = bogen.runde;
    vfNpcBoxRennen();   // v1.7.115
    const dvL = vfDvListe(VF.tiles, VF.gegen, VF.frei);   // v1.7.86: Drivatare, schnellster zuerst
    const n = VF.pts.length;
    for (let k = 0; k < nAnzahl; k++) {
      const auto = pool[k];
      // Startaufstellung: Zeile 1 hinter der Startlinie (k=0,1), Zeile 2 (k=2,3), ...; links/rechts.
      const reihe = Math.floor((k + 1) / 2);
      // Freie Strecke mit Startaufstellung: NPC k auf Platz k+1 (hinter dem Spieler auf der Pole).
      const platz = VF.gegen ? null : vfGitterPlatz(k + 1);
      const startIdx = platz ? platz.idx : vfGridKachel(start, reihe);
      const npc = {
        auto, modell: null, P: null, idx: startIdx, s: null, kmh: 0, motor: vfNpcMotor(), bahn: null,
        offset: platz ? platz.offset : (k % 2 === 0) ? 3.0 : -3.0,
        faktor: 0.97 + 0.03 * k,
        x: 0, y: 0, h: 0, raddreh: 0, lenkWinkel: 0, ay: 0, ax: 0,
        feder: { z: 0, vz: 0, th: 0, vth: 0, ph: 0, vph: 0 },
        koLeben: 3, koAus: false, derbyHealth: 100, derbyKills: 0, derbyAus: false,
      };
      if (dvL[k]) npc.dv = vfDvZustand(dvL[k], VF.tiles);
      vfNpcBoxStart(npc, k);   // v1.7.115: Tank, Reifen, Boxenplatz
      vfNpcSteuern(npc, 0, VF.pts, VF.nrm);
      VF.npcs.push(npc);
      vfModellDaten(VF_MODELL_PFADE[auto]).then((daten) => {
        if (!VF.aktiv || VF.gl !== gl) return;
        npc.modell = vfModellBauen(gl, daten, VF_MODELL_PFADE[auto]);
        vfModellLodLaden(gl, npc.modell, VF_MODELL_PFADE[auto]);   // v1.7.32
        npc.P = vfHandlingProfil(vfPhysikAus(daten.meta.physik));
      }).catch(() => { npc.modellFehl = true; /* NPC ohne Modell bleibt unsichtbar */ });
    }
  }
  // Fahrprofil fuer vfDynamik aus den Daten der .xml. Die Reibwerte von Speed Dreams sind ohne den dortigen
  // Reifentemperatur-Zuschlag gerechnet: mal 1,3 vorn, hinten wie beim GT3 abgestimmt 28 % mehr (breitere
  // Reifen, Abtrieb hinten). Abtrieb in N je (m/s)^2 aus Auftriebsbeiwert plus Fluegel, je Achse.
  function vfPhysikAus(d) {
    const mu = (d.reifen && d.reifen.vorn ? d.reifen.vorn.mu : 1.2) * 1.3;
    return Object.assign({}, VF_GT3, {
      m: d.masse, Iz: d.masse * (d.laenge * d.laenge + d.breite * d.breite) / 12 * (d.massenVerteilung || 0.85),
      a: d.a, b: d.b, h: d.schwerpunktHoehe, muV: mu, muH: mu * 1.28, lenkGrad: d.lenkGrad, bremsVorn: d.bremsVorn,
      kV: 0.5 * 1.23 * ((d.auftriebVorn || 0) + (d.fluegelVorn || 0)), kH: 0.5 * 1.23 * ((d.auftriebHinten || 0) + (d.fluegelHinten || 0)) });
  }
  // Die schnellere Abstimmung auf ein Fahrprofil anwenden: mehr Grip, mehr Einschlag und eine
  // schnellere Gierantwort. Bei "GT3" bleibt das Profil unveraendert (P zurueck).
  // ---- LIBRECORSA GT3 (v1.5.22, WIP) -------------------------------------------------------------------
  // BESTELLT: "Fuege ein Fahrgefuehl ein, das sich exakt so wie der GT3 BMW M4 bei LibreCorsa anfuehlt."
  // LibreCorsa (librecorsa.org, AGPL-3.0) wird NICHT kopiert: nachgebaut nach den veroeffentlichten Messwerten des
  // GT3 (docs/physics/README.md dort, Mercedes-AMG GT3 gegen MoTeC; der BMW M4 GT3 faehrt dort auf derselben Physik):
  //   dauerhafte Quer-g  81 km/h 1,71 | 99 1,75 | 117 1,80 | 153 1,92 | 171 1,98   (Abtrieb waechst mit dem Tempo)
  //   Untersteuergradient 1,42 Grad/g, Reifenfenster 70-85 Grad C
  // Abgestimmt mit einem Python-Nachbau von vfDynamik (stationaere Kreisfahrt, Lenkung bis zum Maximum): Griff vorn/hinten,
  // Schraeglaufsteifigkeit vorn und Abtrieb je Achse. Ergebnis 1,66 | 1,72 | 1,77 | 1,87 | 1,93 g und 1,39 Grad/g, also
  // jeweils innerhalb von 3 % (LibreCorsa selbst liegt bis 10 % neben dem echten Auto). Laengs (Antritt, Bremsen) kommt
  // wie bei allen Modi aus dem Fahrgefuehl des echten Autos; der Modus fuer echte Autos folgt (Paket 5).
  // Unabhaengig vom gewaehlten Modell: Geometrie und Masse des GT3 (VF_GT3), nur die abgestimmten Werte darueber.
  const VF_LC_GT3 = { muV: 1.96, muH: 2.45, BV: 10.0, BH: 25.9, kV: 0.5, kH: 0.625,
    // v1.8.13 Zweispurmodell (vfLcDynamik): Spur, Wanklastanteil vorn, Relaxationslaenge, Gierdaempfung, Sperre, Antrieb.
    // v1.8.45 BESTELLT: "The librecorsa handling is very difficult, make it a bit more controllable." Heck: Reifenkurve mit
    // breiterem Scheitel und flacherem Abfall (CH 1,2 statt 1,35, BH so, dass die Steifigkeit B*C gleich bleibt), Randstein-Stoss
    // milder (kerbAmp/kerbStoss), Motorbremse beim Gaswegnehmen 0,25 statt 0,35, Gierdaempfung 0,9.
    zweispur: true, spur: 1.64, rollV: 0.5, relax: 0.3, yawDamp: 0.9, sperre: 0.5, motorBremse: 0.25, CH: 1.2, kerbAmp: 0.2, kerbStossV: 0.12, kerbStossH: 0.3, fAntrieb: 10500, leistung: 330000 };
  // ---- DRIFT (v1.6.25, Issue #10, WIP) --------------------------------------------------------------------------------
  // BESTELLT: "Fuehlt sich an wie ein 1/18-RC-Driftauto mit Gyro und rutschigen Reifen: niedriges mu hinten, flache
  // Reifenkurve, Gyro-Gierregelung, die gegenlenkt." Rutschige Hartplastik-Reifen (Griff vorn x0,55, hinten x0,6 - hinten
  // also kaum noch mehr als vorn), flacher Scheitel (C 1,15, B vorn x0,7, hinten x0,5), kein Abtrieb, kaum
  // Lastempfindlichkeit, 35 Grad Einschlag, wenig Gierdaempfung. Die Traktion darf 90 % des Hinterachsgriffs nehmen, dann
  // bricht das Heck unter Gas aus; der Gyro (P.gyro, Ratenmodus) lenkt gegen, die Driftwinkel-Grenze (P.driftGrenze)
  // haelt den Winkel bei etwa 25 Grad. Abgestimmt am Pruefstand (Node-Nachbau von vfDynamik, je 6 s Kreisfahrt):
  //   Vollgas ab 10 m/s: Schwimmwinkel 24-27 Grad, stabil (Streuung < 1,3 Grad bei halbem Einschlag), kein Dreher bis 45 m/s;
  //   halbes Gas: 0,4-10 Grad (Griff), Rollen: < 7 Grad. Ohne Grenze und Gyro drehte sich das Auto bei Vollgas ein.
  // v1.6.27 GEMELDET: "Wenn ich lenke und Vollgas gebe, sollte das Heck direkt kommen." Bis 1.6.26 brauchte der Drift
  // 0,6-1,2 s (tc 0,9, Gierträgheit des GT3). Jetzt: die Traktion darf den ganzen Hinterachsgriff nehmen (tc 1), das
  // Traegheitsmoment ist das eines leichten Autos (x0,25) und der Gyro etwas weicher (0,15). Pruefstand: Lenken + Vollgas
  // bringt das Heck in 0,25-0,43 s auf 15 Grad, der Drift steht dann bei 28-33 Grad; halbes Gas greift weiter (< 12 Grad).
  // v1.6.46 BESTELLT: "drift modus: gib mir eine option, die Gyro-Staerke anzupassen" (Optionen > Virtuell). Faktor auf
  // den abgestimmten Gyro (0,15): 0 = aus (dreht sich unter Vollgas ein), 1 = Vorgabe, 2 = doppelt (haelt den Winkel kleiner).
  const VF_DRIFT_GYRO_STORE = 'omegasim-vf-drift-gyro';
  const VF_DRIFT_GYRO_WERTE = [0, 0.5, 0.75, 1, 1.25, 1.5, 2];
  function vfDriftGyro() { try { const v = +localStorage.getItem(VF_DRIFT_GYRO_STORE); return VF_DRIFT_GYRO_WERTE.indexOf(v) >= 0 && localStorage.getItem(VF_DRIFT_GYRO_STORE) !== null ? v : 1; } catch (e) { return 1; } }
  // ---- v1.6.54 DRIFT MIT PHYSIK -------------------------------------------------------------------------
  // BESTELLT: "Virtueller Drift Modus: der aktuelle Modus ist schrott. Baue einen neuen Modus ein, er soll moeglichst
  // physik-basiert sein, oder sich so anfuehlen. Im Physik-Modus gibt es keinen Boxenstopp, darum darf X die Handbremse
  // sein. Referenzgefuehl: BeamNG mit Drift-Autos, DR!FT Sturmkind, Dirt Rally 1.0".
  // Bis 1.6.53 war Drift das GT3-Einspurmodell mit gestutztem Hinterachsgriff, einer Winkelgrenze und Zeitkonstanten:
  // der Drift kam aus Regeln, nicht aus der Physik. Jetzt ein eigenes Fahrzeugmodell (Hecktriebler, 1250 kg) mit
  // eigenem Laengstempo:
  //   - Zustand vx, vy, r (Aufbau) und w (Umfangsgeschwindigkeit der Hinterraeder samt Motortraegheit, mRad).
  //   - Hinterachse mit kombiniertem Schlupf (Pacejka ueber Laengs- und Schraeglauf zusammen): dreht das Rad durch,
  //     bleibt weniger Seitenfuehrung, das Heck kommt. Mehr Gas = mehr Schlupf = mehr Winkel.
  //   - Antrieb: Leistung/Tempo, gedeckelt (fMax); Radlast mit Laengsverlagerung (Gas belastet hinten).
  //   - Bremse vorn/hinten am Reibkreis; die Handbremse (X) blockiert die Hinterraeder.
  //   - Luftwiderstand und Rollwiderstand; das Tempo der App (HUD, Motorklang) folgt dem Hinterrad.
  // Ein Drift ist ein instabiles Gleichgewicht: ohne staendiges Gegenlenken dreht das Auto ein oder faengt sich. Mit
  // dem Gamepad ist das kaum zu halten; echte RC-Driftautos (auch DR!FT) haben deshalb einen Gyro. Die Hilfe (Optionen >
  // Virtuell > Drift-Gyro, Faktor f) lenkt um f*1,6 mal den Schraeglaufwinkel der Vorderachse mit (der Stick lenkt dann
  // relativ zur Fahrtrichtung, Mitte = Raeder in Fahrtrichtung) und um f*0,6 gegen die Gierrate. Bei f = 0 ist es reine
  // Physik (fuer Lenkraeder). Waehrend die Handbremse zieht, wirkt die Hilfe nur zu 30 %, damit das Auto eindreht.
  // Pruefstand (Node, je 1/60 s): voller Einschlag + Vollgas ab 8-25 m/s: 15 Grad nach 0,6 s; danach Stick 0,3 / 0,6 / 1
  // bei Vollgas: Drift bei 5 / 30 / 54 Grad, kein Dreher in 8 s; Handbremse 0,4 s bei 20 m/s: 36 Grad; halbes Gas greift;
  // Vollbremsung 30 -> 0 m/s in 3,3 s; 5 -> 30 m/s in 5,2 s. Ohne Hilfe dreht Vollgas mit Einschlag das Auto ein.
  // v1.6.90 GETRIEBE IM DRIFT: ein 5-Gang-Automatikgetriebe wie im echten Fahren. Die Uebersetzungen
  // folgen derselben Regel wie die Getriebe in 30-input.js: ratio * topFrac = GEAR_PRODUCT fuer alle
  // ausser dem letzten (luftwiderstandsbegrenzt, ratio 0,88) - der 5-Gang-Satz des P412, auf zwei
  // Stellen gerundet (deshalb die 0,006-Toleranz im Selbsttest). Die Drehzahl steigt mit ratio * Tempo;
  // daraus kommen die Schaltpunkte (Hochschalten bei upshiftRpm, Herunter bei downshiftRpm).
  // BESTELLT (v1.6.90): "Multi-Gang-Automatik im Drift, aber der Drift darf nicht enden, weil das Auto
  // automatisch hochschaltet." Deshalb haelt die Automatik den Gang, solange das Auto quer liegt
  // (Schwimmwinkel > driftGrad); erst wenn es wieder gerade faehrt, schaltet sie hoch. Die KRAFT bleibt
  // wie im Direktantrieb (min(fMax, leistung/w)) - das Getriebe ist Anzeige und Schicht, kein zweiter
  // Hebel, denn sonst wuerde der fein abgestimmte Drift-Handling-Selbsttest (v1.6.54) kippen.
  const VF_DRIFT_GEARS = [
    { ratio: 3.17, topFrac: 0.30 },   // 1. bis 30 % von Vmax
    { ratio: 2.11, topFrac: 0.45 },
    { ratio: 1.53, topFrac: 0.62 },
    { ratio: 1.17, topFrac: 0.81 },
    { ratio: 0.88, topFrac: 1.00 },   // 5. (luftwiderstandsbegrenzt)
  ];
  const VF_DRIFT_TOPSPEED_MS = 62;    // Bezugstempo fuer die Drehzahl (m/s, echte Skala)
  let VF_DRIFT_RPM_SCALE = 0;
  for (const g of VF_DRIFT_GEARS) VF_DRIFT_RPM_SCALE = Math.max(VF_DRIFT_RPM_SCALE, g.ratio * g.topFrac);
  VF_DRIFT_RPM_SCALE = REDLINE_RPM / VF_DRIFT_RPM_SCALE;
  const VF_DRIFT_AUTO = { m: 1250, Iz: 1500, a: 1.2, b: 1.35, h: 0.5, mu: 1.05, B: 9.5, C: 1.5, lastEmpf: 0.1,
    lenkGrad: 50, leistung: 220000, fMax: 8200, mRad: 110, bremsG: 1.0, bremsVorn: 0.65, hand: 9000, luft: 0.55, roll: 0.012,
    gears: VF_DRIFT_GEARS, topSpeedMs: VF_DRIFT_TOPSPEED_MS, rpmScale: VF_DRIFT_RPM_SCALE,
    upshiftRpm: 7800, downshiftRpm: 3800, shiftMs: 0.05, driftGrad: 10 };
  const VF_DRIFT_HILFE = 1.6, VF_DRIFT_GYRO_R = 0.6;
  // v1.7.6 BESTELLT: "RC Drift fuer 1 Gang mit RC-1/10-Feeling einbauen (Name: RC DRIFT). Dabei keinen Motorsound abspielen,
  // sondern einen Ton, wie er auch bei RC-Autos ist. Maximaler Lenkwinkel darf hier so wie bei RC-Autos sein." Dasselbe
  // Driftmodell (vfDriftSchritt) mit einem RC-Driftauto: ein Gang (Direktantrieb wie ein Brushless-Motor), harte,
  // rutschige Reifen (weniger Griff, flachere Kurve), ein leichteres Heck (schnelleres Eindrehen), 60 Grad Einschlag
  // (RC-Driftchassis) und ein staerkerer Gyro (bei RC-Driftern ab Werk dabei). Statt des Motors der Brushless-Ton (vfRcTon).
  // v1.7.10 GEMELDET: "RC Drift ist viel zu traege und langsam". Gemessen (vfDriftSchritt): 0 auf 30 m/s 9,7 s, Gierrate
  // 0,3 s nach vollem Einschlag 0,61 rad/s. Jetzt leichter (850 kg, Gier-Traegheit 600), mehr Griff mit flacher Kurve (mu 1,2,
  // B 6: rutscht frueh, aber zieht), doppelte Leistung, leichtes Rad, weniger Luft: 6,1 s und 1,45 rad/s. Der Gyro daempft
  // weniger (0,4 statt 0,9), das Gegenlenken bleibt. Die Lenkung folgt doppelt so schnell (vfBild, 35 ms).
  const VF_RCDRIFT_AUTO = Object.assign({}, VF_DRIFT_AUTO, { m: 850, Iz: 600, mu: 1.2, B: 6.0, lenkGrad: 60, leistung: 420000, fMax: 14000,
    mRad: 70, luft: 0.38, gears: [{ ratio: 1, topFrac: 1 }], rpmScale: REDLINE_RPM, upshiftRpm: Infinity, downshiftRpm: -1, driftGrad: 90 });
  const VF_RCDRIFT_HILFE = 2.1, VF_RCDRIFT_GYRO_R = 0.4;
  function vfIstDrift() { const h = vfHandling(); return h === 'drift' || h === 'rcdrift'; }
  function vfDriftAuto() { return vfHandling() === 'rcdrift' ? VF_RCDRIFT_AUTO : VF_DRIFT_AUTO; }
  function vfDriftHilfe() {
    const f = vfDriftGyro(), rc = vfHandling() === 'rcdrift';
    return { hilfe: (rc ? VF_RCDRIFT_HILFE : VF_DRIFT_HILFE) * f, gyro: (rc ? VF_RCDRIFT_GYRO_R : VF_DRIFT_GYRO_R) * f };
  }
  // Fuer alles, was VF.P liest (Raddarstellung, Quietschen, Kamera): Geometrie und Reifen des Driftautos.
  const VF_DRIFT_PROFIL = (P, A) => { A = A || VF_DRIFT_AUTO; return { m: A.m, Iz: A.Iz, a: A.a, b: A.b, h: A.h,
    muV: A.mu, muH: A.mu, BV: A.B, BH: A.B, C: A.C, lenkGrad: A.lenkGrad,
    kV: 0, kH: 0, lastEmpf: A.lastEmpf, yawDamp: 0, tc: 1, abs: 1, bremsVorn: A.bremsVorn, antriebMax: (P && P.antriebMax) || 7 }; };
  // Ein Schritt (dt in s, intern 2 ms). z: { vx, vy, r, w, ax } in echten m/s, rad/s. e: { lenk -1..1, gas 0..1,
  // bremse 0..1, hand (bool), hilfe, gyro, mu (Griff-Faktor) }. Schreibt z.d (Einschlag rad), z.aH, z.aV, z.kap, z.nutzung.
  function vfDriftSchritt(z, e, dt, P) {
    P = P || VF_DRIFT_AUTO;
    const g = 9.81, L = P.a + P.b, n = Math.max(1, Math.ceil(dt / 0.002)), h = dt / n, lmax = P.lenkGrad * Math.PI / 180;
    const spitze = Math.tan(Math.PI / (2 * P.C)) / P.B;
    for (let i = 0; i < n; i++) {
      const vxs = Math.max(Math.abs(z.vx), 2);
      const betaV = Math.atan((z.vy + P.a * z.r) / vxs);
      const hk = e.hand ? 0.3 : 1;
      const d = Math.max(-lmax, Math.min(lmax, (e.lenk || 0) * lmax + hk * ((e.hilfe || 0) * betaV - (e.gyro || 0) * z.r)));
      const dFz = P.m * Math.max(-12, Math.min(8, z.ax || 0)) * P.h / L;
      const fz0V = P.m * g * P.b / L, fz0H = P.m * g * P.a / L;
      const fzV = Math.max(300, fz0V - dFz), fzH = Math.max(300, fz0H + dFz);
      const mu = (e.mu === undefined ? 1 : e.mu) * P.mu;
      const DV = mu * fzV * (1 - P.lastEmpf * (fzV / fz0V - 1)), DH = mu * fzH * (1 - P.lastEmpf * (fzH / fz0H - 1));
      // Vorn: rollt frei, bremst (am Reibkreis). v1.6.58: Schraeglauf im Radsystem (vorwaerts wie rueckwaerts richtig):
      // Laengs u und quer q der Radmitte im gelenkten Rad, Winkel atan(q / |u|).
      const vyV = z.vy + P.a * z.r, uV = z.vx * Math.cos(d) + vyV * Math.sin(d), qV = -z.vx * Math.sin(d) + vyV * Math.cos(d);
      const aV = Math.atan(qV / Math.max(Math.abs(uV), 2));
      let fyV = -DV * Math.sin(P.C * Math.atan(P.B * aV)), fxV = 0;
      if (e.bremse > 0 && Math.abs(uV) > 0.05) {
        fxV = -Math.sign(uV) * Math.min(0.95 * DV, e.bremse * P.bremsG * P.m * g * P.bremsVorn);
        fyV *= Math.sqrt(Math.max(0, 1 - (fxV / DV) * (fxV / DV)));
      }
      // Hinten: kombinierter Schlupf.
      const kap = (z.w - z.vx) / vxs, tA = (z.vy - P.b * z.r) / vxs, sl = Math.hypot(kap, tA);
      const F = DH * Math.sin(P.C * Math.atan(P.B * sl));
      const fxH = sl > 1e-9 ? F * kap / sl : 0, fyH = sl > 1e-9 ? -F * tA / sl : 0;
      // Hinterrad samt Motor: Antrieb gegen Reifenkraft; Bremse und Handbremse halten es hoechstens an (blockieren).
      // v1.6.90 Getriebe (5-Gang-Automatik): die Drehzahl steigt mit ratio * Tempo, die Schaltpunkte haengen
      // daran. Liegt das Auto quer (Schwimmwinkel > driftGrad), haelt die Automatik den Gang und schaltet
      // nicht hoch - im Drift soll der Zug nicht abfallen. Die KRAFT bleibt dieselbe wie im Direktantrieb
      // (min(fMax, leistung/w)); nur die Schaltpunkte und die Anzeige kommen aus den Gaengen.
      const gN = P.gears.length;
      let gear = Math.max(0, Math.min(gN - 1, z.gear | 0));
      const ratio = P.gears[gear].ratio;
      const rpm = P.rpmScale * ratio * (Math.max(0, z.w) / P.topSpeedMs);
      const quer = Math.abs(Math.atan2(z.vy, Math.max(1, z.vx))) * 180 / Math.PI > P.driftGrad;
      if (z.shift > 0) z.shift -= h;
      else if (gear < gN - 1 && rpm > P.upshiftRpm && !quer) { gear++; z.shift = P.shiftMs; }
      else if (gear > 0 && rpm < P.downshiftRpm) { gear--; z.shift = P.shiftMs; }
      z.gear = gear;
      // Die KRAFT bleibt dieselbe wie im Direktantrieb (min(fMax, leistung/w)). Das Getriebe ist eine
      // Anzeige- und Schicht-Ebene: es waehlt den Gang nach der Drehzahl, haelt ihn aber im Drift. So
      // endet ein Drift nie, weil die Automatik hochschaltet - der Zug faellt nicht ab, und der Gang
      // bleibt, solange das Auto quer liegt.
      let antrieb = (e.gas || 0) * Math.min(P.fMax, P.leistung / Math.max(z.w, 4));
      // Anfahrhilfe: unter 6 m/s nimmt sie bei viel Schlupf Gas weg (wie ein Fahrer, der beim Anfahren dosiert),
      // sonst stuende das Auto mit Vollgas zwei Sekunden lang qualmend auf der Stelle. 0 -> 10 m/s in 1,9 s.
      if (z.vx < 6 && kap > 0.25) antrieb *= Math.max(0.35, 1 - (kap - 0.25) * 2);
      z.w += h * (antrieb - fxH) / P.mRad;
      const bw = ((e.bremse || 0) * P.bremsG * P.m * g * (1 - P.bremsVorn) + (e.hand ? P.hand : 0)) * h / P.mRad;
      z.w = Math.abs(z.w) > bw ? z.w - Math.sign(z.w) * bw : 0;   // haelt das Rad an, in beide Richtungen
      // Aufbau.
      const cd = Math.cos(d), sd = Math.sin(d);
      const fx = fxH + fxV * cd - fyV * sd - P.luft * z.vx * Math.abs(z.vx) - (Math.abs(z.vx) > 0.05 ? Math.sign(z.vx) * P.roll * P.m * g : 0);
      const fy = fyH + fyV * cd + fxV * sd;
      z.vx += h * (fx / P.m + z.vy * z.r);
      z.vy += h * (fy / P.m - z.vx * z.r);
      z.r += h * ((P.a * (fyV * cd + fxV * sd) - P.b * fyH) / P.Iz);
      z.ax = fx / P.m;
      // v1.6.58 GEMELDET: "Wenn ich ca. 0,5 s die Handbremse druecke, stoppt das Auto ploetzlich, sollte aber weitersliden.
      // Ebenso, wenn ich ohne Gyro eine ~120-Grad-Drehung mache - das Auto sollte dann rueckwaerts weiterrollen/rutschen."
      // Hier stand "vx < 0 -> 0" und "vx < 0,3 m/s -> quer und Gieren daempfen": quer zur Fahrt (vx ~ 0) hielt das
      // das rutschende Auto an, und rueckwaerts gab es nicht. Jetzt rollt es in jede Richtung; zur Ruhe kommt es erst,
      // wenn das ganze Tempo klein ist.
      if (Math.hypot(z.vx, z.vy) < 0.3 && !(e.gas > 0)) { z.vx *= 0.9; z.vy *= 0.9; z.r *= 0.9; }
      z.r = Math.max(-6, Math.min(6, z.r));
      z.d = d; z.aV = aV; z.kap = kap;
      z.aH = (tA < 0 ? -1 : 1) * sl;
      z.nutzung = Math.max(Math.abs(aV) / spitze, sl / spitze);
    }
    return z;
  }
  // v1.6.58: im Drift braucht das virtuelle Auto keinen Sprit (kein Boxenstopp, X ist die Handbremse).
  function vfDriftOhneSprit() { try { return !!(VF.aktiv && !VF.hubschrauber && vfIstDrift()); } catch (e) { return false; } }
  // v1.6.54: X (Tastatur, Gamepad-Taste fuer Box/Gelb) ist im Drift die Handbremse. true = verbraucht.
  function vfHandbremse(an) {
    if (!VF.aktiv || VF.hubschrauber || !vfIstDrift()) { VF.handbremse = false; return false; }
    VF.handbremse = !!an;
    return true;
  }
  window.addEventListener('blur', () => { try { VF.handbremse = false; } catch (e) { /* egal */ } });
  // Ein Teilschritt der virtuellen Fahrt im Drift: Eingaben lesen, Modell rechnen, Lage und Anzeige fortschreiben.
  function vfDriftTeil(sdt, st, lenk) {
    const tf = VF.tempoFaktor || 1, zuReal = REAL_SCALE / 3.6;
    // Von aussen auf 0 gesetzt (Zuruecksetzen, Box, Unfall): das Modell beginnt neu.
    // v1.6.58: kein Neustart mehr, wenn der Tacho 0 zeigt (das blockierte Hinterrad zeigte 0 und hielt das Auto an);
    // wer das Auto anhaelt (Zuruecksetzen, Derby), setzt VF.dp selbst zurueck.
    if (!VF.dp) { const v0 = Math.max(0, (st.speedKmh || 0) * tf * zuReal); VF.dp = { vx: v0, vy: 0, r: 0, w: v0, ax: 0, d: 0, gear: 0, shift: 0 }; }
    const z = VF.dp;
    const ty = typeof throttleY === 'number' ? throttleY : 0;
    let gas = Math.max(0, ty), bremse = Math.max(0, -ty);
    try { gas = gasKennlinie(gas, physEngine.config.throttleGamma); bremse = gasKennlinie(bremse, physEngine.config.brakeGamma); } catch (e) { /* roh */ }
    try { if (typeof fuelDamageDerate === 'function' && typeof fuelCut !== 'undefined') gas = fuelDamageDerate(gas, fuelCut); } catch (e) { /* egal */ }
    if (VF.abseits && vfAbseitsBremseAn() && typeof OFFTRACK_GAS === 'number') gas = Math.min(gas, OFFTRACK_GAS);   // v1.8.95: nur mit Tempoverlust
    const hh = vfDriftHilfe();
    const mu = (physEngine.config.gripScale || 1) * (VF.abseits ? vfAbseitsGriff() : 1);
    const DA = vfDriftAuto();
    vfDriftSchritt(z, { lenk, gas, bremse, hand: !!VF.handbremse, hilfe: hh.hilfe, gyro: hh.gyro, mu }, sdt, DA);
    if (DA === VF_RCDRIFT_AUTO) vfRcTon.update(Math.max(0, z.w) / DA.topSpeedMs, gas);
    // v1.6.90: Gang und Drehzahl fuer den Tacho-Block aus dem Drift-Getriebe. Das echte physEngine.update()
    // laeuft im Drift nicht, also blieben Gang und Drehzahl sonst stehen.
    if (st) {
      const gH = Math.max(0, Math.min(DA.gears.length - 1, z.gear | 0));
      const rH = DA.gears[gH].ratio;
      const rpmH = DA.rpmScale * rH * (Math.max(0, z.w) / DA.topSpeedMs);
      st.currentGear = gH;
      st.driveMode = 'forward';
      st.rpm = Math.max(IDLE_RPM, Math.min(REDLINE_RPM, rpmH));
      st.rpmFrac = Math.max(0, Math.min(1, (st.rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM)));
    }
    VF.ax = z.ax; VF.ay = z.vx * z.r;
    VF.pitch = Math.max(-0.03, Math.min(0.03, -(VF.ax || 0) * 0.0018));
    VF.h += z.r * sdt * 180 / Math.PI;
    const sp = Math.hypot(z.vx, z.vy), rich = VF.h * Math.PI / 180 + (sp > 0.05 ? Math.atan2(z.vy, z.vx) : 0);   // v1.6.58: auch rueckwaerts
    const vE = sp / REAL_SCALE * 100 * TRACK_UNITS_PER_CM;
    VF.x += Math.sin(rich) * vE * sdt;
    VF.y -= Math.cos(rich) * vE * sdt;
    // Tacho und Motorklang folgen dem Hinterrad (dreht es durch, steigt die Drehzahl); mit gezogener Handbremse
    // (Kupplung getreten) das Auto selbst.
    // v1.6.58: Tacho und Drehzahl = das Groessere aus Hinterrad und Tempo ueber Grund (rutscht das Auto quer oder rueckwaerts
    // bei stehendem Rad, zeigt er trotzdem die Fahrt; dreht das Rad durch, steigt die Drehzahl).
    st.speedKmh = Math.max(Math.abs(z.w), sp) / zuReal / tf;
    VF.dpKmh = st.speedKmh;
    if (!VF.dyn) VF.dyn = { vy: 0, r: 0 };
    VF.dyn.vy = z.vy; VF.dyn.r = z.r; VF.dyn.aH = z.aH; VF.dyn.aV = z.aV; VF.dyn.nutzung = z.nutzung;
    vfRauchSchritt(sdt, sp, true);
  }
  // Stoesse von aussen (Wand, Auto) wirken auch auf das Drift-Modell: Faktor aufs Tempo, Zusatz auf vy und r.
  function vfDriftExtern(faktor, dvy, dr) {
    const z = VF.dp;
    if (!z) return;
    const k = Math.max(0, faktor);
    z.vx *= k; z.vy = z.vy * k + (dvy || 0); z.w *= k; z.r += dr || 0;
  }
  // ---- DRIFT-RAUCH (v1.6.27, WIP) ----
  // BESTELLT: "low-poly smoke einfuegen, der ganz am Anfang nur leicht ist und dann mehr wird, wenn die Reifen heisser
  // werden." Rutscht die Hinterachse (Schraeglauf hinten > 0,12 rad, ab 3 m/s), steigen an beiden Hinterraedern Wolken
  // auf: ein Ikosaeder (20 Flaechen, grau schattiert), das waechst, steigt und verblasst. Die Driftwaerme VF.driftHitze
  // (0..1) heizt mit Schlupf mal Tempo (Zeitkonstante 3 s) und kuehlt ohne Rutschen (6 s); von ihr haengen Menge
  // (4 bis 34 Wolken/s), Deckkraft (0,10 bis 0,55) und Groesse ab. Hoechstens VF_RAUCH_MAX Wolken, je eine Zeichnung.
  const VF_RAUCH_MAX = 70;
  // v1.6.52: Aufloesung des Rauchs - Faktor auf Menge und Hoechstzahl der Wolken, ab 2x ein feineres Ikosaeder (80 Flaechen),
  // ab 4x ein noch feineres (320). 'auto' = 1x in Performance, 1,5x in Quality.
  const VF_RAUCH_STORE = 'omegasim-vf-rauch', VF_RAUCH_STUFEN = ['auto', 1, 1.5, 2, 4, 8];
  function vfRauchStufeWahl() { try { const v = localStorage.getItem(VF_RAUCH_STORE); if (v === null || v === 'auto') return 'auto'; const n = +v; return VF_RAUCH_STUFEN.indexOf(n) >= 0 ? n : 'auto'; } catch (e) { return 'auto'; } }
  function vfRauchStufe() { const w = vfRauchStufeWahl(); return w === 'auto' ? (VF.ultra ? 2 : VF.grafik ? 1.5 : 1) : w; }
  function vfRauchHitze(H, schlupf, vMs, dt) {
    const arbeit = Math.min(1.2, Math.max(0, (Math.abs(schlupf) - 0.08) / 0.35) * Math.min(1, vMs / 15));
    const tau = arbeit > H ? 3 : 6;
    return Math.max(0, Math.min(1, H + (arbeit - H) * dt / tau));
  }
  function vfRauchSchritt(dt, vMs, drift) {
    const R = VF.rauch || (VF.rauch = []);
    for (let i = R.length - 1; i >= 0; i--) {
      const p = R[i];
      p.t += dt;
      if (p.t >= p.leben) { R.splice(i, 1); continue; }
      p.y += p.steig * dt; p.x += p.vx * dt; p.z += p.vz * dt;
    }
    vfStaubSchritt(dt, vMs);   // v1.7.95: Staub auf Rasen
    const aH = VF.dyn && VF.dyn.aH ? VF.dyn.aH : 0;
    VF.driftHitze = drift ? vfRauchHitze(VF.driftHitze || 0, aH, vMs, dt) : Math.max(0, (VF.driftHitze || 0) - dt / 6);
    if (!drift || Math.abs(aH) < 0.12 || vMs < 3) return;
    const H = VF.driftHitze || 0;
    const L = vfRauchStufe();
    VF.rauchSoll = (VF.rauchSoll || 0) + (4 + 30 * H) * dt * L;
    const h = VF.h * Math.PI / 180, fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h);
    while (VF.rauchSoll >= 1) {
      VF.rauchSoll -= 1;
      if (R.length >= VF_RAUCH_MAX * L) R.shift();
      const seite = Math.random() < 0.5 ? -1 : 1, hinten = VF_AUTO.L * 0.32, quer = VF_AUTO.B * 0.42 * seite;
      R.push({ x: VF.x - fx * hinten + rx * quer, y: 0.6, z: VF.y - fz * hinten + rz * quer, t: 0,
        leben: 1.2 + 0.9 * H + Math.random() * 0.4, steig: 1.2 + Math.random() * 0.8,
        vx: -fx * 1.5 + (Math.random() - 0.5) * 1.2, vz: -fz * 1.5 + (Math.random() - 0.5) * 1.2,
        s0: (0.7 + Math.random() * 0.3) / Math.sqrt(L), s1: (2.6 + 3.2 * H) / Math.pow(L, 0.25), a0: Math.min(0.6, (0.10 + 0.45 * H) * Math.pow(L, 0.15)), dreh: Math.random() * 6.3,
        spin: (Math.random() - 0.5) * 3 });   // v1.7.17: Drehung der Ultra-Sprites
    }
  }
  // ---- STAUB AUF RASEN (v1.7.95) ----
  // BESTELLT: "For grass floor, add dust/dirt smoke when the car drives over it". Neben der Bahn auf dem Rasenboden wirbeln
  // die Raeder erdbraunen Staub auf: dieselben Wolken wie der Drift-Rauch (VF.rauch, Ikosaeder bzw. Ultra-Sprites), aber
  // mit Farbe (p.farbe), tief am Boden, kurzlebig, nach hinten und zur Seite geworfen. Menge mit dem Tempo (ab 1,5 m/s),
  // dichter beim Rutschen (Schraeglauf). Im Regen wenig (nasser Boden), dunkler (Schlamm). Mit der Rauch-Aufloesung skaliert.
  const VF_STAUB_FARBE = [0.62, 0.52, 0.38], VF_STAUB_NASS = [0.36, 0.30, 0.22];
  function vfStaubAufRasen() {
    return !!(VF.abseits && !VF.hubschrauber && VF.flaeche && VF.flaeche.art && VF.flaeche.art.art === 'rasen' && !(VF.hoehe && !VF.gel && vfHzSpieler && vfHzSpieler().z > 0.3));
  }
  function vfStaubSchritt(dt, vMs) {
    const R = VF.rauch || (VF.rauch = []);
    if (!vfStaubAufRasen() || !(vMs > 1.5)) { VF.staubSoll = 0; return; }
    const L = vfRauchStufe(), nass = vfRegenStaerke();
    const rutsch = Math.min(1, Math.abs(VF.dyn && VF.dyn.aH ? VF.dyn.aH : 0) / 0.3);
    VF.staubSoll = (VF.staubSoll || 0) + (3 + vMs * 1.1) * (1 + rutsch) * (1 - 0.7 * nass) * dt * L;
    const h = VF.h * Math.PI / 180, fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h);
    const farbe = [0, 1, 2].map((i) => VF_STAUB_FARBE[i] + (VF_STAUB_NASS[i] - VF_STAUB_FARBE[i]) * nass);
    const wucht = Math.min(1, vMs / 18);
    while (VF.staubSoll >= 1) {
      VF.staubSoll -= 1;
      if (R.length >= VF_RAUCH_MAX * L * 1.5) R.shift();
      const seite = Math.random() < 0.5 ? -1 : 1, hinten = VF_AUTO.L * (Math.random() < 0.7 ? 0.32 : -0.3), quer = VF_AUTO.B * 0.48 * seite;
      const hell = 0.9 + Math.random() * 0.2;
      R.push({ x: VF.x - fx * hinten + rx * quer, y: 0.25, z: VF.y - fz * hinten + rz * quer, t: 0,
        leben: 0.7 + 0.6 * wucht + Math.random() * 0.4, steig: 0.5 + Math.random() * 0.7 + 0.6 * wucht,
        vx: -fx * (1 + 2.5 * wucht) + rx * seite * (0.6 + Math.random()) + (Math.random() - 0.5),
        vz: -fz * (1 + 2.5 * wucht) + rz * seite * (0.6 + Math.random()) + (Math.random() - 0.5),
        s0: (0.4 + Math.random() * 0.3) / Math.sqrt(L), s1: (1.6 + 2.2 * wucht + Math.random()) / Math.pow(L, 0.25),
        a0: Math.min(0.55, (0.22 + 0.25 * wucht + 0.1 * rutsch) * Math.pow(L, 0.15) * (1 - 0.5 * nass)), dreh: Math.random() * 6.3,
        spin: (Math.random() - 0.5) * 2, farbe: farbe.map((c) => c * hell), staub: true });
    }
  }
  // Ein Ikosaeder mit Radius 1, Flaechen grau abgestuft (oben heller), 6 Zahlen je Ecke wie die Farbmodelle.
  function vfRauchPufferBauen(gl) {
    const g = (1 + Math.sqrt(5)) / 2, e = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g],
      [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map((v) => { const l = Math.hypot(v[0], v[1], v[2]); return v.map((c) => c / l); });
    const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const a = [];
    f.forEach((tr) => {
      const ny = (e[tr[0]][1] + e[tr[1]][1] + e[tr[2]][1]) / 3, k = 0.62 + 0.3 * (ny + 1) / 2;
      tr.forEach((i) => a.push(e[i][0], e[i][1], e[i][2], k, k, k * 1.02));
    });
    // v1.6.52: feinere Kugel bei hoeherer Aufloesung - jedes Dreieck in vier, die neuen Ecken auf die Kugel geschoben.
    const stufen = vfRauchStufe() >= 4 ? 2 : vfRauchStufe() >= 2 ? 1 : 0;
    let D = a;
    for (let st = 0; st < stufen; st++) {
      const n = [];
      const auf = (p) => { const l = Math.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l]; };
      for (let i = 0; i < D.length; i += 18) {
        const p = [0, 1, 2].map((j) => [D[i + j * 6], D[i + j * 6 + 1], D[i + j * 6 + 2]]), c = [D[i + 3], D[i + 4], D[i + 5]];
        const m = [auf([(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2, (p[0][2] + p[1][2]) / 2]), auf([(p[1][0] + p[2][0]) / 2, (p[1][1] + p[2][1]) / 2, (p[1][2] + p[2][2]) / 2]),
          auf([(p[2][0] + p[0][0]) / 2, (p[2][1] + p[0][1]) / 2, (p[2][2] + p[0][2]) / 2])];
        [[p[0], m[0], m[2]], [m[0], p[1], m[1]], [m[2], m[1], p[2]], [m[0], m[1], m[2]]].forEach((tr) => {
          const ny = (tr[0][1] + tr[1][1] + tr[2][1]) / 3, k = 0.62 + 0.3 * (ny + 1) / 2;
          tr.forEach((q) => n.push(q[0], q[1], q[2], k, k, k * 1.02));
        });
        void c;
      }
      D = n;
    }
    return vfPuffer(gl, D);
  }
  function vfHandlingProfil(P) {
    if (!P) return P;
    const h = vfHandling();
    if (h === 'librecorsa') return Object.assign({}, VF_GT3, VF_LC_GT3);
    if (h === 'drift') return Object.assign({}, P, VF_DRIFT_PROFIL(P));
    if (h === 'rcdrift') return Object.assign({}, P, VF_DRIFT_PROFIL(P, VF_RCDRIFT_AUTO));
    if (h === 'schnell') {
      // v1.6.25 Pacejka: der Formfaktor der Reifenkurve wie beim echten Fahren (physEngine.config.pacejkaC).
      const pc = typeof physEngine !== 'undefined' && physEngine && physEngine.config ? +physEngine.config.pacejkaC : NaN;
      return Object.assign({}, P, {
        C: pc > 1 && pc < 2 ? pc : (P.C || 1.35),
        muV: P.muV * VF_PACEJKA_GRIFF,
        muH: P.muH * VF_PACEJKA_GRIFF,
        lenkGrad: Math.min(45, P.lenkGrad * 1.5),
        yawDamp: (P.yawDamp || 1.5) * 0.6,
      });
    }
    if (h === 'gran') {
      // Gran Hybrismo (v1.3.5, vorher Gran Accelerato): wie Gran Turismo Sport. Mehr Grip und
      // Abtrieb, ein flacherer Reifenscheitel (C), kaum Lastwechsel (niedrigerer Schwerpunkt im
      // Modell), staerkere Gierdaempfung als Stabilitaetshilfe und etwas mehr Einschlag.
      return Object.assign({}, P, {
        muV: P.muV * 1.12, muH: P.muH * 1.12,
        C: Math.max(1.1, (P.C || 1.35) - 0.15),
        h: (P.h || 0.38) * 0.6,
        lastEmpf: (P.lastEmpf || 0.15) * 1.4,
        yawDamp: (P.yawDamp || 1.5) * 1.4,
        lenkGrad: Math.min(45, (P.lenkGrad || 16) * 1.1),
        kV: (P.kV || VF_ABTRIEB_GRUND.kV) * 1.5,
        kH: (P.kH || VF_ABTRIEB_GRUND.kH) * 1.5,
      });
    }
    if (h === 'acc') {
      // Assetto Carrera (v1.3.5): wie ACC. Deutliche Lastverlagerung (hoeherer Schwerpunkt),
      // scharfer Reifenscheitel, weniger Gierdaempfung, Bremsbalance nach hinten (Trail-Braking
      // dreht ein) und ein Reifenfenster (im Fahrtakt, vfReifenGriff).
      return Object.assign({}, P, {
        C: (P.C || 1.35) + 0.12,
        h: (P.h || 0.38) * 1.15,
        yawDamp: (P.yawDamp || 1.5) * 0.85,
        bremsVorn: 0.68,
        lenkGrad: Math.min(45, (P.lenkGrad || 16) * 1.05),
        kV: P.kV || VF_ABTRIEB_GRUND.kV,
        kH: P.kH || VF_ABTRIEB_GRUND.kH,
      });
    }
    return P;
  }
  // ---- REIFENTEMPERATUR IM VIRTUELLEN FAHREN (v1.3.5) ------------------------------------------
  // T: 0 = Umgebung, 0,5-0,65 = Fenster, 1 = weit ueberhitzt. Erster Ordnung: dT/dt = (Arbeit - T)/12 s,
  // die Gleichgewichtstemperatur IST die Arbeit. Arbeit aus Tempo (40 %) und Querbeschleunigung (60 %):
  // zuegig gefahren (~0,55) liegt sie im Fenster, Dauerangriff (~0,9) ueberhitzt, Bummeln kuehlt ab.
  function vfReifenTemp(T, vMs, ay, dt) {
    const arbeit = Math.min(1.2, 0.4 * Math.abs(vMs) / 50 + 0.6 * Math.abs(ay) / 14);
    return Math.max(0, Math.min(1.2, T + (arbeit - T) * dt / 12));
  }
  // Griff-Faktor aus der Temperatur. Assetto Carrera: kalt 0,85, im Fenster 1,04, ueberhitzt bis 0,85.
  // Gran Hybrismo: dieselbe Kurve, aber nur zu 35 % (GT Sport: die Temperatur spielt kaum eine Rolle).
  function vfReifenGriff(T, hand) {
    let f;
    if (T < 0.5) f = 0.85 + 0.15 * (T / 0.5);
    else if (T <= 0.65) f = 1.0;
    else f = Math.max(0.85, 1 - (T - 0.65) * 0.5);
    if (hand === 'acc' || hand === 'librecorsa') {
      const d = (T - 0.575) / 0.1;
      return f * (1 + 0.04 * Math.exp(-d * d));
    }
    return 1 + 0.35 * (f - 1);
  }
  // ---- Federung: vier Ecken mit Feder, Daempfer (Druck/Zug) und Stabilisator --------------------
  // Zustand f: z (Einfedern, m, + = tiefer), th (Nicken, rad, + = Nase runter), ph (Rollen, rad, + = rechts
  // runter) und ihre Geschwindigkeiten. ax: Laengsbeschleunigung (m/s^2, + = Gas), ay: Querbeschleunigung
  // (+ = nach rechts, also Rechtskurve). Bremsen drueckt die Nase, Gas das Heck, eine Rechtskurve legt das
  // Auto auf die linke Seite. Gerechnet wird nur die Abweichung von der Ruhelage (das Eigengewicht traegt
  // die Feder schon).
  function vfFederung(f, ax, ay, dt, d, stoss) {
    const m = d.gefedert || d.masse, h = d.schwerpunktHoehe;
    const Ix = m * (d.breite * d.breite + d.hoehe * d.hoehe) / 12, Iy = m * (d.laenge * d.laenge + d.hoehe * d.hoehe) / 12;
    const tv = d.reifen.vorn.spur / 2, th_ = d.reifen.hinten.spur / 2, fv = d.feder.vorn, fh = d.feder.hinten;
    // Ecken: x vom Schwerpunkt nach vorn, y nach rechts
    const ecken = [[d.a, tv, fv], [d.a, -tv, fv], [-d.b, th_, fh], [-d.b, -th_, fh]];
    // v1.6.105: Unterteilung in 0,002-s-Schritte ist die Stabilitaetsgrenze des expliziten
    // Euler-Schritts (Daempfung c < m/(2*hs)). Der Saxxon Hatcho RS2 und der Kongei KK8S
    // kamen mit slow rebound 800 bzw. 330 kN/(m/s) aus Speed Dreams ueber diese Grenze; die
    // Daempfung wurde zum Anti-Daempfer, die Federung explodierte und die Karosserie tauchte
    // in die Raeder. Die Federwerte in img/autos/<auto>/auto.json liegen jetzt wieder darunter.
    const schritte = Math.max(1, Math.ceil(dt / 0.002)), hs = dt / schritte;
    for (let s = 0; s < schritte; s++) {
      const F = [];
      for (const [x, y, k] of ecken) {
        const dd = f.z + f.th * x + f.ph * y, vv = f.vz + f.vth * x + f.vph * y;
        F.push(k.k * dd + (vv > 0 ? k.druck : k.zug) * vv);
      }
      // Stabilisatoren: Kraft aus dem Unterschied rechts minus links je Achse
      for (const [i, k] of [[0, fv], [2, fh]]) {
        const dr = ecken[i][0] * f.th + ecken[i][1] * f.ph, dl = ecken[i + 1][0] * f.th + ecken[i + 1][1] * f.ph;
        const st = (k.stab || 0) * (dr - dl);
        F[i] += st; F[i + 1] -= st;
      }
      let sF = 0, sx = 0, sy = 0;
      for (let i = 0; i < 4; i++) { sF += F[i]; sx += F[i] * ecken[i][0]; sy += F[i] * ecken[i][1]; }
      const az = ((stoss || 0) - sF) / m;
      const ath = (m * -ax * h - sx) / Iy;
      const aph = (m * -ay * h * 0.8 - sy) / Ix;
      f.vz += az * hs; f.vth += ath * hs; f.vph += aph * hs;
      f.z += f.vz * hs; f.th += f.vth * hs; f.ph += f.vph * hs;
    }
    // Federweg begrenzt (Speed Dreams: suspension course)
    const weg = Math.min(fv.weg || 0.1, fh.weg || 0.1);
    f.z = Math.max(-weg, Math.min(weg, f.z));
    return f;
  }
  // ---- Matrizen fuer das Modell ----------------------------------------------------------------
  const vfT = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const vfS = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
  const vfRx = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
  const vfRy = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
  const vfRz = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
  const vfKette = (...m) => m.reduce((a, b) => vfMal(a, b));
  // Normalenmatrix: invers-transponierte 3x3 (das Rad ist ungleich skaliert und rechts gespiegelt).
  function vfNormalen(w) {
    const a = w[0], b = w[4], c = w[8], d = w[1], e = w[5], f = w[9], g = w[2], h = w[6], i = w[10];
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
    const det = a * A + b * B + c * C || 1;
    // Kofaktoren C[r][c]; die Normalenmatrix ist C / det, spaltenweise abgelegt
    const C10 = -(b * i - c * h), C11 = a * i - c * g, C12 = -(a * h - b * g);
    const C20 = b * f - c * e, C21 = -(a * f - c * d), C22 = a * e - b * d;
    return [A / det, C10 / det, C20 / det, B / det, C11 / det, C21 / det, C / det, C12 / det, C22 / det];
  }
  // Wie bei den Flaechen zwei Programme (Review nach 1.3.131): Performance ist der Autoshader von
  // 1.3.92, Quality der von v1.3.124 (linear, Himmelslicht, sonnenausgerichteter Glanz, Klarlack,
  // Scheibenspiegelung, Schattenkarte) - mit Blickvektor und Schattenkoordinaten aus dem Vertexshader.
  // Radius des PCF-Kerns im Quality-Autoshader: 2 (5x5) am Rechner, 1 (3x3) auf Touch-Geraeten.
  // v1.6.5 BESTELLT: "Himmel ist langweilig - etwas mehr Wolken beim sonnigen Modus, aber nicht Performance schlechter
  // machen." Nur die Dichte (gleiche fbm-Kosten): 0,5 -> 0,72.
  const VF_WOLKEN = 0.72;
  const VF_PCF_R = (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ? 1 : 2;
  // v1.7.78: weicher Schattenrand. GLSL-Ausdruck (Anteil im Schatten 0..1) fuer die Schattenkarte sch an vsp.xy mit Tiefe b:
  // N Abtastungen auf einer Spirale im goldenen Winkel (Radius r Texel, Texel = Variable tex), je Bildpunkt gedreht
  // (Interleaved Gradient Noise aus gl_FragCoord) - aus Treppen wird ein feines, weiches Rauschen. N: Touch 9, Rechner 12,
  // Ultra 16 (mit 1,35-fachem Radius). Die Drehung laeuft ueber eine feste Matrix weiter (ein sin/cos je Bildpunkt).
  function vfSchattenWeich(tex, r) {
    const ultra = typeof VF !== 'undefined' && VF.ultra;
    const N = ultra ? 16 : (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ? 9 : 12;
    const R = (r * (ultra ? 1.35 : 1)).toFixed(2);
    return '(function_sw_' + N + '(sch, vsp.xy, b, ' + tex + ' * ' + R + '))';
  }
  // Die zugehoerige GLSL-Funktion (vor main einzufuegen; schTiefe muss vorher stehen).
  function vfSchattenWeichGlsl() {
    const ultra = typeof VF !== 'undefined' && VF.ultra;
    const N = ultra ? 16 : (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ? 9 : 12;
    return 'float function_sw_' + N + '(sampler2D sm, vec2 p, float b, float rad) {'
      + ' float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));'
      + ' float a0 = ign * 6.2831853; vec2 v = vec2(cos(a0), sin(a0)); mat2 dr = mat2(-0.7373688, 0.6754903, -0.6754903, -0.7373688);'
      + ' float s = 0.0;'
      + ' for (int i = 0; i < ' + N + '; i++) { float rr = sqrt((float(i) + 0.5) / ' + N + '.0) * rad;'
      + '   s += step(schTiefe(texture2D(sm, p + v * rr)), b); v = dr * v; }'
      + ' return s / ' + N + '.0; }';
  }
  // v1.7.116: ultra = Quality-Autoprogramm mit Fensterlicht und Licht ueber Weiss (60m-material.js).
  function vfProgrammTex(gl, qual, ultra) {
    if (ultra === undefined) {
      if (qual && VF.ultra && !VF.ultraAutoKaputt) {
        try { return vfProgrammTex(gl, qual, true); }
        catch (e) { VF.ultraAutoKaputt = true; log('Virtuell: Ultra-Autoshader kompiliert nicht, Quality statt dessen: ' + String(e && e.message || e).slice(0, 300), 'warn'); }
      }
      ultra = false;
    }
    const ULT = !!(qual && ultra);
    const p = gl.createProgram();
    if (!qual) {
      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
        'attribute vec3 p; attribute vec3 n; attribute vec2 uv; uniform mat4 m; uniform mat4 w; uniform mat3 nm;'
        + 'uniform vec3 aug; varying vec2 vuv; varying vec3 vn; varying float vd; varying float vsd;'
        + 'void main(){ vec4 q = w * vec4(p, 1.0); gl_Position = m * q; vuv = uv; vn = nm * n; vd = gl_Position.w;' + ' vec2 dd_ = q.xz - aug.xz; vsd = max(dot(dd_, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd_, dd_) + 0.0001);' + '}'));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
        'precision mediump float; varying vec2 vuv; varying vec3 vn; varying float vd; varying float vsd; uniform vec3 dunst;'
        + 'uniform sampler2D tx; uniform vec3 tint; uniform float emis; uniform float alpha; uniform float am; uniform float licht; uniform vec3 nebel; uniform float lack; uniform vec3 sonne; uniform float glas;'
        + 'void main(){ vec4 t = texture2D(tx, vuv); vec3 tb = mix(t.rgb, vec3(min(dot(t.rgb, vec3(0.299, 0.587, 0.114)) * 1.7, 0.62)), lack); vec3 N = normalize(vn);'
        + ' float d = max(dot(N, normalize(vec3(0.35, 0.9, 0.25))), 0.0); float s = pow(max(dot(N, normalize(vec3(0.2, 0.75, -0.6))), 0.0), 24.0);'
        + ' float l = mix(1.0, 0.42 + 0.66 * d, licht); vec3 c = tb * tint * (l * sonne + emis) + vec3(s * 0.35 * licht) * sonne;'
        // v1.7.30: Scheiben glaenzender (heller Himmelsschimmer und ein scharfer Glanzpunkt).
        + ' c += (vec3(0.55, 0.65, 0.80) * (0.15 + 0.28 * max(N.y, 0.0)) + vec3(pow(s, 4.0) * 1.1)) * glas * sonne;'
        + ' float f = ' + vfNebelF() + '; gl_FragColor = vec4(mix(c, mix(nebel, dunst, vsd * vsd), f), mix(alpha, alpha * t.a, am)); }'));
    } else {
      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
        'attribute vec3 p; attribute vec3 n; attribute vec2 uv; uniform mat4 m; uniform mat4 w; uniform mat3 nm; uniform mat4 schM; uniform vec3 auge;'
        + 'varying vec2 vuv; varying vec3 vn; varying float vd; varying vec3 vv; varying vec3 vsp; varying float vsd; varying float vhy;'
        + (ULT ? 'varying highp vec3 vwq;' : '')
        + 'void main(){ vec4 q = w * vec4(p, 1.0); gl_Position = m * q; vuv = uv; vn = nm * n; vd = gl_Position.w;' + (ULT ? ' vwq = q.xyz;' : '')
        + ' vhy = p.y; vv = auge - q.xyz; vsp = (schM * q).xyz * 0.5 + 0.5;' + ' vec2 dd_ = q.xz - auge.xz; vsd = max(dot(dd_, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd_, dd_) + 0.0001);' + '}'));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
        '#ifdef GL_OES_standard_derivatives\n#extension GL_OES_standard_derivatives : enable\n#endif\n'
        + 'precision mediump float;\n' + VF_HP
        + 'varying vec2 vuv; varying vec3 vn; varying float vd; varying vec3 vv; varying HP vec3 vsp; varying float vsd; uniform vec3 dunst;'
        + 'uniform samplerCube umw; uniform float umwAn; uniform float dreck; uniform float nass; varying float vhy;'
        + 'uniform sampler2D tx; uniform vec3 tint; uniform float emis; uniform float alpha; uniform float am; uniform float licht; uniform vec3 nebel;'
        + 'uniform float klar; uniform float glas; uniform sampler2D sch; uniform float schatt; uniform HP float bias; uniform HP float biasPixel; uniform float lack; uniform vec3 sonne;'
        + 'uniform vec3 horizont; uniform vec3 zenit;'
        + 'vec3 filmic(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }'
        + 'HP float schTiefe(HP vec4 v){ return dot(v, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }'
        + vfFotoGlsl() + vfSchattenWeichGlsl()   // v1.7.78: weicher Schattenrand
        + (ULT ? vfUltraAutoUniforms() : '')
        + 'void main(){ vec4 t = texture2D(tx, vuv); vec3 tb = mix(t.rgb, vec3(min(dot(t.rgb, vec3(0.299, 0.587, 0.114)) * 1.7, 0.62)), lack); vec3 N = normalize(vn); vec3 L = normalize(vec3(0.35, 0.9, 0.25));'
        // v1.7.26 (Ultra): Dreck unten am Lack (staubig), Naesse macht ihn dunkler (der Glanz kommt unten dazu).
        + ' float dzz = dreck * (1.0 - smoothstep(0.12, 0.75, vhy)); tb = mix(tb, vec3(0.46, 0.41, 0.34), dzz * 0.8); tb *= 1.0 - 0.18 * nass;'
        + ' vec3 V = normalize(vv); float d = max(dot(N, L), 0.0); vec3 R = reflect(-L, N); float rv = max(dot(R, V), 0.0);'
        + ' vec3 amb = mix(vec3(0.30, 0.27, 0.23), vec3(0.55, 0.68, 0.90), N.y * 0.5 + 0.5);'
        + ' float sheen = pow(max(dot(N, normalize(L + V)), 0.0), 64.0) * 0.45;'
        + ' float l = mix(1.0, 0.30 + 0.72 * d, licht);'
        + (ULT ? VF_ULTRA_AUTO_FENSTER + ' vec3 c = pow(tb, vec3(2.2)) * tint * ((amb * 0.42 + l) * sonne + fzL * licht + emis);'
               : ' vec3 c = pow(tb, vec3(2.2)) * tint * ((amb * 0.55 + l) * sonne + emis);')
        // v1.5.157: Lack glaenzender. Der Hauptglanz wird enger (45 statt 24) und heller; der Klarlack
        // bekommt einen engen, kräftigeren Glanzpunkt statt der breiten Streuung (Exponent 6), und klar
        // steigt (0.3 -> 0.5), damit die Karosserie mehr Umgebung spiegelt ("nasser" Lack, v.a. Quality).
        + (ULT ? VF_ULTRA_AUTO_PLASTIK   // v1.7.119: Kunststoff wie die echten Autos (60m-material.js)
               : ' c += vec3(pow(rv, 45.0) * 0.72 * licht + sheen * licht);'
               + ' c += vec3(0.06, 0.07, 0.08) * klar * pow(rv, 45.0) * 1.6;'
               + ' vec3 Rv = reflect(-V, N); vec3 env = pow(mix(horizont, zenit, clamp(Rv.y * 1.5 + 0.1, 0.0, 1.0)), vec3(2.2));'
               // v1.5.94 (G2): der echte Himmel (Wolken, Sonne, Boden) aus der Umgebungskarte, leicht unscharf.
               + ' if (umwAn > 0.5) env = pow(textureCube(umw, Rv, 1.5).rgb, vec3(2.2)) * 1.15;'
               + ' c += env * klar * (1.0 - 0.5 * lack) * (0.05 + 0.6 * pow(1.0 - max(dot(N, V), 0.0), 5.0)) * 0.9 * (1.0 + 1.3 * nass);')
        + ' c += vec3(pow(1.0 - max(dot(N, V), 0.0), 5.0) * glas * 0.9);'
        // v1.7.30 BESTELLT: "make the car windows more shiny". Scheiben spiegeln jetzt Himmel und Umgebung (Umgebungskarte,
        // vorher nur ueber klar = 0 abgeschaltet) und haben einen scharfen Sonnenpunkt.
        + ' c += env * glas * (0.32 + 0.8 * pow(1.0 - max(dot(N, V), 0.0), 3.0)) + vec3(pow(rv, 140.0) * 1.1 * glas * licht);'   // v1.7.32: etwas weniger
        + (ULT ? ' { vec3 cl = c * 1.05; c = foto(pow(filmic(cl), vec3(1.0/2.2))) + max(cl - vec3(2.0), vec3(0.0)) * ueberK; }'
               : ' c = foto(pow(filmic(c * 1.05), vec3(1.0/2.2)));')   // v1.7.78: Fotolook wie der Boden
        // v1.5.158 (Review): Die Kerngroesse k VOR der Verzweigung (fwidth ist in einer ungleichmaessigen Verzweigung
        // undefiniert) und auf hoechstens 2 Texel begrenzt (sonst greift der Kern weit in die Karte: falscher Eigenschatten).
        // Die Direktiven stehen auf eigenen Zeilen - bis 1.5.157 standen #ifdef/#endif mitten in einer Zeile, der Shader
        // kompilierte nicht, und alle Autos fielen still auf Performance zurueck (kein Eigenschatten, kein Lackspiegel).
        // Die Zeilenumbrueche stehen als Escape im Text: echte Umbrueche in der Zeichenkette (1.5.158) waren ein
        // SyntaxError, das ganze Skript lief nicht.
        + ' HP float k = biasPixel;\n#ifdef GL_OES_standard_derivatives\n k = clamp(max(fwidth(vsp.x), fwidth(vsp.y)), biasPixel, 2.0 * biasPixel);\n#endif\n'
        // Schattenkarte: Bias waechst mit flachem Lichteinfall (Streifen auf schraegen Blechen).
        + ' if (schatt > 0.5 && vsp.x > 0.0 && vsp.x < 1.0 && vsp.y > 0.0 && vsp.y < 1.0 && vsp.z > 0.0 && vsp.z <= 1.0) {'
        + '   HP float b = vsp.z - bias * (1.0 + 3.0 * (1.0 - d));'
        // v1.5.154: bildschirm-adaptiver PCF-Kern. biasPixel ist der feste Kern in Texeln; fwidth(vsp.xy)
        // ist der Fussabdruck der Schattenkarte in Bildpunkten. max(..., biasPixel) nimmt immer mindestens
        // einen Texel, damit die Kante bei vergroesserter Karte (Auto nah, Verfolger) nicht eckig bleibt,
        // und passt sich bei entfernter Karte (TV, Stativ) an - dort verhindert der breitere Kern das Flimmern.
        // 7x7 (49 Abtastungen) statt 3x3/5x5: der Bodenschatten bleibt beim 3x3-Kern. Ohne die Erweiterung
        // (GL_OES_standard_derivatives) faellt der Kern auf den festen biasPixel zurueck.
        // v1.5.158 (Review): Kern 5x5 am Rechner, 3x3 auf Touch-Geraeten (VF_PCF_R); 7x7 kostete 49 Abtastungen je Pixel.
        // v1.7.78: weiche Scheibe (vfSchattenWeich) statt 3x3/5x5-Gitter - keine Treppen, auf dem Rechner weniger Abtastungen.
        + '   float s = ' + vfSchattenWeich('k', 1.8) + ';'
        + '   c *= mix(1.0, 0.55, s); }'
        + ' float f = ' + vfNebelF() + '; gl_FragColor = vec4(mix(c, mix(nebel, dunst, vsd * vsd), f), mix(alpha, alpha * t.a, am)); }'));
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    ['m', 'w', 'nm', 'tx', 'tint', 'emis', 'alpha', 'am', 'licht', 'nebel', 'sonne', 'horizont', 'zenit', 'auge', 'klar', 'glas', 'sch', 'schM', 'schatt', 'bias', 'biasPixel', 'lack', 'dunst', 'aug', 'umw', 'umwAn', 'dreck', 'nass',
      'fzM', 'fzT', 'fzN', 'fzHH', 'fzAnz', 'fzFarbe', 'ueberK', 'umwSchaerfe', 'boxMin', 'boxMax', 'umwOrt', 'boxAn'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    // Feste Zwischenspeicher fuer die Matrizen je Teil (keine Float32Array je Teil und Bild).
    return { p, u, qual: !!qual, ultra: ULT, f16: new Float32Array(16), f9: new Float32Array(9), pv: new Float32Array(16), schM: new Float32Array(16),
             ap: gl.getAttribLocation(p, 'p'), an: gl.getAttribLocation(p, 'n'), auv: gl.getAttribLocation(p, 'uv') };
  }
  // ---- Schatten (v1.3.113, nur Quality) ----------------------------------------------------------
  // BESTELLT: "Grafik verbessern. Es soll 2 Modi geben: Performance und Quality." Gemini-Tipp: ein
  // DirectionalLight mit Schatten. Der Renderer rechnet selbst (kein Three.js), also: eine Schattenkarte
  // (Depth-Textur) aus Richtung der Sonne, in die Spielerauto und NPCs gerendert werden, und in den
  // Bodenshader wird daraus der Schatten gelesen. Die Sonnenrichtung ist dieselbe wie im Autoshader
  // (0.35, 0.9, 0.25). Die Tiefe steht gepackt in einer RGBA-Textur (v1.3.123); gelingt das Framebuffer
  // nicht, bleibt der weiche Blob-Schatten (M.schatten).
  function vfProgrammSchatten(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
      'attribute vec3 p; uniform mat4 m; void main(){ gl_Position = m * vec4(p, 1.0); }'));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
      // highp, wo vorhanden: in mediump (10 Bit Mantisse) waren die drei unteren Bytes Rauschen.
      '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'vec4 pack(float d){ vec4 r = vec4(d, fract(d*255.0), fract(d*65025.0), fract(d*16581375.0)); r -= r.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0); return r; }'
      + 'void main(){ gl_FragColor = pack(gl_FragCoord.z); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return { p, m: gl.getUniformLocation(p, 'm'), ap: gl.getAttribLocation(p, 'p'), f16: new Float32Array(16) };
  }
  // Schattenkarte anlegen: die Tiefe wird als Graustufen-Farbe in eine RGBA-Textur geschrieben
  // (WebGL1 kann Depth-Texturen nicht zuverlaessig abtasten; in eine RGBA-Textur dagegen ja).
  // Das Tiefen-Renderbuffer dient nur dem Tiefentest beim Zeichnen. Liefert null, wenn das
  // Framebuffer unvollstaendig bleibt - dann gibt es eben keine echten Schatten.
  function vfSchattenBauen(gl, size) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) return null;
    return { fbo, tex, size };
  }
  // Orthografische Projektion (spaltenweise, wie vfPerspektive), fuer die Schattenkamera.
  function vfOrtho(l, r, b, t, n, f) {
    return [2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0,
            -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1];
  }
  // Sonnenrichtung (vom Licht weg, wie im Autoshader beleuchtet): normalize(0.35, 0.9, 0.25).
  function vfSonne() {
    const v = [0.35, 0.9, 0.25], l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  }
  // Schattenmatrix fuer ein Zentrum: Blick von der Sonne auf das Zentrum, orthografisch um das Zentrum.
  // Abdeckung 80 x 80 Einheiten (v1.3.124: auch die NPCs werfen Schatten). Die Lichtkamera steht
  // VF_SCHATTEN_AB vor dem Zentrum; der Tiefenbereich liegt deshalb bei AB +- 40 (vorher -40..40 um die
  // Kamera: das Zentrum lag 200 dahinter, alles fiel aus der Karte und es gab gar keinen Schatten).
  // Einrasten: das Zentrum springt in der Lichtebene nur um ganze Texel (2 * 40 / Kartengroesse
  // Welteinheiten), sonst wabern die Kanten beim Fahren. Die Achsen der Lichtkamera sind fest (die Sonne
  // steht still), also reicht es, das Zentrum entlang ihrer rechts/oben-Achse zu runden.
  const VF_SCHATTEN_HALB = 40, VF_SCHATTEN_AB = 200;
  function vfSchattenMatrix(z) {
    const sd = vfSonne(), lg = VF_SCHATTEN_HALB, ab = VF_SCHATTEN_AB;
    const size = (VF.schatte && VF.schatte.size) || 1024;
    const tw = 2 * lg / size;
    const roh = vfBlick([sd[0] * ab, sd[1] * ab, sd[2] * ab], [0, 0, 0], [0, 1, 0]);
    const r = [roh[0], roh[4], roh[8]], o = [roh[1], roh[5], roh[9]];
    const pr = r[0] * z[0] + r[1] * z[1] + r[2] * z[2], po = o[0] * z[0] + o[1] * z[1] + o[2] * z[2];
    const dr = Math.round(pr / tw) * tw - pr, dO = Math.round(po / tw) * tw - po;
    const zz = [z[0] + r[0] * dr + o[0] * dO, z[1] + r[1] * dr + o[1] * dO, z[2] + r[2] * dr + o[2] * dO];
    const blick = vfBlick([zz[0] + sd[0] * ab, zz[1] + sd[1] * ab, zz[2] + sd[2] * ab], zz, [0, 1, 0]);
    return vfMal(vfOrtho(-lg, lg, -lg, lg, ab - lg, ab + lg), blick);
  }
  // Ein Modell in die Schattenkarte zeichnen (nur die undurchsichtigen Karosserie- und Radteile). Die
  // Teillisten sind beim Bauen sortiert (M.aufbauTeile, M.radTeile), die Matrix geht ueber SP.f16.
  const VF_RAD_KARTENSCHATTEN = false;   // v1.5.19: Raeder ohne Schatten in der Schattenkarte (siehe unten)
  function vfModellSchatten(gl, SP, M, x, y, h, fe, lenkWinkel, raddreh, radModell, fs, nick, schM) {
    const d = M.d;
    const s = VF_EINHEITEN_JE_M;
    const lage = M.flugW || vfMal(vfLage(x, y, h), vfS(s, s, s));   // v1.7.132: RC Flugzeug
    const g = fs || 1, fez = fe || { z: 0, th: 0, ph: 0 };
    const zSp = d.vorderachse - d.a, boden = (d.reifen.vorn.bodenfreiheit + d.reifen.hinten.bodenfreiheit) / 2;
    const aufbau = M.flugW ? lage : vfKette(lage, vfT(0, boden - fez.z * g, zSp), vfT(0, d.schwerpunktHoehe, 0), vfRx((fez.th + (nick || 0)) * g * 0.55), vfRz(fez.ph * g),
      vfT(0, -d.schwerpunktHoehe, -zSp));
    const matrix = (w) => { vfMalIn(SP.f16, schM, w); gl.uniformMatrix4fv(SP.m, false, SP.f16); };
    gl.useProgram(SP.p);
    matrix(aufbau);
    const SQ = M.lod || M;   // v1.7.32 (Leistung): Schatten aus der leichten Fassung, wenn geladen
    gl.bindBuffer(gl.ARRAY_BUFFER, SQ.vbo);
    gl.enableVertexAttribArray(SP.ap);
    gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 32, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, SQ.ibo);
    // v1.5.104 (aus PR 3 von gnen54): die Indizes zaehlen je Teil ab dessen erster Ecke (ecke0) - wie im Farb-Durchgang
    // versetzen. Vorher warfen mehrteilige Modelle (Kaefer, Spider) falsche Schatten.
    for (const t of (SQ.schattenTeile || SQ.aufbauTeile)) {
      if (M.wrackW || M.stellW) matrix((M.wrackW && M.wrackW.get(t)) || (M.stellW && M.stellW.get(t)) || aufbau);   // v1.8.13: Wrackteile und Ruder mit eigener Lage
      gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 32, (t.ecke0 || 0) * 32);
      gl.drawElements(gl.TRIANGLES, t.indizes, gl.UNSIGNED_SHORT, t.index0 * 2);
    }
    // v1.5.19 GEMELDET: "entferne die komischen sich drehenden flachen/spitzen Schatten der Raeder im Quality-Modus".
    // Die Raeder gingen DREHEND in die Schattenkarte; bei der steilen Sonne sieht die Karte die Felge fast von der
    // Kante, und Speichen oder Ventil warfen eine flache bzw. spitze Silhouette, die mitlief. Auch ohne Drehung blieben
    // lange spitze Streifen (gemessen im Bild). Darum werfen die Raeder GAR KEINEN Kartenschatten mehr: den Boden
    // unter ihnen dunkelt der weiche Kontaktschatten des Autos (M.schatten), der Aufbau wirft weiter seinen Schatten.
    if (VF_RAD_KARTENSCHATTEN) {
    const radTeile = M.radTeile;
    const halbW = d.breite / 2;
    for (let k = 0; k < 4; k++) {
      const seite = (k & 1) ? -1 : 1, ax = k < 2 ? 'vorn' : 'hinten', z = k < 2 ? d.vorderachse : d.hinterachse;
      const r = d.reifen[ax];
      const dreh = vfRy(ax === 'vorn' ? -(lenkWinkel || 0) : 0);
      if (radTeile.length) {
        matrix(vfKette(lage, vfT(seite * r.spur / 2, r.radius, z), dreh, vfRx(0), vfS(seite * r.breite, 2 * r.radius, 2 * r.radius)));
        gl.bindBuffer(gl.ARRAY_BUFFER, M.vbo);
        gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 32, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, M.ibo);
        for (const t of radTeile) {
          if (t.achse && t.achse !== ax) continue;
          gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 32, (t.ecke0 || 0) * 32);
          gl.drawElements(gl.TRIANGLES, t.indizes, gl.UNSIGNED_SHORT, t.index0 * 2);
        }
      } else if (radModell && radModell.teile.length) {
        const xW = seite * vfRadX(r, halbW);
        matrix(vfKette(lage, vfT(xW, r.radius, z), dreh, vfRx(0), vfS(seite * r.breite, 2 * r.radius, 2 * r.radius)));
        gl.bindBuffer(gl.ARRAY_BUFFER, radModell.vbo);
        gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 32, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, radModell.ibo);
        for (const t of radModell.teile) {
          gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 32, (t.ecke0 || 0) * 32);
          gl.drawElements(gl.TRIANGLES, t.indizes, gl.UNSIGNED_SHORT, t.index0 * 2);
        }
      }
    }
    }
    gl.disableVertexAttribArray(SP.ap);
  }
  // Der Schatten-Durchgang: Spielerauto und NPCs einmal in die Schattenkarte rendern.
  function vfSchattenPass(gl) {
    if (!VF.schatte || !VF.schatteProg || !VF.schM) return;
    const SP = VF.schatteProg;
    gl.bindFramebuffer(gl.FRAMEBUFFER, VF.schatte.fbo);
    gl.viewport(0, 0, VF.schatte.size, VF.schatte.size);
    // v1.3.123: Die Tiefe liegt als Graustufen-Farbe in der RGBA-Textur. Fern = 1.0 (weiss) wird
    // zuverlaessig per clearColor geleert (bei Depth-Texturen auf WebGL1 ging das nicht, und das
    // ganze Lichtquadrat ums Auto wurde abgedunkelt -> "weisses Quadrat").
    gl.clearColor(1, 1, 1, 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(SP.p);
    if (VF.modell && VF.tprog) {
      vfModellSchatten(gl, SP, VF.modell, VF.x, VF.y, VF.h, VF.feder, VF.lenkWinkel, VF.raddreh, VF.radModell, vfFederSicht(), VF.pitch || 0, VF.schM);
    } else if (VF.auto) {
      vfMalIn(SP.f16, VF.schM, vfLage(VF.x, VF.y, VF.h));
      gl.uniformMatrix4fv(SP.m, false, SP.f16);
      gl.bindBuffer(gl.ARRAY_BUFFER, VF.auto.b);
      gl.enableVertexAttribArray(SP.ap);
      gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 24, 0);
      gl.drawArrays(gl.TRIANGLES, 0, VF.auto.n);
    }
    // v1.7.24: das andere Spielerauto im geteilten Bildschirm.
    if (VF.p2 && VF.modell && VF.tprog) {
      const o = VF.p2.s;
      vfModellSchatten(gl, SP, VF.modell, o.x, o.y, o.h, o.feder, o.lenkWinkel, o.raddreh, VF.radModell, vfFederSicht(), o.pitch || 0, VF.schM);
    }
    if (VF.npcs && VF.tprog) {
      for (const npc of VF.npcs) {
        if (!npc.modell) continue;
        vfModellSchatten(gl, SP, npc.modell, npc.x, npc.y, npc.h, npc.feder, npc.lenkWinkel, npc.raddreh, VF.radModell, VF_NPC_NEIGUNG, 0, VF.schM);
      }
    }
    gl.disableVertexAttribArray(SP.ap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, VF.zielFb || null);   // Fotolook (60l): zurueck in den Szenenpuffer
  }
  // v1.7.32 (Leistung): in Quality zusaetzlich die leichte Fassung (auto.json "perf", wie in Performance) laden - fuer die
  // Schattenkarte und fuer Autos weiter als gut drei Wagenlaengen. Caravelle 1,67 Mio. -> 182 000 Dreiecke, 992 233 000 ->
  // 104 000. Sie teilt die Texturen mit dem vollen Modell (gleiche Namen).
  function vfModellLodLaden(gl, M, pfad) {
    if (!VF.grafik || !M || !M.meta || !M.meta.perf || M.lodLaeuft) return;
    M.lodLaeuft = true;
    const p = pfad || vfModellPfad();
    fetch(p + M.meta.perf + '.json').then((r) => (r.ok ? r.json() : null)).then((g) => {
      if (!g || !g.teile) return null;
      return fetch(p + M.meta.perf + '.bin').then((r) => (r.ok ? r.arrayBuffer() : null)).then((bin) => {
        if (!bin || VF.gl !== gl || bin.byteLength < g.indexAb + g.indizes * 2) return;
        if (g.teile.some((t) => !M.tex[t.tex])) return;   // nur mit denselben Texturen
        const ent = vfBinEntpacken(g, bin);   // v1.8.78: auch das kompakte Format k16
        const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, ent.ecken, gl.STATIC_DRAW);
        const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ent.indizes, gl.STATIC_DRAW);
        const teile = g.teile.map((t) => (t.rolle !== 'glas' && t.rolle !== 'scheinwerferglas' && vfIstScheibe(t)) ? Object.assign({}, t, { rolle: 'glas' }) : t);
        const auf = teile.filter((t) => t.gruppe === 'auto' && t.rolle !== 'glas' && t.rolle !== 'scheinwerferglas');
        M.lod = { vbo, ibo, aufbauTeile: auf, schattenTeile: auf.filter((t) => !vfIstInnen(t)), radTeile: teile.filter((t) => t.gruppe === 'rad'),
          glasTeile: teile.filter((t) => t.rolle === 'glas' || t.rolle === 'scheinwerferglas'), dreiecke: g.indizes / 3 };
      });
    }).catch(() => { /* ohne leichte Fassung: voll wie bisher */ });
  }
  // v1.7.32 (Leistung): Teile des Innenraums (Namen INT_..., Lenkrad, Sitze).
  function vfIstInnen(t) { return /^INT_|^INTERIOR|^SEAT|^STEER/i.test(String(t.name || '')); }
  // v1.7.32: Scheibe nach Name oder Rolle (ohne Rahmen/Dichtung).
  function vfIstScheibe(t) {
    const n = String(t.name || '');
    if (/BORDER|FRAME|RAHMEN/i.test(n)) return false;
    return t.rolle === 'scheibe' || /^WIGLASS|^WINDOW_|^WIOUTSIDEWINDOWS/i.test(n);
  }
  // Daten einmal je Sitzung und Auto holen (fetch: ueber file:// nicht ladbar, dann bleibt der Kasten).
  let vfModellLaden = {};
  // v1.8.78 BESTELLT: "the new app is over 100mb big ... Can you not simplify it? Should be less than 50 mb ideally".
  // Leichte Fassungen koennen im kompakten Format "k16" liegen (tools/bin_kompakt.py: Lage int16, Normale int8, Textur
  // int16 mit Massstab aus g.quant, 14 statt 32 Byte je Ecke). Hier zurueck in das Float-Format (x y z nx ny nz u v), das
  // vfModellBauen und die Grafikkarte erwarten. Ohne Merker: float32 wie bisher.
  function vfBinEntpacken(g, bin) {
    const indizes = new Uint16Array(bin, g.indexAb, g.indizes);
    if (g.format !== 'k16') return { ecken: new Float32Array(bin, 0, g.ecken * 8), indizes };
    const n = g.ecken, q = g.quant, P = new Int16Array(bin, 0, n * 3), N = new Int8Array(bin, n * 6, n * 4), U = new Int16Array(bin, n * 10, n * 2);
    const E = new Float32Array(n * 8), ps = q.pos, us = q.uv;
    for (let i = 0; i < n; i++) {
      const o = i * 8, a = i * 3, b = i * 4, c = i * 2;
      E[o] = ps[0] + P[a] * ps[3]; E[o + 1] = ps[1] + P[a + 1] * ps[4]; E[o + 2] = ps[2] + P[a + 2] * ps[5];
      E[o + 3] = N[b] / 127; E[o + 4] = N[b + 1] / 127; E[o + 5] = N[b + 2] / 127;
      E[o + 6] = us[0] + U[c] * us[2]; E[o + 7] = us[1] + U[c + 1] * us[3];
    }
    return { ecken: E, indizes };
  }
  // v1.6.44 aus gnen54s testversion (296240d, GEMELDET am Android-Tablet: Spider und Bulli "furchtbar zu fahren"): im
  // Grafikmodus Performance die leichte Fassung, die auto.json unter "perf" nennt (auto_perf.json/.bin, Quadrik-Vereinfachung,
  // 0,1-0,2 Mio. statt bis 1,7 Mio. Dreiecke). Sie bringt NUR die Geometrie; alles andere bleibt aus auto.json. Fehlt sie,
  // faehrt das Auto mit der vollen.
  function vfModellDaten(pfad) {
    pfad = pfad || vfModellPfad();
    const perf = vfGrafik() === 'perf', schl = pfad + (perf ? '|perf' : '');
    if (!vfModellLaden[schl]) {
      const perfMeta = (meta) => fetch(pfad + meta.perf + '.json').then((r) => (r.ok ? r.json() : null))
        .then((g) => (g && g.teile ? Object.assign({}, meta, { teile: g.teile, ecken: g.ecken, indizes: g.indizes, indexAb: g.indexAb, lod: g.lod, perfFassung: true, format: g.format, quant: g.quant }) : null));
      const binLaden = (meta, datei) => fetch(pfad + datei + '.bin').then((r) => { if (!r.ok) throw new Error(datei + '.bin ' + r.status); return r.arrayBuffer(); })
        .then((bin) => {
          if (bin.byteLength < meta.indexAb + meta.indizes * 2) throw new Error(datei + '.bin zu kurz');
          return Object.assign({ meta }, vfBinEntpacken(meta, bin));
        });
      vfModellLaden[schl] = fetch(pfad + 'auto.json').then((r) => { if (!r.ok) throw new Error('auto.json ' + r.status); return r.json(); })
        .then((meta) => {
          if (!perf || !meta.perf) return [meta, 'auto'];
          return perfMeta(meta).then((m) => (m ? [m, meta.perf] : [meta, 'auto'])).catch(() => [meta, 'auto']);
        })
        // v1.7.43: In der APK fehlen die grossen vollen Modelle (tools/apk_www.py: GitHub nimmt keine Datei ueber 100 MB, die
        // APK war 112 MB). Bis die naechste Aktualisierung sie nachlaedt (OmegaUpdate laedt, was nicht kopierbar ist), faehrt
        // das Auto mit der leichten Fassung.
        .then(([meta, datei]) => binLaden(meta, datei).catch((e) => {
          if (datei !== 'auto' || !meta.perf) throw e;
          return perfMeta(meta).then((m) => { if (!m) throw e; return binLaden(m, meta.perf); });
        }))
        .catch((e) => { vfModellLaden[schl] = null; throw e; });
    }
    return vfModellLaden[schl];
  }
  // Gemeinsamer Rad-Modell-Fallback: die echten Rad-Teile der Vulture V5.R (mit Texturen),
  // damit auch Modelle ohne eigene Rad-Geometrie die gleichen Raeder zeigen.
  let vfRadModell = null;
  // v1.5.84 GEMELDET: "Räder der virtuellen Autos fixen: sie haben entweder keine, oder die stehen zu weit nach außen
  // ab". Jede Fahrt hat einen NEUEN Grafikkontext (eigene Leinwand); die Puffer des Radmodells gehoeren aber dem
  // Kontext, in dem sie gebaut wurden. Bis 1.5.83 galt das Radmodell der ersten Fahrt fuer immer: ab der zweiten Fahrt
  // hatten FMC GT4, Boxer 96 und Lynx 220 (ohne eigene Raeder) keine. Jetzt je Kontext.
  function vfRadModellBauen(gl) {
    if (vfRadModell && vfRadModell.gl === gl) return vfRadModell.p;
    vfRadModell = { gl, p: null };
    vfRadModell.p = vfModellDaten('img/autos/v5r/').then((daten) => {
      const teile = daten.meta.teile.filter((t) => t.gruppe === 'rad');
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, daten.ecken, gl.STATIC_DRAW);
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, daten.indizes, gl.STATIC_DRAW);
      const tex = {};
      teile.forEach((t) => { if (!tex[t.tex]) tex[t.tex] = vfTextur(gl, 'img/autos/v5r/' + t.tex); });
      return { vbo, ibo, teile, tex };
    });
    return vfRadModell.p;
  }
  // Abstand der Radmitte zur Mitte des Autos (m, Modellmass) fuer die geliehenen Raeder: halbe Spur, aber der Reifen
  // bleibt mit seiner Aussenkante hoechstens 3 cm innerhalb der Karosserie-Flanke sichtbar.
  function vfRadX(r, halbW) { return Math.max(r.spur / 2, Math.min(halbW - 0.03 - 0.5 * r.breite, r.spur / 2 + 0.06)); }
  function vfTextur(gl, url, rgba) {
    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba || [150, 150, 155, 255]));
    if (!url) return tx;
    const bild = new Image();
    // Fuer das Ladebild: wie viele Bilder dieser Fahrt noch laden (VF.texOffen, VF.texGesamt).
    let offen = false;
    if (VF.gl === gl) { offen = true; VF.texOffen = (VF.texOffen || 0) + 1; VF.texGesamt = (VF.texGesamt || 0) + 1; }
    const fertig = () => { if (offen && VF.gl === gl) VF.texOffen = Math.max(0, (VF.texOffen || 0) - 1); offen = false; };
    bild.onerror = fertig;
    bild.onload = () => {
      fertig();
      if (VF.gl !== gl) return;
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bild);
      const zwei = (v) => (v & (v - 1)) === 0;
      if (zwei(bild.width) && zwei(bild.height)) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
    };
    bild.src = url;
    return tx;
  }
  // Ein weicher Lichtfleck (fuer Leuchten und den Lichtkegel), gerechnet statt geladen.
  function vfGlanzTextur(gl) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return tx;
  }
  function vfModellBauen(gl, daten, pfad) {
    pfad = pfad || vfModellPfad();
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, daten.ecken, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, daten.indizes, gl.STATIC_DRAW);
    const tex = {};
    daten.meta.teile.forEach((t) => { if (!tex[t.tex]) tex[t.tex] = vfTextur(gl, pfad + t.tex); });
    const schatten = daten.meta.schatten ? vfTextur(gl, pfad + daten.meta.schatten, [0, 0, 0, 0]) : null;
    // Eine kleine Flaeche fuer Schatten, Lichtkegel und Leuchten (wird je Bild neu beschrieben).
    const quad = gl.createBuffer();
    // Teillisten einmal hier statt je Bild per filter (Aufbau ohne Glas, Raeder, Glas).
    // v1.7.32 GEMELDET: "Jaguar hat jetzt ein komisches Artefakt auf dem Dach (lynx)" und "Hintere Scheiben auch glaenzend".
    // Einige Speed-Dreams-Autos fuehren ihre Scheiben als Karosserie (Lynx 220, FMC GT4: WIGLASS..., Kongei: Rolle
    // "scheibe"): sie lagen deckungsgleich auf dem Dach (Z-Kampf, weisse Flecken) und glaenzten nicht. Sie zaehlen jetzt als Glas.
    const teile = daten.meta.teile.map((t) => (t.rolle !== 'glas' && t.rolle !== 'scheinwerferglas' && vfIstScheibe(t)) ? Object.assign({}, t, { rolle: 'glas' }) : t);
    // v1.6.85 (Issue #17): alternate liveries are loaded as separate textures so they can be swapped
    // in for the base paint texture at draw time (see vfModellZeichnen).
    const livree = daten.meta.livree || null;
    const livreeTex = {};
    if (livree) livree.list.forEach((l) => { livreeTex[l.id] = vfTextur(gl, pfad + l.tex); });
    // v1.7.128: je Lackierung eigene Texturen fuer Anbauteile (list[].anbauTex = { Basis-Textur des Teils: Lackierungs-
    // Textur }, z. B. schwarze Anbauteile und Kuehler des Porsche), nur fuer die volle Fassung (die Performance-Fassung hat
    // ueberlappende UV-Flaechen, tools/p992_anbau.py).
    if (livree && !daten.meta.perfFassung) livree.list.forEach((l) => { Object.keys(l.anbauTex || {}).forEach((b) => { livreeTex[l.id + ':' + b] = vfTextur(gl, pfad + l.anbauTex[b]); }); });
    // v1.8.105 BESTELLT: "der rote Porsche mit Drachen sollte etwas dunkelroter sein, goldene Felgen haben, und sehr glänzend
    // sein (glänzender Lack)". list[].radTex = { Basis-Textur eines Radteils: Textur je Lackierung } (goldene Felgen), in beiden
    // Fassungen (einfarbige Felgentexturen, die UV-Lage spielt keine Rolle; tools/p992_livree.py). list[].glanz = Faktor fuer
    // den Klarlack der Karosserie (vfModellZeichnen), je Lackierung in livreeGlanz.
    if (livree) livree.list.forEach((l) => { Object.keys(l.radTex || {}).forEach((b) => { livreeTex[l.id + ':' + b] = vfTextur(gl, pfad + l.radTex[b]); }); });
    const livreeGlanz = {};
    if (livree) livree.list.forEach((l) => { if (l.glanz > 0) livreeGlanz[l.id] = l.glanz; });
    // v1.7.13: neutrale helle Grundtextur fuer eine Lackfarbe (sonst faerbt die Farbe eine dunkle Grundlackierung um).
    if (livree && livree.neutral) livreeTex.__neutral = vfTextur(gl, pfad + livree.neutral);
    return { meta: daten.meta, d: daten.meta.physik, vbo, ibo, tex, schatten, glanz: vfGlanzTextur(gl), quad,
             livree, livreeTex, livreeGlanz,
             ecken: daten.meta.flugzeug ? daten.ecken : null,   // v1.8.13: fuer das Flugzeug-Wrack (vfFlugWrackBauen)
             aufbauTeile: teile.filter((t) => t.gruppe === 'auto' && t.rolle !== 'glas' && t.rolle !== 'scheinwerferglas'),
             // v1.7.32 (Leistung): der Innenraum (INT_...) wirft keinen sichtbaren Schatten - nicht in die Schattenkarte.
             schattenTeile: teile.filter((t) => t.gruppe === 'auto' && t.rolle !== 'glas' && t.rolle !== 'scheinwerferglas' && !vfIstInnen(t)),
             radTeile: teile.filter((t) => t.gruppe === 'rad'),
             glasTeile: teile.filter((t) => t.rolle === 'glas' || t.rolle === 'scheinwerferglas') };
  }
  // Naechster Mittellinienpunkt in einem Fenster um den letzten (die Strecke kann sich kreuzen).
  function vfOrt(pts, nrm, x, y, idx) {
    const n = pts.length;
    let best = idx, bd = Infinity;
    for (let k = -12; k <= 40; k++) {
      const i = ((idx + k) % n + n) % n;
      const d = (pts[i].x - x) * (pts[i].x - x) + (pts[i].y - y) * (pts[i].y - y);
      if (d < bd) { bd = d; best = i; }
    }
    const quer = (x - pts[best].x) * nrm[best].x + (y - pts[best].y) * nrm[best].y;
    return { idx: best, quer, abstand: Math.sqrt(bd) };
  }

  // ---- Takt: Pakete wie ein echtes Auto --------------------------------------------------------
  function vfPaket() {
    vfSplitTakt();   // v1.7.24: Motor von Spieler 2 im selben 45-ms-Takt
    if (rennPauseAktiv()) return;
    if (!VF.aktiv || !VF.car) return;
    // Der Vorpunkt vor Kachel 0 (tile -1) liegt auf dem letzten Punkt der Schleife. Bis 1.3.50 zaehlte er
    // als Kachel 0 (Start): pendelte der naechste Punkt dort zwischen beiden, war das eine "Runde" von
    // 0,3 s (Letzte/Beste im HUD). Jetzt gilt am Vorpunkt die Kachel davor weiter.
    const roh = VF.pts[VF.idx].tile;
    const tile = roh >= 0 ? roh : (VF.kachel >= 0 ? VF.kachel : 0);
    if (tile !== VF.kachel) {
      if (VF.kachel !== -2) VF.zaehler = (VF.zaehler + 1) & 0xff;
      VF.kachel = tile;
    }
    // v1.5.84 GEMELDET: "Rundenzeitenmessung und Ansage ist verbuggt und startet dann mittendrin". Bis 1.5.83 stand
    // Byte 15 Bit 3 (Ziellinie) in JEDEM Paket. Die App wertet nur die steigende Flanke (handleDashboardBytes): sie sah
    // die "Linie" also im ersten Paket, wo immer das Auto stand, und danach nur nach jedem Abflug, mitten in der Runde.
    // Seit sie die Linie einmal gesehen hatte, zaehlte der Barcode des Startteils nicht mehr. Jetzt meldet das Auto die
    // Linie wie das echte: ein Puls von VF_ZIEL_PULS_MS ab dem Ueberqueren der gezeichneten Linie (VF.zielIdx).
    const jetzt = rennZeitJetzt();
    if (VF.zielVor === undefined || VF.zielVor === null) VF.zielVor = VF.idx;
    const ueber = vfZielUeberquert(VF.zielVor, VF.idx, VF.zielIdx, VF.pts.length);
    // Fortschritt entlang der Mittellinie (Punkte, vorwaerts positiv; aus PR 4 von gnen54, "Keine Rundenzaehlung
    // bei Rueckwaertsfahrt"): eine Runde gilt erst nach gut drei Vierteln der Strecke seit der letzten Linie, die
    // erste Ueberfahrt (Uhr startet) nur vorwaerts. Zusammen mit zielRueck zaehlt so weder Rueckwaertsfahren noch
    // das Pendeln ueber die Linie.
    {
      const n = VF.pts.length;
      let d = VF.idx - (VF.fortVor === undefined || VF.fortVor === null ? VF.idx : VF.fortVor);
      if (d > n / 2) d -= n; else if (d < -n / 2) d += n;
      VF.fort = (VF.fort || 0) + d; VF.fortVor = VF.idx;
    }
    VF.zielVor = VF.idx;
    const genugWeg = VF.rundeAb ? VF.fort > VF.pts.length * 0.75 : VF.fort >= 0;
    if (ueber < 0) VF.zielRueck = (VF.zielRueck || 0) + 1;          // rueckwaerts ueber die Linie: die naechste zaehlt nicht
    else if (ueber > 0 && VF.zielRueck) VF.zielRueck--;
    else if (ueber > 0 && !VF.abseits && genugWeg && !VF.hubschrauber) {   // der Heli zaehlt an den Toren (vfHubToreSchritt)
      VF.zielAt = jetzt;
      VF.fort = 0;
      vfRundeAnLinie(jetzt);
    }
    const b = new Uint8Array(19);
    b[0] = 0xaf; b[2] = 0x9c; b[10] = 100;
    b[11] = VF.zaehler;
    b[12] = VF.abseits ? TILE_OFFTRACK : vfCode(VF.tiles[tile] ? VF.tiles[tile].type : TILE_TYPE.STRAIGHT);
    b[15] = (!VF.abseits && VF.zielAt && jetzt - VF.zielAt < VF_ZIEL_PULS_MS) ? 0x08 : 0;
    try { onCarNotify(VF.car, { target: { value: new DataView(b.buffer) } }); } catch (e) { /* weiter */ }
  }

  // ---- v1.5.84: ZIELLINIE ----
  // Wie lange das Auto die Linie meldet (das echte haelt das Bit rund 1 s, Mitschnitte 13.-21.08.).
  const VF_ZIEL_PULS_MS = 1000;
  // Der Punkt der Mittellinie, an dem die Ziellinie liegt: VF_ZIEL_ANTEIL der Punkte des Startteils (Punkte liegen
  // auf einer Geraden gleichmaessig). Ohne Startteil der erste Punkt.
  function vfZielIdx(pts, tiles) {
    const k = tiles.findIndex((tl) => tl && tl.type === TILE_TYPE.START);
    if (k < 0) return 0;
    const ix = [];
    pts.forEach((p, i) => { if (p.tile === k) ix.push(i); });
    if (!ix.length) return 0;
    return ix[Math.min(ix.length - 1, Math.round(VF_ZIEL_ANTEIL * ix.length))];
  }
  // Von Punkt vor nach Punkt nach: 1 = vorwaerts ueber die Linie, -1 = rueckwaerts, 0 = nicht. Die Linie gilt als
  // ueberquert, wenn nach den Linienpunkt erreicht oder passiert (vor liegt davor). Mehr als eine halbe Runde Sprung
  // gilt als rueckwaerts.
  function vfZielUeberquert(vor, nach, ziel, n) {
    if (!(n > 0) || vor === nach) return 0;
    const weg = ((nach - vor) % n + n) % n;
    if (weg <= n / 2) { const bis = ((ziel - vor) % n + n) % n; return (bis > 0 && bis <= weg) ? 1 : 0; }
    const zur = n - weg, bisZ = ((vor - ziel) % n + n) % n;   // rueckwaerts: von vor zurueck bis ziel
    return bisZ < zur ? -1 : 0;
  }
  // Was an der Linie fuer die Kopfzeile passiert (die Zeitnahme selbst laeuft in der App, ueber den Puls).
  // ---- GEFAHRENE ZEITEN JE STRECKE (v1.6.60, aus Gnen54s Fork: "Gefahrene Zeiten pro Strecke speichern") ----
  // Je Strecke UND Auto: Bestzeit mit Datum und Zwischenzeiten (fuer das Delta), Rundenzahl und die letzten zehn Runden.
  // Beim Start werden Bestzeit und Zwischenzeiten geladen (Beste/Delta im HUD gelten sofort). Schluessel wie bei Gnen54
  // ("frei:<Name>" bzw. "bahn:<Code>", dazu "|<Auto>"), hier zusaetzlich "|gegen" fuer die Gegenrichtung (die
  // Zwischenzeiten haengen an der Fahrtrichtung); der Hubschrauber ist ein eigenes "Auto".
  const VF_ZEITEN_STORE = 'omegasim-vf-zeiten';
  function vfZeitenSchluessel() {
    let s = '-';
    try { s = VF.frei ? 'frei:' + VF.frei.name : 'bahn:' + trackToCode(VF.tiles); } catch (e) { /* ohne */ }
    return s + (VF.gegen ? '|gegen' : '') + '|' + vfAutoWahl();
  }
  function vfZeitenAlle() {
    try { return JSON.parse(localStorage.getItem(VF_ZEITEN_STORE) || '{}') || {}; } catch (e) { return {}; }
  }
  function vfZeitenLaden() {
    const e = vfZeitenAlle()[vfZeitenSchluessel()];
    if (e && e.beste > 0) {
      VF.beste = e.beste; VF.besteSplits = Array.isArray(e.splits) ? e.splits : null;
      VF.besteGeladen = true;
      showHudToast(t('Streckenbestzeit') + ': ' + vfZeitAcc(e.beste, 3));
    }
  }
  function vfZeitMerken(ms, splits, minMs) {
    const alle = vfZeitenAlle(), k = vfZeitenSchluessel();
    const e = alle[k] || (alle[k] = { beste: null, datum: null, runden: 0, letzte: [] });
    e.runden += 1;
    const neuMs = Math.round(ms);
    // v1.6.102: die beste 3er-Serie mitfuehren (Durchschnitt der drei schnellsten aufeinanderfolgenden
    // Runden, wie die Online-Bestenliste). Vor dem Aktualisieren stehen in e.letzte[0]/[1] die zwei
    // Runden davor; eine Runde unter der Mindestzeit verfaelscht die Serie nicht (z. B. 1 s, weil das
    // Auto kaum fuhr). Fuer aeltere Eintraege ohne beste3 bleibt es beim Nullwert.
    if (e.beste3 === undefined) e.beste3 = null;
    const p1 = e.letzte[0], p2 = e.letzte[1], m = Number(minMs) || 1000;
    if (p1 && p2 && p1 >= m && p2 >= m && neuMs >= m) {
      const sum3 = p2 + p1 + neuMs;
      if (e.beste3 === null || sum3 < e.beste3) e.beste3 = sum3;
    }
    e.letzte = [neuMs].concat(e.letzte || []).slice(0, 10);
    const neu = !(e.beste > 0) || ms < e.beste;
    if (neu) { e.beste = Math.round(ms); e.datum = Date.now(); e.splits = splits || null; }
    try { localStorage.setItem(VF_ZEITEN_STORE, JSON.stringify(alle)); } catch (err) { /* voll */ }
    return neu && e.runden > 1;
  }
  // Bestenliste in der Garage (aus Gnen54s Fork): je Strecke und Auto die gespeicherte Bestzeit, Rundenzahl und Datum.
  // Zugeklappt, damit die Garage kurz bleibt.
  function vfBestenliste(autos) {
    const box = document.createElement('details');
    box.className = 'opt-row opt-breit vf-bestenliste';
    box.dataset.vf = 'bestenliste';
    const sum = document.createElement('summary');
    sum.textContent = t('Bestzeiten');
    box.appendChild(sum);
    const alle = vfZeitenAlle();
    let jetztBahn = '';
    try { if (currentTrackTiles && currentTrackTiles.length >= 3) jetztBahn = trackToCode(currentTrackTiles); } catch (e) { /* ohne */ }
    // v1.6.79: nur freie Strecken, die es (noch) gibt - Zeiten entfernter Strecken bleiben unsichtbar.
    const freiNamen = Object.keys(VF_FREIE).map((id) => VF_FREIE[id].name);
    const zeilen = Object.keys(alle).filter((k) => alle[k] && alle[k].beste > 0)
      .filter((k) => k.indexOf('frei:') !== 0 || freiNamen.indexOf(k.slice(5).split('|')[0]) >= 0).map((k) => {
      const e = alle[k], tr = k.lastIndexOf('|'), auto = k.slice(tr + 1);
      let ort = k.slice(0, tr);
      const gegen = /\|gegen$/.test(ort);
      if (gegen) ort = ort.slice(0, -6);
      let strecke = ort;
      if (ort.indexOf('frei:') === 0) strecke = ort.slice(5);
      else if (ort.indexOf('bahn:') === 0) strecke = t('Gebaute Bahn') + (ort.slice(5) === jetztBahn ? ' (' + t('aktuell') + ')' : ' ' + ort.slice(5, 11));
      if (gegen) strecke += ' (' + t('Gegenrichtung') + ')';
      const a = autos.find((x) => x.v === auto);
      return { strecke, auto: a ? a.name : auto, beste: e.beste, beste3: e.beste3, datum: e.datum };
    }).sort((x, y) => x.strecke.localeCompare(y.strecke) || x.beste - y.beste);
    if (!zeilen.length) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = t('Noch keine Bestzeiten');
      box.appendChild(p);
      return box;
    }
    const tab = document.createElement('table');
    tab.className = 'vf-besten-tab';
    tab.style.cssText = 'width:100%;border-collapse:collapse;font-size:0.9em';
    const kopf = tab.insertRow();
    [t('Strecke'), t('Auto'), t('Bestzeit'), t('Beste 3'), t('Datum')].forEach((h) => {
      const th = document.createElement('th'); th.textContent = h; th.style.textAlign = 'left'; kopf.appendChild(th);
    });
    const spr = (typeof lang === 'string' && lang) || 'de';
    zeilen.forEach((z) => {
      const r2 = tab.insertRow();
      const drei = z.beste3 ? vfZeitAcc(Math.round(z.beste3 / 3), 3) : '–';
      [z.strecke, z.auto, vfZeitAcc(z.beste, 3), drei, z.datum ? new Date(z.datum).toLocaleDateString(spr) : '–']
        .forEach((w) => { const c = r2.insertCell(); c.textContent = w; c.style.padding = '2px 6px 2px 0'; });
    });
    box.appendChild(tab);
    return box;
  }
  function vfRundeAnLinie(jetzt) {
    if (VF.rundeAb) {
      VF.letzte = jetzt - VF.rundeAb;
      // v1.6.60: jede volle Runde fuer die virtuellen Streckenzeiten (nicht in einer Challenge/Studie/Rennen der App).
      if (VF.zeitLauf && !VF.extern && !VF.studie && VF.zeitLauf.runden.length < 200) VF.zeitLauf.runden.push(Math.round(VF.letzte));
      // Delta (HUD): die Zwischenzeiten der besten Runde je Punkt der Mittellinie.
      const best = VF.beste === null || VF.letzte < VF.beste;
      if (best) { VF.beste = VF.letzte; VF.besteSplits = VF.splits; }
      // v1.6.60: gespeicherte Zeit (Gnen54). Die Geisterlinie wird nicht gespeichert - nach einer geladenen Bestzeit
      // nimmt der Geist deshalb die erste Runde dieser Fahrt, bis die Bestzeit faellt.
      if (!VF.extern && !VF.studie && vfZeitMerken(VF.letzte, VF.splits, VF.zeitLauf && VF.zeitLauf.minMs)) showHudToast(t('Neue Streckenbestzeit') + ': ' + vfZeitAcc(VF.letzte, 3));
      vfGeistRunde(best || !(VF.geist && VF.geist.beste));
      // Rundenrennen: nach der Ziel-Lap ist Schluss.
      VF.runden = (VF.runden || 0) + 1;
      // ManyLaps-Ausgabe (editions/manylaps): bekommt jede volle Runde. In OmegaSim nie gesetzt.
      if (typeof VF.rundeHook === 'function') { try { VF.rundeHook(Math.round(VF.letzte), VF.runden); } catch (e) { /* Ausgabe */ } }
      if (VF.modus === 'laps' && VF.runden >= VF.limit) vfRennenEnde();
      // Time Attack wertet hier NICHT: die Runde laeuft ueber onCarNotify in die Zeitnahme der App,
      // und 70-race.js ruft dort bestzeitRunde/bestzeitMeldung (bis 1.3.131 doppelt, mit der
      // Rundenzahl als Spielernummer "P3: ...").
    } else vfGeistRunde(false);
    VF.rundeAb = jetzt;
    VF.splits = [];
  }
  // v1.5.84: Der Geist faehrt die BESTE Runde, von Linie zu Linie, und startet an jeder Linie neu mit dem Auto.
  // Bis 1.5.83 nahm er die Fahrt vom Start bis zum Ende der ersten vollen Runde (mit Anlauf) und lief dann in
  // Schleife, also bald neben der Runde des Fahrers her.
  function vfGeistRunde(best) {
    const g = VF.geist;
    if (!g) return;
    if (best && g.aufzeichnung.length > 1) g.beste = g.aufzeichnung;
    g.aufzeichnung = []; g.t = 0;
    g.zeit = 0; g.i = 0;
    g.aktiv = !!(g.beste && g.beste.length > 1);
  }

  // ---- v1.5 (Plan Paket 4, Quality): BILDRATEN-WACHE ----
  // "Quality bekommt eine Bildraten-Wache, die Effekte abschaltet, wenn das Geraet nicht mitkommt." Gemessen
  // wird der echte Bildabstand (gleitendes Mittel). Liegt er nach dem Anlauf VF_WACHE.ms lang unter
  // VF_WACHE.fps, schaltet die Wache eine Stufe herunter: 1 = keine Schattenkarte und kein Bloom, 2 = Aufloesung wie
  // Performance und Regentropfen wie Performance. Nie zurueck in derselben Fahrt (kein Flackern).
  // Luecken ueber 250 ms (Pause, verborgener Tab) zaehlen nicht.
  const VF_WACHE = { fps: 40, ms: 4000, anlauf: 3000 };
  function vfWacheStufe() { return VF.wache ? VF.wache.stufe : 0; }
  function vfWacheMessen(roh, now) {
    if (!VF.grafik) return;
    const W = VF.wache || (VF.wache = { stufe: 0, mittel: 1000 / 60, langsamSeit: 0, start: now });
    if (!(roh > 0) || roh > 250) { W.langsamSeit = 0; return; }
    W.mittel += (roh - W.mittel) * 0.05;
    if (now - W.start < VF_WACHE.anlauf || W.stufe >= 2) return;
    if (W.mittel > 1000 / VF_WACHE.fps) {
      if (!W.langsamSeit) W.langsamSeit = now;
      else if (now - W.langsamSeit > VF_WACHE.ms) vfWacheRunter(W, now);
    } else W.langsamSeit = 0;
  }
  function vfWacheRunter(W, now) {
    W.stufe++; W.langsamSeit = 0; W.start = now;
    const fps = Math.round(1000 / W.mittel);
    if (W.stufe === 1) { VF.schM = null; showHudToast(t('Quality: Schatten und Leuchten aus, damit es flüssig bleibt ({f} Bilder/s)').replace('{f}', fps)); }
    else { VF.regen = null; showHudToast(t('Quality: weniger Auflösung und Regentropfen ({f} Bilder/s)').replace('{f}', fps)); }
    log('Virtuell: Bildraten-Wache Stufe ' + W.stufe + ' bei ' + fps + ' Bildern/s.', 'info');
  }

  // ---- v1.5.96 (V1): FESTE PHYSIK-TEILSCHRITTE ----
  // BESTELLT (V1): das Fahrzeug im virtuellen Fahren rechnet in festen Teilschritten von VF_TEIL.dt (500 Hz), unabhaengig
  // von der Bildrate. Bis 1.5.95 lief Lenkung, Reifenmodell, Gier- und Querdynamik, Weg und Federung einmal je Bild mit dem
  // Bildabstand (bis 50 ms): bei 30 Bildern/s fuhr sich das Auto anders (traeger, Federung zappelte) als bei 120. Jetzt
  // sammelt VF.physRest die Bildzeit, und es laufen so viele Teilschritte, wie hineinpassen (hoechstens VF_TEIL.max je Bild;
  // haengt ein Bild laenger, verfaellt der Rest wie vorher ueber 50 ms). Alles andere (Ort auf der Strecke, Randstein,
  // NPCs, Kollision, Geist) bleibt je Bild.
  const VF_TEIL = { dt: 1 / 500, max: 30 };
  function vfFahrPhysik(dt, kmh, st, hand, reifenModus) {
    VF.physRest = (VF.physRest || 0) + dt;
    let n = 0;
    while (VF.physRest >= VF_TEIL.dt - 1e-9 && n < VF_TEIL.max) {
      vfFahrTeilschritt(VF_TEIL.dt, kmh, st, hand, reifenModus);
      VF.physRest -= VF_TEIL.dt; n++;
    }
    if (n >= VF_TEIL.max) VF.physRest = 0;
    VF.teilschritte = n;
    return n;
  }
  // ---- v1.5.101 (H1): LENKHILFE, nur im Handling LibreCorsa ----
  // BESTELLT: "H1 (aber nur für LibreCorsa Modi)". Fuer Gamepad und Tastatur, wie in Rennspielen:
  //  1. S-Kurve: der Einschlag folgt dem Stick ueber eine kritisch gedaempfte Feder (weich an, weich aus).
  //  2. Scheitel: der Einschlag geht nie weiter, als die Vorderachse am Scheitel ihrer Reifenkurve braucht
  //     (Schraeglaufwinkel aV <= Scheitelwinkel). Ueberlenken schiebt dann nicht ueber die Vorderraeder.
  //  3. Selbstausrichten: laesst man den Stick los, stellen sich die Vorderraeder in Fahrtrichtung (Schraeglauf vorn 0).
  //     In einem Rutsch ist das von selbst Gegenlenken.
  //  4. Rutsch einfangen: rutscht das Heck ueber seinen Scheitel, lenkt die Hilfe anteilig gegen (VF_LH.fang).
  // v1.8.13 BESTELLT (ACC-Gefuehl): Das Heck soll kommen duerfen und sich mit Gegenlenken fangen lassen: die Fanghilfe ist
  // von 0,5 auf 0,2 gesenkt (sie lenkte das Auto vorher fast allein gerade), und die Feder wird mit dem Tempo traeger
  // (Eingabefilter: bei 60 m/s 40 % weicher), damit Tastatur und Pad nicht ueberlenken.
  const VF_LH = { omega: 26, fang: 0.3, totzone: 0.08, omegaTempo: 0.4 };
  function vfLenkHilfe(ziel, dt, vx) {
    const P = VF.P || VF_GT3, z = VF.dyn || { vy: 0, r: 0 }, g = P.lenkGrad * Math.PI / 180;
    let soll = ziel;
    if (vx > 3) {
      const betaV = Math.atan2(z.vy + P.a * z.r, vx), betaH = Math.atan2(z.vy - P.b * z.r, vx);
      const spV = Math.tan(Math.PI / (2 * P.C)) / P.BV, spH = Math.tan(Math.PI / (2 * P.C)) / P.BH;
      // 3. Stick in der Mitte: Raeder in Fahrtrichtung.
      if (Math.abs(ziel) < VF_LH.totzone) soll = betaV / g;
      // 4. Heck ueber dem Scheitel: anteilig gegenlenken (aH > 0 heisst, das Heck schiebt nach links aussen).
      if (Math.abs(betaH) > spH) soll += VF_LH.fang * (betaH - Math.sign(betaH) * spH) / g;
      // 2. Nicht ueber den Scheitel vorn: delta in [betaV - spV, betaV + spV].
      soll = Math.max((betaV - spV) / g, Math.min((betaV + spV) / g, soll));
    }
    soll = Math.max(-1, Math.min(1, soll));
    // 1. S-Kurve.
    if (VF.lhV === undefined) VF.lhV = 0;
    const w = VF_LH.omega * (1 - VF_LH.omegaTempo * Math.min(1, Math.max(0, vx) / 60));
    VF.lhV += (w * w * (soll - (VF.lenkIst || 0)) - 2 * w * VF.lhV) * dt;
    return Math.max(-1, Math.min(1, (VF.lenkIst || 0) + VF.lhV * dt));
  }
  function vfFahrTeilschritt(sdt, kmh, st, hand, reifenModus) {
    // v1.1.11 GEMELDET: "Virtuelles Fahren ruckelt und ist sehr traege." Bisher lenkte das Auto mit
    // physEngine.state.dampedSteering: das rechnet die Physik nur alle 45 ms (Treppenstufen in der
    // Gierrate = Ruckeln), mit der Servodaempfung und der Lenkbegrenzung bei Tempo des ECHTEN Autos
    // (= traege). Jetzt direkt der Stick (steerX), voller Einschlag in 0,12 s, bei hohem Tempo etwas
    // weniger Einschlag wie ein Spiel-Lenkfilter; den Rest erledigt das Reifenmodell.
    const vVollL = Math.abs(kmh) * REAL_SCALE / 3.6;
    // v1.6.54: im Drift voller Einschlag bei jedem Tempo (Gegenlenken braucht ihn) und etwas schneller.
    const lenkZiel = vfLenkEingang(steerX) / ((hand === 'drift' || hand === 'rcdrift') ? 1 : (1 + (vVollL / 55) * (vVollL / 55)));   // v1.7.32: Totzone + Kurve
    // v1.5.101 (H1, nur LibreCorsa): Lenkhilfe fuer Gamepad und Tastatur, siehe vfLenkHilfe.
    const hilfe = hand === 'librecorsa' && Math.abs(kmh) > 0;
    if (hilfe) VF.lenkIst = vfLenkHilfe(lenkZiel, sdt, Math.max(0, kmh * REAL_SCALE / 3.6));
    else {
      const schritt = sdt / (hand === 'rcdrift' ? 0.035 : hand === 'drift' ? 0.07 : 0.09);
      VF.lenkIst = (VF.lenkIst || 0) + Math.max(-schritt, Math.min(schritt, lenkZiel - (VF.lenkIst || 0)));
    }
    const lenk = VF.lenkIst;
    const driftPhysik = (hand === 'drift' || hand === 'rcdrift') && kmh >= 0 && st.driveMode !== 'reverse';
    if (!driftPhysik) VF.dp = null;
    if (driftPhysik) vfDriftTeil(sdt, st, lenk);
    else if (kmh < 0) {
      // Rueckwaerts (Rangieren): rein kinematisch wie bisher.
      const neu = vfSchritt(VF, kmh, lenk, sdt, physEngine.config.gripScale);
      VF.x = neu.x; VF.y = neu.y; VF.h = neu.h;
      VF.dyn = { vy: 0, r: 0 };
      VF.ax = 0; VF.ay = 0;
    } else {
      const vVoll = kmh * REAL_SCALE / 3.6;                                  // m/s eines GT3
      // Laengs: die Laengs-G der App (-1 = Vollbremsung) auf GT3-Werte (1,5 g), nicht die Ableitung
      // des Modellauto-Tempos - das beschleunigt umgerechnet weit ueber jedes echte Auto.
      const ax = (st.gLong || 0) * 15;
      if (!VF.dyn) VF.dyn = { vy: 0, r: 0 };
      let mu = (physEngine.config.gripScale || 1) * (VF.abseits ? vfAbseitsGriff() : 1);
      if (reifenModus) {
        // Reifentemperatur (v1.2.62, Korrektur v1.3.5): kalt = weniger Griff, warm = optimal,
        // ueberhitzt = weniger. Bis 1.3.4 heizte sie mit bis zu 0,25/s und kuehlte nur mit
        // 0,01/s - nach wenigen Sekunden stand sie dauerhaft am Anschlag (ueberhitzt).
        if (VF.tyreTemp === undefined) VF.tyreTemp = 0;
        VF.tyreTemp = vfReifenTemp(VF.tyreTemp, vVollL, VF.ay || 0, sdt);
        mu *= vfReifenGriff(VF.tyreTemp, hand);
      }
      // H5 (v1.5.101): dreckige Luft (st.dirtyAir, gesetzt in vfVerkehr) kostet Griff an der Vorderachse, wie beim
      // echten Fahren (dirtyAirMax mal dirtyAirEffect aus den Optionen). Der Windschatten bleibt, wie er ist.
      const luftV = 1 - (physEngine.config.dirtyAirMax || 0) * Math.max(0, Math.min(2, physEngine.config.dirtyAirEffect || 0))
        * Math.max(0, Math.min(1, st.dirtyAir || 0));
      if (hand === 'librecorsa') VF.dyn.kerbSeite = VF.lcKerbSeite || 0;
      vfDynamik(VF.dyn, vVoll, ax, Math.max(0, st.longUse || 0), lenk, sdt, mu, VF.P, luftV);
      // v1.8.13 LibreCorsa: Rutschen kostet Tempo (Reifenreibung entlang der Fahrtrichtung ueber 1,5 m/s^2).
      if (hand === 'librecorsa' && VF.dyn.scrub > 1.5) st.speedKmh = Math.max(0, st.speedKmh - (VF.dyn.scrub - 1.5) * 0.6 * sdt * 3.6 / REAL_SCALE);
      VF.ax = ax; VF.ay = vVoll * VF.dyn.r;
      // Nickbewegung: beim Bremsen senkt sich die Nase, beim Beschleunigen hebt sie sich (dezent).
      VF.pitch = Math.max(-0.03, Math.min(0.03, -(VF.ax || 0) * 0.0018));
      // Weg in der Bahnwelt: Tempo des Modellautos, Richtung = Kurs + Schwimmwinkel.
      VF.h += VF.dyn.r * sdt * 180 / Math.PI;
      const beta = Math.atan2(VF.dyn.vy, Math.max(0.1, vVoll));
      const vE = kmh / 3.6 * 100 * TRACK_UNITS_PER_CM;
      const rich = VF.h * Math.PI / 180 + beta;
      VF.x += Math.sin(rich) * vE * sdt;
      VF.y -= Math.cos(rich) * vE * sdt;
      vfRauchSchritt(sdt, vVoll, false);
    }
    // Raeder drehen mit dem Weg, Federung folgt Laengs- und Querbeschleunigung (neben der Bahn ruettelt es).
    // v1.6.54: im Drift mit dem Hinterrad (dreht es durch, drehen die Raeder sichtbar schneller).
    const wegE = (VF.dp ? VF.dp.w / REAL_SCALE * 3.6 : kmh) / 3.6 * 100 * TRACK_UNITS_PER_CM * sdt;
    VF.raddreh = ((VF.raddreh || 0) + wegE / (0.335 * VF_EINHEITEN_JE_M)) % (Math.PI * 2);
    if (VF.modell) {
      if (!VF.feder) VF.feder = { z: 0, vz: 0, th: 0, vth: 0, ph: 0, vph: 0 };
      // Zufallsstoesse neben der Bahn: je Teilschritt einer; mit sqrt(Bild/Teilschritt) so stark wie vorher einer je Bild.
      const stoss = VF.abseits && Math.abs(kmh) > 0.05 ? (Math.random() - 0.5) * VF.modell.d.masse * 9 * Math.sqrt(Math.max(1, (VF.dtBild || sdt) / sdt)) : 0;
      vfFederung(VF.feder, VF.ax || 0, VF.ay || 0, sdt, VF.modell.d, stoss);
    }
  }
  // ---- RC STUNT COPTER: EINGABE UND FLUG (v1.6.27, Issue #15) ----------------------------------
  // Zwei Sticks, Mode 2 (Standard-Hubschrauber): linker Stick hoch/tief = Gas/Steigen (collective),
  // links/rechts = Drehen (yaw); rechter Stick hoch/tief = Neigen (pitch), links/rechts = Rollen (roll).
  // Die rechte Achse der Kamera wird im Helikopter-Modus nicht mehr als Kamera gelesen (vfDrehEingabe).
  // Flugmodell wie im Vorbild (v1.6.27, Issue #15): Der Hubschrauber schwebt auf seinem Schubvektor.
  // Nicken/Rollen kippt den Schub aus der Senkrechten - so verliert er beim Vorwaertsfliegen an Hoehe
  // (der Schub hebt ihn nicht mehr voll), und der Luftwiderstand begrenzt das Tempo statt eines Deckels.
  // Ein Regler (Gyro, Vorgabe) haelt die Lage am Stick und richtet ihn ohne Eingang von selbst auf.
  // v1.6.37 GEMELDET: "the tilting of the rc helicopter has a too low effect. It should feel like in the gemini created
  // html script". Die Werte stammen aus dem Vorbild, dort ist der Hubschrauber aber 1,75 Einheiten lang, hier 6,4 (Skala
  // 3,64 in hub.json). Beschleunigungen und Tempi muessen mit der Groesse wachsen, sonst kippt er im Verhaeltnis 3,6-mal
  // zu schwach und schwebt traege. Drehraten, Daempfung und das Schub/Gewicht-Verhaeltnis bleiben (dimensionslos).
  const VF_HUB_SKALA = 3.64;
  const VF_HUB_GRAV = 15.8 * VF_HUB_SKALA;     // Einheiten/s^2 Schwerkraft (Vorbild 15,8 je Vorbild-Einheit)
  const VF_HUB_THRUST = 28.5 * VF_HUB_SKALA;   // Einheiten/s^2 max. Schub (Verhaeltnis 1,8 wie im Vorbild)
  const VF_HUB_DRAG = 0.58;     // 1/s Luftwiderstand (Endtempo = Schubanteil / Drag)
  const VF_HUB_BANK = 0.80;     // rad max. Schraeglage (~46 Grad), wie im Vorbild
  const VF_HUB_ANG_GAIN = 7.8;  // 1/s Gyro: die Lage folgt dem Stick (proportional, wie im Vorbild)
  const VF_HUB_ANG_RATE = 3.6;  // rad/s max. Drehgeschwindigkeit ohne Gyro (Stick = Drehrate, wie im Vorbild)
  const VF_HUB_YAW = 166;       // Grad/s max. Drehgeschwindigkeit (~2,9 rad/s, wie im Vorbild)
  const VF_HUB_MAXH = 260;      // Einheiten Decke (Flughoehe, gut 2,5 m)
  const VF_HUB_CRASH_VZ = 7 * VF_HUB_SKALA;    // Einheiten/s Abwaerts-Tempo beim Aufprall, das kracht
  const VF_HUB_CRASH_VH = 11 * VF_HUB_SKALA;   // Einheiten/s Horizontaltempo beim Aufprall, das kracht
  const VF_HUB_MAXV = 60 * VF_HUB_SKALA;       // Einheiten/s Spitzentempo (nur fuer die Ton-Normalisierung)
  const VF_HUB_ROTOR_DREH = 48; // rad/s Hauptrotor bei voller Drehzahl (Drehzahl F.rpm 0..1,15, wie im Vorbild)
  // Der collective-Wert in der Stick-Mitte, wie im Vorbild: GRAV/THRUST. (Nicht der exakte
  // Schwebe-Punkt, sondern die Mitte des Gaswegs: ohne Eingang sinkt er leicht, ein kleiner
  // Gas-Stoss haelt die Hoehe - genau wie im Vorbild.) Voller Ausschlag nach oben = 1,0.
  const VF_HUB_HOVER = VF_HUB_GRAV / VF_HUB_THRUST;
  // Tasten fuer den Helikopter (eigener Satz, damit die Pfeiltasten nicht die Kamera bedienen).
  const VF_HUB_TASTEN = { w: 'collHoch', s: 'collTief', arrowup: 'pitchVorn', arrowdown: 'pitchHinten',
                          arrowleft: 'rollLinks', arrowright: 'rollRechts', a: 'yawLinks', d: 'yawRechts' };
  function vfHubTaste(e, an) {
    if (!VF.aktiv || !VF.hubschrauber || e.ctrlKey || e.altKey || e.metaKey) return;
    const k = (e.key || '').toLowerCase();
    const t = VF_HUB_TASTEN[k];
    if (!t) return;
    if (!VF.hubTasten) VF.hubTasten = {};
    VF.hubTasten[t] = an;
    e.preventDefault();
  }
  window.addEventListener('keydown', (e) => vfHubTaste(e, true));
  window.addEventListener('keyup', (e) => vfHubTaste(e, false));
  window.addEventListener('blur', () => { VF.hubTasten = {}; });
  // Eingabe: [collective(-1..1), yaw, pitch, roll] - positive Werte = steigen / Nase rechts / vorwaerts / rechts.
  function vfHubEingabe() {
    let coll = 0, yaw = 0, pitch = 0, roll = 0;
    const sL = VF.stickL, sR = VF.stick;
    const frisch = (s) => s && performance.now() - s.t < VF_DREH_PAD_MS;
    if (frisch(sL)) { coll += -sL.y; yaw += sL.x; }        // linker Stick: hoch = steigen, rechts = rechts drehen
    if (frisch(sR)) { pitch += -sR.y; roll += sR.x; }      // rechter Stick: hoch = vorwaerts, rechts = rechts rollen
    // v1.6.37: Touch-Sticks am Handy (vfTouchBauen): links Gas/Drehen, rechts Neigen/Rollen.
    const tH = VF.touchHeli;
    if (tH) { coll += -tH.l.y; yaw += tH.l.x; pitch += -tH.r.y; roll += tH.r.x; }
    const k = VF.hubTasten || {};
    if (k.collHoch) coll += 1; if (k.collTief) coll -= 1;
    if (k.yawLinks) yaw -= 1; if (k.yawRechts) yaw += 1;
    if (k.pitchVorn) pitch += 1; if (k.pitchHinten) pitch -= 1;
    if (k.rollLinks) roll -= 1; if (k.rollRechts) roll += 1;
    return [Math.max(-1, Math.min(1, coll)), Math.max(-1, Math.min(1, yaw)),
            Math.max(-1, Math.min(1, pitch)), Math.max(-1, Math.min(1, roll))];
  }
  // Ein Bildschritt des Flugmodells. Ersetzt im Helikopter-Modus vfFahrPhysik + die Auto-Logik.
  // Wie im Vorbild: Der Schub wirkt laengs des "oben"-Vektors des Modells. Nicken/Rollen kippt den
  // Schub aus der Senkrechten, deshalb verliert der Copter beim Vorwaertsfliegen an Hoehe, und der
  // Luftwiderstand begrenzt das Tempo. Ohne Gyro richtet er sich nicht selbst auf (Lage bleibt).
  function vfHubPhysik(dt) {
    const e = vfHubEingabe();
    let coll = e[0], yaw = e[1], pitch = e[2], roll = e[3];
    // Steuer-Optionen (Optionen > VIRTUAL): Rollen/Nicken umkehrbar, Gyro richtet ohne Eingang auf.
    if (vfHubInvertRoll()) roll = -roll;
    if (vfHubInvertPitch()) pitch = -pitch;
    const gyro = vfHubGyro();
    const F = VF.flug || (VF.flug = { vz: 0, vx: 0, vy: 0, rpm: 0, collective: 0, yawRate: 0, angPitch: 0, angRoll: 0 });
    const inLuft = (VF.z || 0) > 0.0001;

    // --- Collective & Drehzahl (wie im Vorbild): Mitte = leichtes Schweben, hoch = steigen, runter = sinken.
    // Am Boden ohne Eingang bleibt der Rotor aus, so startet der Copter aus dem Stand.
    let zielColl = VF_HUB_HOVER + coll * (coll >= 0 ? (1 - VF_HUB_HOVER) : VF_HUB_HOVER);
    if (!inLuft && coll <= 0.05) zielColl = 0;
    zielColl = Math.max(0, Math.min(1, zielColl));
    F.collective = (F.collective || 0) + (zielColl - (F.collective || 0)) * Math.min(1, dt * 9);
    const zielRpm = F.collective > 0.04 ? Math.max(0.48, Math.min(1.15, 0.55 + F.collective * 0.55)) : 0;
    const spool = zielRpm > (F.rpm || 0) ? 2.8 : 1.4;
    F.rpm = (F.rpm || 0) + (zielRpm - (F.rpm || 0)) * Math.min(1, dt * spool);

    // --- Lage: Gyro haelt die Schraeglage am Stick (begrenzt); ohne Gyro ist der Stick eine Drehrate.
    const zielPitch = Math.max(-VF_HUB_BANK, Math.min(VF_HUB_BANK, pitch * VF_HUB_BANK));
    const zielRoll = Math.max(-VF_HUB_BANK, Math.min(VF_HUB_BANK, roll * VF_HUB_BANK));
    if (gyro) {
      // Proportional: der Winkel folgt dem Befehl, losgelassen richtet er sich von selbst auf.
      VF.pitch = (VF.pitch || 0) + (zielPitch - (VF.pitch || 0)) * Math.min(1, dt * VF_HUB_ANG_GAIN);
      VF.roll = (VF.roll || 0) + (zielRoll - (VF.roll || 0)) * Math.min(1, dt * VF_HUB_ANG_GAIN);
    } else {
      // Ohne Gyro: der Stick ist eine Drehrate. Laesst man ihn los, richtet ein Pendel den Copter
      // langsam wieder auf (wie das Vorbild ohne GyroAssist): je schraeger er steht, desto staerker.
      // v1.6.46 GEMELDET: "nach einer 360-Grad-Neigungsdrehung sollte er sich korrekt stabilisieren und nicht komplett
      // zurueckdrehen". Die Winkel liefen ueber 2 pi hinaus, und das Pendel zog sie die ganze Umdrehung zurueck. Jetzt
      // gewickelt auf -pi..pi, und wie im Vorbild (localUp.y < -0,15: targetSign -1): kopfueber haelt er die Rueckenlage.
      const wick = (w) => Math.atan2(Math.sin(w), Math.cos(w));
      VF.pitch = wick(VF.pitch || 0); VF.roll = wick(VF.roll || 0);
      const upY = Math.cos(VF.pitch) * Math.cos(VF.roll), kopf = upY < -0.15;
      const ziel = (w) => (kopf && Math.abs(w) > Math.PI / 2 ? Math.PI : 0);
      const stickAus = Math.max(0, 1 - Math.hypot(pitch, roll) * 1.6), staerke = 2.4 * stickAus * (0.35 + 0.65 * Math.abs(upY));
      const pendPitch = -wick(VF.pitch - ziel(VF.pitch)) * staerke;
      const pendRoll = -wick(VF.roll - ziel(VF.roll)) * staerke;
      F.angPitch = (F.angPitch || 0) + (pitch * VF_HUB_ANG_RATE + pendPitch - (F.angPitch || 0)) * Math.min(1, dt * 7.5);
      F.angRoll = (F.angRoll || 0) + (roll * VF_HUB_ANG_RATE + pendRoll - (F.angRoll || 0)) * Math.min(1, dt * 7.5);
      VF.pitch = (VF.pitch || 0) + F.angPitch * dt;
      VF.roll = (VF.roll || 0) + F.angRoll * dt;
    }
    // Am Boden steht er flach auf den Kufen. v1.6.58 GEMELDET: "ich kann ihn neigen, waehrend er auf dem Boden steht" -
    // bisher nur gedaempft (der Gyro zog ihn schneller zum Stick, als der Boden ihn aufrichtete). Jetzt: am Boden keine
    // Schraeglage und keine Drehrate; geneigt wird erst in der Luft.
    if (!inLuft) {
      VF.pitch = 0; VF.roll = 0; F.angPitch = 0; F.angRoll = 0;
    }

    // --- Drehen (yaw): die Nase dreht weich zur Eingabe (Grad/s).
    const zielYaw = yaw * VF_HUB_YAW;
    F.yawRate = (F.yawRate || 0) + (zielYaw - (F.yawRate || 0)) * Math.min(1, dt * 9.5);
    VF.h += F.yawRate * dt;

    // --- Schubvektor: der "oben"-Vektor des Modells in Weltkoordinaten (Welt +y = Hoehe).
    // Lage = vfRy(H) * vfRx(pitch) * vfRz(roll) mit H = PI - h*PI/180 (siehe vfHubLage). Der Schub
    // wirkt laengs dieses Vektors, die Schwerkraft senkrecht nach unten, der Luftwiderstand gegen die Bewegung.
    const H = Math.PI - VF.h * Math.PI / 180;
    const cP = Math.cos(VF.pitch || 0), sP = Math.sin(VF.pitch || 0);
    const cR = Math.cos(VF.roll || 0), sR = Math.sin(VF.roll || 0);
    const cH = Math.cos(H), sH = Math.sin(H);
    // v1.6.39 GEMELDET: "Helikopter driftet aus irgendeinem Grund nach links". Das Vorzeichen der x-Komponente war
    // falsch (bis 1.6.38: cH*sR - sH*sP*cR): Rollen rechts schob ihn bei Kurs 0 nach links, Neigen vorn flog je nach Kurs
    // schraeg (bei 90 Grad rueckwaerts). Richtig ist Ry(H)*Rx(p)*Rz(r) angewandt auf (0,1,0), wie vfHubLage zeichnet.
    const ux = -cH * sR + sH * sP * cR;   // Welt X (VF.x)
    const uy = cP * cR;                  // Welt Y = Hoehe (VF.z)
    const uz = sH * sR + cH * sP * cR;   // Welt Z (VF.y)
    const lift = (F.rpm || 0) * (F.collective || 0) * VF_HUB_THRUST;

    // --- Kraefte & Geschwindigkeit.
    F.vx = (F.vx || 0) + (ux * lift) * dt;
    F.vz = (F.vz || 0) + (uy * lift - VF_HUB_GRAV) * dt;
    F.vy = (F.vy || 0) + (uz * lift) * dt;
    const d = Math.exp(-VF_HUB_DRAG * dt);
    F.vx *= d; F.vz *= d; F.vy *= d;

    // --- Ort.
    VF.x += F.vx * dt;
    VF.z += F.vz * dt;
    VF.y += F.vy * dt;

    // --- Boden/Decke/Crash (wie im Vorbild: eine harte Landung kracht, eine sanfte setzt ihn ab).
    if (VF.z <= 0) {
      const warLuft = VF.hubLuft;
      VF.hubLuft = false;
      const hart = warLuft && ((F.vz || 0) <= -VF_HUB_CRASH_VZ || Math.hypot(F.vx || 0, F.vy || 0) > VF_HUB_CRASH_VH || uy < 0.45);
      if (hart) { vfHubCrash(); return; }
      VF.z = 0; if ((F.vz || 0) < 0) F.vz = 0;
      F.vx = (F.vx || 0) * 0.88; F.vy = (F.vy || 0) * 0.88;
    } else VF.hubLuft = true;
    if (VF.z > VF_HUB_MAXH) { VF.z = VF_HUB_MAXH; if ((F.vz || 0) > 0) F.vz = 0; }

    // --- Rotor-Optik & Werte fuer den Ton.
    VF.rotor = ((VF.rotor || 0) + (F.rpm || 0) * VF_HUB_ROTOR_DREH * dt) % (Math.PI * 2);
    VF.heckRotor = ((VF.heckRotor || 0) + (F.rpm || 0) * VF_HUB_ROTOR_DREH * 4.6 * dt) % (Math.PI * 2);   // Heckrotor ~4,6-mal schneller
    VF.hubLast = Math.abs(coll) + Math.hypot(pitch, roll) * 0.45;
    VF.hubSpeed = Math.hypot(F.vx || 0, F.vy || 0);
  }
  // ---- ROTOR-TON DES RC STUNT COPTERS (v1.6.27, Issue #15) -----------------------------
  // Synthetisch wie im Vorbild (Web Audio, keine Dateien): ein tiefer, pulsierender Blatt-Schlag
  // (BVI) aus rosa Rauschen durch einen Bandpass, dazu das mechanische Getriebe-Wimmern (zwei
  // Oszillatoren), der Heckrotor-Schlag und das Luftrauschen. Alles laeuft ueber die Drehzahl
  // F.rpm (0..1,15) wie im Vorbild: hohes Gas dreht den Rotor hoch, der Ton wird schneller/heller.
  // Der Klang haengt am gleichen audioCtx wie der Motorsound (80-sound.js), also an der Sound-Einstellung.
  // v1.7.6: Ton eines Brushless-RC-Motors fuer RC DRIFT: Saegezahn (Grundton) plus Rechteck (Oktave), durch einen
  // Bandpass, Tonhoehe mit der Raddrehzahl (220 bis 1900 Hz), dazu das feine Pfeifen des Reglers (PWM, 7,8 kHz, leise)
  // beim Gasgeben. Lautstaerke mit dem Motorregler (engineVolume, falls vorhanden).
  // v1.7.6, v1.7.10 GEMELDET: "der Sound ist zu hoch und nervig". Jetzt ein weicher Brushless-Ton: Dreieck (Grundton) plus
  // leiser Sinus (Oktave), Tiefpass bei 900 Hz, Tonhoehe 80 bis 560 Hz mit der Raddrehzahl, leise; kein Regler-Pfeifen mehr.
  const vfRcTon = {
    ctx: null, o1: null, o2: null, f: null, g: null,
    init() {
      if (this.ctx || typeof audioCtx === 'undefined' || !audioCtx) return;
      try {
        const c = this.ctx = audioCtx;
        this.o1 = c.createOscillator(); this.o1.type = 'triangle';
        this.o2 = c.createOscillator(); this.o2.type = 'sine';
        this.f = c.createBiquadFilter(); this.f.type = 'lowpass'; this.f.frequency.value = 900; this.f.Q.value = 0.7;
        this.g = c.createGain(); this.g.gain.value = 0.0001;
        const m2 = c.createGain(); m2.gain.value = 0.25;
        this.o1.connect(this.f); this.o2.connect(m2).connect(this.f);
        this.f.connect(this.g).connect(c.destination);
        this.o1.start(); this.o2.start();
      } catch (e) { this.ctx = null; }
    },
    update(anteil, gas) {
      if (typeof soundEnabled !== 'undefined' && !soundEnabled) { this.aus(); return; }
      this.init();
      if (!this.ctx) return;
      const t = this.ctx.currentTime, a = Math.max(0, Math.min(1.2, anteil || 0)), gg = Math.max(0, Math.min(1, gas || 0));
      const hz = 80 + 480 * a;
      const vol = (typeof engineVolume === 'number' ? Math.max(0.05, engineVolume) : 0.5);
      this.o1.frequency.setTargetAtTime(hz, t, 0.04); this.o2.frequency.setTargetAtTime(hz * 2, t, 0.04);
      this.g.gain.setTargetAtTime((a > 0.01 || gg > 0.02 ? 0.025 + 0.05 * gg + 0.03 * a : 0.0001) * vol, t, 0.06);
    },
    aus() {
      if (!this.ctx) return;
      this.g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
    },
  };
  // v1.8.13 BESTELLT: "Make the plane sound more rattling / deeper". Das Flugzeug klingt jetzt wie ein kleiner RC-Gluehzuender-
  // /Benzinmotor statt eines Brushless-Motors: tiefere Grundtonhoehe (48 bis 220 Hz statt 80 bis 560), ein pulsierendes
  // "Knattern" (Amplitudenmodulation mit der Zuendfrequenz 10 bis 45 Hz, waechst mit Drehzahl und Gas), dazu Rauhigkeit
  // (leichtes Zittern der Tonhoehe und gefiltertes Rauschen im Takt). Folgt weiter Gas und Tempo (vfFlugTonSchritt).
  // Der Brushless-Ton (vfRcTon) bleibt fuer RC DRIFT, der Heli-Ton (vfHubTon) fuer den Heli.
  function vfFlugTonParam(anteil, gas) {
    const a = Math.max(0, Math.min(1.2, anteil || 0)), g = Math.max(0, Math.min(1, gas || 0));
    return { hz: 48 + 140 * a, feuer: 10 + 30 * a + 5 * g, tiefe: 0.45 + 0.25 * g, zittern: 1.5 + 9 * a, rauschen: 0.05 + 0.18 * g + 0.05 * a,
      vol: a > 0.01 || g > 0.02 ? 0.03 + 0.07 * g + 0.03 * a : 0.0001 };
  }
  const vfFlugTon = {
    ctx: null, o1: null, o2: null, lfo: null, jit: null, lfoTiefe: null, jitTiefe: null, rGain: null, g: null,
    init() {
      if (this.ctx || typeof audioCtx === 'undefined' || !audioCtx) return;
      try {
        const c = this.ctx = audioCtx;
        this.o1 = c.createOscillator(); this.o1.type = 'sawtooth';
        this.o2 = c.createOscillator(); this.o2.type = 'square';
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 650; lp.Q.value = 1.2;
        const m2 = c.createGain(); m2.gain.value = 0.18;
        const puls = c.createGain(); puls.gain.value = 0.6;   // 0,6 +- tiefe: der Ton wird im Zuendtakt getastet
        this.lfo = c.createOscillator(); this.lfo.type = 'square'; this.lfo.frequency.value = 12;
        this.lfoTiefe = c.createGain(); this.lfoTiefe.gain.value = 0.4;
        this.lfo.connect(this.lfoTiefe).connect(puls.gain);
        this.jit = c.createOscillator(); this.jit.type = 'triangle'; this.jit.frequency.value = 7.3;
        this.jitTiefe = c.createGain(); this.jitTiefe.gain.value = 2;
        this.jit.connect(this.jitTiefe); this.jitTiefe.connect(this.o1.frequency);
        // Rauschen im Takt (Auspuff-Zischen)
        const n = Math.floor(c.sampleRate * 1.0), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        const ns = c.createBufferSource(); ns.buffer = buf; ns.loop = true;
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.9;
        this.rGain = c.createGain(); this.rGain.gain.value = 0.05;
        ns.connect(bp).connect(this.rGain).connect(puls);
        this.o1.connect(lp); this.o2.connect(m2).connect(lp); lp.connect(puls);
        this.g = c.createGain(); this.g.gain.value = 0.0001;
        puls.connect(this.g).connect(c.destination);
        this.o1.start(); this.o2.start(); this.lfo.start(); this.jit.start(); ns.start();
      } catch (e) { this.ctx = null; }
    },
    update(anteil, gas) {
      if (typeof soundEnabled !== 'undefined' && !soundEnabled) { this.aus(); return; }
      this.init();
      if (!this.ctx) return;
      const t = this.ctx.currentTime, P = vfFlugTonParam(anteil, gas);
      const vol = (typeof engineVolume === 'number' ? Math.max(0.05, engineVolume) : 0.5);
      this.o1.frequency.setTargetAtTime(P.hz, t, 0.05); this.o2.frequency.setTargetAtTime(P.hz * 2, t, 0.05);
      this.lfo.frequency.setTargetAtTime(P.feuer, t, 0.05); this.lfoTiefe.gain.setTargetAtTime(P.tiefe, t, 0.08);
      this.jitTiefe.gain.setTargetAtTime(P.zittern, t, 0.08); this.rGain.gain.setTargetAtTime(P.rauschen, t, 0.08);
      this.g.gain.setTargetAtTime(P.vol * vol, t, 0.06);
    },
    aus() {
      if (!this.ctx) return;
      this.g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
    },
  };
  const vfHubTon = {
    ctx: null, master: null, bvi: null, bviFilter: null, bviGain: null,
    tail: null, tailFilter: null, tailGain: null,
    gear1: null, gear2: null, gearFilter: null, gearGain: null,
    air: null, airFilter: null, airGain: null,
    phase: 0, tailPhase: 0, letzt: 0,
    // Einen rosa (oder weissen) Rausch-Puffer bauen, wie im Vorbild.
    rausch(sek, rosa) {
      const n = Math.floor(this.ctx.sampleRate * sek);
      const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        if (rosa) {
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856;
          b4 = 0.55000 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.0168980;
          d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.06;
          b6 = w * 0.115926;
        } else d[i] = w * 0.5;
      }
      return buf;
    },
    init() {
      if (this.ctx || !audioCtx) return;
      try {
        this.ctx = audioCtx;
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.8;
        this.master.connect(this.ctx.destination);
        const pink = this.rausch(3.0, true);
        // 1. Hauptrotor (BVI): rosa Rauschen durch einen Bandpass, pulsierend (Blatt-Schlag).
        const bviNoise = this.ctx.createBufferSource();
        bviNoise.buffer = pink; bviNoise.loop = true;
        this.bviFilter = this.ctx.createBiquadFilter();
        this.bviFilter.type = 'bandpass'; this.bviFilter.frequency.value = 115; this.bviFilter.Q.value = 1.65;
        this.bviGain = this.ctx.createGain(); this.bviGain.gain.value = 0.0001;
        bviNoise.connect(this.bviFilter).connect(this.bviGain).connect(this.master);
        bviNoise.start();
        // 2. Heckrotor-Schlag (~4,5x schneller als der Hauptrotor).
        const tailNoise = this.ctx.createBufferSource();
        tailNoise.buffer = pink; tailNoise.loop = true;
        this.tailFilter = this.ctx.createBiquadFilter();
        this.tailFilter.type = 'bandpass'; this.tailFilter.frequency.value = 900; this.tailFilter.Q.value = 2.2;
        this.tailGain = this.ctx.createGain(); this.tailGain.gain.value = 0.0001;
        tailNoise.connect(this.tailFilter).connect(this.tailGain).connect(this.master);
        tailNoise.start();
        // 3. Getriebe (Hauptzahnrad + Ritzel): zwei Oszillatoren durch einen Bandpass.
        this.gear1 = this.ctx.createOscillator(); this.gear1.type = 'sawtooth'; this.gear1.frequency.value = 380;
        this.gear2 = this.ctx.createOscillator(); this.gear2.type = 'triangle'; this.gear2.frequency.value = 763;
        this.gearFilter = this.ctx.createBiquadFilter();
        this.gearFilter.type = 'bandpass'; this.gearFilter.frequency.value = 620; this.gearFilter.Q.value = 3.2;
        this.gearGain = this.ctx.createGain(); this.gearGain.gain.value = 0.0001;
        this.gear1.connect(this.gearFilter); this.gear2.connect(this.gearFilter);
        this.gearFilter.connect(this.gearGain).connect(this.master);
        this.gear1.start(); this.gear2.start();
        // 4. Luftrauschen (Abwind + Fahrtwind).
        const airNoise = this.ctx.createBufferSource();
        airNoise.buffer = pink; airNoise.loop = true;
        this.airFilter = this.ctx.createBiquadFilter();
        this.airFilter.type = 'bandpass'; this.airFilter.frequency.value = 820; this.airFilter.Q.value = 0.85;
        this.airGain = this.ctx.createGain(); this.airGain.gain.value = 0.0001;
        airNoise.connect(this.airFilter).connect(this.airGain).connect(this.master);
        airNoise.start();
        this.letzt = this.ctx.currentTime;
      } catch (e) { this.ctx = null; }
    },
    update(rpm, load, airspeed, dist, aus) {
      if (!this.ctx || !audioCtx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const dt = Math.min(0.05, Math.max(0.001, now - this.letzt));
      this.letzt = now;
      const r = Math.max(0.04, Math.min(1.3, rpm));
      const last = Math.max(0, Math.min(1.5, load));
      const speed = Math.min(1.0, airspeed);
      const atten = 1 / (1 + (dist || 0) * 0.032);
      if (aus || rpm <= 0.025) {
        const g = 0.0001;
        this.bviGain.gain.setTargetAtTime(g, now, 0.07);
        this.tailGain.gain.setTargetAtTime(g, now, 0.07);
        this.gearGain.gain.setTargetAtTime(g, now, 0.07);
        this.airGain.gain.setTargetAtTime(g, now, 0.07);
        return;
      }
      // Hauptrotor: Blatt-Passfrequenz (22 Hz Leerlauf -> 46 Hz voll) und Pulsform (scharfer Angriff, Abfall).
      const bp = 18 + r * 28 + last * 3.5;
      this.phase = (this.phase + bp * dt) % 1.0;
      const pulse = Math.pow(1 - this.phase, 2.6);
      const slap = 0.32 + 0.68 * pulse;
      this.bviFilter.frequency.setTargetAtTime(95 + r * 75 + last * 65 + pulse * 45, now, 0.015);
      this.bviGain.gain.setTargetAtTime(Math.min(0.68, (0.14 + r * 0.34 + last * 0.22) * slap * atten), now, 0.012);
      // Heckrotor.
      const tp = bp * 4.5;
      this.tailPhase = (this.tailPhase + tp * dt) % 1.0;
      const tPulse = 0.45 + 0.55 * Math.pow(1 - this.tailPhase, 2.0);
      this.tailFilter.frequency.setTargetAtTime(460 + r * 260, now, 0.02);
      this.tailGain.gain.setTargetAtTime(Math.min(0.24, (0.04 + r * 0.11 + last * 0.05) * tPulse * atten), now, 0.015);
      // Getriebe.
      const pin = 260 + r * 540 + last * 95;
      this.gear1.frequency.setTargetAtTime(pin, now, 0.03);
      this.gear2.frequency.setTargetAtTime(pin * 2.01, now, 0.03);
      this.gearFilter.frequency.setTargetAtTime(pin * 1.4, now, 0.03);
      this.gearGain.gain.setTargetAtTime(Math.min(0.11, (0.018 + r * 0.042 + last * 0.025) * atten), now, 0.03);
      // Luftrauschen.
      this.airFilter.frequency.setTargetAtTime(520 + speed * 780 + last * 260, now, 0.04);
      this.airGain.gain.setTargetAtTime(Math.min(0.36, (0.03 + r * 0.12 + speed * 0.24 + last * 0.08) * atten), now, 0.04);
    },
    // Ein kurzer Ton (fuer den Crash): Oszillator mit Frequenz- und Lautstaerke-Abfall.
    ton(freq, endFreq, dur, typ, gain) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      try {
        const now = this.ctx.currentTime, osc = this.ctx.createOscillator(), g = this.ctx.createGain();
        osc.type = typ;
        osc.frequency.setValueAtTime(freq, now);
        if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
        g.gain.setValueAtTime(gain, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(g).connect(this.ctx.destination);
        osc.start(); osc.stop(now + dur + 0.02);
      } catch (e) { /* egal */ }
    },
    // Crash: ein Rausch-Knall plus tiefer Stoß und metallische Klaenge (wie im Vorbild).
    crash(intensitaet) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      try {
        const now = this.ctx.currentTime;
        const amp = Math.min(1.4, Math.max(0.4, intensitaet || 1));
        const buf = this.rausch(0.5, true);
        const src = this.ctx.createBufferSource(); src.buffer = buf;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.55 * amp, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
        src.connect(g).connect(this.ctx.destination); src.start();
        this.ton(125, 30, 0.30, 'sine', 0.52 * amp);
        setTimeout(() => this.ton(420, 180, 0.12, 'triangle', 0.22 * amp), 65);
        setTimeout(() => this.ton(310, 140, 0.10, 'triangle', 0.15 * amp), 140);
      } catch (e) { /* egal */ }
    },
    // v1.8.78 BESTELLT: "Flugzeugcrashtöne sind blips. Mach solche wie beim Heli": ein einzelner Aufprall (Wrackteil, Landestoss) mit
    // denselben Bausteinen wie crash() - Rausch-Stoss (Tiefpass faellt), tiefer Sinus-Stoss, bei Metall ein Klang -, aber
    // skaliert: staerke 0..1,4 bestimmt Laenge (0,12 bis 0,5 s), Lautstaerke und Tiefe. Nie ein kurzer Piepser: auch der
    // leichteste Stoss hat Rauschen und mindestens 0,12 s Abklang. Die Teile des Wracks rufen es oft, darum zaehlt eine
    // Mindestpause (VF_AUFPRALL_PAUSE) und eine Obergrenze gleichzeitiger Stoesse.
    aufprall(staerke, art) {
      if (!this.ctx || this.ctx.state !== 'running') return false;
      const now = this.ctx.currentTime;
      if (now - (this.aufprallAt || -9) < VF_AUFPRALL_PAUSE) return false;
      this.aufprallAt = now;
      try {
        const st = Math.min(1.4, Math.max(0.15, staerke || 0.5)), dur = 0.12 + 0.38 * Math.min(1, st);
        if (!this.crashBuf) this.crashBuf = this.rausch(0.6, true);
        const src = this.ctx.createBufferSource(); src.buffer = this.crashBuf;
        const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass';
        lp.frequency.setValueAtTime(art === 'metall' ? 2400 : 1300, now);
        lp.frequency.exponentialRampToValueAtTime(220, now + dur);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.6 * st, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        src.connect(lp).connect(g).connect(this.ctx.destination); src.start(now, Math.random() * 0.1);
        src.stop(now + dur + 0.02);
        this.ton(95 + 40 / (0.5 + st), 30, 0.14 + 0.2 * Math.min(1, st), 'sine', 0.46 * st);
        if (art === 'metall') this.ton(380 + Math.random() * 120, 170, 0.09 + 0.05 * st, 'triangle', 0.13 * st);
        return true;
      } catch (e) { return false; }
    },
    ausblenden() {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      this.bviGain.gain.setTargetAtTime(0.0001, now, 0.07);
      this.tailGain.gain.setTargetAtTime(0.0001, now, 0.07);
      this.gearGain.gain.setTargetAtTime(0.0001, now, 0.07);
      this.airGain.gain.setTargetAtTime(0.0001, now, 0.07);
    }
  };
  const VF_AUFPRALL_PAUSE = 0.08;   // v1.8.78: Mindestpause zwischen zwei Wrack-Stoessen (s)
  // v1.8.78: Der Ton eines Flugzeug-Stosses ueber den Heli-Klang (vfHubTon): staerke 0..1,4, art 'metall' oder 'dumpf'.
  // Ohne Ton oder ohne Audio nichts. Liefert true, wenn ein Stoss gespielt wurde.
  function vfFlugAufprallTon(staerke, art) {
    try { if (!soundEnabled || !audioCtx) return false; vfHubTon.init(); return !!vfHubTon.aufprall(staerke, art); } catch (e) { return false; }
  }
  // Crash: Ton, und der Copter wird auf die Bahn zurueckgesetzt (wie das Auto).
  // v1.7.95 BESTELLT: "add a crash animation for the heli, maybe something cool like physics-based breaking as you would expect
  // from a real RC heli". Bei einem harten Aufprall zerlegt sich das Modell (vfHubWrackBauen) in starre Teile: die Rotorblaetter
  // reissen ab und fliegen mit der Geschwindigkeit ihrer Drehung davon, der Heckausleger (mit Heckrotor) bricht ab, die Haube
  // springt weg, das Landegestell knickt weg, dazu kleine Splitter. Jedes Teil ist ein Koerper mit Masse und Traegheit aus
  // seinem Quader (vfHubWrackSchritt): Schwerkraft, Luftwiderstand, und am Boden Stoesse an den Ecken (Stossimpuls mit
  // Rueckprall 0,35 und Reibung 0,55), so dass Teile kippen, rollen und liegen bleiben. Der Rumpf qualmt, auf Rasen staubt es.
  // Die Kamera folgt dem Rumpf; nach VF_HUB_WRACK_S Sekunden steht der Heli wieder auf der Bahn.
  const VF_HUB_WRACK_S = 4.2;
  function vfHubCrash() {
    if (soundEnabled) vfHubTon.crash(1);
    VF.hubLuft = false;
    let W = null;
    try { W = VF.aktiv && VF.gl && VF.auto && VF.auto.daten ? vfHubWrackBauen(VF.gl) : null; } catch (e) { W = null; log('Heli-Wrack: ' + e.message, 'warn'); }
    if (W) { VF.hubWrack = W; showHudToast('Crash!'); return; }
    vfZuruecksetzen();
    showHudToast('Crash!');   // ueberschreibt den Standard-Text von vfZuruecksetzen
  }
  // Kleine Vektorhelfer (3er-Felder) und 3x3-Matrizen zeilenweise [[..],[..],[..]].
  const vfV = { add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    kreuz: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    mv: (M, v) => [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]],
    mtv: (M, v) => [M[0][0] * v[0] + M[1][0] * v[1] + M[2][0] * v[2], M[0][1] * v[0] + M[1][1] * v[1] + M[2][1] * v[2], M[0][2] * v[0] + M[1][2] * v[1] + M[2][2] * v[2]] };
  // Das zerlegte Modell: Teile mit eigenem Puffer (Ecken relativ zum Schwerpunkt), Ort p, Lage R, Tempo v, Drehung w (Welt).
  function vfHubWrackBauen(gl) {
    const W0 = vfHubLage(VF.x, VF.y, VF.h, Math.max(0, VF.z || 0), VF.roll || 0, VF.pitch || 0);
    const R0 = [[W0[0], W0[4], W0[8]], [W0[1], W0[5], W0[9]], [W0[2], W0[6], W0[10]]];
    const welt = (m) => [W0[0] * m[0] + W0[4] * m[1] + W0[8] * m[2] + W0[12], W0[1] * m[0] + W0[5] * m[1] + W0[9] * m[2] + W0[13], W0[2] * m[0] + W0[6] * m[1] + W0[10] * m[2] + W0[14]];
    const F = VF.flug || {};
    const vHeli = [(F.vx || 0) * 0.55, Math.max(0, -(F.vz || 0)) * 0.12 + 3, (F.vy || 0) * 0.55];   // der Aufprall frisst das meiste
    const oben = vfV.mv(R0, [0, 1, 0]), spin = Math.min(60, (F.rpm || 0) * VF_HUB_ROTOR_DREH);
    const zufall = (a, b) => a + Math.random() * (b - a);
    const gruppen = { rumpf: [], heck: [], haube: [], kufen: [] }, blaetter = {};
    const dreiecke = (daten, ziel) => { for (let i = 0; i + 18 <= daten.length; i += 18) ziel(Array.prototype.slice.call(daten, i, i + 18)); };
    dreiecke(VF.auto.daten, (d) => {
      const cy = (d[1] + d[7] + d[13]) / 3, cz = (d[2] + d[8] + d[14]) / 3;
      (cz < -1.05 ? gruppen.heck : cy < 0.22 ? gruppen.kufen : (cz > 0.35 && cy > 0.62) ? gruppen.haube : gruppen.rumpf).push(d);
    });
    if (VF.hubHeck && VF.hubHeck.daten) dreiecke(VF.hubHeck.daten, (d) => gruppen.heck.push(d));
    // Hauptrotor: in der Stellung zum Zeitpunkt des Aufpralls (vfRy(VF.rotor)); Nabe (r < 0,3) bleibt am Rumpf.
    const cr = Math.cos(VF.rotor || 0), sr = Math.sin(VF.rotor || 0);
    if (VF.hubRotor && VF.hubRotor.daten) dreiecke(VF.hubRotor.daten, (d) => {
      for (let k = 0; k < 3; k++) { const x = d[k * 6], z = d[k * 6 + 2]; d[k * 6] = cr * x + sr * z; d[k * 6 + 2] = -sr * x + cr * z; }
      const cx = (d[0] + d[6] + d[12]) / 3, cz = (d[2] + d[8] + d[14]) / 3;
      if (Math.hypot(cx, cz) < 0.3) { gruppen.rumpf.push(d); return; }
      const g = ((Math.round(Math.atan2(cx, cz) / (Math.PI / 2)) % 4) + 4) % 4;
      (blaetter[g] || (blaetter[g] = [])).push(d);
    });
    const teile = [];
    const teil = (tris, art) => {
      if (!tris.length) return;
      let c = [0, 0, 0], n = 0;
      tris.forEach((d) => { for (let k = 0; k < 3; k++) { c[0] += d[k * 6]; c[1] += d[k * 6 + 1]; c[2] += d[k * 6 + 2]; n++; } });
      c = vfV.mul(c, 1 / n);
      const lokal = [], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      tris.forEach((d) => { for (let k = 0; k < 3; k++) {
        const q = [d[k * 6] - c[0], d[k * 6 + 1] - c[1], d[k * 6 + 2] - c[2]];
        for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], q[j]); hi[j] = Math.max(hi[j], q[j]); }
        lokal.push(q[0], q[1], q[2], d[k * 6 + 3], d[k * 6 + 4], d[k * 6 + 5]);
      } });
      const halb = [0, 1, 2].map((j) => Math.max(0.04, (hi[j] - lo[j]) / 2));
      const p = welt(c), r = vfV.sub(p, welt([0, 0, 0]));
      let v = vHeli.slice(), w = [zufall(-6, 6), zufall(-6, 6), zufall(-6, 6)];
      if (art === 'blatt') {   // fliegt mit der Bahngeschwindigkeit des Blatts davon und dreht weiter
        const om = vfV.mul(oben, spin);
        v = vfV.add(vfV.add(v, vfV.kreuz(om, r)), vfV.mul(oben, zufall(4, 10)));
        const vl = Math.hypot(v[0], v[1], v[2]); if (vl > 48) v = vfV.mul(v, 48 / vl);
        w = vfV.add(om, [zufall(-3, 3), zufall(-3, 3), zufall(-3, 3)]);
      } else if (art !== 'rumpf') {
        const raus = Math.hypot(r[0], r[2]) > 1e-3 ? vfV.mul([r[0], 0, r[2]], 1 / Math.hypot(r[0], r[2])) : [zufall(-1, 1), 0, zufall(-1, 1)];
        v = vfV.add(v, vfV.add(vfV.mul(raus, zufall(4, 12)), [0, zufall(5, 13), 0]));
      } else v = vfV.add(v, [0, zufall(3, 7), 0]);
      // Masse aus dem Quader (Dichte 1), Traegheit des Quaders um seine Achsen (lokal, Diagonale).
      const m = Math.max(0.01, 8 * halb[0] * halb[1] * halb[2]);
      // Fuer die Traegheit mindestens 0,15 je Halbachse: sehr kleine Splitter wuerden sonst von jedem Bodenstoss wild gedreht.
      const hi2 = halb.map((x) => Math.max(0.15, x) ** 2);
      const I = [m / 3 * (hi2[1] + hi2[2]), m / 3 * (hi2[0] + hi2[2]), m / 3 * (hi2[0] + hi2[1])];
      const ecken = [];
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) ecken.push([sx * halb[0] + (lo[0] + hi[0]) / 2, sy * halb[1] + (lo[1] + hi[1]) / 2, sz * halb[2] + (lo[2] + hi[2]) / 2]);
      teile.push({ art, pu: vfPuffer(gl, lokal), p, R: R0.map((z) => z.slice()), v, w, m, invI: I.map((x) => 1 / Math.max(1e-5, x)), ecken, tonAt: 0 });
    };
    teil(gruppen.rumpf, 'rumpf'); teil(gruppen.heck, 'heck'); teil(gruppen.haube, 'haube'); teil(gruppen.kufen, 'kufen');
    Object.keys(blaetter).forEach((g) => teil(blaetter[g], 'blatt'));
    // Splitter: kleine Kaesten in Lackfarbe und Kohlefaser.
    const lack = VF.hubFarbe || [0.8, 0.2, 0.15];
    for (let i = 0; i < 12; i++) {
      const s = [zufall(0.05, 0.16), zufall(0.03, 0.08), zufall(0.05, 0.2)], f = i % 3 ? lack : [0.12, 0.12, 0.13], a = [];
      const v8 = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].map((q) => [q[0] * s[0], q[1] * s[1], q[2] * s[2]]);
      [[4, 5, 6, 7, 1.0], [1, 0, 3, 2, 0.55], [0, 4, 7, 3, 0.75], [5, 1, 2, 6, 0.75], [3, 7, 6, 2, 1.15], [0, 1, 5, 4, 0.4]].forEach(([p, q, r, u, k]) =>
        [p, q, r, p, r, u].forEach((j) => a.push(v8[j][0], v8[j][1], v8[j][2], f[0] * k, f[1] * k, f[2] * k)));
      const tri = []; for (let j = 0; j < a.length; j += 18) tri.push(a.slice(j, j + 18).map((x, k) => (k % 6 < 3 ? x + [0, 0.8, 0][k % 6] : x)));
      teil(tri, 'splitter');
      const T = teile[teile.length - 1];
      T.v = vfV.add(vHeli, [zufall(-14, 14), zufall(8, 20), zufall(-14, 14)]); T.w = [zufall(-20, 20), zufall(-20, 20), zufall(-20, 20)];
    }
    // Staub bzw. Qualm am Aufschlag.
    vfHubWrackWolke(VF.x, VF.y, 16, true);
    VF.flug = Object.assign(VF.flug || {}, { collective: 0, vx: 0, vy: 0, vz: 0 });
    return { teile, t: 0, rumpf: teile[0] };
  }
  // Wolken fuer das Wrack (VF.rauch, wie Drift-Rauch/Staub): am Boden Staub (Rasen) bzw. grauer Qualm.
  function vfHubWrackWolke(x, z, n, boden, y) {
    const R = VF.rauch || (VF.rauch = []);
    // Staub nur auf dem Rasen neben der Bahn; auf Fahrbahn und Randstein grauer Abrieb.
    let rasen = !!(VF.flaeche && VF.flaeche.art && VF.flaeche.art.art === 'rasen');
    if (rasen && VF.pts && VF.nrm) { try { const o = vfOrt(VF.pts, VF.nrm, x, z, VF.idx); if (Math.abs(o.quer) < vfHalbW() + TRACK_KERB_W) rasen = false; } catch (e) { /* egal */ } }
    const farbe = boden && rasen ? VF_STAUB_FARBE : boden ? [0.55, 0.54, 0.52] : [0.26, 0.26, 0.28];
    for (let i = 0; i < n; i++) {
      if (R.length >= VF_RAUCH_MAX * 2) R.shift();
      const a = Math.random() * Math.PI * 2, sp = boden ? 3 + Math.random() * 6 : 0.6;
      R.push({ x: x + Math.cos(a) * 0.6, y: y !== undefined ? y : 0.3, z: z + Math.sin(a) * 0.6, t: 0, leben: boden ? 1.2 + Math.random() * 0.8 : 1.6 + Math.random() * 0.8,
        steig: boden ? 1 + Math.random() * 1.5 : 2.2 + Math.random(), vx: Math.cos(a) * sp, vz: Math.sin(a) * sp,
        s0: boden ? 0.4 : 0.3, s1: boden ? 1.6 + Math.random() * 0.9 : 1.4 + Math.random() * 0.8, a0: boden ? 0.4 : 0.36, dreh: Math.random() * 6.3,
        spin: (Math.random() - 0.5) * 2, farbe: farbe.map((c) => c * (0.9 + Math.random() * 0.2)), staub: boden });
    }
  }
  // Ein Bildschritt des Wracks (statt vfHubPhysik): Teilschritte von hoechstens 1/120 s.
  function vfHubWrackSchritt(dt) {
    const W = VF.hubWrack, g = VF_HUB_GRAV, e = 0.35, mu = 0.55;
    W.t += dt;
    const F = VF.flug || (VF.flug = {});
    VF.hubLast = 0; VF.hubSpeed = 0;
    if (!W.flug) {   // v1.8.13: beim Flugzeug-Wrack gibt es keinen Rotor
      F.rpm = (F.rpm || 0) * Math.exp(-2.2 * dt); F.collective = 0;
      VF.rotor = ((VF.rotor || 0) + (F.rpm || 0) * VF_HUB_ROTOR_DREH * dt) % (Math.PI * 2);
    }
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let s = 0; s < n; s++) for (const T of W.teile) {
      if (T.ruht) continue;
      T.v[1] -= g * h;
      const luft = Math.exp(-(T.art === 'blatt' ? 0.5 : 0.15) * h);
      T.v = vfV.mul(T.v, luft);
      T.p = vfV.add(T.p, vfV.mul(T.v, h));
      // Lage drehen: R += h * [w]x R, danach wieder orthonormal (Gram-Schmidt auf den Spalten).
      const wx = T.w;
      const K = [[0, -wx[2], wx[1]], [wx[2], 0, -wx[0]], [-wx[1], wx[0], 0]];
      const R = T.R, N = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) N[i][j] = R[i][j] + h * (K[i][0] * R[0][j] + K[i][1] * R[1][j] + K[i][2] * R[2][j]);
      const sp = (j) => [N[0][j], N[1][j], N[2][j]], norm = (a) => vfV.mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
      const c0 = norm(sp(0)), c1 = norm(vfV.sub(sp(1), vfV.mul(c0, vfV.dot(c0, sp(1))))), c2 = vfV.kreuz(c0, c1);
      T.R = [[c0[0], c1[0], c2[0]], [c0[1], c1[1], c2[1]], [c0[2], c1[2], c2[2]]];
      // Boden: tiefste Ecke heraus, dann Stoesse an allen Ecken, die in den Boden laufen.
      let tief = 0;
      const welt = T.ecken.map((q) => { const r = vfV.mv(T.R, q); const y = T.p[1] + r[1]; if (y < tief) tief = y; return r; });
      if (tief >= 0) continue;
      T.p[1] -= tief;
      const invIW = (a) => { const l = vfV.mtv(T.R, a); return vfV.mv(T.R, [l[0] * T.invI[0], l[1] * T.invI[1], l[2] * T.invI[2]]); };   // R I^-1 R^T a
      let kontakt = 0;
      for (const r of welt) {
        if (T.p[1] + r[1] > 0.02) continue;
        kontakt++;
        const vc = vfV.add(T.v, vfV.kreuz(T.w, r)), vn = vc[1];
        if (vn >= 0) continue;
        const nrm = [0, 1, 0], rn = vfV.kreuz(r, nrm);
        const k = 1 / T.m + vfV.dot(nrm, vfV.kreuz(invIW(rn), r));
        // Langsamer Kontakt ohne Rueckprall (sonst zittern leichte Teile am Boden); die Drehstoesse bleiben, damit ein Teil,
        // das auf einer Kante steht, umkippt.
        const j = -(1 + (vn < -2.5 ? e : 0)) * vn / k;
        T.v = vfV.add(T.v, vfV.mul(nrm, j / T.m)); T.w = vfV.add(T.w, invIW(vfV.mul(rn, j)));
        // Reibung in der Bodenebene (Coulomb, hoechstens mu * j).
        const vc2 = vfV.add(T.v, vfV.kreuz(T.w, r)), vt = [vc2[0], 0, vc2[2]], vtl = Math.hypot(vt[0], vt[2]);
        if (vtl > 1e-4) {
          const tt = vfV.mul(vt, -1 / vtl), rt = vfV.kreuz(r, tt), kt = 1 / T.m + vfV.dot(tt, vfV.kreuz(invIW(rt), r));
          const jt = Math.min(vtl / kt, mu * j);
          T.v = vfV.add(T.v, vfV.mul(tt, jt / T.m)); T.w = vfV.add(T.w, invIW(vfV.mul(rt, jt)));
        }
        // Klappern beim Aufschlag (nicht zu oft je Teil).
        if (W.flug) {
          // v1.8.78 BESTELLT: "Flugzeugcrashtöne sind blips. Mach solche wie beim Heli": Wrackteile des Flugzeugs poltern mit
          // dem Stoss-Klang des Heli-Crashs (vfHubTon.aufprall), nach Aufprallgeschwindigkeit und Teilart skaliert, statt 50-ms-Piepsern.
          if (vn < -4 && W.t - T.tonAt > 0.12 && T.art !== 'splitter') {
            T.tonAt = W.t;
            const st = Math.min(1.2, -vn / 22) * (T.art === 'rumpf' ? 1 : 0.75);
            vfFlugAufprallTon(st, T.art === 'rumpf' ? 'dumpf' : 'metall');
            if (T.art === 'rumpf' && vn < -10) vfHubWrackWolke(T.p[0], T.p[2], 5, true);
          }
        } else if (vn < -10 && W.t - T.tonAt > 0.18 && soundEnabled && typeof playTone === 'function' && T.art !== 'splitter') {
          T.tonAt = W.t;
          playTone(140 + Math.random() * 260, 0.05, 'square', Math.min(0.12, 0.02 + -vn * 0.002));
          if (T.art === 'rumpf' || T.art === 'heck') vfHubWrackWolke(T.p[0], T.p[2], 5, true);
        }
      }
      // Rollwiderstand am Boden; fast still = liegt.
      if (kontakt) {
        // Langsam am Boden: kaum noch Drehung (sonst naehren kleine Stoesse das Kreiseln leichter Splitter).
        const langsam = Math.hypot(T.v[0], T.v[1], T.v[2]) < 1.2;
        T.w = vfV.mul(T.w, Math.exp(-(langsam ? 9 : 2.5) * h)); T.v[0] *= Math.exp(-1.2 * h); T.v[2] *= Math.exp(-1.2 * h);
        // Liegt es 0,3 s lang fast still (auf einer Flaeche: mindestens 3 Ecken am Boden), schlaeft es ein.
        const auflage = welt.filter((r) => T.p[1] + r[1] < 0.1).length;   // Ecken nahe am Boden (leicht schief zaehlt mit)
        const still = Math.hypot(T.v[0], T.v[1] + g * h, T.v[2]) < 0.8 && Math.hypot(T.w[0], T.w[1], T.w[2]) < 1.5 && auflage >= 3;
        T.still = still ? (T.still || 0) + h : 0;
        if (T.still > 0.3) { T.ruht = true; T.v = [0, 0, 0]; T.w = [0, 0, 0]; }
      }
    }
    // Der Rumpf qualmt; die Kamera folgt ihm.
    const Rp = W.rumpf.p;
    W.qualm = (W.qualm || 0) + dt * 9;
    while (W.qualm >= 1) { W.qualm -= 1; if (W.t < VF_HUB_WRACK_S - 0.8) vfHubWrackWolke(Rp[0], Rp[2], 1, false, Rp[1] + 0.5); }
    VF.x = Rp[0]; VF.y = Rp[2]; VF.z = W.flug ? Math.max(0, Rp[1]) : Math.max(0, Rp[1] - 0.6); VF.roll = 0; VF.pitch = 0;
    if (typeof vfRauchSchritt === 'function') vfRauchSchritt(dt, 0, false);
    if (W.t >= VF_HUB_WRACK_S) vfHubWrackEnde();
  }
  function vfHubWrackEnde() {
    const W = VF.hubWrack;
    VF.hubWrack = null;
    if (W && VF.gl) W.teile.forEach((T) => { try { if (T.pu) VF.gl.deleteBuffer(T.pu.b); } catch (e) { /* egal */ } });
    if (VF.aktiv && VF.pts) { vfZuruecksetzen(); if (W && W.flug) VF.flug = vfFlugStart(); }   // v1.8.13: Flugzeug wieder am Start
  }
  // Weltmatrix (spaltenweise) eines Wrackteils.
  function vfHubWrackMatrix(T) {
    const R = T.R, p = T.p;
    return [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, p[0], p[1], p[2], 1];
  }
  // Je Bild: den Rotor-Ton mit der aktuellen Drehzahl, Last und Entfernung fahren (nach vfMalen,
  // dann ist VF.augeJetzt frisch fuer die Entfernungsdaempfung).
  function vfHubTonSchritt(dt) {
    if (!VF.hubschrauber) return;
    if (!soundEnabled) { vfHubTon.ausblenden(); return; }
    vfHubTon.init();
    if (!vfHubTon.ctx) return;
    const F = VF.flug;
    const rpm = F ? (F.rpm || 0) : 0;
    const last = VF.hubLast || 0;
    const speed = Math.min(1, (VF.hubSpeed || 0) / VF_HUB_MAXV);
    const auge = VF.augeJetzt;
    const dist = auge ? Math.hypot(auge[0] - VF.x, auge[1] - (VF.z || 0), auge[2] - VF.y) : 0;
    vfHubTon.update(rpm, last, speed, dist, false);
  }
  // ---- LEUCHTENDE TORE FUER DEN HELI (v1.6.27, WIP) ----
  // BESTELLT: "Dort wo Sektoren sind, bitte - wenn der Heli ausgewaehlt ist - leuchtende Tore an der Strecke senkrecht
  // hochziehen. Wenn sie durchflogen werden und dann das Start/Ziel-Tor, dann soll eine Runde gezaehlt werden. Mit Tore
  // meine ich links und rechts am Streckenrand Lichtstangen, die in die Hoehe gehen."
  // Tore an den Sektoranfaengen der gebauten Bahn (sektorAnfaenge, 60-track.js), sonst (freie Strecke, kurze Bahn ohne
  // Sektoren) bei einem und zwei Dritteln der Strecke; das letzte Tor ist Start/Ziel (VF.zielIdx). Je Tor zwei Stangen
  // jenseits des Randsteins, VF_HUB_TOR_H hoch. Durchflogen = die Strecke vom letzten zum jetzigen Flugort schneidet die
  // Linie zwischen den Stangen, unterhalb der Spitze. Die Runde (vfPaket) zaehlt beim Heli nur, wenn er eben durch das
  // Start/Ziel-Tor geflogen ist und vorher alle anderen Tore der Reihe nach (die erste Ueberfahrt startet nur die Uhr).
  // v1.6.58 BESTELLT: "mach sie hoeher und spiele ein 'bling' ab, wenn ich durch eins geflogen bin" - 100 statt 40.
  const VF_HUB_TOR_H = 100, VF_HUB_TOR_B = 0.9;
  const VF_HUB_HECK_NABE = [0.815, -3.36];   // Heckrotor-Nabe: Hoehe y und Laenge z im Modell (hub.bin)
  function vfHubBling(hoch) {
    if (typeof playTone !== 'function') return;
    playTone(hoch ? 1760 : 1320, 0.07, 'sine', 0.16);
    setTimeout(() => playTone(hoch ? 2637 : 1976, 0.12, 'sine', 0.13), 70);
  }
  // In Fahrtrichtung durch das Tor? (Flugrichtung gegen die Richtung der Mittellinie an diesem Punkt)
  function vfHubVorwaerts(g, a, b) {
    const n = VF.pts.length, p = VF.pts[g.i], q = VF.pts[(g.i + 1) % n];
    return (b[0] - a[0]) * (q.x - p.x) + (b[1] - a[1]) * (q.y - p.y) > 0;
  }
  function vfHubToreBauen() {
    const pts = VF.pts, nrm = VF.nrm, n = pts.length;
    let idx = [];
    try {
      const anf = !VF.frei && typeof sektorAnfaenge === 'function' ? sektorAnfaenge(VF.tiles, true, true) : null;
      if (anf && anf.length > 1) {
        anf.slice(1).forEach((k) => { const i = pts.findIndex((p) => p.tile === k); if (i >= 0) idx.push(i); });
      }
    } catch (e) { idx = []; }
    const z = VF.zielIdx || 0;
    if (!idx.length) idx = [Math.round(n / 3), Math.round(2 * n / 3)].map((d) => (z + d) % n);
    idx.sort((a, b) => ((a - z + n) % n) - ((b - z + n) % n));
    idx.push(z);
    const r = vfTorR();   // v1.7.132: fuer das Flugzeug breiter
    return { naechstes: 0, sfAt: 0, liste: idx.map((i, j) => ({ i, sf: j === idx.length - 1,
      l: [pts[i].x + nrm[i].x * r, pts[i].y + nrm[i].y * r], r: [pts[i].x - nrm[i].x * r, pts[i].y - nrm[i].y * r] })) };
  }
  // Schneiden sich die Strecken a-b (Flug) und c-d (Tor) in der Ebene?
  function vfStreckenSchnitt(a, b, c, d) {
    const k = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const d1 = k(c, d, a), d2 = k(c, d, b), d3 = k(a, b, c), d4 = k(a, b, d);
    return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)) && d1 !== 0 && d2 !== 0;
  }
  // Je Flugschritt: geht der Flug durch das naechste Tor (oder durch Start/Ziel)?
  function vfHubToreSchritt(vorX, vorY) {
    const T = VF.hubTore;
    if (!T) return;
    const a = [vorX, vorY], b = [VF.x, VF.y], hoch = (VF.z || 0) <= vfTorH();
    const sf = T.liste[T.liste.length - 1];
    const g = T.liste[T.naechstes];
    if (g && !g.sf && hoch && vfStreckenSchnitt(a, b, g.l, g.r)) {
      T.naechstes++;
      VF.hubTorPuffer = null;   // neu zeichnen: durchflogene Tore werden gruen
      showHudToast(t('Tor') + ' ' + T.naechstes + '/' + (T.liste.length - 1));
      vfHubBling(false);
    }
    // v1.6.58 GEMELDET: "die Rundenzaehlung funktioniert nicht so gut, wenn ich durch die Tore geflogen bin". Die Runde
    // kam bisher aus der Linie der Mittellinie (vfPaket, Punkt-Index) und zaehlte nur, wenn das Start/Ziel-Tor in den
    // 1,5 s davor durchflogen war; ueber dem Innenfeld springt der naechste Mittellinienpunkt, und eine scheinbar
    // rueckwaerts ueberflogene Linie sperrte die naechste Runde. Jetzt zaehlt die Runde genau beim Flug durch das
    // Start/Ziel-Tor (vorwaerts), wenn vorher alle Tore der Reihe nach durchflogen sind; der erste Durchflug startet die Uhr.
    if (hoch && vfStreckenSchnitt(a, b, sf.l, sf.r) && vfHubVorwaerts(sf, a, b)) {
      const jetzt = rennZeitJetzt();
      T.sfAt = jetzt;
      if (vfHubRundeErlaubt(jetzt)) {
        VF.zielAt = jetzt;
        vfHubRundeGezaehlt();
        vfRundeAnLinie(jetzt);
        vfHubBling(true);
      } else if (VF.rundeAb) showHudToast(t('Tor') + ' ' + (T.naechstes + 1) + ' ' + t('fehlt'));
    }
  }
  // Fuer vfPaket: darf diese Ueberfahrt der Linie eine Runde sein?
  function vfHubRundeErlaubt(jetzt) {
    const T = VF.hubTore;
    if (!T) return true;
    const durchSf = T.sfAt && jetzt - T.sfAt < 1500;
    return !!durchSf && (!VF.rundeAb || T.naechstes >= T.liste.length - 1);
  }
  function vfHubRundeGezaehlt() { if (VF.hubTore) { VF.hubTore.naechstes = 0; VF.hubTore.sfAt = 0; VF.hubTorPuffer = null; } }
  // Die Stangen als Farbkasten (6 Zahlen je Ecke), in Weltkoordinaten (x, Hoehe, y). Offene Tore leuchten cyan,
  // durchflogene gruen, Start/Ziel gelb.
  function vfHubTorPufferBauen(gl) {
    const T = VF.hubTore, a = [];
    const kasten = (x, y, f) => {
      const b = VF_HUB_TOR_B / 2, x0 = x - b, x1 = x + b, z0 = y - b, z1 = y + b, y0 = 0, y1 = vfTorH();
      const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      [[4, 5, 6, 7], [1, 0, 3, 2], [0, 4, 7, 3], [5, 1, 2, 6], [3, 7, 6, 2]].forEach(([p, q, r, u]) =>
        [p, q, r, p, r, u].forEach((i) => a.push(v[i][0], v[i][1], v[i][2], f[0], f[1], f[2])));
    };
    T.liste.forEach((g, j) => {
      const f = g.sf ? [1.6, 1.4, 0.3] : j < T.naechstes ? [0.3, 1.5, 0.45] : [0.35, 1.4, 1.7];
      kasten(g.l[0], g.l[1], f); kasten(g.r[0], g.r[1], f);
    });
    return vfPuffer(gl, a);
  }
  // Ein Bildschritt des Helikopters (ersetzt den ganzen Auto-Zweig von vfBild).
  function vfHubSchritt(dt) {
    const st = physEngine.state;
    if (st) st.speedKmh = 0;
    VF.dtBild = dt;
    const vorX = VF.x, vorY = VF.y;
    if (VF.flieger) { if (VF.hubWrack) vfHubWrackSchritt(dt); else vfFlugPhysik(dt); if (VF.flug && !VF.flug.crash) vfHubToreSchritt(vorX, vorY); vfFlugModellMatrizen(VF.modell); }   // v1.7.132
    else if (VF.hubWrack) vfHubWrackSchritt(dt);   // v1.7.95: nach dem Crash fliegen die Teile, keine Steuerung, keine Tore
    else { vfHubPhysik(dt); vfHubToreSchritt(vorX, vorY); }
    // Streckenort fuer die Rundenzaehlung (Start/Ziel, vfPaket) und die Hoehe ueber der Bahn.
    const o = vfOrt(VF.pts, VF.nrm, VF.x, VF.y, VF.idx);
    VF.idx = o.idx;
    if (VF.splits && VF.splits[VF.idx] === undefined) VF.splits[VF.idx] = rennZeitJetzt() - VF.rundeAb;
    VF.abseits = false;   // fliegt, "neben der Bahn" gibt es nicht
    // VF.zielVor wird hier NICHT gesetzt: vfPaket (Takt) vergleicht es mit VF.idx, um die Start/Ziel-Linie zu zaehlen.
    vfMalen();
    vfHud();
    // Rotor-Ton nach dem Malen (dann ist VF.augeJetzt frisch fuer die Entfernungsdaempfung).
    if (VF.flieger) vfFlugTonSchritt(); else vfHubTonSchritt(dt);
  }
  // ---- RC FLUGZEUG (v1.7.132, WIP) -------------------------------------------------------------------------------------
  // BESTELLT: "rc flugzeug einbauen, ich poste gleich sketchfab modell (virtuelles fliegen, so wie helikopter auswaehlbar)".
  // Das Flugzeug laeuft im Helikopter-Zweig (VF.hubschrauber ist auch fuer das Flugzeug wahr: keine Fahrphysik, keine NPCs,
  // Tore statt Linie), mit eigenem Flugmodell (vfFlugPhysik), eigener Weltmatrix fuer das Modell (img/autos/rcflug/,
  // tools/rcflug.py, gezeichnet mit dem Auto-Shader ueber M.flugW) und dem Gluehzuender-Ton (vfFlugTon, v1.8.13; vorher Brushless).
  // Flugmodell (Arcade): Lage als Drehmatrix (Achsen L = links, U = oben, F = vorn in Welt x, Hoehe, y). Kraefte:
  // Auftrieb laengs U mit kL * v_vorn^2 * CL(alpha) (CL = 0,2 + 2 pi alpha bis zum Abriss bei 0,26 rad, danach faellt er),
  // Widerstand gegen die Bewegung kL * v^2 * (0,03 + 0,06 CL^2), Schub laengs F (faellt mit dem Tempo), Schwerkraft wie
  // beim Heli, Querkraft gegen das Schieben. Drehraten folgen den Sticks (Querruder 3,2, Hoehenruder 2,6, Seitenruder
  // 1,4 rad/s), mit dem Tempo wirksamer; Windfahnen-Terme drehen die Nase in die Flugrichtung. Gyro (Garage) richtet die
  // Querlage ohne Querruder wieder auf, ein Begrenzer haelt alpha unter dem Abriss, die Phygoide wird gedaempft.
  // Wie am RC-Sender bleibt der Gashebel stehen (Stick/W-S schieben ihn), der Motor dreht die Nase bei wenig Fahrt leicht
  // nach links. Am Boden steht es auf dem Fahrwerk (Spornradler, siehe vfFlugFw), das Spornrad lenkt mit dem Seitenruder,
  // das Heck hebt sich mit der Fahrt. Crash: zu hart aufgesetzt, Flaechenspitze, Propeller, Kopfstand, Wand oder Decke ->
  // kurz liegen, dann wieder auf der Bahn. Leicht zu hart aufgesetzt springt es.
  const VF_FLUG = { g: VF_HUB_GRAV, kL: 0.023, cl0: 0.2, clA: 2 * Math.PI, abriss: 0.26, cd0: 0.03, cdi: 0.06,
    schub: 40, vProp: 160, quer: 3.2, hoehe: 2.6, seite: 1.4, tau: 0.12, alphaFahne: 8, betaFahne: 2.0, trimm: 0.05, daempf: 1.2,
    gasRate: 0.9, drehmoment: 0.25, sporn: 1.5, rollen: 0.05, spornLenk: 0.5, huepf: 10,
    maxHoehe: 0.44, maxSeite: 0.44, maxQuer: 0.35, landVz: 28, landLage: 0.55, crashS: 1.2, propDreh: 90, torR: 1.6, torH: 160, aussen: 600 };
  function vfFlugCl(a) {
    const F = VF_FLUG, amax = F.abriss;
    if (Math.abs(a) <= amax) return F.cl0 + F.clA * a;
    // nach dem Abriss: der Auftrieb faellt auf gut die Haelfte und geht bis 90 Grad gegen null
    const s = Math.sign(a), top = F.cl0 + F.clA * amax * s, ueber = Math.min(1, (Math.abs(a) - amax) / 0.15);
    return top * (1 - 0.45 * ueber) * Math.min(1, Math.cos(Math.min(Math.PI / 2, Math.abs(a))) * 1.2);
  }
  // Achsen normieren und senkrecht halten (Gram-Schmidt: F zuerst, dann U, L = U x F).
  function vfFlugOrtho(S) {
    const n = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    S.F = n(S.F);
    const d = vfV.dot(S.U, S.F);
    S.U = n(vfV.sub(S.U, vfV.mul(S.F, d)));
    S.L = vfV.kreuz(S.U, S.F);
  }
  // v1.7.132 BESTELLT: "the plane should have wheels underneath that work (Landing gear) and feel like an RC plane".
  // Fahrwerk (meta.fahrwerk aus tools/rcflug.py, Modellmeter): Spornradler, Hauptraeder vor dem Schwerpunkt, Spornrad am
  // Heck. Ohne geladenes Modell gelten dieselben Werte (VF_FLUG_FW).
  const VF_FLUG_FW = { haupt: [1.05, -1.58, 1.0], heck: [0, -0.27, -4.15], rHaupt: 0.38, rHeck: 0.15, spitze: [4.84, 0.3, 0.1], propR: 1.25,
    oben: [[0, 1.0, 1.2], [0, 2.16, -4.5]] };
  function vfFlugFw() { const M = VF.modell; return (M && M.meta && M.meta.fahrwerk) || VF_FLUG_FW; }
  // Dreipunkt-Winkel (Nase hoch): Haupt- und Spornrad beruehren den Boden zugleich.
  function vfFlugSpornWinkel(fw) { fw = fw || vfFlugFw(); return Math.atan2(fw.heck[1] - fw.haupt[1], fw.haupt[2] - fw.heck[2]); }
  // Hoehe des Modell-Ursprungs bei Nickwinkel th (Nase hoch positiv), wenn das tiefste Rad den Boden beruehrt.
  function vfFlugBodenZ(th, fw) {
    fw = fw || vfFlugFw();
    const c = Math.cos(th), s = Math.sin(th), y = (p) => p[1] * c + p[2] * s;
    return -Math.min(y(fw.haupt), y(fw.heck)) * VF_EINHEITEN_JE_M;
  }
  // Welt-Hoehe eines Modellpunkts p (Modellmeter) bei der Lage S und der Ursprungshoehe z.
  function vfFlugPunktH(S, z, p) { return z + (p[0] * S.L[1] + p[1] * S.U[1] + p[2] * S.F[1]) * VF_EINHEITEN_JE_M; }
  // Tiefster Punkt der Propellerscheibe (Radius propR um die Nabe meta.prop, senkrecht zur Laengsachse).
  function vfFlugPropH(S, z, fw) {
    const M = VF.modell, n = (M && M.meta && M.meta.prop) || [0, 0.28, 3.17];
    return vfFlugPunktH(S, z, n) - fw.propR * Math.sqrt(Math.max(0, 1 - S.F[1] * S.F[1])) * VF_EINHEITEN_JE_M;
  }
  function vfFlugStart() {
    const r = VF.h * Math.PI / 180, th = vfFlugSpornWinkel(), fx = Math.sin(r), fz = -Math.cos(r);
    const S = { F: [fx * Math.cos(th), Math.sin(th), fz * Math.cos(th)], U: [-fx * Math.sin(th), Math.cos(th), -fz * Math.sin(th)], L: null,
      v: [0, 0, 0], p: 0, q: 0, r: 0, gas: 0, gasHalt: 0, rpm: 0, boden: true, crash: 0, radW: 0, radWHeck: 0 };
    vfFlugOrtho(S);
    VF.z = vfFlugBodenZ(th);
    VF.radHaupt = 0; VF.radHeck = 0; VF.flugSteuer = 0;
    return S;
  }
  // Am Boden: Lage aus Kurs und Nickwinkel (keine Querlage).
  function vfFlugBodenLage(S, th) {
    const fh = Math.hypot(S.F[0], S.F[2]) || 1, kx = S.F[0] / fh, kz = S.F[2] / fh;
    S.F = [kx * Math.cos(th), Math.sin(th), kz * Math.cos(th)];
    S.U = [-kx * Math.sin(th), Math.cos(th), -kz * Math.sin(th)];
    vfFlugOrtho(S);
    return [kx, kz];
  }
  // Weltmatrix (spaltenweise) aus Ort und Achsen, dazu Massstab (Modellmeter -> Einheiten).
  function vfFlugW(S, x, y, z) {
    const s = VF_EINHEITEN_JE_M;
    return [S.L[0] * s, S.L[1] * s, S.L[2] * s, 0, S.U[0] * s, S.U[1] * s, S.U[2] * s, 0, S.F[0] * s, S.F[1] * s, S.F[2] * s, 0, x, z, y, 1];
  }
  // Raum fuer den Flug: Waende und Decke des Zimmers (vfRaumKasten); ohne Zimmer nur die Planken und weit aussen.
  function vfFlugRaum() {
    if (VF.flugRaum && VF.flugRaum.pts === VF.pts) return VF.flugRaum.K;
    let K = null;
    try { K = VF.flaeche && VF.flaeche.art ? vfRaumKasten(VF.pts, VF.flaeche.art) : null; } catch (e) { K = null; }
    // v1.8.95: ohne Zimmerwaende gibt es keine Waende und keine Decke zum Anstossen: offener Raum, nur "Ausser Reichweite" bleibt.
    if (K && vfHimmelStatt()) K = Object.assign({}, K, { zimmer: false, H: 0 });
    VF.flugRaum = { pts: VF.pts, K };
    return K;
  }
  function vfFlugCrash(grund) {
    const S = VF.flug;
    if (!S || S.crash > 0) return;
    // v1.8.13 BESTELLT: "Make the plane crash like the heli (parts fall apart)": das Modell zerfaellt in seine Teile
    // (vfFlugWrackBauen), die mit dem Tempo des Flugzeugs davonfliegen; danach wie bisher zurueck auf die Bahn.
    let W = null;
    try { W = VF.aktiv && VF.gl && VF.modell && VF.modell.ecken ? vfFlugWrackBauen() : null; } catch (e) { W = null; log('Flugzeug-Wrack: ' + e.message, 'warn'); }
    if (W) VF.hubWrack = W;
    // v1.8.78 BESTELLT: "Flugzeugcrashtöne sind blips. Mach solche wie beim Heli": derselbe Crash-Klang wie beim Heli
    // (vfHubTon.crash: Rausch-Knall, tiefer Stoss, Klaenge), die Staerke folgt dem Tempo beim Aufschlag (0,6 bis 1,4); ein
    // Propeller- oder Flaechenschlag (Metall) bekommt dazu den Metall-Stoss, damit auch der Kopfstand und die Flaechenspitze
    // nicht nur ein Piepser sind. Vorher war es ein fester Wert von 0,8 und das Wrack klapperte nur mit 50-ms-Rechtecken.
    const aufT = Math.hypot(S.v[0], S.v[1], S.v[2]), aufSt = Math.min(1.4, 0.6 + aufT / 60);
    VF.flugCrashTon = { staerke: aufSt, tempo: aufT, grund: grund || '' };
    S.crash = VF_FLUG.crashS; S.v = [0, 0, 0]; S.gas = 0; S.rpm = 0;
    VF.hubLuft = false;
    try { if (soundEnabled) { vfHubTon.init(); vfHubTon.crash(aufSt); setTimeout(() => vfFlugAufprallTon(aufSt * 0.7, 'metall'), 90); } } catch (e) { /* ohne Ton */ }
    vfRcTon.aus(); vfFlugTon.aus();
    showHudToast(grund || 'Crash!');
  }
  // v1.8.13: Wrack des Flugzeugs. Teile = Gruppen der aufbauTeile (Rumpf, jede Tragflaechenhaelfte, Hoehen- und Seitenleitwerk,
  // Kabine, Spinner, Propeller, Fahrwerk-Streben, je Rad Reifen + Felge zusammen). Jedes Teil ist ein starrer Koerper wie beim
  // Heli (vfHubWrackSchritt: Schwerkraft, Bodenstoesse, Reibung, liegen bleiben); Masse und Traegheit aus dem Quader der Ecken.
  // Ort p (Welt: x, Hoehe, y) ist die Quadermitte c (Modellmeter), Lage R aus dem Flugzeug, Anfangstempo = Flugtempo + Streuung.
  function vfFlugWrackBauen() {
    const M = VF.modell, S = VF.flug, s = VF_EINHEITEN_JE_M;
    if (!M || !M.ecken || !S || !S.F) return null;
    const R0 = [[S.L[0], S.U[0], S.F[0]], [S.L[1], S.U[1], S.F[1]], [S.L[2], S.U[2], S.F[2]]];
    const p0 = [VF.x, VF.z || 0, VF.y];
    const welt = (m) => { const r = vfV.mv(R0, m); return [p0[0] + r[0] * s, p0[1] + r[1] * s, p0[2] + r[2] * s]; };
    const zufall = (a, b) => a + Math.random() * (b - a);
    const v0 = vfV.mul(S.v, 0.7);   // der Aufprall frisst einen Teil des Tempos
    const om = vfV.add(vfV.add(vfV.mul(S.F, S.p || 0), vfV.mul(S.L, S.q || 0)), vfV.mul(S.U, S.r || 0));
    const gruppen = new Map();
    for (const t of M.aufbauTeile) {
      const k = t.nabe ? 'rad' + t.nabe.join(',') : t.name;
      if (!gruppen.has(k)) gruppen.set(k, { name: t.name, teile: [] });
      gruppen.get(k).teile.push(t);
    }
    const teile = [];
    for (const [k, G] of gruppen) {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const t of G.teile) for (let i = t.ecke0; i < t.ecke0 + t.ecken; i++) for (let j = 0; j < 3; j++) { const x = M.ecken[i * 8 + j]; if (x < lo[j]) lo[j] = x; if (x > hi[j]) hi[j] = x; }
      const c = [0, 1, 2].map((j) => (lo[j] + hi[j]) / 2), halb = [0, 1, 2].map((j) => Math.max(0.04, (hi[j] - lo[j]) / 2 * s));
      const p = welt(c), r = vfV.sub(p, p0);
      const raus = Math.hypot(r[0], r[2]) > 1e-3 ? vfV.mul([r[0], 0, r[2]], 1 / Math.hypot(r[0], r[2])) : [zufall(-1, 1), 0, zufall(-1, 1)];
      const rumpf = k === 'Rumpf';
      let v = vfV.add(vfV.add(v0, vfV.mul(vfV.kreuz(om, r), 0.5)), rumpf ? [0, zufall(1, 4), 0] : vfV.add(vfV.mul(raus, zufall(3, 11)), [0, zufall(4, 12), 0]));
      const vl = Math.hypot(v[0], v[1], v[2]); if (vl > 90) v = vfV.mul(v, 90 / vl);
      let w = [zufall(-5, 5), zufall(-5, 5), zufall(-5, 5)];
      if (k === 'Propeller' || k === 'Spinner') w = vfV.add(w, vfV.mul(S.F, Math.min(40, (S.rpm || 0) * VF_FLUG.propDreh * 0.5)));
      const m = Math.max(0.01, 8 * halb[0] * halb[1] * halb[2]) * (rumpf ? 1.5 : 1);
      const hi2 = halb.map((x) => Math.max(0.15, x) ** 2);
      const I = [m / 3 * (hi2[1] + hi2[2]), m / 3 * (hi2[0] + hi2[2]), m / 3 * (hi2[0] + hi2[1])];
      const ecken = [];
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) ecken.push([sx * halb[0], sy * halb[1], sz * halb[2]]);
      teile.push({ art: rumpf ? 'rumpf' : 'teil', name: G.name, modellTeile: G.teile, c, p, R: R0.map((z) => z.slice()), v, w, m, invI: I.map((x) => 1 / Math.max(1e-5, x)), ecken, tonAt: 0 });
    }
    vfHubWrackWolke(VF.x, VF.y, 16, true);
    return { flug: true, teile, t: 0, rumpf: teile.find((T) => T.art === 'rumpf') || teile[0] };
  }
  // Weltmatrix (spaltenweise) eines Flugzeug-Wrackteils: p + R * s * (m - c).
  function vfFlugWrackMatrix(T) {
    const s = VF_EINHEITEN_JE_M, R = T.R, c = T.c, p = T.p;
    const o = [0, 1, 2].map((i) => p[i] - s * (R[i][0] * c[0] + R[i][1] * c[1] + R[i][2] * c[2]));
    return [R[0][0] * s, R[1][0] * s, R[2][0] * s, 0, R[0][1] * s, R[1][1] * s, R[2][1] * s, 0, R[0][2] * s, R[1][2] * s, R[2][2] * s, 0, o[0], o[1], o[2], 1];
  }
  function vfFlugPhysik(dt) {
    const C = VF_FLUG;
    if (!VF.flug || !VF.flug.F) VF.flug = vfFlugStart();
    const S = VF.flug;
    if (S.crash > 0) {
      S.crash -= dt;
      if (S.crash <= 0) { vfZuruecksetzen(); VF.flug = vfFlugStart(); }
      return;
    }
    const fw = vfFlugFw(), sE = VF_EINHEITEN_JE_M;
    const e = vfHubEingabe();
    const gasEin = e[0], gier = e[1];
    let nick = e[2], roll = e[3];
    if (vfHubInvertRoll()) roll = -roll;
    if (vfHubInvertPitch()) nick = -nick;
    // v1.8.13 BESTELLT: "Beim Modellflugzeug noch animierte hoehen und seitenruder einfuegen": Ruderausschlag (-1..1) folgt den
    // Eingaben geglaettet (VF.ruder, gezeichnet in vfFlugModellMatrizen). nick > 0 = Nase runter (Hoehenruder Hinterkante hoch
    // ist negativ), gier > 0 = Seitenruder nach rechts, roll > 0 = rechts tiefer.
    { const R = VF.ruder || (VF.ruder = { h: 0, s: 0, q: 0 }), ak = Math.min(1, dt * 14);
      R.h += (nick - R.h) * ak; R.s += (e[1] - R.s) * ak; R.q += (roll - R.q) * ak; }
    // Gas wie am RC-Sender: der Gashebel bleibt stehen, wo man ihn laesst. Stick oder W/S schieben ihn (voll in ~1,1 s).
    if (Math.abs(gasEin) > 0.05) S.gasHalt = Math.max(0, Math.min(1, (S.gasHalt || 0) + gasEin * C.gasRate * dt));
    S.gas += ((S.gasHalt || 0) - S.gas) * Math.min(1, dt * 8);
    S.rpm += (S.gas - S.rpm) * Math.min(1, dt * 4);
    VF.flugSteuer = gier;
    // Anstroemung im Flugzeug: vorn, oben, links
    const v = S.v, V = Math.hypot(v[0], v[1], v[2]);
    const vf = vfV.dot(v, S.F), vu = vfV.dot(v, S.U), vl = vfV.dot(v, S.L);
    const alpha = V > 2 ? Math.atan2(-vu, Math.max(0.1, vf)) : 0;
    const beta = V > 2 && !S.boden ? Math.atan2(vl, Math.max(0.1, Math.abs(vf))) : 0;
    // Drehraten: Querruder mit V/45; Hoehenruder mit (V/70)^2 wie echte Ruder (die Windfahne nur mit V/70), dazu der
    // Propellerstrahl - langsam reicht es nicht bis weit ueber den Abriss.
    const wirk = Math.min(1.2, V / 45), wirkH = Math.min(1.2, (V / 70) * (V / 70) + 0.1 * S.rpm), strahl = 0.35 * S.rpm;
    let zP = roll * C.quer * wirk, zQ = nick * C.hoehe * wirkH, zR = -gier * C.seite * Math.min(1.2, wirk + strahl);
    // Windfahne: die Nase dreht in die Anstroemung (alpha ueber der Trimmung: Nase runter; beta > 0: schiebt nach links -> links).
    // Mit losgelassenem Hoehenruder fliegt es so mit Reisetempo; mehr Gas laesst es steigen, weniger sinken (wie ein echtes).
    const fahne = Math.min(1.5, V / 70);
    zQ += C.alphaFahne * (alpha - C.trimm) * fahne;   // getrimmt auf den Reiseflug (CL ~0,51 bei 70 E/s)
    zR += C.betaFahne * beta * fahne;
    // Drehmoment des Motors (nur ohne Gyro, der haelt den Kurs): mit Gas und wenig Fahrt dreht die Nase leicht nach links,
    // beim Start mit dem Seitenruder gegenhalten; am Boden haelt das Spornrad dagegen.
    if (!vfHubGyro()) zR += C.drehmoment * S.rpm * Math.max(0.15, 1 - V / 60) * (S.boden ? 0.4 : 1);
    // Phygoide daempfen (Tempo gegen Hoehe pendeln): steigend die Nase etwas senken, sinkend heben; mit Gyro staerker.
    if (V > 20 && !S.boden) zQ += (vfHubGyro() ? C.daempf : C.daempf / 3) * (v[1] / V) * Math.max(0, S.U[1]);
    // Mit Gyro (Hilfe an) haelt ein Begrenzer alpha unter dem Abriss: voll gezogen fliegt es enge Kreise statt abzukippen.
    if (vfHubGyro() && !S.boden && alpha > C.abriss * 0.85) zQ += 12 * (alpha - C.abriss * 0.85) * Math.min(1, V / 30);
    if (vfHubGyro() && !S.boden) {
      // Querlage (rechts tiefer positiv) ohne Querruder zurueck auf null, nur in Normallage.
      const quer = Math.asin(Math.max(-1, Math.min(1, S.L[1])));
      if (S.U[1] > 0.2) zP += -2.2 * quer * Math.max(0, 1 - Math.abs(roll) * 1.5);
    }
    // Kraefte (je Masse): Auftrieb, Widerstand, Querkraft, Schub, Schwerkraft
    const cl = vfFlugCl(alpha);
    const lift = vf > 0 ? C.kL * vf * vf * cl : 0;
    const drag = C.kL * V * V * (C.cd0 + C.cdi * cl * cl);
    const schub = C.schub * S.gas * Math.max(0, 1 - Math.max(0, vf) / C.vProp);
    let acc = vfV.mul(S.U, lift);
    if (V > 0.01) acc = vfV.add(acc, vfV.mul(v, -drag / V));
    acc = vfV.add(acc, vfV.mul(S.L, -0.9 * vl * Math.min(1, V / 20)));
    acc = vfV.add(acc, vfV.mul(S.F, schub));
    acc[1] -= C.g;
    const thSporn = vfFlugSpornWinkel(fw);
    let kurs = null, vk = 0;
    if (S.boden) {
      // Auf den Raedern: das Gewicht (Schwerpunkt hinter den Hauptraedern) drueckt das Heck aufs Spornrad, bis der Auftrieb
      // traegt; mit Fahrt und Hoehenruder (oder der Windfahne) hebt sich das Heck.
      const traegt = Math.min(1, Math.max(0, lift * S.U[1] / C.g));
      zQ -= C.sporn * (1 - traegt);
      const last = Math.max(0, -acc[1]);
      if (acc[1] < 0) acc[1] = 0;
      kurs = [S.F[0], S.F[2]]; const kh = Math.hypot(kurs[0], kurs[1]) || 1; kurs = [kurs[0] / kh, kurs[1] / kh];
      vk = v[0] * kurs[0] + v[2] * kurs[1];
      // Rollreibung der Raeder (klein: es rollt lange aus)
      if (Math.abs(vk) > 0.01) { const rb = Math.min(Math.abs(vk) / dt, last * C.rollen); acc[0] -= Math.sign(vk) * kurs[0] * rb; acc[2] -= Math.sign(vk) * kurs[1] * rb; }
      // Spornrad lenkt mit dem Seitenruder, solange es den Boden beruehrt
      const th = Math.asin(Math.max(-1, Math.min(1, S.F[1])));
      if (th > thSporn - 0.06) zR += -vk * Math.tan(C.spornLenk * gier) / ((fw.haupt[2] - fw.heck[2]) * sE);
      zP = 0;
    }
    const a = Math.min(1, dt / C.tau);
    S.p += (zP - S.p) * a; S.q += (zQ - S.q) * a; S.r += (zR - S.r) * a;
    if (S.boden) { S.r = zR; S.p = 0; }   // Raeder fuehren: Gieren sofort, kein Rollen
    // Lage drehen: w = p F + q L + r U (Welt), jede Achse a' = a + (w x a) dt
    const w = vfV.add(vfV.add(vfV.mul(S.F, S.p), vfV.mul(S.L, S.q)), vfV.mul(S.U, S.r));
    S.F = vfV.add(S.F, vfV.mul(vfV.kreuz(w, S.F), dt));
    S.U = vfV.add(S.U, vfV.mul(vfV.kreuz(w, S.U), dt));
    vfFlugOrtho(S);
    S.v = vfV.add(v, vfV.mul(acc, dt));
    if (S.boden && S.v[1] < 0) S.v[1] = 0;
    VF.x += S.v[0] * dt; VF.z = (VF.z || 0) + S.v[1] * dt; VF.y += S.v[2] * dt;
    if (S.boden) {
      // Nickwinkel zwischen Kopfstand (Propeller schlaegt auf) und Dreipunkt (Spornrad am Boden), keine Querlage
      let th = Math.asin(Math.max(-1, Math.min(1, S.F[1])));
      if (th >= thSporn) { th = thSporn; if (S.q < 0) S.q = 0; }
      const k = vfFlugBodenLage(S, th);
      if (vfFlugPropH(S, vfFlugBodenZ(th, fw), fw) <= 0) { vfFlugCrash(t('Propeller am Boden')); return; }
      // Reifen haften: das Tempo zeigt in Kursrichtung
      const vk2 = S.v[0] * k[0] + S.v[2] * k[1];
      S.v[0] = k[0] * vk2; S.v[2] = k[1] * vk2;
      const zb = vfFlugBodenZ(th, fw);
      if (S.v[1] > 0 && VF.z > zb) { if (VF.z > zb + 0.05) S.boden = false; }   // der Auftrieb hebt es ab
      else { VF.z = zb; S.v[1] = 0; }
      S.radW = vk2 / (fw.rHaupt * sE); S.radWHeck = th > thSporn - 0.06 ? vk2 / (fw.rHeck * sE) : S.radWHeck * Math.exp(-dt);
    } else {
      // In der Luft: beruehrt ein Rad den Boden, wird gelandet (oder es springt, oder kracht); beruehrt etwas anderes
      // (Flaechenspitze, Propeller, Kabine, Leitwerk) den Boden, ist es ein Crash.
      const hart = [[fw.spitze[0], fw.spitze[1], fw.spitze[2]], [-fw.spitze[0], fw.spitze[1], fw.spitze[2]]].concat(fw.oben || []);
      if (hart.some((p) => vfFlugPunktH(S, VF.z, p) <= 0) || vfFlugPropH(S, VF.z, fw) <= 0) { vfFlugCrash(); return; }
      const raeder = [fw.haupt, [-fw.haupt[0], fw.haupt[1], fw.haupt[2]], fw.heck];
      const tief = Math.min(...raeder.map((p) => vfFlugPunktH(S, VF.z, p)));
      if (tief <= 0) {
        const sinkt = -S.v[1];
        const quer = Math.abs(Math.asin(Math.max(-1, Math.min(1, S.L[1]))));
        if (sinkt > C.landVz || quer > C.landLage || S.U[1] < 0.3) { vfFlugCrash(t('Fahrwerk abgerissen')); return; }
        VF.z -= tief;
        // v1.8.78: Bodenstoss hoerbar wie der Heli-Aufprall, nach Sinkgeschwindigkeit skaliert (Huepfer deutlich, weiche Landung leise).
        if (sinkt > 2) vfFlugAufprallTon(Math.min(1, 0.2 + sinkt / C.landVz * 0.9), 'dumpf');
        if (sinkt > C.huepf) { S.v[1] = sinkt * 0.35; S.p *= 0.5; }   // springt (federndes Fahrwerk)
        else {
          S.boden = true; S.v[1] = 0;
          const th = Math.min(thSporn, Math.asin(Math.max(-1, Math.min(1, S.F[1]))));
          vfFlugBodenLage(S, th);
          VF.z = vfFlugBodenZ(th, fw);
        }
      }
      S.radW *= Math.exp(-dt * 0.4); S.radWHeck *= Math.exp(-dt * 0.4);
    }
    VF.radHaupt = ((VF.radHaupt || 0) + S.radW * dt) % (Math.PI * 2);
    VF.radHeck = ((VF.radHeck || 0) + S.radWHeck * dt) % (Math.PI * 2);
    // Zimmer: Waende und Decke; ohne Zimmer die Planken (unter ihrer Hoehe) und weit draussen
    const K = vfFlugRaum();
    if (K) {
      const rand = 4;
      const drin = VF.x > K.x0 + rand && VF.x < K.x1 - rand && VF.y > K.z0 + rand && VF.y < K.z1 - rand;
      if (K.zimmer && VF.z + 2 >= K.H) { vfFlugCrash(); return; }
      if (!drin && (K.zimmer || VF.z < K.H)) { vfFlugCrash(); return; }
      if (VF.x < K.x0 - C.aussen || VF.x > K.x1 + C.aussen || VF.y < K.z0 - C.aussen || VF.y > K.z1 + C.aussen) { vfFlugCrash(t('Außer Reichweite')); return; }
    }
    // Fuer Kamera, Tore, Anzeige: Kurs aus der Nase (bleibt bei senkrechter Nase stehen), Werte fuer den Ton
    const fh = Math.hypot(S.F[0], S.F[2]);
    if (fh > 0.15) VF.h = Math.atan2(S.F[0], -S.F[2]) * 180 / Math.PI;
    VF.pitch = -Math.asin(Math.max(-1, Math.min(1, S.F[1])));
    VF.roll = Math.asin(Math.max(-1, Math.min(1, S.L[1])));
    VF.hubLuft = !S.boden;
    VF.hubSpeed = Math.hypot(S.v[0], S.v[2]);
    VF.flugTempo = Math.hypot(S.v[0], S.v[1], S.v[2]);
    VF.prop = ((VF.prop || 0) + S.rpm * C.propDreh * dt) % (Math.PI * 2);
  }
  function vfFlugTonSchritt() {
    const S = VF.flug;
    if (!S || !S.F || S.crash > 0 || !soundEnabled) { vfFlugTon.aus(); return; }
    vfFlugTon.update(S.rpm > 0.02 ? 0.15 + S.rpm * 0.95 + Math.min(0.15, (VF.flugTempo || 0) / 800) : 0, S.gas);
  }
  // Drehung um die Achse durch a mit der Richtung b - a um den Winkel w (Rodrigues), spaltenweise 4x4 (Modellmeter).
  function vfAchsDrehung(a, b, w) {
    let k = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(k[0], k[1], k[2]) || 1; k = [k[0] / l, k[1] / l, k[2] / l];
    const c = Math.cos(w), sn = Math.sin(w), v = 1 - c;
    const R = [[c + k[0] * k[0] * v, k[0] * k[1] * v - k[2] * sn, k[0] * k[2] * v + k[1] * sn],
      [k[1] * k[0] * v + k[2] * sn, c + k[1] * k[1] * v, k[1] * k[2] * v - k[0] * sn],
      [k[2] * k[0] * v - k[1] * sn, k[2] * k[1] * v + k[0] * sn, c + k[2] * k[2] * v]];
    const o = [0, 1, 2].map((i) => a[i] - (R[i][0] * a[0] + R[i][1] * a[1] + R[i][2] * a[2]));
    return [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, o[0], o[1], o[2], 1];
  }
  // Weltmatrizen des Modells fuer vfModellZeichnen / vfModellSchatten: Rumpf (flugW) und Propeller (propW, dreht um die
  // Laengsachse durch die Nabe meta.prop).
  function vfFlugModellMatrizen(M) {
    const S = VF.flug;
    if (!M) return false;
    if (!S || !S.F) { M.flugW = null; M.propW = null; M.wrackW = null; M.stellW = null; return false; }
    const Wk = VF.hubWrack && VF.hubWrack.flug ? VF.hubWrack : null;
    if (Wk) {   // v1.8.13: Wrack - jedes Modellteil mit der Lage seines Wrackteils
      if (!M.wrackW) M.wrackW = new Map();
      for (const T of Wk.teile) { const w = vfFlugWrackMatrix(T); for (const t of T.modellTeile) M.wrackW.set(t, w); }
      M.flugW = vfFlugWrackMatrix(Wk.rumpf); M.propW = M.flugW;
      return true;
    }
    M.wrackW = null;
    M.flugW = vfFlugW(S, VF.x, VF.y, VF.z || 0);
    // v1.8.13: Hoehenruder, Seitenruder, Querruder drehen um ihr Scharnier (meta 'scharnier' a nach b). Hoehenruder:
    // Hinterkante hoch = Nase hoch (nick < 0); Seitenruder nach rechts (-x) bei gier > 0; Querruder: bei roll > 0 rechts oben,
    // links unten (beide Achsen zeigen nach aussen, also derselbe Winkel).
    const Ru = VF.ruder || { h: 0, s: 0, q: 0 };
    for (const t of M.aufbauTeile) {
      if (!t.ruder || !t.scharnier) continue;
      if (!M.stellW) M.stellW = new Map();
      const w = t.ruder === 'hoehe' ? -Ru.h * VF_FLUG.maxHoehe : t.ruder === 'seite' ? Ru.s * VF_FLUG.maxSeite : -Ru.q * VF_FLUG.maxQuer;
      M.stellW.set(t, vfMal(M.flugW, vfAchsDrehung(t.scharnier[0], t.scharnier[1], w)));
    }
    const n = M.meta.prop || [0, 0, 0];
    M.propW = vfKette(M.flugW, vfT(n[0], n[1], n[2]), vfRz(VF.prop || 0), vfT(-n[0], -n[1], -n[2]));
    // Raeder drehen um die Querachse durch ihre Nabe; das Spornrad schwenkt dazu mit dem Seitenruder.
    if (!M.radW) M.radW = new Map();
    for (const t of M.aufbauTeile) {
      if (!t.nabe) continue;
      const q = t.nabe, heck = t.radR < 0.25;
      M.radW.set(t, vfKette(M.flugW, vfT(q[0], q[1], q[2]), heck ? vfRy(0.5 * (VF.flugSteuer || 0)) : VF_EINS, vfRx(heck ? VF.radHeck || 0 : VF.radHaupt || 0),
        vfT(-q[0], -q[1], -q[2])));
    }
    return true;
  }
  // Tore: fuer das Flugzeug breiter und hoeher als fuer den Heli.
  function vfTorR() { return (vfHalbW() + TRACK_KERB_W + 1.5) * (VF.flieger ? VF_FLUG.torR : 1); }
  function vfTorH() { return VF.flieger ? VF_FLUG.torH : VF_HUB_TOR_H; }
  function vfBild(now) {
    if (!VF.aktiv) return;
    // v1.6.60: in AR treibt die AR-Sitzung die Bilder (vfArBild setzt VF.ar.frame); der Takt des Fensters steht dann.
    if (VF.ar) {
      if (!VF.ar.frame) return;
      VF.raf = VF.ar.session.requestAnimationFrame(vfArBild);
    } else VF.raf = requestAnimationFrame(vfBild);
    // Ladebild: bis Klaenge, Texturen und Autos da sind, steht alles (kein HUD, keine Physik, keine Uhren).
    if (VF.laedt && vfLadeSchritt(now)) {
      VF.letzt = now; VF.letztRoh = now; VF.dtBild = 0;
      if (physEngine && physEngine.state) physEngine.state.speedKmh = 0;
      return;
    }
    if (VF.ampel && vfAmpelSchritt(now)) {
      VF.letzt = now; VF.letztRoh = now; VF.dtBild = 0; vfMalen(); vfHud();
      return;
    }
    vfWacheMessen(VF.letztRoh ? now - VF.letztRoh : 0, now);
    VF.letztRoh = now;
    if (rennPauseAktiv()) {
      VF.letzt = now; VF.dtBild = 0; vfMalen(); vfHud();
      if (physEngine && physEngine.state) physEngine.state.vfNutzung = 0;
      if (VF.hubschrauber) vfHubTon.ausblenden();
      if (VF.flieger) vfFlugTon.aus();
      return;
    }
    const dt = VF.letzt ? Math.min(0.05, (now - VF.letzt) / 1000) : 0.016;
    VF.letzt = now;
    if (VF.wxEinmalAt && rennZeitJetzt() >= VF.wxEinmalAt) vfWetterEinmal();
    const st = physEngine.state;
    VF.dtBild = dt;
    // RC Stunt Copter: der ganze Auto-Zweig entfaellt - Flug, Zeiten und Anzeige laufen ueber vfHubSchritt.
    if (VF.hubschrauber) {
      if (VF.modus && (VF.modus === 'endurance' || VF.modus === 'qualifying') && VF.limit) {
        VF.modusZeit += dt;
        if (VF.modusZeit >= VF.limit * 60) vfRennenEnde();
      }
      vfHubSchritt(dt);
      vfTutTick(dt);   // v1.7.10: Probefahrt (Helikopter-Schritt)
      return;
    }
    // Zeitmodi (Endurance, Qualifying): laufen gegen die Rennzeit.
    if (VF.modus && (VF.modus === 'endurance' || VF.modus === 'qualifying') && VF.limit) {
      VF.modusZeit += dt;
      if (VF.modusZeit >= VF.limit * 60) vfRennenEnde();
    }
    const sp = vfSpielerSchritt(dt, st, 1);
    const physMs = sp.physMs, ortMs = sp.ortMs;
    vfSplitSchritt(dt);   // v1.7.24: Spieler 2 (geteilter Bildschirm)
    vfSplitSpaet(now);    // v1.7.140: zweites Pad erst waehrend der Fahrt aufgetaucht
    vfUltraFxSchritt(dt);   // v1.7.26: Teilchen, Dreck, Bremsglut
    // NPCs: folgen ihrer Spur mit Stufe-1-Tempo und bremsen vor Kurven (vfNpcSteuern).
    // DIAGNOSE (temporaer, Latenz): Zeit fuer NPC-Steuerung + Kollision (vfVerkehr).
    const tNpc0 = performance.now();
    if (VF.npcs && VF.npcBogen) {
      vfNpcVerkehrPlanen(dt);   // v1.7.4: Abstand, Spurwechsel
      for (const npc of VF.npcs) {
        if (npc.koAus || npc.derbyAus) continue;
        if (npc.raus) { vfNpcRausSchritt(npc, dt); continue; }
        vfNpcSteuern(npc, dt, VF.pts, VF.nrm);
        if (npc.modell && npc.modell.d && npc.modell.d.reifen) vfFederung(npc.feder, npc.ax || 0, npc.ay || 0, dt, npc.modell.d, 0);
      }
    }
    // v1.3.94: Kollision, Schaden und Windschatten (dreckige Luft) mit den NPCs.
    vfVerkehr(dt);
    vfNpcStimmen();   // v1.7.10: Motorstimmen der NPCs
    vfTutTick(dt);   // v1.7.10: Probefahrt des virtuellen Tutorials
    const npcMs = performance.now() - tNpc0;
    // DIAGNOSE (temporaer, Latenz): wie lange das Malen dauert.
    const tMal0 = performance.now();
    vfMalen();
    const malMs = performance.now() - tMal0;
    // DIAGNOSE (temporaer, Latenz): Zeit fuer das Cockpit (vfHud).
    const tHud0 = performance.now();
    vfHud();
    const hudMs = performance.now() - tHud0;
    // DIAGNOSE (temporaer, Latenz): alle ~2 s die Frame-Aufteilung ausgeben - ist die 500-Hz-Physik
    // (VF_TEIL.dt, hoechstens VF_TEIL.max Teilschritte) der Flaschenhals, oder das WebGL-Malen?
    if (window.MT_DIAG) {
      const D = window.MT_DIAG.vf || (window.MT_DIAG.vf = { n: 0, phys: 0, mal: 0, bild: 0, ort: 0, npc: 0, hud: 0, seit: performance.now() });
      D.n++; D.phys += physMs; D.mal += malMs; D.ort += ortMs; D.npc += npcMs; D.hud += hudMs; D.bild += dt * 1000;
      if (performance.now() - D.seit > 2000) {
        const b = D.bild / D.n;
        // DIAGNOSE (temporaer, Latenz): im Quality-Modus die Teilpaesse aufschluesseln, damit wir
        // sehen, ob Schattenkarte, Umgebungskarte, Bloom oder Regen die Zeit fressen.
        let pass = '';
        if (VF.grafik) {
          const P = window.MT_DIAG.vfP;
          if (P && D.n > 0) {
            pass = ' · Schatten ' + (P.sch / D.n).toFixed(2) + ' · Umgebung ' + (P.umw / D.n).toFixed(2)
                 + ' · Bloom ' + (P.bloom / D.n).toFixed(2) + ' · Regen ' + (P.regen / D.n).toFixed(2);
            P.sch = 0; P.umw = 0; P.bloom = 0; P.regen = 0;
          }
        }
        // DIAGNOSE (temporaer, Latenz): Modell-Last (Teile/Indizes, Spieler+NPCs) und Canvas-Aufloesung,
        // um zu sehen, ob das Ruckeln fill-lastig (grosse Aufloesung) oder vertex-/drawcall-lastig (viele Teile) ist.
        let mTeile = 0, mIdx = 0;
        const zaehle = (M) => { if (!M) return; const z = (arr) => { if (arr) for (const t of arr) { mTeile++; mIdx += (t.indizes || 0); } }; z(M.aufbauTeile); z(M.radTeile); };
        zaehle(VF.modell);
        if (VF.npcs) for (const npc of VF.npcs) zaehle(npc.modell);
        const cv = VF.cv ? (VF.cv.width + 'x' + VF.cv.height) : '?';
        log('Virtuell-Diagnose: ' + Math.round(1000 / b) + ' Bilder/s · Bild ' + b.toFixed(1) + ' ms · Physik '
          + (D.phys / D.n).toFixed(2) + ' ms (' + VF.teilschritte + ' Teilschritte) · Malen ' + (D.mal / D.n).toFixed(2) + ' ms'
          + ' · Ort ' + (D.ort / D.n).toFixed(2) + ' · NPC ' + (D.npc / D.n).toFixed(2) + ' · HUD ' + (D.hud / D.n).toFixed(2)
          + pass + ' · Modell ' + mTeile + ' Teile/' + mIdx + ' Indizes · Canvas ' + cv, 'warn');
        D.n = 0; D.phys = 0; D.mal = 0; D.ort = 0; D.npc = 0; D.hud = 0; D.bild = 0; D.seit = performance.now();
      }
    }
  }
  // v1.8.12 GEMELDET: "Auf dem Handy fahren die Autos viel schneller, aber nur im ersten Gang." In Pacejka laufen Weg,
  // Tacho und Anzeige mit dem Tempofaktor (3,4), das Getriebe von physEngine aber mit dem Modelltempo ohne Faktor: der
  // erste Gang endet bei 25 % von 4,0 = 1,0 Modell-km/h, und auf normalen Strecken fuhr das Auto kaum darueber, waehrend
  // der Tacho schon 230 zeigte. Die PHYSIK bleibt unberuehrt (Schub, Gang, Lenkgrenze, also auch die Rundenzeiten);
  // nur Anzeigegang und Anzeigedrehzahl (Gangziffer, Drehzahlmesser, Schaltlicht, Motorton) werden aus dem Tempo
  // MIT Faktor mit derselben Gangtabelle und Schaltschwellen (mit Hysterese) gerechnet. Ergebnis in st.anzGang und
  // st.anzRpmFrac (gelesen von gearLabel, anzRpmFrac, motorDrehzahl). Ausser Pacejka (Faktor 1), im Rueckwaerts- und
  // Leerlauf, bei Handschaltung, im Drift (eigenes Getriebe) und im Hubschrauber bleiben beide undefiniert.
  // v1.8.80: die Anzeige rechnet mit dem Modelltempo (vfAnzeigeKmh), also ist der Gang der Physik der angezeigte Gang
  // (Gangziffer, Drehzahl, Schaltlicht und Motorton schalten wie in GT3). Der eigene Anzeigegang entfaellt; die Funktion
  // raeumt nur noch die Felder ab, damit gearLabel / anzRpmFrac / motorDrehzahl die Werte der Physik lesen.
  function vfAnzeigeAntrieb(st) {
    if (st) { st.anzGang = undefined; st.anzRpmFrac = undefined; }
  }
  // v1.7.24: der Schritt EINES Spielers je Bild (bis 1.7.23 mitten in vfBild): Rueckwaertsgang, Fahrphysik, Spuren,
  // Geist (nur Spieler 1), Einschlag der Raeder, Ort auf der Strecke, Bruecke, Box (nur Spieler 1), Abseits, Randstein.
  // Fuer Spieler 2 laeuft er mit dessen Zustand in VF (vfSplitTausch). nr = Spieler (Rumpeln an dessen Pad).
  function vfSpielerSchritt(dt, st, nr) {
    const p1 = nr === 1;
    // Rueckwaertsgang raus wie auf der echten Bahn (aus PR 4 von gnen54: "Sobald er dann wieder steht und ich Gas
    // gebe, geht er aus dem Rueckwaertsgang raus"), nur Automatik: erst rueckwaerts gefahren, dann mit losgelassenem
    // Gas zum Stehen gekommen - der naechste Gasstoss legt den Vorwaertsgang ein. Ausgewertet wird der ANSTIEG des
    // Gases, damit es nicht an der Bildrate haengt, ob er umschaltet.
    if (st.driveMode === 'reverse' && physEngine.config.autoShift) {
      const ty = typeof throttleY === 'number' ? throttleY : 0, v = Math.abs(st.speedKmh || 0), gas = ty > 0.1;
      if (gas && !VF.rueckGas && VF.rueckLief && VF.rueckHalt) {
        physEngine.triggerShift(1); VF.rueckLief = false; VF.rueckHalt = false;
      } else if (v > 0.04) { VF.rueckLief = true; if (!gas) VF.rueckHalt = false; }
      if (v < 0.015 && ty <= 0.05) VF.rueckHalt = true;
      if (gas && v > 0.04) VF.rueckHalt = false;
      VF.rueckGas = gas;
    } else { VF.rueckLief = false; VF.rueckHalt = false; VF.rueckGas = false; }
    // v1.8.70: Pacejka-Deckel (vfTempoDeckeln). Der Zuwachs seit dem letzten Bild (Physiktakt, Steigung) wird gedeckelt.
    if (physEngine && physEngine.state === st) vfTempoDeckeln(physEngine, st.vfDeckelVor);
    st.vfDeckelVor = st.speedKmh;
    const kmh = (st.speedKmh || 0) * (VF.tempoFaktor || 1);   // Weg-Tempo (v1.8.80: nur Bewegung, nicht Anzeige)
    const hand = vfHandling();
    const reifenModus = hand === 'gran' || hand === 'acc' || hand === 'librecorsa';
    // DIAGNOSE (temporaer, Latenz): wie lange die Physik-Teilschritte dauern.
    const tPhys0 = performance.now();
    vfFahrPhysik(dt, kmh, st, hand, reifenModus);
    vfAnzeigeAntrieb(st);   // v1.8.12: Anzeigegang und -drehzahl
    if (VF.dekoKasten && VF.dekoKasten.length) vfDekoStoss(st, nr, dt);   // v1.7.64: Deko-Kollision
    vfUltraSpurenSchritt();   // v1.7.17
    vfBahnStaubSchritt(dt);   // v1.7.119: Staub auf der Bahn (nur Optik)
    const physMs = performance.now() - tPhys0;
    const lenk = VF.lenkIst;
    // Geist: jede Runde wird von Linie zu Linie aufgezeichnet; die beste faehrt als Kopie mit (vfGeistRunde).
    if (p1 && VF.geist) {
      const g = VF.geist;
      if (VF.rundeAb && g.aufzeichnung.length < 20000) { g.aufzeichnung.push([VF.x, VF.y, VF.h, g.t]); g.t += dt; }
      if (g.aktiv && g.an && g.beste && g.beste.length > 1) {
        g.zeit += dt;
        const a = g.beste;
        const total = a[a.length - 1][3];
        const t = Math.min(g.zeit, total);
        while (g.i < a.length - 2 && a[g.i + 1][3] <= t) g.i++;
        while (g.i > 0 && a[g.i][3] > t) g.i--;
        const p0 = a[g.i], p1 = a[g.i + 1];
        const d = (p1[3] - p0[3]) || 1;
        const f = Math.max(0, Math.min(1, (t - p0[3]) / d));
        g.x = p0[0] + (p1[0] - p0[0]) * f;
        g.y = p0[1] + (p1[1] - p0[1]) * f;
        g.h = p0[2] + (p1[2] - p0[2]) * f;
      }
    }
    // v1.5.155: Die Vorderraeder zeigen den TATSÄCHLICHEN Einschlag, nicht den Stick-Eingang.
    // atan(L*r/vx) ist der Einschlag, der die beobachtete Gierrate im Einspurmodell erzeugt:
    // beim Untersteuern dreht das Auto weniger, als die Raeder zeigen (Raeder wirken "gerade"),
    // beim Uebersteuern mehr (Raeder wirken "ueberdreht"). Beim Rueckwaertsfahren/Stand bleibt
    // der Eingabe-Einschlag (das Auto dreht sich nicht, aber die Raeder koennen eingeschlagen
    // sein), und der Einschlag ist auf die Lenkbegrenzung gedeckelt (mehr kann das Rad nicht).
    const Pw = VF.P || VF_GT3;
    const lenkGradW = Pw.lenkGrad * Math.PI / 180;
    if (kmh <= 0) {
      VF.lenkWinkel = Math.max(-1, Math.min(1, lenk)) * lenkGradW;
    } else {
      const vVoll = kmh * REAL_SCALE / 3.6;
      const L = Pw.a + Pw.b;
      VF.lenkWinkel = Math.max(-lenkGradW, Math.min(lenkGradW,
        Math.atan2(L * ((VF.dyn && VF.dyn.r) || 0), Math.max(0.1, vVoll))));
      // v1.5.158 (Review): rutscht das Heck (Schraeglauf hinten ueber dem Scheitel), zeigen die Raeder den echten
      // Lenkeinschlag - sonst waere das Gegenlenken im Drift unsichtbar (die Gierrate zeigt in die Drehung).
      const spHw = Math.tan(Math.PI / (2 * (Pw.C || 1.5))) / (Pw.BH || 10);
      if (VF.dyn && Math.abs(VF.dyn.aH || 0) > spHw) VF.lenkWinkel = Math.max(-1, Math.min(1, lenk)) * lenkGradW;
    }
    // v1.6.54: im Drift zeigen die Vorderraeder den gerechneten Einschlag (Stick plus Gegenlenk-Hilfe).
    if (VF.dp && kmh > 0) VF.lenkWinkel = VF.dp.d || 0;
    // v1.5.155: Reifenausnutzung fuer das Quietschen (siehe vfDynamik). In der virtuellen Fahrt
    // treibt der echte Schraeglauf das Quietschen ueber physEngine.state.vfNutzung; der
    // Eingabe-basierte latUse des Einspurmodells faengt Unter-/Uebersteuern nicht.
    if (physEngine && physEngine.state) {
      physEngine.state.vfNutzung = (VF.dyn && VF.dyn.nutzung) || 0;
    }
    // DIAGNOSE (temporaer, Latenz): Zeit fuer Streckenortung (vfOrt).
    const tOrt0 = performance.now();
    const o = vfOrt(VF.pts, VF.nrm, VF.x, VF.y, VF.idx);
    const ortMs = performance.now() - tOrt0;
    VF.idx = o.idx;
    // v1.7.78: Fahrweg des Spielers ueber Runden (fuer das Gummiband der NPCs, vfNpcStaerke).
    if (p1) {
      if (!VF.bogenH || VF.bogenHPts !== VF.pts) { VF.bogenH = vfNpcBogen(VF.pts); VF.bogenHPts = VF.pts; VF.weg = 0; VF.wegS = null; }
      const sP = VF.bogenH.bogen[o.idx] || 0, R = VF.bogenH.runde || 1;
      if (VF.wegS !== null && VF.wegS !== undefined) { let ds = sP - VF.wegS; if (ds > R / 2) ds -= R; if (ds < -R / 2) ds += R; VF.weg = (VF.weg || 0) + ds; }
      VF.wegS = sP;
    }
    if (VF.splits && VF.splits[VF.idx] === undefined) VF.splits[VF.idx] = rennZeitJetzt() - VF.rundeAb;
    // Bruecke und Rampen (aus PR 4 von gnen54): seitlich begrenzt (Bordwand), herunterfallen gibt es nicht. Die
    // Steigung bremst bergauf und beschleunigt bergab (g mal sin, verkleinert um REAL_SCALE wie die Physik).
    const Hb = vfHzSpieler();
    if (Hb.z > 0.3 && !VF.gel) {   // v1.8.70: auf echten Strecken ist die Hoehe Gelaende, keine Bruecke
      const grenze = vfHalbW() + TRACK_KERB_W - VF_AUTO.B * 0.5;
      if (Math.abs(o.quer) > grenze) {
        const zu = (Math.abs(o.quer) - grenze) * Math.sign(o.quer);
        VF.x -= VF.nrm[o.idx].x * zu; VF.y -= VF.nrm[o.idx].y * zu; o.quer -= zu;
        if (Math.abs(st.speedKmh) > 0.05 && (VF.wandSeit === undefined || rennZeitJetzt() - VF.wandSeit > 300)) {
          VF.wandSeit = rennZeitJetzt(); padRumble(0.6, 0.4, 90, 'kerb', nr);
          vfUltraFunken(VF.x, VF.y, 8, 0.4);   // v1.7.26: Funken an der Brueckenwand
        }
        st.speedKmh *= Math.exp(-2.5 * dt);
        vfDriftExtern(Math.exp(-2.5 * dt), 0, 0);
      }
    }
    if (Hb.p) st.speedKmh -= 9.81 * Math.sin(Hb.p) * 3.6 * dt / REAL_SCALE;
    if (Hb.p && VF.dp) VF.dp.vx = Math.max(0, VF.dp.vx - 9.81 * Math.sin(Hb.p) * dt);
    // v1.8.70: Querneigung (Hb.r > 0 = rechte Autoseite hoeher): die Hangabtriebskraft schiebt quer zur tieferen Seite
    // (vy rechts +), die Reifen halten dagegen. Gleich fuer das Einspur- und das Driftmodell.
    if (Hb.r && VF.gel) {
      const dvy = -9.81 * Math.sin(Hb.r) * dt;
      if (VF.dp) vfDriftExtern(1, dvy, 0); else if (VF.dyn) VF.dyn.vy += dvy;
    }
    // v1.5.84: in der Boxenbucht ist die Fahrbahn auf der Boxenseite breiter. VF.boxSeite ist die Boxenseite in
    // Fahrtrichtung (in der Gegenrichtung die andere Seite der Mittellinie).
    const bucht = (VF.boxBucht && o.quer * (VF.boxSeite || VF_BOX_SEITE) > 0) ? VF.boxBucht.b[o.idx] : 0;
    if (p1) vfBoxDurchfahrt(o, bucht);   // v1.7.24: Box nur fuer Spieler 1
    // ManyLaps-Ausgabe: auf der Innenseite einer Kurve liegt kein Randstein - dort beginnt "neben der Bahn" an der Kante.
    if (VF.ohneKerbPts !== VF.pts) { VF.ohneKerb = vfOhneKerbBauen(VF.pts, VF.nrm); VF.ohneKerbPts = VF.pts; }
    const ohneKerb = !!(VF.ohneKerb && VF.ohneKerb[o.idx] && Math.sign(o.quer) === VF.ohneKerb[o.idx]);
    const ab = Math.abs(o.quer) > (ohneKerb ? vfHalbW() : vfHalbW() * 1.19) + bucht + VF_AUTO.B * 0.3;
    if (ab && !VF.abseits) VF.abseitsSeit = rennZeitJetzt();
    VF.abseits = ab;
    // Randstein (v1.2.62): der erhabene Stein links/rechts der Fahrbahn. Faehrt das Auto mit dem
    // Rand ueber ihn, rattert es und der Controller brummt.
    const q = Math.abs(o.quer);
    const kerbRand = vfHalbW() * 2 * 0.095;
    const kerb = !vfRandFlach() && !ab && !ohneKerb && q > vfHalbW() + bucht - VF_AUTO.B * 0.5 && q < vfHalbW() + bucht + kerbRand;   // v1.8.13: flacher Randstreifen = kein Stoss, kein Rattern
    VF.kerbJetzt = kerb;
    // v1.8.13: Randsteinseite relativ zum Auto (+1 rechts) fuer den Rad-Stoss des LibreCorsa-Zweispurmodells.
    if (kerb && VF.nrm[o.idx]) { const rh = VF.h * Math.PI / 180; VF.lcKerbSeite = Math.sign(o.quer) * Math.sign(VF.nrm[o.idx].x * Math.cos(rh) + VF.nrm[o.idx].y * Math.sin(rh)); } else VF.lcKerbSeite = 0;
    if (kerb && Math.abs(kmh) > 0.05) {
      if (VF.kerbSeit === undefined || rennZeitJetzt() - VF.kerbSeit > 70) {
        VF.kerbSeit = rennZeitJetzt();
        padRumble(0.3, 0.25, 55, 'kerb', nr);
        if (p1 && randsteinKlangAlt) vfRattern(0.10 + Math.min(0.10, Math.abs(kmh) / 40));
      }
    }
    if (p1) vfRandsteinTon(kerb, q, kmh);   // v1.3.39: dumpfes Rumpeln, je Bild (billig), blendet selbst aus
    if (ab) {
      // v1.8.70 (echte Strecke): Kies bremst immer stark, Asphalt- und Betonauslauf gar nicht (dort auch kein Zuruecksetzen),
      // Rasen wie bisher nach der Option.
      const bel = VF.gel ? vfGelBelag(VF.x, VF.y) : 0, hart = bel === 2 || bel === 3 || bel === VF_BELAG_BAHN;
      // v1.8.95 BESTELLT: "Standardmäßig sollen virtuelle Autos neben der Strecke nicht ausgebremst werden." Auch die Kiesbremse
      // der echten Strecken gehoert dazu: ohne den Schalter kein Tempoverlust, weder auf Rasen noch im Kies.
      const abBremse = vfAbseitsBremseAn();
      if (bel === 1) { if (abBremse) st.speedKmh *= Math.exp(-VF_KIES_BREMSE * dt); }
      else if (!hart && abBremse) st.speedKmh *= Math.exp(-VF_ABSEITS_BREMSE * dt);
      if (hart) VF.abseitsSeit = rennZeitJetzt();
      else if (vfZuruecksetzenAn() && rennZeitJetzt() - VF.abseitsSeit > VF_ABSEITS_ZURUECK_MS) vfZuruecksetzen();
    }
    return { physMs, ortMs };
  }
  // Kollision mit NPCs: Schaden, Abbremsen, Rumpeln; und Windschatten (dreckige Luft): dicht hinter
  // einem NPC in der Spur verliert das eigene Auto Grip vorn (wie dirtyAirLevel in 90-ghosts.js).
  // Seit v1.3.95 wertet die Kollision auch Derby (Health) und NPC-Knockout (Leben) aus.
  // ---- KOLLISION NACH ART VON LIBRECORSA (v1.5.11, WIP) --------------------------------------------------
  // BESTELLT: "virtuelles Fahren: Kollisionen wie in LibreCorsa". Bis 1.5.10 war es ein Kasten-Test ohne Wirkung auf
  // die Lage: das Tempo wurde halbiert, die Autos blieben ineinander stecken (Treffer nach Treffer alle 1,5 s).
  // Jetzt: (1) zwei gedrehte Kaesten (SAT) mit den echten Massen, (2) ein Stoss mit Impuls: aus der Annaeherung
  // entlang der Kontaktnormalen folgt eine Tempoaenderung, ein Seitenstoss (dyn.vy) und ein Giermoment (dyn.r) - ein
  // Treffer vorn dreht die Nase weg, einer hinten schiebt sie herum -, (3) Auseinanderschieben: das eigene Auto
  // wird bis zur Beruehrung herausgesetzt (die NPCs fahren auf der Schiene und bleiben, wo sie sind), (4) Schaden
  // nach Aufprallstaerke statt pauschal 10. Der NPC verliert etwas Tempo. Eine Wand gibt es im virtuellen Fahren
  // nicht (neben der Bahn wirkt die Abseitsbremse), dafuer ist hier nichts zu tun.
  const VF_STOSS_E = 0.25;            // Rueckfederung: 0 = klebt, 1 = voll elastisch
  const VF_STOSS_M = 0.6;             // Anteil des Impulses, den das eigene Auto aufnimmt (der NPC auf der Schiene ist "schwerer")
  const VF_KASTEN = 0.92;             // die Kaesten sind etwas kleiner als das gezeichnete Auto (Spiegel, Spoiler)
  // Zwei gleich grosse gedrehte Kaesten (Mittelpunkt, Kurs in Grad, Laenge L, Breite B). Rueckgabe: null oder
  // { pen, nx, ny }: Eindringtiefe und Normale, die vom ZWEITEN Kasten zum ERSTEN zeigt (in Streckeneinheiten).
  function vfKontakt(ax, ay, ah, bx, by, bh, L, B) {
    const hl = L * 0.5 * VF_KASTEN, hb = B * 0.5 * VF_KASTEN;
    const ra = ah * Math.PI / 180, rb = bh * Math.PI / 180;
    const fa = [Math.sin(ra), -Math.cos(ra)], la = [Math.cos(ra), Math.sin(ra)];
    const fb = [Math.sin(rb), -Math.cos(rb)], lb = [Math.cos(rb), Math.sin(rb)];
    const dx = bx - ax, dy = by - ay;
    let best = Infinity, bnx = 0, bny = 0;
    for (const a of [fa, la, fb, lb]) {
      const ext = (f, l) => hl * Math.abs(f[0] * a[0] + f[1] * a[1]) + hb * Math.abs(l[0] * a[0] + l[1] * a[1]);
      const abstand = dx * a[0] + dy * a[1];
      const ueber = ext(fa, la) + ext(fb, lb) - Math.abs(abstand);
      if (ueber <= 0) return null;
      if (ueber < best) { best = ueber; const sg = abstand > 0 ? -1 : 1; bnx = a[0] * sg; bny = a[1] * sg; }
    }
    return { pen: best, nx: bnx, ny: bny };
  }
  // Der Stoss selbst, rein gerechnet: eigenes Auto (Tempo kmhP, Kurs hP), NPC (kmhN, hN), Normale n vom NPC zum
  // eigenen Auto, vorn = Treffer in der vorderen Haelfte. Rueckgabe: neues Tempo, Seitenstoss und Giermoment des
  // eigenen Autos (Einheiten der Fahrdynamik: m/s und rad/s eines GT3) und die Annaeherung vn in m/s.
  function vfStossRechnen(kmhP, hP, kmhN, hN, nx, ny, vorn) {
    const k = vfPfadK(), c = REAL_SCALE / (100 * TRACK_UNITS_PER_CM);
    const rp = hP * Math.PI / 180, rn = hN * Math.PI / 180;
    const fp = [Math.sin(rp), -Math.cos(rp)], lp = [Math.cos(rp), Math.sin(rp)];
    const vp = [fp[0] * kmhP * k, fp[1] * kmhP * k], vn2 = [Math.sin(rn) * kmhN * k, -Math.cos(rn) * kmhN * k];
    const vn = -((vp[0] - vn2[0]) * nx + (vp[1] - vn2[1]) * ny);   // > 0: sie nahern sich
    if (!(vn > 0.02 * k)) return { kmhNeu: kmhP, dvy: 0, dr: 0, vnMs: 0 };
    const j = (1 + VF_STOSS_E) * vn * VF_STOSS_M;
    const dvx = nx * j, dvy = ny * j;
    const vfx = vp[0] + dvx, vfy = vp[1] + dvy;
    const dLong = (dvx * fp[0] + dvy * fp[1]), dLat = (dvx * lp[0] + dvy * lp[1]);
    const kmhNeu = (vfx * fp[0] + vfy * fp[1]) / k;
    const seite = vorn ? 1 : -1;
    const dr = Math.max(-0.9, Math.min(0.9, dLat * c * seite * 0.02));
    return { kmhNeu: kmhNeu, dvy: Math.max(-12, Math.min(12, dLat * c)), dr: dr, vnMs: vn * c, dLong: dLong };
  }
  // v1.5.16: der Schalter "Schaden bei Zusammenstoessen" (Optionen) gilt auch virtuell.
  function vfSchadenAn() { return typeof crashSchadenAn !== 'function' || crashSchadenAn(); }
  // v1.5.16 BESTELLT: "virtuelles Fahren: hierfuer sollen die aktuellen Renneinstellungen auch gelten". Renntyp und
  // Limit galten schon; jetzt auch das Startwetter (Regen mit nassem Griff, wie beim echten Fahren binaer), und
  // was virtuell (noch) nicht geht, sagt der Start einmal an, statt es still zu uebergehen.
  // v1.5: der einmalige Wetterwechsel der virtuellen Fahrt (Renneinstellung "Wetter ändert sich").
  function vfWetterEinmal() {
    VF.wxEinmalAt = null;
    if (typeof setWeather !== 'function') return;
    const nass = weather !== 'rain';
    setWeather(nass ? 'rain' : 'dry');
    showHudToast(nass ? t('Es fängt an zu regnen') : t('Es trocknet ab'));
  }
  function vfRennEinstellungen() {
    const fehlt = [];
    const wx = $('race-wx-start') ? $('race-wx-start').value : 'dry';
    VF.wetterVorher = typeof weather !== 'undefined' ? weather : null;
    if (wx !== 'rain') vfSchneeSetzen(false);   // v1.8.45: Schnee nur zusammen mit Regen als Startwetter
    if (wx === 'rain' && typeof setWeather === 'function') setWeather('rain');
    else if (wx === 'wechsel' && typeof wxWechselPlanen === 'function') {
      // v1.5: wechselhaft auch virtuell. Der Wetter-Takt (wxWechselTick, 70-race.js) laeuft unabhaengig vom
      // Rennen; er braucht nur raceWxStart und den ersten Wechselzeitpunkt. Beginn trocken wie im Rennen.
      raceWxStart = 'wechsel';
      if (typeof setWeather === 'function') setWeather('dry');
      wxWechselPlanen(false);
      VF.wxWechsel = true;
    } else if (wx === 'wechsel') fehlt.push(t('wechselhaftes Wetter'));
    // v1.5: "Wetter ändert sich" (einmaliger Wechsel) virtuell: im mittleren Drittel der Fahrzeit (ohne Zeitlimit
    // in den ersten 5 Minuten), geprueft in vfBild.
    VF.wxEinmalAt = null;
    if (wx !== 'wechsel' && typeof raceWxChange !== 'undefined' && raceWxChange) {
      const total = (VF.limit && (VF.modus === 'endurance' || VF.modus === 'qualifying' || VF.modus === 'practice')) ? VF.limit * 60000 : 5 * 60000;
      VF.wxEinmalAt = rennZeitJetzt() + total * (0.35 + (typeof wxZufall === 'function' ? wxZufall() : Math.random()) * 0.3);
    }
    // v1.7.4: Rennen der App (VF.extern, Start ueber konsoleLosfahren) haben fliegenden Start und Pflichtstopps selbst.
    if (!VF.extern && $('race-flying') && $('race-flying').checked) fehlt.push(t('fliegender Start'));
    if (!VF.extern && $('race-pit-required') && +$('race-pit-required').value > 0) fehlt.push(t('Pflichtboxenstopps'));
    if ($('race-zev') && $('race-zev').checked) fehlt.push(t('Zufallsevents'));
    if ($('race-auto-gelb') && $('race-auto-gelb').value && $('race-auto-gelb').value !== 'aus') fehlt.push(t('automatische Gelbe Flagge'));
    if (fehlt.length) {
      const text = t('Im virtuellen Fahren nicht verfügbar: {l}').replace('{l}', fehlt.join(', '));
      showHudToast(text);
      if (typeof log === 'function') log(text, 'info');
    }
    return fehlt;
  }
  // v1.5.86 BESTELLT: "Virtuelles-Fahren: Oben Knopf für Wetter einfügen". Schaltet sofort zwischen trocken und Regen
  // (die Regenfront zieht wie gewohnt auf bzw. ab). Ein von Hand gesetztes Wetter gilt: geplante Wechsel ("Wechselhaft",
  // "Wetter ändert sich") fallen fuer diese Fahrt weg. Beim Beenden kommt das Wetter von vorher zurueck
  // (vfRennEinstellungenZurueck). Der Knopf ist hell, solange es regnet.
  function vfWetterKnopf() {
    if (typeof setWeather !== 'function' || typeof weather === 'undefined') return;
    // v1.8.13: trocken -> Regen -> Schnee -> trocken (Schnee = Regen mit Flocken, siehe vfSchneeAn)
    const trocken = weather !== 'rain', schneit = !trocken && vfSchneeAn();
    if (VF.wxWechsel) { if (typeof wxWechselAt !== 'undefined') wxWechselAt = null; VF.wxWechsel = false; }
    VF.wxEinmalAt = null;
    let name;
    if (trocken) { vfSchneeSetzen(false); setWeather('rain'); name = 'Regen'; }
    else if (!schneit) { vfSchneeSetzen(true); name = 'Schnee'; }
    else { vfSchneeSetzen(false); setWeather('dry'); name = 'Trocken'; }
    showHudToast(t('Wetter') + ': ' + t(name));
  }
  // v1.7.4 BESTELLT: "virtuell moeglichst komplett verdrahten, sodass auch Meisterschaft und Challenges korrekt
  // klappen". Ein Rennen (nicht Training) auf der gebauten Bahn startet ueber das Rennen der App (konsoleLosfahren):
  // Startaufstellung, fliegender Start, Pflichtstopps, Wertung und Ergebnis wie beim echten Fahren. Training und die
  // freien Strecken (ohne Carrera-Teile) bleiben die eigene virtuelle Fahrt.
  function vfLosfahrenWahl() {
    const rennen = typeof raceMode !== 'undefined' && raceMode !== 'practice';
    const gebaut = !vfFreiWahl() && typeof currentTrackTiles !== 'undefined' && currentTrackTiles && currentTrackTiles.length >= 4;
    if (rennen && gebaut && !vfHubschrauber() && typeof konsoleLosfahren === 'function' && typeof fahrModusVirtuell === 'function' && fahrModusVirtuell()) {
      konsoleLosfahren();
      return true;
    }
    return virtuellStarten();
  }
  function vfRennEinstellungenZurueck() {
    if (VF.wxWechsel) { if (typeof wxWechselAt !== 'undefined') wxWechselAt = null; VF.wxWechsel = false; }
    VF.wxEinmalAt = null;
    if (VF.wetterVorher && typeof setWeather === 'function' && typeof weather !== 'undefined' && weather !== VF.wetterVorher) setWeather(VF.wetterVorher);
    VF.wetterVorher = null;
  }
  function vfVerkehr(dt) {
    const h = VF.h * Math.PI / 180;
    const fwdX = Math.sin(h), fwdY = -Math.cos(h), latX = Math.cos(h), latY = Math.sin(h);
    let dirty = 0;
    if (VF.kollisionsBis === undefined) VF.kollisionsBis = 0;
    const frist = (VF.modus === 'derby' || VF.modus === 'knockout') ? 600 : 1500;
    const vAbs = Math.abs(physEngine.state.speedKmh || 0);
    for (const npc of (VF.npcs || [])) {
      if (npc.koAus || npc.derbyAus || npc.raus) continue;
      // Bruecke (aus PR 4 von gnen54): einer oben, einer unten durch - kein Kontakt, kein Windschatten.
      if (VF.hoehe && Math.abs(vfHz(npc.x, npc.y, npc.h).z - vfHzSpieler().z) > 1.5) { npc.kontakt = false; continue; }
      const dx = npc.x - VF.x, dy = npc.y - VF.y;
      const long = dx * fwdX + dy * fwdY;
      const lat = dx * latX + dy * latY;
      if (long > 0 && Math.abs(lat) < 6) {
        const d = Math.hypot(dx, dy);
        if (d < 14) dirty = Math.max(dirty, Math.pow(1 - d / 14, 2));
      }
      // Grobe Vorauswahl, dann der Kastentest.
      if (Math.abs(long) > VF_AUTO.L * 1.6 || Math.abs(lat) > VF_AUTO.L * 1.6) { npc.kontakt = false; continue; }
      const k = vfKontakt(VF.x, VF.y, VF.h, npc.x, npc.y, npc.h, VF_AUTO.L, VF_AUTO.B);
      if (!k) { npc.kontakt = false; continue; }
      // Auseinanderschieben: jedes Bild, solange sie sich durchdringen. v1.7.4: Ist der NPC von hinten aufgefahren
      // (er liegt hinter dem Spieler), weicht ER: er faellt auf seiner Spur zurueck und nimmt Tempo raus; der Spieler
      // wird nur noch leicht geschoben. Sonst wie bisher (der NPC faehrt auf Schienen und schiebt).
      const npcHinten = long < -VF_AUTO.L * 0.25;
      if (npcHinten) {
        VF.x += k.nx * k.pen * 0.2; VF.y += k.ny * k.pen * 0.2;
        npc.s = (npc.s || 0) - k.pen * 0.8;
        if (npc.motor && npc.motor.state) npc.motor.state.speedKmh = Math.min(npc.motor.state.speedKmh || 0, vAbs * 0.9);
      } else { VF.x += k.nx * k.pen; VF.y += k.ny * k.pen; }
      const neuerKontakt = !npc.kontakt;
      npc.kontakt = true;
      if (neuerKontakt && physEngine.state.speedKmh > 0) {
        const st = vfStossRechnen(physEngine.state.speedKmh, VF.h, npc.kmh || 0, npc.h, k.nx, k.ny, long > 0);
        if (st.vnMs > 0) {
          const kmhAlt = physEngine.state.speedKmh;
          physEngine.state.speedKmh = Math.max(0, st.kmhNeu);
          if (!VF.dyn) VF.dyn = { vy: 0, r: 0 };
          VF.dyn.vy += st.dvy; VF.dyn.r += st.dr;
          vfDriftExtern(kmhAlt > 0 ? Math.max(0, st.kmhNeu) / kmhAlt : 1, st.dvy, st.dr);
          if (VF.dp) VF.dpKmh = physEngine.state.speedKmh;
          if (npc.motor && npc.motor.state) npc.motor.state.speedKmh = Math.max(0, (npc.motor.state.speedKmh || 0) * (1 - Math.min(0.3, st.vnMs * 0.012)));
          padRumble(Math.min(1, 0.2 + st.vnMs * 0.03), Math.min(1, 0.2 + st.vnMs * 0.03), 40, 'crash', 1);
          npc.stossMs = st.vnMs;
          if (typeof playCrashFxStaerke === 'function') playCrashFxStaerke(st.vnMs);   // v1.7.10: Crash-Ton bei Beruehrung
          vfUltraFunken((VF.x + npc.x) / 2, (VF.y + npc.y) / 2, 8 + st.vnMs * 3, Math.min(1, st.vnMs / 10));   // v1.7.26
          // v1.7.4: kraeftig von hinten angestossen (Spieler hinter dem NPC, schneller) -> der NPC fliegt raus.
          if (VF.modus !== 'derby' && VF.modus !== 'knockout' && long > VF_AUTO.L * 0.25 && Math.abs(lat) < VF_AUTO.B
              && st.vnMs >= VF_NPC_RAUS.vnMs && kmhAlt > (npc.kmh || 0)) {
            vfNpcRaus(npc, fwdX, fwdY, latX, latY, lat, kmhAlt);
          }
        }
      }
      if (rennZeitJetzt() >= VF.kollisionsBis && neuerKontakt) {
        VF.kollisionsBis = rennZeitJetzt() + frist;
        const ms = npc.stossMs || 0;
        if (VF.modus === 'derby') vfDerbyTreffer(npc, long, lat, vAbs);
        else if (VF.modus === 'knockout') vfKnockoutTreffer(npc, vAbs);
        else {
          // Schaden nach Aufprallstaerke (m/s eines GT3): leichtes Anstupsen 3 %, harter Aufprall bis 30 %.
          if (typeof damage === 'number' && vfSchadenAn()) damage = Math.min(100, damage + Math.min(30, 3 + ms * 0.9));
          showHudToast(t('Zusammenstoß'));
        }
      }
    }
    if (physEngine.state) physEngine.state.dirtyAir += (dirty - (physEngine.state.dirtyAir || 0)) * Math.min(1, (dt || 0) * 4);
  }
  // Derby: ein Treffer kostet Health. Stirbt ein Gegner, gibt es einen Kill (Ziel = VF.limit).
  function vfDerbyTreffer(npc, long, lat, v) {
    if (v < 0.2) return;                                            // im Stand zaehlt kein Treffer
    const schaden = Math.abs(lat) > Math.abs(long) ? 20 : 10;       // seitlich 20, frontal 10
    npc.derbyHealth = Math.max(0, npc.derbyHealth - schaden);
    VF.derbyHealth = Math.max(0, VF.derbyHealth - Math.ceil(schaden / 2));   // der Angreifer traegt weniger
    if (npc.derbyHealth <= 0 && !npc.derbyAus) {
      npc.derbyAus = true; npc.kmh = 0;
      VF.derbyKills += 1;
      showHudToast(t('Kill') + ' · ' + VF.derbyKills + (VF.limit > 0 ? '/' + VF.limit : ''));
      padRumble(0.6, 0.6, 60, 'kill', 1);
    } else if (VF.derbyHealth <= 0 && !VF.derbyTot) {
      VF.derbyTot = true;
      physEngine.state.speedKmh = 0; VF.dp = null;
      showHudToast(t('Dein Auto ist aus'));
    }
    vfDerbyPruefen();
  }
  function vfDerbyPruefen() {
    const npcsAlive = (VF.npcs || []).some((n) => !n.derbyAus);
    const playerAlive = !VF.derbyTot && VF.derbyHealth > 0;
    if (VF.limit > 0 && VF.derbyKills >= VF.limit) vfRennenEnde(t('Derby gewonnen') + ': ' + VF.derbyKills + ' ' + t('Kills'));
    else if (!npcsAlive && playerAlive) vfRennenEnde(t('Derby gewonnen: letzter auf der Bahn'));
    else if (!playerAlive && npcsAlive) vfRennenEnde(t('Derby verloren'));
    else if (!playerAlive && !npcsAlive) vfRennenEnde(t('Unentschieden'));
  }
  // NPC-Knockout: ein Treffer kostet dem Gegner ein Leben; der Spieler verliert eines neben der Bahn.
  function vfKnockoutTreffer(npc, v) {
    if (v < 0.2) return;
    npc.koLeben = Math.max(0, npc.koLeben - 1);
    if (npc.koLeben <= 0 && !npc.koAus) {
      npc.koAus = true; npc.kmh = 0;
      showHudToast(t('Gegner ausgeknockt') + ' · ' + t('Gegner übrig') + ': ' + vfKoGeisterZaehlen());
      padRumble(0.5, 0.5, 50, 'ko', 1);
    } else showHudToast(t('Treffer') + ' · ' + npc.koLeben + ' ' + t('Leben'));
    vfKnockoutPruefen();
  }
  function vfKoGeisterZaehlen() { return (VF.npcs || []).filter((n) => !n.koAus).length; }
  function vfKnockoutPruefen() {
    if (!vfKoGeisterZaehlen()) vfRennenEnde(t('Knockout gewonnen: alle Gegner aus'));
    else if (VF.koLeben <= 0) vfRennenEnde(t('Knockout verloren'));
  }
  function vfZuruecksetzen() {
    const p = VF.pts[VF.idx];
    VF.x = p.x; VF.y = p.y; VF.h = p.heading;
    // v1.6.27 (Issue #15): beim Hubschrauber setzt das Zuruecksetzen auch die Flughoehe zurueck.
    if (VF.hubschrauber) { VF.z = 0; VF.flug = null; VF.roll = 0; VF.pitch = 0; VF.hubLuft = false; }
    physEngine.state.speedKmh = 0;
    VF.abseits = false;
    VF.dyn = { vy: 0, r: 0 };
    VF.dp = null; VF.handbremse = false;   // v1.6.54 Drift
    VF.feder = null;
    if (VF.modus === 'knockout') {
      VF.koLeben = Math.max(0, VF.koLeben - 1);
      showHudToast(t('Leben verloren') + ' · ' + VF.koLeben);
      vfKnockoutPruefen();
      return;                 // die "zurueck"-Meldung wuerde die Lebensmeldung sonst ersetzen
    }
    showHudToast(t('Zurück auf die Bahn gesetzt'));
  }
  function vfRennenEnde(ergebnis) {
    if (VF.rennenEnde) return;
    VF.rennenEnde = true;
    const was = ergebnis || (VF.modus === 'laps' ? (Math.min(VF.runden, VF.limit) + ' ' + t('Runden'))
      : VF.modus === 'derby' ? VF.derbyKills + ' ' + t('Kills')
      : VF.modus === 'knockout' ? VF.koLeben + ' ' + t('Leben')
      : (VF.limit + ' min'));
    // Pflicht-Boxendurchfahrt (aus PR 4 von gnen54): je fehlender Durchfahrt die Zeitstrafe aus dem Renn-Setup.
    const fehlt = vfPflichtGilt() ? Math.max(0, vfPflichtBox() - (VF.boxDurch || 0)) : 0;
    const strafe = fehlt ? ' · ' + t('Pflicht-Boxendurchfahrt fehlt') + ': +' + fehlt * (typeof racePitPenaltyS === 'number' ? racePitPenaltyS : 10) + ' s' : '';
    showHudToast((ergebnis || (t('Rennen beendet') + ': ' + was)) + strafe);
    // v1.6.114 BESTELLT: "Rennen-Ende-Screen mit Ergebnissen wie beim echten Fahren". Die Daten jetzt sichern:
    // virtuellBeenden raeumt die Fahrt ab.
    const daten = { titel: ergebnis || (t('Rennen beendet') + ': ' + was), strafe,
      runden: (VF.zeitLauf && Array.isArray(VF.zeitLauf.runden) ? VF.zeitLauf.runden.slice() : []),
      beste: VF.beste, modus: VF.modus, zeitS: VF.modusZeit || 0, auto: typeof vfAutoName === 'function' ? vfAutoName(vfAutoWahl()) : '',
      strecke: typeof vfStreckeName === 'function' ? vfStreckeName() : '', feld: vfErgebnisFeld() };
    rennZeitTimeout(() => { if (VF.aktiv) { virtuellBeenden(); vfErgebnisZeigen(daten); } }, 1600);
  }
  // v1.7.95: Reihenfolge am Ende (gefahrener Weg: VF.weg bzw. npc.weg), damit die NPCs mit Namen im Ergebnis stehen -
  // ein NPC mit Drivatar unter dem Namen der Person, mit Helm (dvHelmHtml), dahinter sein Auto.
  function vfErgebnisFeld() {
    try {
      const npcs = (VF.npcs || []).filter((n) => n && !n.koAus && !n.derbyAus);
      if (!npcs.length || VF.modus === 'derby' || VF.modus === 'knockout') return null;
      const L = VF.npcRunde > 0 ? VF.npcRunde : 1;
      // v1.7.115: Boxenbesuche (Durchfahrten und Stopps) je Fahrer.
      const feld = [{ ich: true, name: t('Du'), auto: typeof vfAutoName === 'function' ? vfAutoName(vfAutoWahl()) : '', weg: VF.weg || 0, box: VF.boxDurch || 0 }];
      for (const n of npcs) {
        const auto = typeof vfAutoName === 'function' ? vfAutoName(n.auto) : String(n.auto || '');
        feld.push({ ich: false, name: n.dv && n.dv.x ? n.dv.x.fahrer : auto, auto: n.dv && n.dv.x ? auto : '', dv: !!(n.dv && n.dv.x), weg: n.weg || 0, box: n.boxDurch || 0 });
      }
      feld.sort((a, b) => b.weg - a.weg);
      return feld.map((x, i) => ({ pos: i + 1, name: x.name, auto: x.auto, dv: x.dv, ich: x.ich, rueck: i ? (feld[0].weg - x.weg) / L : 0, box: x.box }));
    } catch (e) { return null; }
  }
  function vfErgebnisHtml(d) {
    const e = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const beste = d.runden.filter((x) => x > 0).reduce((m, x) => (m === null || x < m ? x : m), null);
    const md = (typeof RACE_MODES !== 'undefined' && RACE_MODES[d.modus]) ? t(RACE_MODES[d.modus].label) : d.modus;
    let h = '<div class="vf-ergebnis"><div class="vf-erg-kopf"><b>' + e(md) + '</b> · ' + e(d.strecke) + ' · ' + e(d.auto) + '</div>'
      + '<div class="vf-erg-werte"><span>' + e(t('Runden')) + '<b>' + d.runden.length + '</b></span>'
      + '<span>' + e(t('Bestzeit')) + '<b>' + e(beste ? vfZeitAcc(beste, 3) : '–') + '</b></span>'
      + (d.zeitS ? '<span>' + e(t('Fahrzeit')) + '<b>' + e(vfZeitAcc(d.zeitS * 1000, 1)) + '</b></span>' : '') + '</div>';
    if (d.runden.length) {
      h += '<table class="vf-erg-tab"><tr><th>' + e(t('Runde')) + '</th><th>' + e(t('Rundenzeit')) + '</th></tr>';
      d.runden.slice(-12).forEach((ms, i) => {
        const nr = d.runden.length - Math.min(12, d.runden.length) + i + 1;
        h += '<tr' + (ms === beste ? ' class="vf-erg-beste"' : '') + '><td>' + nr + '</td><td>' + e(vfZeitAcc(ms, 3)) + '</td></tr>';
      });
      h += '</table>';
    }
    // v1.7.95: das Feld (mit Helm bei Drivataren).
    if (d.feld && d.feld.length > 1) {
      const dez = typeof lang !== 'undefined' && lang === 'en' ? '.' : ',';
      const mitBox = d.feld.some((x) => x.box > 0);   // v1.7.115: Spalte Box nur, wenn jemand in der Box war
      h += '<table class="vf-erg-tab vf-erg-feld"><tr><th>' + e(t('Pos.')) + '</th><th>' + e(t('Name')) + '</th><th>' + e(t('Rückstand')) + '</th>'
        + (mitBox ? '<th>' + e(t('Box')) + '</th>' : '') + '</tr>';
      d.feld.forEach((x) => {
        const name = x.dv && typeof dvHelmHtml === 'function' ? e(x.name) + dvHelmHtml(x.name, true) : e(x.name);
        h += '<tr' + (x.ich ? ' class="vf-erg-ich"' : '') + '><td>' + x.pos + '</td><td data-i18n-skip>' + name + (x.auto ? ' <span class="muted">' + e(x.auto) + '</span>' : '') + '</td><td>'
          + (x.pos === 1 ? '–' : '+' + x.rueck.toFixed(2).replace('.', dez) + ' ' + e(t('Rd.'))) + '</td>' + (mitBox ? '<td>' + (x.box || 0) + '</td>' : '') + '</tr>';
      });
      h += '</table>';
    }
    return h + '</div>';
  }
  function vfErgebnisZeigen(d) {
    if (typeof konsoleFrage !== 'function') return;
    konsoleFrage(t('Ergebnis'), d.titel + (d.strafe || ''), [[t('Nochmal'), () => { virtuellStarten(); }], [t('Schließen'), null]], false, vfErgebnisHtml(d));
  }
  // DIAGNOSE (temporaer, Latenz): misst die Quality-Teilpaesse (Schattenkarte, Umgebungskarte,
  // Bloom, Regen) einzeln, damit wir wissen, was auf dem Handy im Quality-Modus wirklich kostet.
  function vfPassZeit(key, fn) {
    if (!window.MT_DIAG) { fn(); return; }   // v1.5.158: ohne Diagnose keine Zeitmessung
    const P = window.MT_DIAG.vfP || (window.MT_DIAG.vfP = { sch: 0, bloom: 0, regen: 0, umw: 0 });
    const t0 = performance.now();
    fn();
    P[key] += performance.now() - t0;
  }
  // v1.6.60: die Szene (Flaechen, Autos, Hubschrauber, Rauch, NPCs, Geist) mit gegebener Projektion und Blick - fuer das
  // normale Bild (vfMalen) und fuer Augmented Reality (vfArMalen, 60e-ar.js, je Auge die Matrizen der Kamera).
  function vfSzeneMalen(gl, pv, blick, auge) {
    // v1.3.39: Boden, Fahrbahn und Randsteine mit Texturen (vorher Eckfarben in VF.bahn).
    vfFlaechenMalen(gl, pv, auge);
    gl.useProgram(VF.prog);
    if (!VF.loc) VF.loc = { m: gl.getUniformLocation(VF.prog, 'm'), w: gl.getUniformLocation(VF.prog, 'w'), nebel: gl.getUniformLocation(VF.prog, 'nebel'), alf: gl.getUniformLocation(VF.prog, 'alf'), sonne: gl.getUniformLocation(VF.prog, 'sonne'),
                            dunst: gl.getUniformLocation(VF.prog, 'dunst'), aug: gl.getUniformLocation(VF.prog, 'aug'),
                            p: gl.getAttribLocation(VF.prog, 'p'), c: gl.getAttribLocation(VF.prog, 'c'), pv: new Float32Array(16), w16: new Float32Array(16) };
    const L = VF.loc;
    for (let i = 0; i < 16; i++) L.pv[i] = pv[i];
    gl.uniformMatrix4fv(L.m, false, L.pv);
    vfTzSetzen(gl, L);
    gl.uniform1f(L.alf, 1.0);
    const zeichne = (pu, welt) => {
      for (let i = 0; i < 16; i++) L.w16[i] = welt[i];
      gl.uniformMatrix4fv(L.w, false, L.w16);
      gl.bindBuffer(gl.ARRAY_BUFFER, pu.b);
      gl.enableVertexAttribArray(L.p); gl.enableVertexAttribArray(L.c);
      gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
      gl.drawArrays(gl.TRIANGLES, 0, pu.n);
    };
    if (VF.boxStriche) {
      zeichne(VF.boxStriche, VF_EINS);
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    }
    vfUltraSpurenMalen(gl, L);   // v1.7.17: Reifenspuren (Ultra)
    vfUltraKiesMalen(gl, pv);   // v1.7.26: Kiesbetten
    vfUltraBodenMalen(gl, pv);   // v1.7.26: Kontaktschatten, Lichtkegel, Spiegelstreifen
    vfKontaktMalen(gl, pv);   // v1.7.81: Kontaktschatten unter den Autos auch in Quality
    // v1.5: Baeume (nur auf Rasen), vor den Autos. v1.6.60: in AR keine (die echte Umgebung ist zu sehen).
    if (VF.ar || VF.marker) { /* ohne Baeume */ }
    else if (VF.weh && VF.weh.prog) vfWehenMalen(gl, pv);
    else if (VF.baeume) {
      zeichne(VF.baeume, VF_EINS);
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    }
    if (VF.kbaum && !VF.ar && !VF.marker) vfKbaumMalen(gl, pv);   // v1.7.88: Low-Poly-Baeume (Szene, Deko)
    // v1.7.93: Mauern an der Strecke (eigener Puffer, beidseitig gezeichnet).
    if (VF.autoMauer) {
      const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
      zeichne(VF.autoMauer, VF_EINS);
      // v1.7.95: Gitter des Fangzauns, halbdurchsichtig, schreibt keine Tiefe.
      if (VF.autoMauerGitter) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        gl.uniform1f(L.alf, VF_AUTOMAUER.gitterAlf);
        zeichne(VF.autoMauerGitter, VF_EINS);
        gl.uniform1f(L.alf, 1.0); gl.depthMask(true); gl.disable(gl.BLEND);
      }
      if (cull) gl.enable(gl.CULL_FACE);
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    }
    // v1.7.64: Deko (Startampel, Mauer, Flutlicht, Tribuene), beidseitig gezeichnet.
    if (VF.deko) {
      const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
      zeichne(VF.deko, VF_EINS);
      if (VF.dekoLampen) { const an = VF.ampelAn || 0; for (let i = 0; i < 5; i++) { const pu = (i < an ? VF.dekoLampen.an : VF.dekoLampen.aus)[i]; if (pu) zeichne(pu, VF_EINS); } }
      if (VF.dekoLicht && typeof vfDekoLichtMalen === 'function') { if (cull) gl.enable(gl.CULL_FACE); vfDekoLichtMalen(gl, L, zeichne, blick); if (cull) gl.disable(gl.CULL_FACE); }
      if (cull) gl.enable(gl.CULL_FACE);
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    }
    // v1.7.34: Waende des Zimmers bzw. Leitplanken (Boden ohne Rasen), weit draussen.
    if (VF.waende && !VF.ar && !VF.marker) {
      const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
      zeichne(VF.waende, VF_EINS);
      if (cull) gl.enable(gl.CULL_FACE);
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    }
    const geistDa = !!(VF.geist && VF.geist.aktiv && VF.geist.an);
    // Ohne Modell (Kasten gewaehlt oder Modell noch nicht geladen) bleibt der blaue Kasten als Geist.
    // v1.6.48 (GEMELDET: Ruckeln im Performance-Modus nach ein paar Runden - ab Runde 2 faehrt der Geist): in Performance ist der
    // Geist die leichte blaue Kiste statt eines zweiten vollen Modells in zwei Durchgaengen.
    const geistModell = geistDa && VF.modell && VF.tprog && VF.grafik;
    if (geistDa && !geistModell) {
      if (!VF.geistAuto) VF.geistAuto = vfAutoBauen(gl, [0.45, 0.75, 1.0]);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(L.alf, 0.45);
      zeichne(VF.geistAuto, vfLage(VF.geist.x, VF.geist.y, VF.geist.h));
      gl.uniform1f(L.alf, 1.0);
      gl.disable(gl.BLEND);
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    }
    if (VF.flieger) {
      // v1.7.132: RC Flugzeug - Tore mit dem Farbprogramm, dann das Modell mit dem Auto-Shader (Lage aus vfFlugModellMatrizen).
      gl.uniform1f(L.alf, 1.0);
      if (VF.hubTore) { if (!VF.hubTorPuffer) VF.hubTorPuffer = vfHubTorPufferBauen(gl); zeichne(VF.hubTorPuffer, vfT(0, 0, 0)); }
      const M = VF.modell;
      if (M && VF.tprog && M.flugW) {
        gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
        vfModellZeichnen(gl, pv, blick, M, VF.tprog, VF.x, VF.y, VF.h, null, 0, 0, null, false, false, 1, 0, auge);
      } else {
        zeichne(VF.auto, vfHubLage(VF.x, VF.y, VF.h, VF.z || 0, VF.roll || 0, VF.pitch || 0));
        gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
      }
    } else if (VF.hubschrauber) {
      // RC Stunt Copter: Rumpf mit der Fluglage (Hoehe, Schraeglage, Nicken), darueber der drehende Hauptrotor.
      gl.uniform1f(L.alf, 1.0);
      if (VF.hubWrack) {
        // v1.7.95: Wrack - jedes Teil mit seiner eigenen Lage (beidseitig, Bruchkanten sind offen).
        const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
        for (const T of VF.hubWrack.teile) zeichne(T.pu, vfHubWrackMatrix(T));
        if (cull) gl.enable(gl.CULL_FACE);
      } else {
      const welt = vfHubLage(VF.x, VF.y, VF.h, VF.z || 0, VF.roll || 0, VF.pitch || 0);
      zeichne(VF.auto, welt);
      if (VF.hubRotor) zeichne(VF.hubRotor, vfMal(welt, vfRy(VF.rotor || 0)));
      if (VF.hubHeck) zeichne(VF.hubHeck, vfKette(welt, vfT(0, VF_HUB_HECK_NABE[0], VF_HUB_HECK_NABE[1]), vfRx(VF.heckRotor || 0),
        vfT(0, -VF_HUB_HECK_NABE[0], -VF_HUB_HECK_NABE[1])));
      }
      if (VF.hubTore) { if (!VF.hubTorPuffer) VF.hubTorPuffer = vfHubTorPufferBauen(gl); zeichne(VF.hubTorPuffer, vfT(0, 0, 0)); }
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    } else if (VF.modell && VF.tprog) { vfModellMalen(gl, pv, blick, auge); vfSplitAndererMalen(gl, pv, blick, auge); }
    else {
      zeichne(VF.auto, vfLage(VF.x, VF.y, VF.h));
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    }
    // v1.6.27: Drift-Rauch (halbdurchsichtig, schreibt keine Tiefe), mit dem Farbprogramm. v1.7.17: in Ultra als Sprites.
    if (VF.rauch && VF.rauch.length && !vfUltraRauchMalen(gl, pv, blick, auge)) {
      gl.useProgram(VF.prog);
      if (!VF.rauchPuffer) VF.rauchPuffer = vfRauchPufferBauen(gl);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      const tz = vfTz();   // v1.7.95: Staub (p.farbe) ueber die Sonnenfarbe eingefaerbt
      for (const p of VF.rauch) {
        const u = p.t / p.leben, s = p.s0 + (p.s1 - p.s0) * Math.sqrt(u);
        gl.uniform1f(L.alf, p.a0 * (1 - u) * Math.min(1, u * 8));
        if (p.farbe) gl.uniform3f(L.sonne, tz.sonne[0] * p.farbe[0] * 1.3, tz.sonne[1] * p.farbe[1] * 1.3, tz.sonne[2] * p.farbe[2] * 1.3);
        zeichne(VF.rauchPuffer, vfKette(vfT(p.x, p.y, p.z), vfRy(p.dreh + u), vfS(s, s * (p.staub ? 0.6 : 0.8), s)));
        if (p.farbe) gl.uniform3f(L.sonne, tz.sonne[0], tz.sonne[1], tz.sonne[2]);
      }
      gl.uniform1f(L.alf, 1.0);
      gl.depthMask(true); gl.disable(gl.BLEND);
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    }
    // NPCs: ihre eigenen Modelle an ihren Stellen.
    if (VF.npcs && VF.tprog) {
      for (const npc of VF.npcs) {
        if (!npc.modell) continue;
        // Neigung 1x: "Neigung sichtbar" gilt nur fuer das eigene Auto (v1.2.32 GEMELDET: "sollte auf
        // Stufe 1 sein"). Bremslicht, wenn das Fahrzeugmodell des NPC bremst.
        vfModellZeichnen(gl, pv, blick, npc.modell, VF.tprog, npc.x, npc.y, npc.h, npc.feder, npc.lenkWinkel, npc.raddreh, VF.radModell, true,
          !!(npc.motor && npc.motor.outputs && npc.motor.outputs.lights && npc.motor.outputs.lights.brake), VF_NPC_NEIGUNG, 0, auge, undefined, vfNpcBoxAnim(npc));
      }
    }
    vfUltraFxMalen(gl, pv, blick, auge);   // v1.7.26: Funken, Gischt, Glut
    // v1.5.84: der Geist als durchscheinende Kopie des gewaehlten Autos, nach allen undurchsichtigen Autos.
    if (geistModell) vfGeistMalen(gl, pv, blick, auge);
  }
  function vfMalen() {
    const gl = VF.gl, cv = VF.cv;
    if (gl.isContextLost()) return;   // webglcontextlost beendet die Fahrt (virtuellStarten)
    // v1.6.67: Marker-AR (60f-ar-marker.js): Kamerabild dahinter, Pose aus dem Marker.
    if (VF.marker) { if (typeof vfMkMalen === 'function') vfMkMalen(); return; }
    // v1.6.60: Augmented Reality zeichnet in die Ebene der AR-Sitzung (60e-ar.js), nicht in die Leinwand.
    if (VF.ar) { if (VF.ar.frame && typeof vfArMalen === 'function') vfArMalen(VF.ar.frame); return; }
    // Handy (Touch): hoechstens 1,25-fache Aufloesung - die Pixelzahl ist auf dem Handy der teuerste Teil.
    // Quality (v1.3.113) darf mehr Pixel: bis 1,5 auf Touch, bis 2 auf Desktop.
    const qPix = VF.grafik && vfWacheStufe() < 2;   // v1.5: die Bildraten-Wache nimmt ab Stufe 2 die Quality-Aufloesung
    const dpr = Math.min(navigator.maxTouchPoints > 0 ? (vfUltraAn() ? 2 : qPix ? 1.5 : 1.25) : (qPix ? 2 : 1.5), window.devicePixelRatio || 1);   // v1.7.17: Ultra bis 2x
    const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h);
    const tzH = vfTz().horizont;
    gl.clearColor(tzH[0], tzH[1], tzH[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // Himmel: Vollbild-Quad, Farbverlauf im WELTRAUM (horizontfolgend beim Umsehen). Ganz hinten.
    if (!VF.himmelProg) { VF.himmelProg = vfProgrammHimmel(gl); VF.himmel = vfHimmel(gl); }
    // v1.7.24: geteilter Bildschirm (zwei Gamepads) - links Spieler 1, rechts Spieler 2, je mit eigener Kamera.
    if (VF.p2) {
      const hw = Math.floor(w / 2);
      vfSpiegelRahmen(null);
      gl.enable(gl.SCISSOR_TEST);
      try {
        gl.viewport(0, 0, hw, h); gl.scissor(0, 0, hw, h);
        vfAnsichtMalen(gl, 0, hw, h, false, true, true);
        vfSplitTausch();
        try { gl.viewport(hw, 0, w - hw, h); gl.scissor(hw, 0, w - hw, h); vfAnsichtMalen(gl, hw, w - hw, h, false, false, true); }
        finally { vfSplitTausch(); }
      } finally { gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, w, h); }
      return;
    }
    // Fotolook (Ultra, 60l-foto.js): Szene in einen eigenen Puffer mit Tiefe, danach Verdeckung, Spiegelung, Linse.
    if (vfFotoAn()) {
      const F = vfFotoZiel(gl, w, h);
      if (F) {
        VF.zielFb = F.S.fb; VF.fotoKam = null;
        gl.bindFramebuffer(gl.FRAMEBUFFER, F.S.fb);
        gl.viewport(0, 0, F.W, F.H);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        try { vfAnsichtMalen(gl, 0, F.W, F.H, true, true, false, true); if (VF.fotoKam) vfFotoMaske(gl, F, VF.fotoKam.pv); }
        finally { VF.zielFb = null; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.colorMask(true, true, true, true); }
        vfPassZeit('foto', () => { try { vfFotoNach(gl, F, w, h); } catch (e) { VF.fotoKaputt = true; VF.foto = null; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); log('Virtuell: Fotolook aus (' + e.message + ').', 'info'); } });
        // v1.7.116: kein zweiter Bloom ueber dem Lichthof des Fotolooks (60l-foto.js).
        if (VF.fotoKam) vfUltraBlendung(VF.fotoKam.k);
        try { vfSpiegelMalen(gl, w, h); } catch (e) { vfSpiegelRahmen(null); gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, w, h); }
        return;
      }
    }
    vfAnsichtMalen(gl, 0, w, h, true, true, false);
  }
  // v1.7.24: eine Ansicht (ganzes Bild oder eine Haelfte ab x0): Kamera, Himmel, Schatten, Szene, Regen. voll = ganzes
  // Bild (dann auch Leuchten und Spiegel), erste = erste Ansicht des Bildes (Umgebungskarte), schere = Scissor ist an.
  function vfAnsichtMalen(gl, x0, w, h, voll, erste, schere, foto) {
    let k = vfKamera(VF.dtBild || 0.016);
    // v1.6.44 (gnen54, bb07959): waagerechter Bildwinkel (auto.json "haube": fovH) in den senkrechten fuer das aktuelle
    // Seitenverhaeltnis - so bleibt die Breite des Blicks auf jedem Schirm gleich.
    if (k.fovH && VF.cv) k.fov = 2 * Math.atan(Math.tan(k.fovH * Math.PI / 360) / Math.max(0.2, w / Math.max(1, h))) * 180 / Math.PI;
    // v1.3.124 Studienmodus: festes Sichtfeld aus Bildschirmgroesse und Sitzabstand.
    if (VF_STUDIE) { const sf = vfStudieFov(); if (sf) k.fov = sf; }
    else k = vfKameraEffekt(k, VF.dtBild || 0.016);
    VF.augeJetzt = k.auge;
    // v1.5.94 (G2): Umgebungskarte fuer den Lack (nur Quality-Autoshader), alle 2 s neu (Wolken, Regen).
    if (erste && VF.tprog && VF.tprog.qual && vfWacheStufe() < 1) {
      if (schere) gl.disable(gl.SCISSOR_TEST);
      vfPassZeit('umw', () => {
        try { vfUmweltMalen(gl, VF.dtBild || 0.016); } catch (e) { VF.umw = null; VF.umwKaputt = true; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, VF.zielFb || null);
        gl.viewport(x0, 0, w, h);
      });
      if (schere) { gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, 0, w, h); }
    }
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(VF.himmelProg.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, VF.himmel.b);
    gl.enableVertexAttribArray(VF.himmelProg.ap);
    gl.vertexAttribPointer(VF.himmelProg.ap, 3, gl.FLOAT, false, 12, 0);
    // Kamera-Basis fuer die Weltraum-Blickrichtung (v1.3.124), als Zahlen statt Arrays je Bild.
    {
      const ob = k.oben || VF_OBEN;
      let fx = k.ziel[0] - k.auge[0], fy = k.ziel[1] - k.auge[1], fz = k.ziel[2] - k.auge[2];
      let l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
      let rx = fy * ob[2] - fz * ob[1], ry = fz * ob[0] - fx * ob[2], rz = fx * ob[1] - fy * ob[0];
      l = Math.hypot(rx, ry, rz) || 1; rx /= l; ry /= l; rz /= l;
      const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
      const th = Math.tan((k.fov * Math.PI / 180) / 2);
      gl.uniform3f(VF.himmelProg.right, rx, ry, rz);
      { const z = vfTz(); gl.uniform3f(VF.himmelProg.horizont, z.horizont[0], z.horizont[1], z.horizont[2]); gl.uniform3f(VF.himmelProg.zenit, z.zenit[0], z.zenit[1], z.zenit[2]); }
      gl.uniform3f(VF.himmelProg.up, ux, uy, uz);
      gl.uniform3f(VF.himmelProg.fwd, fx, fy, fz);
      gl.uniform2f(VF.himmelProg.halb, th * w / Math.max(1, h), th);
      // v1.5: Wolken (Bewoelkung mittel, im Regen dichter und grauer), Zeit fuer das Ziehen.
      vfHimmelWetter(gl, VF.himmelProg);   // v1.7.70: Bewoelkung, Nacht
      gl.uniform1f(VF.himmelProg.zeit, (performance.now() / 1000) % 10000);
      { const d = VF.dunstF || vfTz().horizont; gl.uniform3f(VF.himmelProg.dunst, d[0], d[1], d[2]); }
      gl.uniform1f(VF.himmelProg.umwelt, 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, VF.himmel.n);
    gl.disableVertexAttribArray(VF.himmelProg.ap);
    gl.enable(gl.DEPTH_TEST);
    const blick = vfBlick(k.auge, k.ziel, k.oben || VF_OBEN);
    const pv = vfMal(vfPerspektive(k.fov * Math.PI / 180, w / Math.max(1, h), k.nah, k.fern || vfFern()), blick);
    if (foto) VF.fotoKam = { k, blick, pv, fov: k.fov, nah: k.nah, fern: k.fern || vfFern(), auge: k.auge, haube: vfKameraId() === 'haube' };
    if ((VF.frei && VF.frei.himmel === 'baeume') || VF.himmelRaum) { try { vfHimmelBaeumeMalen(gl, pv, k.auge); } catch (e) { VF.himBaeume = { gl, kaputt: true }; } }   // v1.8.45
    // v1.3.113 Quality: echte Schatten aus der Schattenkarte (Spielerauto + NPCs), vor dem Boden.
    // v1.5.140: Die Schattenkarte wird wieder jedes Bild gerendert. (1.5.139 rendert sie nur jedes 2. Bild,
    // das liess den Schatten 1 Bild "nachziehen" -> Flackern bei schnellen Bewegungen.) Die GPU-Last wird
    // stattdessen ueber die Aufloesung geregelt: vfSchattenBauen nutzt 512 auf Touch, 1024 auf Desktop (v1.5.141).
    if (VF.grafik && VF.schatte && VF.schatteProg && vfWacheStufe() < 1) {
      if (schere) gl.disable(gl.SCISSOR_TEST);
      vfPassZeit('sch', () => {
        VF.schM = vfSchattenMatrix([VF.x, VF.gel ? vfHzSpieler().z : 0, VF.y]);   // v1.8.70: Mitte auf der Hoehe des Autos
        vfSchattenPass(gl);
        gl.bindFramebuffer(gl.FRAMEBUFFER, VF.zielFb || null);
        gl.viewport(x0, 0, w, h);
      });
      if (schere) { gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, 0, w, h); }
    }
    vfSzeneMalen(gl, pv, blick, k.auge);
    if (foto) { vfPassZeit('regen', () => { try { vfRegenMalen(gl, pv, k.auge, VF.dtBild || 0.016); } catch (e) { VF.regen = null; } }); return; }   // Fotolook: Rest in vfMalen
    // v1.5 (Quality): Bloom auf das fertige Bild, vor dem Regen. Scheitert er einmal, bleibt er fuer die Fahrt aus.
    if (voll && vfBloomAn()) vfPassZeit('bloom', () => { try { vfBloomMalen(gl, w, h); } catch (e) { VF.bloomKaputt = true; VF.bloom = null; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); log('Virtuell: Bloom aus (' + e.message + ').', 'info'); } });
    // v1.7.26 (Ultra): Tiefenunschaerfe in den Kameras am Rand, Blendung Richtung Sonne.
    // v1.7.43 BESTELLT: "Und das Verschwimmen wegmachen, was bei einigen Kamera-Perspektiven da ist im Ultra-Modus" - die
    // Tiefenunschaerfe (TV- und Randkameras, vfUltraDofMalen) ist aus; die Blendung bleibt.
    if (voll) vfUltraBlendung(k);
    // v1.5.19: Regen zuletzt (durchsichtig, ohne Tiefe zu schreiben).
    vfPassZeit('regen', () => { try { vfRegenMalen(gl, pv, k.auge, VF.dtBild || 0.016); } catch (e) { VF.regen = null; } });
    if (voll) { try { vfSpiegelMalen(gl, w, h); } catch (e) { vfSpiegelRahmen(null); gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, w, h); } }
    }
  // ---- RUECKSPIEGEL (aus PR 4 von gnen54, Idee von Luke) -----------------------------------------------
  // Nur in der Kamera "Motorhaube" und nur, wenn in der Garage eingeschaltet (jeder Spiegel zeichnet die Szene ein
  // weiteres Mal). Alle Autos ausser dem offenen Spider: ein Innenspiegel als SCHMALER Streifen ganz oben am
  // Bildrand, mittig (BESTELLT: "nur ein schmaler Streifen ganz oben"). Der Spider behaelt seine zwei kleinen
  // Aussenspiegel unten links und rechts. Je Spiegel ein Bildausschnitt (Viewport + Scissor), die Szene von der
  // Spiegelstelle nach hinten, waagerecht gespiegelt (Projektion mit x mal -1). Der Rahmen ist HTML ueber dem Bild.
  const VF_SPIEGEL_STORE = 'omegasim-vf-spiegel';
  // gnen54 (09.12.2026): drei Stufen - 'aus', 'an' (Innenspiegel, wie bisher gespeichert) und 'aussen' (zwei runde
  // Aussenspiegel links und rechts am Bildrand, bei allen Autos). BESTELLT: "Option, entweder mit Rueckspiegel oder mit
  // Aussenspiegel zu fahren", "bei allen Fahrzeugen diese kleinen runden Aussenspiegel".
  function vfSpiegelArt() { try { const v = localStorage.getItem(VF_SPIEGEL_STORE); return v === 'an' ? 'innen' : v === 'aussen' ? 'aussen' : null; } catch (e) { return null; } }
  function vfSpiegelAn() { return !!vfSpiegelArt(); }
  const VF_SPIEGEL_WINKEL = 12;     // Aussenspiegel: Grad nach aussen gedreht
  const VF_SPIEGEL_FOV = 26;        // Aussenspiegel: senkrechter Bildwinkel
  const VF_INNENSPIEGEL_FOVH = 46;  // Innenspiegel: waagerechter Bildwinkel (der senkrechte folgt aus dem Streifen)
  // Lage der Spiegel in Bildpunkten der Leinwand (x, y von unten links, Breite, Hoehe), rein fuer den Selbsttest.
  // gnen54 (09.12.2026): wahlweise zwei runde Aussenspiegel wie beim echten Kaefer statt Innenspiegel.
  // BESTELLT: "im Seitenblick den Spiegel, damit ich erkennen kann, ob von hinten ein Fahrzeug kommt" - "rund".
  function vfSpiegelRechtecke(w, h, auto, dpr, art) {
    if ((art || vfSpiegelArt()) === 'aussen') {
      // 09.12.: weit aussen, ein Drittel ragt ueber den Bildrand ("koennen ruhig nur 2/3 zu sehen sein").
      const d = Math.round(Math.min(w * 0.15, h * 0.30)), y0 = Math.round(h * 0.16), raus = Math.round(d / 3);
      return [{ art: 'links', q: [-raus, y0, d, d], sg: 1, rund: true }, { art: 'rechts', q: [w - d + raus, y0, d, d], sg: -1, rund: true }];
    }
    if (auto !== 'spider') {
      const sw = Math.round(Math.min(w * 0.36, h * 1.1));
      const sh = Math.round(Math.max(16 * (dpr || 1), Math.min(h * 0.085, sw * 0.18)));
      return [{ art: 'innen', q: [Math.round((w - sw) / 2), h - sh, sw, sh] }];
    }
    const sw = Math.round(Math.min(w * 0.17, h * 0.34) * 0.8), sh = Math.round(sw * 0.6);
    const y0 = Math.round(h * 0.15), rand = Math.max(10, Math.round(w * 0.018));
    return [{ art: 'links', q: [rand, y0, sw, sh], sg: 1 }, { art: 'rechts', q: [w - rand - sw, y0, sw, sh], sg: -1 }];
  }
  // Spiegel und Rahmen erst ab deutlichem Umsehen ausblenden (15 Grad): schon 2 Grad (ein Stick, der nicht ganz in
  // die Mitte zurueckfaellt) liessen sie sonst verschwinden (aus PR 4 von gnen54).
  function vfKameraWeitGedreht() { const D = vfDreh(), w = 15 * Math.PI / 180; return Math.abs(D.g) > w || Math.abs(D.n) > w; }
  function vfSpiegelSichtbar() {
    return vfSpiegelAn() && vfKameraId() === 'haube' && !!(VF.modell && VF.tprog) && !VF.laedt && !vfKameraWeitGedreht();
  }
  // Rahmen als HTML (je Spiegel ein div.vf-spiegel), null = alle weg.
  function vfSpiegelRahmen(liste) {
    const da = VF.spiegelRahmen && VF.spiegelRahmen.every((e) => e.isConnected) ? VF.spiegelRahmen : null;
    if (!liste) { if (VF.spiegelRahmen) VF.spiegelRahmen.forEach((e) => e.remove()); VF.spiegelRahmen = null; return; }
    let r = da && da.length === liste.length ? da : null;
    if (!r) {
      if (VF.spiegelRahmen) VF.spiegelRahmen.forEach((e) => e.remove());
      r = VF.spiegelRahmen = liste.map((s) => {
        const e = document.createElement('div');
        e.className = 'vf-spiegel vf-spiegel-' + s.art + (s.rund ? ' vf-spiegel-rund' : '');
        e.setAttribute('aria-hidden', 'true');
        (VF.cv.parentNode || document.body).insertBefore(e, VF.cv.nextSibling);
        return e;
      });
    }
    const dpr = VF.cv.width / Math.max(1, VF.cv.clientWidth);
    liste.forEach((s, i) => {
      const q = s.q, e = r[i];
      const l = VF.cv.offsetLeft + q[0] / dpr, o = VF.cv.offsetTop + (VF.cv.height - q[1] - q[3]) / dpr;
      const m = [l, o, q[2] / dpr, q[3] / dpr].map((x) => x.toFixed(1) + 'px').join(' ');
      if (e.dataset.mass !== m) {
        e.dataset.mass = m;
        e.style.left = l.toFixed(1) + 'px'; e.style.top = o.toFixed(1) + 'px';
        e.style.width = (q[2] / dpr).toFixed(1) + 'px'; e.style.height = (q[3] / dpr).toFixed(1) + 'px';
      }
    });
  }
  // Runder Spiegel (gnen54): die Ecken ausserhalb des Kreises bekommen die Tiefe 0 (nichts wird dort
  // gemalt, das Fahrbild bleibt stehen), der Kreis die Hintergrundfarbe; danach malt die Szene nur im Kreis.
  function vfSpiegelRundMaske(gl, farbe) {
    if (!VF.spiegelMaske || VF.spiegelMaske.gl !== gl) {
      const p = gl.createProgram();
      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, 'attribute vec2 a; uniform float z; void main(){ gl_Position = vec4(a, z, 1.0); }'));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, 'precision mediump float; uniform vec4 c; void main(){ gl_FragColor = c; }'));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const ecken = [], n = 12;
      [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([ex, ey], k) => {
        for (let i = 0; i < n; i++) {
          const w0 = (k + i / n) * Math.PI / 2, w1 = (k + (i + 1) / n) * Math.PI / 2;
          ecken.push(ex, ey, Math.cos(w0), Math.sin(w0), Math.cos(w1), Math.sin(w1));
        }
      });
      const quad = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ecken.concat(quad)), gl.STATIC_DRAW);
      VF.spiegelMaske = { gl, p, buf, a: gl.getAttribLocation(p, 'a'), z: gl.getUniformLocation(p, 'z'), c: gl.getUniformLocation(p, 'c'), nEcken: ecken.length / 2 };
    }
    const M = VF.spiegelMaske;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(M.p); gl.bindBuffer(gl.ARRAY_BUFFER, M.buf);
    gl.enableVertexAttribArray(M.a); gl.vertexAttribPointer(M.a, 2, gl.FLOAT, false, 8, 0);
    const cull = gl.isEnabled(gl.CULL_FACE); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.colorMask(false, false, false, false); gl.depthMask(true); gl.depthFunc(gl.ALWAYS);
    gl.uniform1f(M.z, -1); gl.uniform4f(M.c, 0, 0, 0, 1);
    gl.drawArrays(gl.TRIANGLES, 0, M.nEcken);
    gl.colorMask(true, true, true, true); gl.depthMask(false); gl.depthFunc(gl.LESS);
    gl.uniform1f(M.z, 0.999); gl.uniform4f(M.c, farbe[0], farbe[1], farbe[2], 1);
    gl.drawArrays(gl.TRIANGLES, M.nEcken, 6);
    gl.depthMask(true); if (cull) gl.enable(gl.CULL_FACE);
  }
  function vfSpiegelMalen(gl, w, h) {
    if (!vfSpiegelSichtbar()) { if (VF.spiegelRahmen) vfSpiegelRahmen(null); return; }
    const d = VF.modell.d, s = VF_EINHEITEN_JE_M, Hz = vfHzSpieler();
    const r = VF.h * Math.PI / 180, fx = Math.sin(r), fz = -Math.cos(r), lx = fz, lz = -fx;
    const dpr = VF.cv.width / Math.max(1, VF.cv.clientWidth);
    const auto = vfAutoWahl(), liste = vfSpiegelRechtecke(w, h, auto, dpr);
    const hb = VF.modell.meta && VF.modell.meta.haube, sp = VF.modell.meta && VF.modell.meta.spiegel;
    const tzH = vfTz().horizont;
    gl.enable(gl.SCISSOR_TEST);
    try {
      for (const S of liste) {
        const q = S.q;
        gl.viewport(q[0], q[1], q[2], q[3]); gl.scissor(q[0], q[1], q[2], q[3]);
        if (S.rund) vfSpiegelRundMaske(gl, tzH);
        else { gl.clearColor(tzH[0], tzH[1], tzH[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
        let auge, ziel, pr;
        const asp = q[2] / Math.max(1, q[3]);
        if (S.art === 'innen') {
          // Blick vom Dach am Heck nach hinten; das eigene Auto wird nicht gemalt (saesse sonst als Dach im Bild).
          const hinten = (d.laenge / 2 + 0.05) * s, hoch = ((hb ? hb.hoch : 1.0) + 0.05) * s;
          auge = [VF.x - fx * hinten, hoch + Hz.z, VF.y - fz * hinten];
          ziel = [auge[0] - fx * 30, hoch + Hz.z - 0.5 - Math.tan(Hz.p) * 30, auge[2] - fz * 30];
          const fovy = 2 * Math.atan(Math.tan(VF_INNENSPIEGEL_FOVH * Math.PI / 360) / asp);
          pr = vfPerspektive(fovy, asp, 0.3, 900);
        } else {
          // Aussenspiegel (Spider): an der Spiegelstelle des Modells (auto.json "spiegel"), sonst aus der Haube.
          const vor = (sp && typeof sp.vor === 'number' ? sp.vor : (hb ? hb.vor : 0.75) - 0.25) * s;
          const hoch = (sp && typeof sp.hoch === 'number' ? sp.hoch : (hb ? hb.hoch : 1.0) - 0.12) * s;
          const seite = (sp && typeof sp.seite === 'number' ? sp.seite : d.breite / 2 + 0.06) * s;
          // 09.12.: runde Aussenspiegel weiter und tiefer, damit der Nahbereich neben dem Auto drin ist
          const wi = (S.rund ? 16 : VF_SPIEGEL_WINKEL) * Math.PI / 180, sg = S.sg;
          auge = [VF.x + fx * vor + lx * seite * sg, hoch + Hz.z, VF.y + fz * vor + lz * seite * sg];
          const bx = -fx * Math.cos(wi) + lx * sg * Math.sin(wi), bz = -fz * Math.cos(wi) + lz * sg * Math.sin(wi);
          ziel = [auge[0] + bx * 30, hoch + Hz.z - (S.rund ? 2.2 : 0.6) - Math.tan(Hz.p) * 30, auge[2] + bz * 30];
          pr = vfPerspektive((S.rund ? 40 : VF_SPIEGEL_FOV) * Math.PI / 180, asp, 0.3, 900);
        }
        for (let k = 0; k < 4; k++) pr[k * 4] = -pr[k * 4];          // waagerecht spiegeln
        const blick = vfBlick(auge, ziel, VF_OBEN);
        const pv = vfMal(pr, blick);
        vfFlaechenMalen(gl, pv, auge);
        if (S.art !== 'innen') vfModellMalen(gl, pv, blick, auge);
        for (const npc of (VF.npcs || [])) {
          if (!npc.modell || npc.koAus || npc.derbyAus) continue;
          vfModellZeichnen(gl, pv, blick, npc.modell, VF.tprog, npc.x, npc.y, npc.h, npc.feder, npc.lenkWinkel, npc.raddreh, VF.radModell, true,
            !!(npc.motor && npc.motor.outputs && npc.motor.outputs.lights && npc.motor.outputs.lights.brake), VF_NPC_NEIGUNG, 0, auge, undefined, vfNpcBoxAnim(npc));
        }
      }
    } finally {
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, w, h);
    }
    vfSpiegelRahmen(liste);
  }
  // ---- BLOOM (v1.5, Quality, Plan Paket 4) -------------------------------------------------------------------
  // Helles (Scheinwerfer, Glanzlichter, Ruecklichter) strahlt leicht ueber. Die Szene bleibt im Bildschirm-Puffer
  // (mit Kantenglaettung, die ein eigener Framebuffer in WebGL1 nicht haette); kopiert wird das fertige Bild
  // (copyTexSubImage2D), daraus mit viertel Aufloesung nur das fast Weisse (Luminanz ueber VF_BLOOM.schwelle, so
  // bleiben Himmel und heller Boden aussen vor), zweimal weichgezeichnet und additiv daraufgelegt. Vor dem Regen.
  // Die Bildraten-Wache nimmt ihn ab Stufe 1 weg (zusammen mit den Schatten).
  const VF_BLOOM = { schwelle: 0.86, staerke: 0.65, teiler: 4 };
  function vfBloomProgramm(gl, frag) {
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 vuv; void main(){ vuv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }'));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, 'precision mediump float; varying vec2 vuv; uniform sampler2D tx;' + frag));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    ['tx', 'px', 'schwelle', 'dir', 'staerke'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return { p, u, a: gl.getAttribLocation(p, 'a') };
  }
  // v1.7.30: rgb fuer die Kopie des Bildes. Die Leinwand hat keinen Alphakanal (alpha: false); eine Kopie
  // (copyTexSubImage2D) in eine RGBA-Textur ist dann ungueltig (INVALID_OPERATION) - das Leuchten bekam bis 1.7.29 nie ein
  // Bild und addierte nur Schwarz.
  function vfBloomTextur(gl, w, h, rgb) {
    const tex = gl.createTexture(), f = rgb ? gl.RGB : gl.RGBA;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, f, w, h, 0, f, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }
  function vfBloomZiel(gl, w, h) {
    const tex = vfBloomTextur(gl, w, h);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) throw new Error('Bloom-Framebuffer unvollstaendig');
    return { tex, fbo };
  }
  function vfBloomBauen(gl) {
    const B = {
      hell: vfBloomProgramm(gl, 'uniform vec2 px; uniform float schwelle;'
        + 'void main(){ vec3 c = (texture2D(tx, vuv - px).rgb + texture2D(tx, vuv + px).rgb + texture2D(tx, vuv + vec2(px.x, -px.y)).rgb + texture2D(tx, vuv + vec2(-px.x, px.y)).rgb) * 0.25;'
        + ' float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor = vec4(c * max(l - schwelle, 0.0) / max(l, 0.001) / (1.0 - schwelle), 1.0); }'),
      weich: vfBloomProgramm(gl, 'uniform vec2 dir;'
        + 'void main(){ vec3 c = texture2D(tx, vuv).rgb * 0.2270;'
        + ' c += (texture2D(tx, vuv + dir).rgb + texture2D(tx, vuv - dir).rgb) * 0.1946;'
        + ' c += (texture2D(tx, vuv + dir * 2.0).rgb + texture2D(tx, vuv - dir * 2.0).rgb) * 0.1216;'
        + ' c += (texture2D(tx, vuv + dir * 3.0).rgb + texture2D(tx, vuv - dir * 3.0).rgb) * 0.0541;'
        + ' c += (texture2D(tx, vuv + dir * 4.0).rgb + texture2D(tx, vuv - dir * 4.0).rgb) * 0.0162;'
        + ' gl_FragColor = vec4(c, 1.0); }'),
      misch: vfBloomProgramm(gl, 'uniform float staerke; void main(){ gl_FragColor = vec4(texture2D(tx, vuv).rgb * staerke, 1.0); }'),
      quad: gl.createBuffer(), w: 0, h: 0,
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, B.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    return B;
  }
  function vfBloomGroesse(gl, B, w, h) {
    if (B.w === w && B.h === h) return;
    [B.szene, B.a && B.a.tex, B.b && B.b.tex].forEach((x) => { if (x) gl.deleteTexture(x); });
    [B.a && B.a.fbo, B.b && B.b.fbo].forEach((x) => { if (x) gl.deleteFramebuffer(x); });
    B.w = w; B.h = h;
    B.sw = Math.max(1, Math.round(w / VF_BLOOM.teiler)); B.sh = Math.max(1, Math.round(h / VF_BLOOM.teiler));
    B.szene = vfBloomTextur(gl, w, h, true);   // v1.7.30: RGB, siehe vfBloomTextur
    B.a = vfBloomZiel(gl, B.sw, B.sh);
    B.b = vfBloomZiel(gl, B.sw, B.sh);
  }
  function vfBloomZug(gl, B, P, quelle, ziel, w, h, setze) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, ziel ? ziel.fbo : null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, quelle);
    gl.uniform1i(P.u.tx, 0);
    setze(P.u);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.quad);
    gl.enableVertexAttribArray(P.a);
    gl.vertexAttribPointer(P.a, 2, gl.FLOAT, false, 8, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(P.a);
  }
  // Auf den Bildschirm-Puffer (w x h, bereits fertig gezeichnet).
  function vfBloomMalen(gl, w, h) {
    if (!VF.bloom) VF.bloom = vfBloomBauen(gl);
    const B = VF.bloom;
    vfBloomGroesse(gl, B, w, h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, B.szene);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
    vfBloomZug(gl, B, B.hell, B.szene, B.a, B.sw, B.sh, (u) => { gl.uniform2f(u.px, 1 / w, 1 / h); gl.uniform1f(u.schwelle, VF_BLOOM.schwelle); });
    for (const breit of [1, 2]) {
      vfBloomZug(gl, B, B.weich, B.a.tex, B.b, B.sw, B.sh, (u) => gl.uniform2f(u.dir, breit / B.sw, 0));
      vfBloomZug(gl, B, B.weich, B.b.tex, B.a, B.sw, B.sh, (u) => gl.uniform2f(u.dir, 0, breit / B.sh));
    }
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    vfBloomZug(gl, B, B.misch, B.a.tex, null, w, h, (u) => gl.uniform1f(u.staerke, VF_BLOOM.staerke));
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
    gl.viewport(0, 0, w, h);
  }
  function vfBloomAn() { return !!(VF.grafik && vfWacheStufe() < 1 && !VF.bloomKaputt); }

  // ---- 3D-REGEN (v1.5.19, WIP) -------------------------------------------------------------------------
  // BESTELLT: "mache 3D-Regeneffekte (aktuell ist der Regen nicht schoen)". Regen kommt aus dem Wetter des Rennens
  // (wxRainLevel, dieselbe Front wie beim echten Fahren). Die Tropfen sind kurze Striche IM RAUM: ein Kasten um die
  // Kamera, in dem jeder Tropfen faellt und vom Fahrtwind schraeg gezogen wird; verlaesst er den Kasten, kommt er auf
  // der anderen Seite wieder herein (mod im Vertex-Shader). Die CPU rechnet je Bild nichts ausser drei Zahlen; die
  // Zahl der gezeichneten Tropfen folgt der Regenstaerke (Performance 700, Quality 2000). Dazu ein grauer Schleier
  // ueber dem Bild (Vollbild-Viereck), der mit der Staerke dichter wird.
  const VF_REGEN_N = { perf: 700, qual: 2000 };
  const VF_REGEN_KASTEN = [70, 34, 70];       // Streckeneinheiten (1 Einheit ~ 0,48 m eines GT3)
  const VF_REGEN_FALL = 26;                   // Einheiten je s (~12 m/s, Regentropfen)
  function vfRegenBauen(gl, n) {
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
      'attribute vec4 a; uniform mat4 m; uniform vec3 auge; uniform vec3 kasten; uniform vec3 fall; uniform vec3 strich; uniform float t;'
      + 'varying float va;'
      + 'void main(){ vec3 lo = auge - kasten * 0.5; vec3 q = a.xyz * kasten + fall * t;'
      + ' q = mod(q - lo, kasten) + lo; q -= strich * a.w;'
      + ' gl_Position = m * vec4(q, 1.0); va = 1.0 - a.w * 0.85; }'));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
      'precision mediump float; varying float va; uniform float staerke;'
      + 'void main(){ gl_FragColor = vec4(0.82, 0.87, 0.94, 0.62 * va * staerke); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const d = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) {
      const x = Math.random(), y = Math.random(), z = Math.random();
      d.set([x, y, z, 0, x, y, z, 1], i * 8);
    }
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    const u = {};
    ['m', 'auge', 'kasten', 'fall', 'strich', 't', 'staerke'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return { p, b, n, u, a: gl.getAttribLocation(p, 'a'), m16: new Float32Array(16), t: 0 };
  }
  function vfRegenRoh() {
    try { return typeof wxRainLevel === 'function' ? Math.max(0, Math.min(1, wxRainLevel())) : 0; } catch (e) { return 0; }
  }
  // Bei Schnee gilt fuer Glanz, Himmel und Spiegelung hoechstens leichter Regen (VF_SCHNEE_GLANZ_MAX).
  function vfRegenStaerke() {
    const r = vfRegenRoh();
    return vfSchneeAktiv() ? Math.min(r, VF_SCHNEE_GLANZ_MAX) : r;
  }
  // v1.8.13: Schneeflocken. Gleicher Kasten um die Kamera wie beim Regen, aber Punkte statt Striche: langsam (etwa
  // 1,5 m/s), je Flocke eigene Groesse, Fallgeschwindigkeit und Seitenschwung (sin im Vertex-Shader), weiss und rund.
  const VF_SCHNEE_N = { perf: 1500, qual: 4000 };
  const VF_SCHNEE_FALL = 3.2;
  function vfSchneeBauen(gl, n) {
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
      'attribute vec4 a; uniform mat4 m; uniform vec3 auge; uniform vec3 kasten; uniform float fall; uniform float t; uniform float px;'
      + 'varying float va;'
      + 'void main(){ vec3 lo = auge - kasten * 0.5; float ph = a.w * 6.2831;'
      + ' vec3 q = a.xyz * kasten + vec3(0.0, -fall * (0.65 + 0.7 * a.w) * t, 0.0);'
      + ' q.x += sin(t * (0.5 + a.w * 0.9) + ph * 3.0) * 1.6; q.z += cos(t * (0.4 + a.w * 0.8) + ph * 5.0) * 1.6;'
      + ' q = mod(q - lo, kasten) + lo;'
      + ' gl_Position = m * vec4(q, 1.0); float w = max(gl_Position.w, 0.5);'
      + ' gl_PointSize = clamp(px * (0.35 + 0.9 * a.w) / w, 1.5, 14.0); va = 0.55 + 0.45 * a.w; }'));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
      'precision mediump float; varying float va; uniform float staerke;'
      + 'void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float k = 1.0 - smoothstep(0.35, 1.0, d);'
      + ' gl_FragColor = vec4(0.96, 0.98, 1.0, 0.9 * k * va * staerke); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const d = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) d.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    const u = {};
    ['m', 'auge', 'kasten', 'fall', 't', 'px', 'staerke'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return { p, b, n, u, a: gl.getAttribLocation(p, 'a'), m16: new Float32Array(16), t: 0 };
  }
  function vfSchneeMalen(gl, pv, auge, dt, roh) {
    if (!VF.schnee) VF.schnee = vfSchneeBauen(gl, VF.grafik && vfWacheStufe() < 2 ? VF_SCHNEE_N.qual : VF_SCHNEE_N.perf);
    const R = VF.schnee;
    R.t = (R.t + Math.min(0.1, dt || 0.016)) % 1000;
    gl.useProgram(R.p);
    for (let i = 0; i < 16; i++) R.m16[i] = pv[i];
    gl.uniformMatrix4fv(R.u.m, false, R.m16);
    gl.uniform3f(R.u.auge, auge[0], auge[1], auge[2]);
    gl.uniform3f(R.u.kasten, VF_REGEN_KASTEN[0], VF_REGEN_KASTEN[1], VF_REGEN_KASTEN[2]);
    gl.uniform1f(R.u.fall, VF_SCHNEE_FALL);
    gl.uniform1f(R.u.t, R.t);
    gl.uniform1f(R.u.px, (gl.drawingBufferHeight || 720) * 0.3);
    gl.uniform1f(R.u.staerke, 0.5 + 0.5 * roh);
    gl.bindBuffer(gl.ARRAY_BUFFER, R.b);
    gl.enableVertexAttribArray(R.a);
    gl.vertexAttribPointer(R.a, 4, gl.FLOAT, false, 16, 0);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, Math.max(1, Math.round(R.n * roh)));
    gl.depthMask(true); gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(R.a);
  }
  function vfRegenMalen(gl, pv, auge, dt) {
    const st = vfRegenStaerke();
    if (st < 0.02) return;
    if (vfSchneeAktiv()) {   // v1.8.13: Flocken statt Tropfen, Schleier nur leicht
      vfRegenSchleier(gl, st * 0.8);
      vfSchneeMalen(gl, pv, auge, dt, vfRegenRoh());
      return;
    }
    vfRegenSchleier(gl, st);        // erst der Schleier, dann die Tropfen darueber (sonst verschwinden sie im Grau)
    if (!VF.regen) VF.regen = vfRegenBauen(gl, VF.grafik && vfWacheStufe() < 2 ? VF_REGEN_N.qual : VF_REGEN_N.perf);
    const R = VF.regen;
    R.t = (R.t + Math.min(0.1, dt || 0.016)) % 1000;
    // Fahrtwind: die Tropfen bewegen sich relativ zum Auto rueckwaerts; der Strich zeigt die Bewegung im Bild.
    const kmh = Math.max(0, (physEngine && physEngine.state && physEngine.state.speedKmh) || 0);
    const vE = kmh / 3.6 * 100 * TRACK_UNITS_PER_CM;
    const hr = (VF.h || 0) * Math.PI / 180;
    const vx = Math.sin(hr) * vE, vz = -Math.cos(hr) * vE;
    const fall = [0, -VF_REGEN_FALL, 0];
    // Strich: Weg in 0,05 s relativ zur Kamera (Fall minus eigene Bewegung), mindestens 0,8 Einheiten lang.
    let sx = (fall[0] - vx) * 0.05, sy = fall[1] * 0.05, sz = (fall[2] - vz) * 0.05;
    const sl = Math.hypot(sx, sy, sz) || 1, ml = Math.max(0.8, sl);
    sx *= ml / sl; sy *= ml / sl; sz *= ml / sl;
    gl.useProgram(R.p);
    for (let i = 0; i < 16; i++) R.m16[i] = pv[i];
    gl.uniformMatrix4fv(R.u.m, false, R.m16);
    gl.uniform3f(R.u.auge, auge[0], auge[1], auge[2]);
    gl.uniform3f(R.u.kasten, VF_REGEN_KASTEN[0], VF_REGEN_KASTEN[1], VF_REGEN_KASTEN[2]);
    gl.uniform3f(R.u.fall, fall[0], fall[1], fall[2]);
    gl.uniform3f(R.u.strich, sx, sy, sz);
    gl.uniform1f(R.u.t, R.t);
    gl.uniform1f(R.u.staerke, 0.4 + 0.6 * st);
    gl.bindBuffer(gl.ARRAY_BUFFER, R.b);
    gl.enableVertexAttribArray(R.a);
    gl.vertexAttribPointer(R.a, 4, gl.FLOAT, false, 16, 0);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false);
    gl.drawArrays(gl.LINES, 0, Math.max(2, Math.round(R.n * st) * 2));
    gl.depthMask(true); gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(R.a);
  }
  // Grauer Schleier ueber dem Bild: ein Vollbild-Viereck im selben Kontext (ein DOM-Schleier ueber dem Canvas war
  // im Bild nicht zu sehen). Gemischt wird nur die Farbe (blendFuncSeparate, Ziel-Alpha bleibt 1): mit dem
  // einfachen blendFunc wurde der Canvas halb durchsichtig, und der helle Seitenhintergrund wusch das Bild aus. Zwei Dreiecke, eine Farbe, Deckkraft mit der Regenstaerke.
  function vfRegenSchleier(gl, st) {
    if (st < 0.02) return;
    if (!VF.schleier) {
      const p = gl.createProgram();
      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, 'attribute vec2 a; varying float vy; void main(){ vy = a.y; gl_Position = vec4(a, 0.0, 1.0); }'));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, 'precision mediump float; varying float vy; uniform float st;'
        + 'void main(){ gl_FragColor = vec4(mix(vec3(0.16, 0.19, 0.24), vec3(0.30, 0.35, 0.42), vy * 0.5 + 0.5), 0.38 * st); }'));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
      VF.schleier = { p, b, a: gl.getAttribLocation(p, 'a'), st: gl.getUniformLocation(p, 'st') };
    }
    const S = VF.schleier;
    gl.useProgram(S.p);
    gl.uniform1f(S.st, st);
    gl.bindBuffer(gl.ARRAY_BUFFER, S.b);
    gl.enableVertexAttribArray(S.a);
    gl.vertexAttribPointer(S.a, 2, gl.FLOAT, false, 8, 0);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
    gl.disableVertexAttribArray(S.a);
  }
  // ---- Kamera (v1.1.11) --------------------------------------------------------------------
  // BESTELLT: "Wenn ich den rechten Stick reindruecke im virtuellen Fahren, aendere die Kamera zu
  // Motorhaube oder nahe Verfolgerkamera." R3 (bzw. die Lichthupen-Belegung) oder C schaltet weiter:
  // Verfolger -> nah -> Motorhaube -> Verfolger. Nachgefuehrt nach der ZEIT (nicht je Bild): auf einem
  // langsamen Handy lief die Kamera vorher bei weniger Bildern spuerbar hinterher.
  // v1.6.44 aus gnen54s PR 4 (b9d8853, 42ab1c6): "Seitennahe Kamera" zwischen naher Verfolgerkamera und Motorhaube.
  const VF_KAMERAS = [{ id: 'verfolger', name: 'Verfolgerkamera' }, { id: 'nah', name: 'Nahe Verfolgerkamera' },
                      { id: 'naeher', name: 'Seitennahe Kamera' }, { id: 'haube', name: 'Motorhaube' },
                      { id: 'oben', name: 'Von oben (Start/Ziel)' },
                      { id: 'fahrer', name: 'Fahrer am Rand', wip: true },
                      { id: 'fahrerzoom', name: 'Fahrer am Rand (Zoom)', wip: true },
                      { id: 'tv', name: 'TV-Kamera', wip: true }];
  const VF_KAMERA_STORE = 'omegasim-vf-kamera';
  function vfKameraId() {
    if (!VF.kamera) { try { VF.kamera = localStorage.getItem(VF_KAMERA_STORE) || 'verfolger'; } catch (e) { VF.kamera = 'verfolger'; } }
    return VF_KAMERAS.some((k) => k.id === VF.kamera) ? VF.kamera : 'verfolger';
  }
  function vfKameraWechseln() {
    const i = VF_KAMERAS.findIndex((k) => k.id === vfKameraId());
    const neu = VF_KAMERAS[(i + 1) % VF_KAMERAS.length];
    VF.kamera = neu.id; VF.kam = null;
    vfDrehNull();   // jede Kamera beginnt in ihrer Standardansicht
    try { localStorage.setItem(VF_KAMERA_STORE, neu.id); } catch (e) { /* egal */ }
    showHudToast(t(neu.name) + (neu.wip ? ' (WIP)' : ''));
  }
  // ---- Kamera drehen mit dem rechten Stick (WIP) ------------------------------------------------
  // BESTELLT: "Erlaube mir, im virtuellen Fahren mit dem rechten Stick die Kamera um das Auto herum zu
  // drehen (bzw. in eine andere Richtung einfach). Wenn ich den rechten Stick dann reindruecke, soll die
  // Kamera wieder die Standardansicht haben."
  // ZWEI ARTEN: Verfolger und nah kreisen UM das Auto (waagrecht ganz herum, senkrecht
  // -10..+60 Grad zur Standardhoehe), von oben dreht das Bild und neigt sich bis 60 Grad. Motorhaube und
  // "Fahrer am Rand" drehen den BLICK (umsehen, senkrecht +-35 Grad). Stick rechts = Blick nach rechts,
  // Stick hoch = Blick nach oben (die kreisenden Kameras sinken dafuer), wie in den meisten Spielen.
  // GEFUEHL: Totzone und quadratische Kennlinie (feines Zielen), die Drehrate laeuft der Auslenkung mit
  // einer Zeitkonstante nach (sanftes Anfahren und Auslaufen). Gerechnet nach der ZEIT und exakt
  // integriert: 30 und 60 Bilder/s drehen gleich weit. Losgelassen BLEIBT der Blick stehen.
  // R3 (die Lichthupen-Belegung): gedreht -> zurueck zur Standardansicht, sonst wie bisher naechste
  // Kamera. Tastatur: T/F/G/H drehen (hoch/links/runter/rechts), V setzt zurueck, C wechselt weiter
  // (I/J/K/L waeren naheliegend, aber I/K schalten und L ist die Lichthupe).
  // Der Pad-Stick gilt nur fuer Achsen, die keine Belegung in Optionen -> Controller traegt, und nur
  // bei Standard-Belegung des Pads (sonst koennten Achse 2/3 die Trigger sein und dauernd drehen).
  const VF_DREH_GIER = 200 * Math.PI / 180, VF_DREH_NICK = 100 * Math.PI / 180, VF_DREH_TAU = 0.12;
  const VF_DREH_TOT = 0.25, VF_DREH_SCHWELLE = 2 * Math.PI / 180, VF_DREH_PAD_MS = 250;
  const VF_DREH_TASTEN = { t: 'hoch', f: 'links', g: 'runter', h: 'rechts' };
  function vfDreh() {
    if (!VF.dreh) VF.dreh = { g: 0, n: 0, vg: 0, vn: 0 };
    return VF.dreh;
  }
  function vfDrehNull() { const D = vfDreh(); D.g = 0; D.n = 0; D.vg = 0; D.vn = 0; }
  function vfDrehArt(id) { return id === 'haube' || id === 'fahrer' || id === 'fahrerzoom' || id === 'tv' ? 'umsehen' : (id === 'oben' ? 'oben' : 'kreisen'); }
  // Grenzen der Hoehe n (Bogenmass): kreisen = Erhebung gegen die Standardhoehe, oben = Neigung aus der
  // Senkrechten, umsehen = Blick nach unten (positiv) / oben (negativ).
  function vfDrehGrenzen(art) {
    const r = Math.PI / 180;
    return art === 'oben' ? [0, 60 * r] : (art === 'umsehen' ? [-35 * r, 35 * r] : [-10 * r, 60 * r]);
  }
  function vfKameraGedreht() { const D = vfDreh(); return Math.abs(D.g) > VF_DREH_SCHWELLE || Math.abs(D.n) > VF_DREH_SCHWELLE; }
  function vfKameraStandard() {
    vfDrehNull(); VF.kam = null;
    showHudToast(t('Kamera: Standardansicht'));
  }
  // R3 / Lichthupen-Belegung: gedreht -> Standardansicht, sonst die naechste Kamera.
  function vfKameraTaste() { if (vfKameraGedreht()) vfKameraStandard(); else vfKameraWechseln(); }
  // Stick (aus pollGamepad): x/y nach Totzone und Kennlinie, mit Zeitstempel - bleibt der Takt aus
  // (Pad weg, Menue-Abfang), zaehlt der alte Wert nach VF_DREH_PAD_MS nicht mehr.
  function vfStickSetzen(pad, b) {
    if (!pad || pad.mapping !== 'standard') { VF.stick = null; VF.stickL = null; return; }
    const belegt = (i) => Object.keys(b || {}).some((k) => b[k] && b[k].type === 'axis' && b[k].index === i);
    const achse = (i, roh) => {
      if (!roh && belegt(i)) return 0;
      const v = (pad.axes || [])[i] || 0, m = Math.abs(v);
      if (m < VF_DREH_TOT) return 0;
      const s = Math.min(1, (m - VF_DREH_TOT) / (1 - VF_DREH_TOT));
      return Math.sign(v) * s * s;
    };
    VF.stick = { x: achse(2), y: achse(3), t: performance.now() };
    // Linker Stick (Achsen 0/1) fuer den Hubschrauber: roh, unabhaengig von der Auto-Belegung.
    VF.stickL = { x: achse(0, true), y: achse(1, true), t: performance.now() };
  }
  function vfDrehTaste(e, an) {
    if (!VF.aktiv || e.ctrlKey || e.altKey || e.metaKey) return;
    const k = (e.key || '').toLowerCase();
    if (!VF.tasten) VF.tasten = {};
    if (VF_DREH_TASTEN[k]) { VF.tasten[VF_DREH_TASTEN[k]] = an; e.preventDefault(); }
    else if (k === 'v' && an && !e.repeat) { e.preventDefault(); if (vfKameraGedreht()) vfKameraStandard(); }
  }
  window.addEventListener('keydown', (e) => vfDrehTaste(e, true));
  window.addEventListener('keyup', (e) => vfDrehTaste(e, false));
  window.addEventListener('blur', () => { VF.tasten = {}; });
  function vfDrehEingabe() {
    let x = 0, y = 0;
    // Im Helikopter-Modus gehoert der rechte Stick dem Flug (pitch/roll), nicht der Kamera.
    const s = VF.hubschrauber ? null : VF.stick;
    if (s && performance.now() - s.t < VF_DREH_PAD_MS) { x = s.x; y = s.y; }
    const k = VF.tasten;
    if (k) { x += (k.rechts ? 1 : 0) - (k.links ? 1 : 0); y += (k.runter ? 1 : 0) - (k.hoch ? 1 : 0); }
    return [Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y))];
  }
  // Ein Zeitschritt (rein, fuer den Selbsttest): die Rate laeuft exponentiell zur Sollrate, der Winkel
  // ist das exakte Integral davon. Stick nach unten = Kamera hoeher / Blick tiefer (n waechst).
  function vfDrehSchritt(D, sx, sy, dt, grenzen) {
    if (!(dt > 0)) return D;
    const e = Math.exp(-dt / VF_DREH_TAU);
    const zg = sx * VF_DREH_GIER, zn = sy * VF_DREH_NICK;
    D.g += zg * dt + (D.vg - zg) * VF_DREH_TAU * (1 - e);
    D.n += zn * dt + (D.vn - zn) * VF_DREH_TAU * (1 - e);
    D.vg = zg + (D.vg - zg) * e;
    D.vn = zn + (D.vn - zn) * e;
    D.g = Math.atan2(Math.sin(D.g), Math.cos(D.g));
    if (D.n < grenzen[0]) { D.n = grenzen[0]; if (D.vn < 0) D.vn = 0; }
    if (D.n > grenzen[1]) { D.n = grenzen[1]; if (D.vn > 0) D.vn = 0; }
    if (Math.abs(D.vg) < 1e-4 && !sx) D.vg = 0;
    if (Math.abs(D.vn) < 1e-4 && !sy) D.vn = 0;
    return D;
  }
  // Drehung anwenden (rein): k = { auge, ziel, oben? } der Standardansicht, (px, py, pz) = Drehpunkt
  // (das Auto). Kreisen: Auge und Ziel um die Senkrechte durch das Auto, das Auge dazu auf seiner
  // Kugel hoeher/tiefer; umsehen: Blickrichtung um das Auge; oben: Bildoben drehen und neigen.
  function vfDrehAnwenden(k, art, D, px, py, pz) {
    if (!D || (!D.g && !D.n)) return k;
    const cg = Math.cos(D.g), sg = Math.sin(D.g);
    const rot = (x, z) => [x * cg - z * sg, x * sg + z * cg];
    if (art === 'umsehen') {
      const dx = k.ziel[0] - k.auge[0], dy = k.ziel[1] - k.auge[1], dz = k.ziel[2] - k.auge[2];
      const w = Math.hypot(dx, dz), L = Math.hypot(w, dy);
      const nick = Math.max(-1.5, Math.min(1.5, Math.atan2(dy, w) - D.n));
      const r = rot(dx / (w || 1), dz / (w || 1));
      return Object.assign({}, k, { ziel: [k.auge[0] + r[0] * Math.cos(nick) * L, k.auge[1] + Math.sin(nick) * L, k.auge[2] + r[1] * Math.cos(nick) * L] });
    }
    if (art === 'oben') {
      const o = k.oben || [0, 0, -1], ro = rot(o[0], o[2]), hoch = k.auge[1] - k.ziel[1];
      const auge = [k.ziel[0] - ro[0] * Math.sin(D.n) * hoch, k.ziel[1] + Math.cos(D.n) * hoch, k.ziel[2] - ro[1] * Math.sin(D.n) * hoch];
      return Object.assign({}, k, { auge, oben: [ro[0], 0, ro[1]] });
    }
    const ox = k.auge[0] - px, oz = k.auge[2] - pz, d0 = Math.hypot(ox, oz) || 1e-6, h0 = k.auge[1] - py;
    const R = Math.hypot(d0, h0), e = Math.max(3 * Math.PI / 180, Math.min(85 * Math.PI / 180, Math.atan2(h0, d0) + D.n));
    const ro = rot(ox / d0, oz / d0);
    const auge = [px + ro[0] * Math.cos(e) * R, py + Math.sin(e) * R, pz + ro[1] * Math.cos(e) * R];
    // Das Ziel dreht mit; je hoeher die Kamera, desto naeher rueckt es ans Auto (sonst faellt es von oben aus dem Bild).
    const nah = 1 - 0.8 * Math.max(0, Math.min(1, D.n / (60 * Math.PI / 180)));
    const rz = rot((k.ziel[0] - px) * nah, (k.ziel[2] - pz) * nah);
    return Object.assign({}, k, { auge, ziel: [px + rz[0], k.ziel[1], pz + rz[1]] });
  }
  // ---- Kamera "Fahrer am Rand" (v1.3.39, WIP) ----------------------------------------------------
  // BESTELLT: "Fuege eine Kamera hinzu, die so funktioniert wie eine Person, die das Auto vom Rand aus
  // steuert (ca. 1 m Hoehe, Blick folgt dem Auto mit etwas Smoothing)."
  // ORT: fest, einmal je Fahrt. Neben Start/Ziel (dort steht man beim Aufbauen), auf der AUSSENSEITE der
  // Schleife, VF_FAHRER_ABSTAND_CM vom Rand des Randsteins, und nur dort, wo im Umkreis keine andere
  // Bahn liegt (sonst ein Stueck weiter entlang der Bahn). Augenhoehe 100 cm in echten Massen.
  // BLICK: Gier- und Nickwinkel laufen dem Auto mit einer Zeitkonstante nach (nach der Zeit, nicht je
  // Bild: auf einem langsamen Handy folgt der Blick genauso schnell). Das Ziel ist das Auto, nicht ein
  // geglaetteter Punkt - so dreht der Kopf auch bei einer Vorbeifahrt dicht vorm Fahrer gleichmaessig.
  // SICHTFELD: seit 1.3.110 34 Grad senkrecht (vorher 46, bei 2:1 im Querformat gut 80 Grad waagrecht).
  // Ist das Auto weit weg, zoomt es sanft bis 21 Grad (vorher 28): ein 10-cm-Auto in 4 m Abstand waere
  // sonst nur ein paar Pixel; der Mensch "schaut genauer hin". Gut 1,6-fach, mehr wirkt wie ein Fernglas.
  // NAH/FERN: das naechste sichtbare Ding ist mehr als 90 Einheiten entfernt (Boden unter dem Blick,
  // Auto am Rand), also Nahebene 8 und Fernebene 1300 (seit 1.3.124, vorher 3000; der Nebel ist bei
  // 1150 voll): Verhaeltnis 162, die Tiefe reicht auch fuer Randstein (0,09 hoch) gegen Fahrbahn.
  const VF_FAHRER_AUGE_CM = 100, VF_FAHRER_ABSTAND_CM = 75, VF_FAHRER_TAU = 0.25, VF_FAHRER_ZOOM_TAU = 0.8;
  const VF_FAHRER_FOV = 34, VF_FAHRER_FOV_FERN = 21;
  // v1.6.91: "Fahrer am Rand (Zoom)" - dieselbe Position, aber ein engeres Sichtfeld (Tele) als der Fahrer.
  const VF_FAHRER_ZOOM_FOV = 20, VF_FAHRER_ZOOM_FOV_FERN = 13;
  function vfFahrerOrt(pts, nrm, tiles) {
    const n = pts.length, rand = vfHalbW() + TRACK_KERB_W, abst = VF_FAHRER_ABSTAND_CM * TRACK_UNITS_PER_CM;
    const s = Math.max(0, pts.findIndex((p) => p.tile >= 0 && tiles[p.tile] && tiles[p.tile].type === TILE_TYPE.START));
    const innen = (x, y) => {
      let c = false;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const a = pts[i], b = pts[j];
        if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c;
      }
      return c;
    };
    const frei = (x, y) => { let d = Infinity; for (const p of pts) d = Math.min(d, Math.hypot(p.x - x, p.y - y)); return d - rand; };
    let best = null;
    for (let k = 0; k <= TRACK_SAMPLES_PER_TILE * 3; k++) {
      for (const dk of (k ? [k, -k] : [0])) {
        for (const sg of [1, -1]) {
          const i = ((s - 1 + dk) % n + n) % n;
          const x = pts[i].x + nrm[i].x * sg * (rand + abst), y = pts[i].y + nrm[i].y * sg * (rand + abst);
          const wert = (frei(x, y) >= abst * 0.95 ? 0 : 1000) + (innen(x, y) ? 100 : 0) + k;
          if (!best || wert < best.wert) best = { x, y, wert, i, seite: sg };
        }
      }
    }
    return { x: best.x, y: best.y, h: VF_FAHRER_AUGE_CM * TRACK_UNITS_PER_CM, idx: best.i, seite: best.seite };
  }
  // Ein Schritt (rein, fuer den Selbsttest): F = { ort, z: { gier, nick, fov }, k }, Auto bei (x, y).
  // Liefert F.k = { auge, ziel, fov, nah, fern } (dieselben Arrays jedes Mal, keine Allokation je Bild).
  function vfFahrerKamera(F, x, y, dt) {
    const o = F.ort, z = F.z;
    // v1.6.91: F.fov / F.fovFern erlauben der "Fahrer am Rand"-Kamera ein eigenes (Tele-)Sichtfeld fuer die
    // Zoom-Variante und die TV-Kamera; F.zielX / F.zielY verschieben den Zielpunkt nach vorn (Vorhalt).
    if (!F.k) F.k = { auge: [o.x, o.h, o.y], ziel: [0, 0, 0], fov: F.fov || VF_FAHRER_FOV, nah: 8, fern: 1300 };
    const fovNah = F.fov || VF_FAHRER_FOV, fovFern = F.fovFern || VF_FAHRER_FOV_FERN;
    const tx = F.zielX !== undefined ? F.zielX : x, ty = F.zielY !== undefined ? F.zielY : y;
    // v1.8.70 (echte Strecke): Standort auf dem Gelaende, Blick auf die Hoehe des Autos.
    const gA = VF.gel ? vfGelG(o.x, o.y) : 0, zA = VF.gel ? vfHzSpieler().z : 0;
    const dx = tx - o.x, dz = ty - o.y, dy = VF_AUTO.H * 0.5 + zA - o.h - gA, waag = Math.hypot(dx, dz);
    const gier = Math.atan2(dz, dx), nick = Math.atan2(dy, Math.max(1e-6, waag));
    const dist = Math.hypot(waag, dy);
    // v1.3.124 Studienmodus: der Zoom der Fahrer-Kamera laesst sich abschalten (fixes Sichtfeld).
    const fovZiel = VF_STUDIE_ZOOM_AUS ? fovNah : fovNah - (fovNah - fovFern) * Math.max(0, Math.min(1, (dist - 150) / 300));
    if (z.gier === undefined) { z.gier = gier; z.nick = nick; z.fov = fovZiel; }
    else {
      const a = 1 - Math.exp(-Math.max(0, dt) / (F.tau || VF_FAHRER_TAU)), b = 1 - Math.exp(-Math.max(0, dt) / VF_FAHRER_ZOOM_TAU);
      z.gier += Math.atan2(Math.sin(gier - z.gier), Math.cos(gier - z.gier)) * a;
      z.nick += (nick - z.nick) * a;
      z.fov += (fovZiel - z.fov) * b;
    }
    const k = F.k, cn = Math.cos(z.nick);
    k.auge[0] = o.x; k.auge[1] = o.h + gA; k.auge[2] = o.y;
    k.ziel[0] = o.x + Math.cos(z.gier) * cn * 100; k.ziel[1] = o.h + gA + Math.sin(z.nick) * 100; k.ziel[2] = o.y + Math.sin(z.gier) * cn * 100;
    k.fov = z.fov;
    return k;
  }
  // ---- v1.5 (WIP, Plan Paket 4 "TV-Kamera"): Kameras am Streckenrand, geschnitten wie im Fernsehen ----
  // Posten alle VF_TV_ABSTAND Teile aussen neben der Bahn (frei von der Strecke, nicht im Innenfeld), hoeher
  // als der Fahrer am Rand. Gezeigt wird der naechste Posten; gewechselt (harter Schnitt) erst, wenn ein
  // anderer um VF_TV_HYST naeher ist und der aktuelle mindestens VF_TV_MIN_S lief.
  // v1.6.91 BESTELLT: "change tv camera to be much more like the librecorsa.org camera." librecorsa
  // (TracksideBroadcastDirector) faehrt den Posten als Dolly die Strecke entlang, der Blick eilt dem Auto
  // voraus (Vorhalt) und das Sichtfeld ist ein Tele-Objektiv, das das Auto etwa gleich gross haelt. Das hier
  // nachgeahmt: jeder Posten hat einen Dolly ueber seinen Sektor, die Kamera gleitet mit dem Auto mit, das
  // Ziel liegt um VF_TV_VORHALT vor dem Auto (nur wenn es faehrt), und das FOV kommt aus der Entfernung.
  const VF_TV_ABSTAND = 3, VF_TV_HYST = 0.8, VF_TV_MIN_S = 1.5, VF_TV_HOEHE = 1.8;
  const VF_TV_DOLLY = 6;                        // Punkte je Dolly
  const VF_TV_FOV = 22, VF_TV_FOV_FERN = 15;    // Tele: enger als die Fahrer-Kamera (34..21)
  const VF_TV_VORHALT = 12;                     // Blick-Vorhalt (Streckeneinheiten), mal Tempoanteil
  // v1.7.130 BESTELLT: "tv kamera fixen, die haengt irgendwie". Gemessen (Selbsttest v1.7.130, Auto mit 0,6 s je Teil):
  // die Kamera stand in 46 % der Bilder still und das Auto war in 24 % nicht im Bild. Drei Ursachen: (1) der Dolly reicht
  // nur ueber den Sektor des Postens, geschnitten wurde aber erst, wenn der naechste Posten um VF_TV_HYST naeher war und
  // VF_TV_MIN_S vorbei - dazwischen stand die Kamera am Dolly-Ende; (2) der ganze Zielpunkt war um 0,3 s geglaettet, er
  // lief dem Auto also um 0,3 s Fahrweg hinterher; (3) der Schwenk folgte mit 0,25 s. Jetzt: Schnitt, sobald das Auto
  // den Sektor verlaesst (vfTvWahl mit idx), nur der Vorhalt geglaettet, Schwenk mit VF_TV_TAU.
  const VF_TV_TAU = 0.03;
  function vfTvPosten(pts, nrm, tiles) {
    const n = pts.length, rand = vfHalbW() + TRACK_KERB_W, abst = VF_FAHRER_ABSTAND_CM * TRACK_UNITS_PER_CM * 1.5;
    const innen = (x, y) => {
      let c = false;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const a = pts[i], b = pts[j];
        if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c;
      }
      return c;
    };
    const frei = (x, y) => { let d = Infinity; for (const q of pts) d = Math.min(d, Math.hypot(q.x - x, q.y - y)); return d - rand; };
    const schritt = Math.max(1, Math.round(TRACK_SAMPLES_PER_TILE * VF_TV_ABSTAND));
    const halbe = schritt / 2;
    const out = [];
    for (let i = 0; i < n; i += schritt) {
      let best = null;
      for (const sg of [1, -1]) {
        const x = pts[i].x + nrm[i].x * sg * (rand + abst), y = pts[i].y + nrm[i].y * sg * (rand + abst);
        const wert = (frei(x, y) >= abst * 0.9 ? 0 : 1000) + (innen(x, y) ? 100 : 0);
        if (!best || wert < best.wert) best = { x, y, wert, seite: sg };
      }
      if (best.wert < 1000) {
        // Dolly: Punkte ueber den Sektor auf derselben Seite, damit die Kamera mit dem Auto mitgleitet.
        const dolly = [];
        for (let k = 0; k < VF_TV_DOLLY; k++) {
          const j = Math.round((i - halbe + (k * 2 * halbe) / (VF_TV_DOLLY - 1)) % n + n) % n;
          dolly.push({ x: pts[j].x + nrm[j].x * best.seite * (rand + abst), y: pts[j].y + nrm[j].y * best.seite * (rand + abst) });
        }
        out.push({ ort: { x: best.x, y: best.y, h: VF_FAHRER_AUGE_CM * TRACK_UNITS_PER_CM * VF_TV_HOEHE, idx: i }, z: {}, k: null, seite: best.seite, halbe, dolly });
      }
    }
    // v1.7.130: Wo kein Posten Platz fand (Luecke), stand die Kamera am Dolly-Ende des letzten Postens still. Jetzt reicht
    // jeder Sektor bis zur Mitte zum naechsten Posten (von / bis in Bahnpunkten), der Dolly ebenso; ein Dolly-Punkt, der
    // nicht frei neben der Bahn liegt, rueckt weiter nach aussen (bis 4-facher Abstand), sonst bleibt er auf dem letzten.
    out.forEach((P, k) => {
      const i = P.ort.idx;
      const vorI = out.length > 1 ? out[(k - 1 + out.length) % out.length].ort.idx : i - n / 2;
      const nachI = out.length > 1 ? out[(k + 1) % out.length].ort.idx : i + n / 2;
      P.von = (((i - vorI) % n + n) % n || n) / 2;
      P.bis = (((nachI - i) % n + n) % n || n) / 2;
      if (P.von <= halbe && P.bis <= halbe) return;
      const m = Math.max(VF_TV_DOLLY, Math.round((P.von + P.bis) / (2 * halbe) * (VF_TV_DOLLY - 1)) + 1);
      const ort = (j) => {
        const q = ((Math.round(j) % n) + n) % n;
        for (const w of [1, 1.5, 2, 3, 4]) {
          const c = { x: pts[q].x + nrm[q].x * P.seite * (rand + abst * w), y: pts[q].y + nrm[q].y * P.seite * (rand + abst * w) };
          if (frei(c.x, c.y) >= abst * 0.9) return c;
        }
        return null;
      };
      const d = new Array(m), mitte = Math.round(P.von / (P.von + P.bis) * (m - 1));
      d[mitte] = { x: P.ort.x, y: P.ort.y };
      for (const sg of [1, -1]) {
        for (let q = mitte + sg; q >= 0 && q < m; q += sg) {
          d[q] = ort(i - P.von + q * (P.von + P.bis) / (m - 1)) || d[q - sg];
        }
      }
      P.dolly = d;
    });
    out.n = n;   // Gesamtzahl der Streckenpunkte, fuer den Sektorfortschritt des Dollys.
    return out;
  }
  // Welcher Posten (rein, fuer den Selbsttest): T = { posten, aktiv, seit }, Auto bei (x, y), jetzt in s.
  function vfTvWahl(T, x, y, jetzt, idx) {
    // v1.7.130: mit idx (Bahnpunkt des Autos) zeigt der Posten, in dessen Sektor das Auto ist; Schnitt beim Verlassen des
    // Sektors (dort endet der Dolly). Ohne Posten fuer den Sektor (Luecke) wie bisher der naechste Posten.
    const nn = T.posten.n;
    if (idx !== undefined && nn) {
      const imSektor = (P) => { let r = ((idx - P.ort.idx) % nn + nn) % nn; if (r > nn / 2) r -= nn; return r >= -(P.von || P.halbe) && r < (P.bis || P.halbe); };
      if (T.aktiv >= 0 && T.posten[T.aktiv] && imSektor(T.posten[T.aktiv])) return false;
      const im = T.posten.findIndex(imSektor);
      if (im >= 0) {
        const neu = T.aktiv >= 0;
        T.aktiv = im; T.seit = jetzt;
        if (neu) T.posten[im].z = {};
        return true;
      }
    }
    let best = -1, bd = Infinity;
    T.posten.forEach((P, i) => { const d = Math.hypot(P.ort.x - x, P.ort.y - y); if (d < bd) { bd = d; best = i; } });
    if (T.aktiv < 0) { T.aktiv = best; T.seit = jetzt; return true; }
    if (best === T.aktiv) return false;
    const A = T.posten[T.aktiv], da = Math.hypot(A.ort.x - x, A.ort.y - y);
    if (bd < da * VF_TV_HYST && jetzt - T.seit >= VF_TV_MIN_S) {
      T.aktiv = best; T.seit = jetzt;
      T.posten[best].z = {};     // harter Schnitt: der neue Posten schaut sofort aufs Auto
      return true;
    }
    return false;
  }
  // Die TV-Kamera: Dolly-Position aus der Sektorlage des Autos, Vorhalt, Tele-Sichtfeld. idx = Index des
  // Autos auf der Mittellinie (VF.idx), damit der Dolly weiss, wo im Sektor das Auto gerade ist.
  function vfTvKamera(T, x, y, dt, idx) {
    T.uhr = (T.uhr || 0) + Math.max(0, dt || 0);
    vfTvWahl(T, x, y, T.uhr, idx);
    const P = T.posten[T.aktiv];
    let ex = P.ort.x, ey = P.ort.y;
    const n = T.posten.n || 1;
    if (P.dolly && P.dolly.length > 1 && idx !== undefined && P.halbe) {
      // v1.7.78 GEMELDET: "eine der virtuellen Kameras (tv?) zuckt". Die Kamerafahrt lief in ganzen Bahnpunkten (idx) -
      // je Punkt ein kleiner Sprung. Jetzt mit dem Anteil auf dem Abschnitt (Auto auf den Abschnitt projiziert).
      let fi = idx;
      const pts = VF.pts;
      if (pts && pts.length > 2) {
        const a = pts[idx % pts.length], b = pts[(idx + 1) % pts.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
        if (l2 > 1e-9) fi = idx + Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
      }
      let rel = ((fi - P.ort.idx) % n + n) % n;   // kuerzester Weg, damit die Runde umlaeuft
      if (rel > n / 2) rel -= n;
      const von = P.von || P.halbe, bis = P.bis || P.halbe;   // v1.7.130: Sektor bis zur Mitte zum Nachbarposten
      const u = Math.max(0, Math.min(1, (rel + von) / (von + bis)));
      const f = u * (P.dolly.length - 1), i0 = Math.floor(f), i1 = Math.min(P.dolly.length - 1, i0 + 1), ft = f - i0;
      ex = P.dolly[i0].x + (P.dolly[i1].x - P.dolly[i0].x) * ft;
      ey = P.dolly[i0].y + (P.dolly[i1].y - P.dolly[i0].y) * ft;
    }
    // v1.7.130: die Dolly-Lage weich (0,3 s, beim Schnitt sofort): in Luecken rueckt der Dolly nach aussen, ohne
    // Glaettung schwenkte die Kamera dort ruckartig seitlich weg.
    const gd = 1 - Math.exp(-Math.max(0, dt || 0) / 0.3);
    if (T.dollyFuer !== T.aktiv || T.dx === undefined) { T.dx = ex; T.dy = ey; T.dollyFuer = T.aktiv; }
    else { T.dx += (ex - T.dx) * gd; T.dy += (ey - T.dy) * gd; }
    ex = T.dx; ey = T.dy;
    // Vorhalt: Blick ein Stueck vor das Auto, skaliert mit dem Tempo (steht das Auto, schaut es aufs Auto).
    const r = (VF.h || 0) * Math.PI / 180, fx = Math.sin(r), fz = -Math.cos(r);
    let kmh = 0; try { kmh = Math.abs((physEngine && physEngine.state && physEngine.state.speedKmh) || 0); } catch (e) { /* egal */ }
    const vor = VF_TV_VORHALT * Math.max(0, Math.min(1, kmh / 60));
    // v1.7.78: Vorhalt weich (0,3 s): beim Anstossen (Deko, NPC) springt der Kurs, und der Blick sprang mit.
    // v1.7.130: nur der Vorhalt (Versatz vor dem Auto) ist geglaettet, nicht die Lage des Autos (sonst hing der Blick um
    // 0,3 s Fahrweg hinterher).
    const ox = fx * vor, oy = fz * vor, gl = 1 - Math.exp(-Math.max(0, dt || 0) / 0.3);
    if (T.vorX === undefined) { T.vorX = ox; T.vorY = oy; }
    else { T.vorX += (ox - T.vorX) * gl; T.vorY += (oy - T.vorY) * gl; }
    const F = { ort: { x: ex, y: ey, h: P.ort.h }, z: P.z, k: P.k, fov: VF_TV_FOV, fovFern: VF_TV_FOV_FERN, zielX: x + T.vorX, zielY: y + T.vorY, tau: VF_TV_TAU };
    const k = vfFahrerKamera(F, x, y, dt);
    P.z = F.z; P.k = F.k;
    return k;
  }
  function vfKamera(dt) {
    const r = VF.h * Math.PI / 180, fx = Math.sin(r), fz = -Math.cos(r);
    const id = vfKameraId();
    // Rechter Stick / T-F-G-H: die Drehung laeuft nach der Zeit (in der Pause ist dt 0).
    const art = vfDrehArt(id), D = vfDreh(), ein = vfDrehEingabe();
    vfDrehSchritt(D, ein[0], ein[1], dt, vfDrehGrenzen(art));
    // v1.6.44 aus gnen54s testversion (03c2823): im Auto (Haube, Fahrer, TV) federt der Blick 0,5 s nach dem Loslassen
    // zurueck nach vorn (Zeitkonstante 0,25 s); Totzone des Kamera-Sticks 0,25 (VF_DREH_TOT).
    if (art === 'umsehen') {
      if (ein[0] || ein[1]) VF.drehLos = 0; else VF.drehLos = (VF.drehLos || 0) + dt;
      if (VF.drehLos > 0.5 && !D.vg && !D.vn) { const f = Math.exp(-dt / 0.25); D.g *= f; D.n *= f; if (Math.abs(D.g) < 1e-3) D.g = 0; if (Math.abs(D.n) < 1e-3) D.n = 0; }
    }
    const k0 = vfKameraBasis(id, fx, fz, dt, art, D);
    // Der Hubschrauber fliegt in der Hoehe: auch der Dreh-Mittelpunkt liegt dann auf der Flughoehe,
    // sonst schwenkt die Kamera beim Umsehen/Oben um den Boden (nur sichtbar, wenn VF.z > 0).
    const drehH = VF.hubschrauber ? (VF.z || 0) : 0;
    const k = art === 'kreisen' ? k0 : vfDrehAnwenden(k0, art, D, VF.x, drehH, VF.y);
    // Bruecke (aus PR 4 von gnen54): die Kamera faehrt mit hoch; im Auto (Haube, Fahrer) neigt sich der Blick mit
    // der Rampe.
    const H = vfHzSpieler();
    if (VF.gel) {
      // v1.8.70 (echte Strecke): Fahrer am Rand und TV stehen auf dem Gelaende (vfFahrerKamera rechnet selbst); die
      // Verfolger bleiben ueber dem Boden; im Auto neigt sich der Blick mit Steigung und Querneigung.
      if (id === 'fahrer' || id === 'fahrerzoom' || id === 'tv') return k;
      const innenE = id === 'haube', weitE = Math.hypot(k.ziel[0] - k.auge[0], k.ziel[2] - k.auge[2]);
      const auge = [k.auge[0], k.auge[1] + H.z, k.auge[2]];
      if (!innenE) auge[1] = Math.max(auge[1], vfGelG(auge[0], auge[2]) + 1.2);
      const E = Object.assign({}, k, { auge, ziel: [k.ziel[0], k.ziel[1] + H.z + (innenE ? Math.tan(H.p) * weitE : 0), k.ziel[2]] });
      if (innenE && H.r) { const w = VF.h * Math.PI / 180; E.oben = [Math.cos(w) * Math.sin(H.r) * -1, Math.cos(H.r), Math.sin(w) * Math.sin(H.r) * -1]; }
      return E;
    }
    if (!H.z && !H.p) return k;
    const innen = id === 'haube' || id === 'fahrer' || id === 'fahrerzoom';
    const weit = Math.hypot(k.ziel[0] - k.auge[0], k.ziel[2] - k.auge[2]);
    return Object.assign({}, k, { auge: [k.auge[0], k.auge[1] + H.z, k.auge[2]],
      ziel: [k.ziel[0], k.ziel[1] + H.z + (innen ? Math.tan(H.p) * weit : 0), k.ziel[2]] });
  }
  function vfKameraBasis(id, fx, fz, dt, art, D) {
    if (id === 'fahrer' && VF.fahrer) { VF.kam = null; return vfFahrerKamera(VF.fahrer, VF.x, VF.y, dt); }
    // v1.6.91 BESTELLT: "add another camera mode that is like 6 (fahrer) but has stronger zoom." Gleiche
    // Position wie der Fahrer am Rand, aber ein deutlich engeres Sichtfeld (Tele) - eigener Zustand, damit
    // sich die beiden Kameras nicht das Schwenken/Zoomen teilen.
    if (id === 'fahrerzoom' && VF.fahrer) {
      if (!VF.fahrerZoom) VF.fahrerZoom = { ort: VF.fahrer.ort, z: {}, k: null, fov: VF_FAHRER_ZOOM_FOV, fovFern: VF_FAHRER_ZOOM_FOV_FERN };
      VF.kam = null; return vfFahrerKamera(VF.fahrerZoom, VF.x, VF.y, dt);
    }
    if (id === 'tv' && VF.tv && VF.tv.posten.length) { VF.kam = null; return vfTvKamera(VF.tv, VF.x, VF.y, dt, VF.idx); }
    if (id === 'haube') {
      // Auf der Motorhaube (Speed Dreams: Bonnet 0,75 m vor, 0,95 m hoch), fest am Auto.
      const s = VF.modell ? VF_EINHEITEN_JE_M : 2;
      // Ein Modell darf die Kamera selbst setzen (auto.json "haube": {vor, hoch} in m), wenn die
      // Haube hoeher liegt als die Speed-Dreams-Werte (z. B. Kaefer: Kofferraumhaube ~1,1 m hoch).
      const hb = VF.modell && VF.modell.meta && VF.modell.meta.haube;
      const vor = (hb ? hb.vor : 0.75) * s, hoch = (hb ? hb.hoch : 0.95 + (VF.modell ? 0.07 : 0.25)) * s;
      const hubH = VF.hubschrauber ? (VF.z || 0) : 0;
      // v1.6.44 aus gnen54s PR 4 (bb07959): ein Modell darf die Kamera ganz setzen - "seite" in m (+ links), "neigung" in
      // Grad nach unten, "fov" senkrecht, "fovH" waagerecht (hat Vorrang; VW Caravelle: Onboard-Kamera mit 100 Grad).
      const seite = (hb && hb.seite || 0) * s;
      const auge = [VF.x + fx * vor + fz * seite, hoch + hubH, VF.y + fz * vor - fx * seite];
      const sinkt = hb && typeof hb.neigung === 'number' ? Math.tan(hb.neigung * Math.PI / 180) * 30 : 1.2;
      VF.kam = auge;
      return { auge, ziel: [auge[0] + fx * 30, hoch + hubH - sinkt, auge[2] + fz * 30], fov: (hb && hb.fov) || 70, fovH: (hb && hb.fovH) || 0, nah: 0.3 };
    }
    if (id === 'oben') {
      // Von oben, parallel zur Start/Ziel-Geraden: die Kamera schwebt mit dem Auto mit (x/y) und
      // dreht sich NICHT mit - das "Oben" der Ansicht zeigt immer entlang der Geraden.
      const oben = [Math.sin(VF.startH * Math.PI / 180), 0, -Math.cos(VF.startH * Math.PI / 180)];
      const hubH = VF.hubschrauber ? (VF.z || 0) : 0;
      const auge = [VF.x, 85 + hubH, VF.y];
      VF.kam = null;
      return { auge, ziel: [VF.x, hubH, VF.y], oben, fov: 62, nah: 0.5 };
    }
    const nah = id === 'nah', naeher = id === 'naeher';
    // v1.7.132: das RC Flugzeug ist gut doppelt so lang wie ein Auto - die Verfolger-Kameras stehen weiter weg.
    const fk = VF.flieger ? 2.2 : 1;
    const hinten = (naeher ? 6.5 : (nah ? 9 : 15)) * fk, hoehe = (naeher ? 2.8 : (nah ? 3.8 : 8)) * fk, tau = naeher ? 0.06 : (nah ? 0.08 : 0.15);
    // Gedreht kreist der SOLL-Ort um das Auto; die Nachfuehrung (tau) bleibt dieselbe.
    const zh = (naeher ? 1.6 : (nah ? 2.0 : 1.4)) * fk, vor = (naeher ? 7 : (nah ? 8 : 12)) * fk;
    // Der Hubschrauber fliegt in der Hoehe (VF.z): Kamera und Ziel folgen mit, der Kreis dreht um den Flugort.
    const hubH = VF.hubschrauber ? (VF.z || 0) : 0;
    const k = vfDrehAnwenden({ auge: [VF.x - fx * hinten, hoehe + hubH, VF.y - fz * hinten], ziel: [VF.x + fx * vor, zh + hubH, VF.y + fz * vor] },
      art, D, VF.x, zh + hubH, VF.y);
    // Seitennah: zur Seite oder nach vorn geschwenkt bis zu 25 % naeher am Auto (gnen54, 42ab1c6).
    if (naeher && D && D.g) {
      const g = Math.abs(Math.atan2(Math.sin(D.g), Math.cos(D.g))), f = 1 - 0.25 * Math.min(1, g / (Math.PI / 2));
      k.auge = [VF.x + (k.auge[0] - VF.x) * f, zh + hubH + (k.auge[1] - zh - hubH) * f, VF.y + (k.auge[2] - VF.y) * f];
    }
    const soll = k.auge;
    const a = 1 - Math.exp(-Math.max(0, dt) / tau);
    VF.kam = VF.kam ? VF.kam.map((q, i) => q + (soll[i] - q) * a) : soll;
    return { auge: VF.kam, ziel: k.ziel, fov: naeher ? 62 : (nah ? 58 : 54), nah: naeher ? 0.3 : 0.5 };
  }
  // v1.5.84 BESTELLT: "Ghostcar sollte wie das ausgewählte Auto aussehen". Dasselbe Modell mit derselben Lackfarbe,
  // durchscheinend (VF_GEIST_ALPHA), ohne Licht, Bodenschatten und Federung. Zwei Durchgaenge: erst nur die Tiefe, dann
  // die Farbe mit Tiefe <= gleich, so sieht man nur die vorderste Flaeche des Geists und nicht sein Inneres.
  const VF_GEIST_ALPHA = 0.42;
  let vfGeistA = 0;
  function vfGeistMalen(gl, pv, blick, auge) {
    const g = VF.geist;
    const malen = () => vfModellZeichnen(gl, pv, blick, VF.modell, VF.tprog, g.x, g.y, g.h, null, 0, VF.raddreh, VF.radModell,
      false, false, 1, 0, auge, vfLack());
    vfGeistA = VF_GEIST_ALPHA;
    try {
      gl.colorMask(false, false, false, false);
      malen();
      gl.colorMask(true, true, true, true);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false); gl.depthFunc(gl.LEQUAL);
      malen();
    } finally {
      vfGeistA = 0;
      gl.colorMask(true, true, true, true); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
    }
  }
  // Lichthupe auch am virtuellen Auto (aus PR 4 von gnen54: "Lichthupe funktioniert nicht auf den virtuellen
  // Bahnen"): dieselbe Taktung wie am echten Auto (resolveLights in 70-race.js), das Licht kippt im Takt.
  function vfLichtMitHupe(an) {
    try {
      const jetzt = rennZeitJetzt();
      if (jetzt >= lightFx.flashUntil) return an;
      const el = FLASH_MS - (lightFx.flashUntil - jetzt);
      return (el % FLASH_PERIOD_MS) < FLASH_ON_MS ? !an : an;
    } catch (e) { return an; }
  }
  // Gamepad -> HUD-Knoepfe der virtuellen Fahrt (aus PR 4 von gnen54, gerufen aus pollGamepad in 90-ghosts.js):
  // dieselbe Wirkung wie ein Klick, damit Pad und Maus nie auseinanderlaufen. Licht-Taste = Knopf "Licht",
  // Gelb-Taste getippt = Knopf "Box", 1 s gehalten = Knopf "Gelbe Flagge" (wie im Cockpit).
  function vfKnopf(id) {
    const k = VF.schicht ? VF.schicht.querySelector('[data-vf="' + id + '"]') : null;
    if (k && !k.disabled) k.click();
  }
  const vfFlagPad = { seit: null, gefeuert: false, gesperrt: false, losGesehen: false, schicht: null };
  // v1.6.114 GEMELDET: "Wenn ich mit X Rennen starten druecke (DualShock), wird ein Boxenstopp getriggert." Dieselbe
  // Taste bestaetigt den Startbildschirm (race-gridscreen); beim Loslassen lief sie schon in die virtuelle Fahrt und
  // galt dort als "getippt" = Box. Jetzt zaehlt nur ein Druck, der in der bereiten Fahrt BEGANN: nicht beim Laden,
  // nicht mit offenem Startbildschirm, nicht im Countdown, und erst nachdem die Taste in dieser Fahrt einmal los war.
  function vfFlagTasteFrei() {
    if (VF.laedt || VF.ampel) return false;
    const g = $('race-gridscreen');
    if (g && !g.hidden) return false;
    try { if (raceState === 'countdown') return false; } catch (e) { /* egal */ }
    return true;
  }
  function vfFlagTaste(an) {
    // v1.6.54: im Drift ist die Taste die Handbremse (kein Boxenstopp, keine Gelbe Flagge).
    if (vfHandbremse(an)) { vfFlagPad.seit = null; return; }
    if (vfFlagPad.schicht !== VF.schicht) { vfFlagPad.schicht = VF.schicht; vfFlagPad.losGesehen = false; vfFlagPad.gesperrt = false; vfFlagPad.seit = null; }
    if (!an) vfFlagPad.losGesehen = true;
    if (vfFlagPad.gesperrt) { if (!an) vfFlagPad.gesperrt = false; return; }
    const jetzt = performance.now();
    if (an && vfFlagPad.seit === null && (!vfFlagPad.losGesehen || !vfFlagTasteFrei())) { vfFlagPad.gesperrt = true; return; }
    if (an && vfFlagPad.seit === null) { vfFlagPad.seit = jetzt; vfFlagPad.gefeuert = false; }
    if (an && !vfFlagPad.gefeuert && jetzt - vfFlagPad.seit >= 1000) { vfFlagPad.gefeuert = true; vfKnopf('flag'); }
    if (!an && vfFlagPad.seit !== null) {
      if (!vfFlagPad.gefeuert) vfKnopf('box');
      vfFlagPad.seit = null;
    }
  }
  function vfModellMalen(gl, pv, blick, auge) {
    vfModellZeichnen(gl, pv, blick, VF.modell, VF.tprog, VF.x, VF.y, VF.h, VF.feder, VF.lenkWinkel, VF.raddreh, VF.radModell,
      vfLichtMitHupe(typeof headlightsOn === 'undefined' ? true : !!headlightsOn),
      !!(physEngine.outputs && physEngine.outputs.lights && physEngine.outputs.lights.brake), vfFederSicht(), VF.pitch || 0, auge, vfLack(), vfBoxAnim());
  }
  // v1.7.6 BESTELLT: "beim Boxenstopp soll das Auto aufgebockt werden (wie ueblich bei einem GT3-Auto), erstelle dann
  // eine Animation, wie die Raeder abgehen nach aussen und neue drankommen". Waehrend des Reifenwechsels (pitState
  // 'servicing' mit Reifen) hebt sich das ganze Auto um VF_BOX_HUB (Modellmass, ~10 cm) - weich in 0,4 s. Die Raeder,
  // die der Boxenstopp gerade abgebaut hat (pitWheelsOff, erst hinten, dann vorn), gleiten nach aussen, sind kurz weg
  // und das neue Rad gleitet herein. Nur das eigene Auto.
  const VF_BOX_HUB = 0.1;
  function vfBoxAnim() {
    const jetzt = performance.now();
    const dt = VF.boxAnimAt ? Math.min(0.1, (jetzt - VF.boxAnimAt) / 1000) : 0;
    VF.boxAnimAt = jetzt;
    let reifen = false;
    try { reifen = pitState === 'servicing' && !!pitPlan && !!pitPlan.tyres && !!pitDone && !pitDone.tyres; } catch (e) { reifen = false; }
    const ziel = reifen ? 1 : 0;
    VF.boxHub = (VF.boxHub || 0) + Math.sign(ziel - (VF.boxHub || 0)) * Math.min(Math.abs(ziel - (VF.boxHub || 0)), dt / 0.4);
    const raus = [0, 0, 0, 0], weg = [false, false, false, false];
    if (reifen && typeof pitWheelsOff === 'function' && pitTyreTarget > 0) {
      const ab = pitWheelsOff();
      const anteil = Math.max(0, Math.min(0.999, pitTyreElapsed / pitTyreTarget)) * PIT_RAD_PAARE.length;
      const u = (anteil - Math.floor(anteil)) / PIT_RAD_AB_ANTEIL;   // 0..1 im abgebauten Teil des Fensters
      for (const i of ab) {
        raus[i] = u < 0.35 ? u / 0.35 : u > 0.65 ? Math.max(0, (1 - u) / 0.35) : 1;
        weg[i] = u >= 0.45 && u <= 0.55;
      }
    }
    if (!(VF.boxHub > 0) && !raus.some((x) => x > 0)) return null;
    return { hub: (VF.boxHub || 0) * VF_BOX_HUB, raus, weg };
  }
  // v1.5: wie weit der Reifen an einem Rad gequetscht ist (0 bis VF_REIFEN_Q.max), rein fuer den Selbsttest.
  // Absenkung des Aufbaus am Rad (x = Spurhaelfte mit Seite, zRel = Abstand zum Schwerpunkt laengs), aus Hub fez.z,
  // Wanken fez.ph (vfRz: +x hebt sich bei ph > 0) und Nicken fez.th (vfRx: +z senkt sich bei th > 0), wie der Aufbau.
  const VF_REIFEN_Q = { ruhe: 0.02, max: 0.07, k: 0.5 };
  function vfReifenQuetsch(fez, g, x, zRel, radius, nick) {
    const f = fez || { z: 0, th: 0, ph: 0 }, gg = g || 1;
    const senk = f.z * gg - x * Math.sin(f.ph * gg) + zRel * Math.sin((f.th + (nick || 0)) * gg * 0.55);
    return Math.max(0, Math.min(VF_REIFEN_Q.max, VF_REIFEN_Q.ruhe + VF_REIFEN_Q.k * senk / Math.max(1e-6, radius)));
  }
  // Ein Modell an einer Stelle zeichnen. Wird fuer das Spielerauto und fuer jeden NPC benutzt:
  // M ist das gebaute Modell (vfModellBauen), T das Texturprogramm, fe der Federungszustand.
  function vfModellZeichnen(gl, pv, blick, M, T, x, y, h, fe, lenkWinkel, raddreh, radModell, licht, bremst, fs, nick, auge, lackHex, boxAnim) {
    if (lackHex && M && M.meta && vfNurLivrees(M.meta.kennung)) lackHex = '';   // v1.8.105: nur Lackierungen, keine Lackfarbe
    const d = M.d, u = T.u;
    // v1.6.85 (Issue #17): if a livery is chosen for this car, its body uses the livery texture
    // instead of the base paint texture (same UV layout). Read per model so NPCs keep their own look.
    const livreeId = (M.livree && M.livreeTex) ? vfLivree(M.meta.kennung) : '';
    // v1.7.32 (Leistung): ab gut drei Wagenlaengen die leichte Fassung (falls geladen) und ohne Innenraum.
    const fern = !!(auge && Math.hypot(auge[0] - x, auge[2] - y) > VF_AUTO.L * 3.2);
    const Q = (fern && M.lod) ? M.lod : M;
    const s = VF_EINHEITEN_JE_M;   // aus PR 24 von gnen54: echte 1:50-Groesse
    // v1.7.132: das RC Flugzeug bringt seine Weltmatrix mit (M.flugW, vfFlugModellMatrizen), ohne Federung.
    const lage = M.flugW || vfMal(vfLage(x, y, h), vfS(s, s, s));
    const g = fs || 1, fez = fe || { z: 0, th: 0, ph: 0 };
    const zSp = d.vorderachse - d.a, boden = (d.reifen.vorn.bodenfreiheit + d.reifen.hinten.bodenfreiheit) / 2;
    // Aufbau: um den Schwerpunkt genickt und gerollt, eingefedert nach unten.
    const hub = boxAnim ? boxAnim.hub : 0;   // v1.7.6: aufgebockt beim Boxenstopp (vfBoxAnim)
    const aufbau = M.flugW ? lage : vfKette(lage, vfT(0, boden - fez.z * g + hub, zSp), vfT(0, d.schwerpunktHoehe, 0), vfRx((fez.th + (nick || 0)) * g * 0.55), vfRz(fez.ph * g),
      vfT(0, -d.schwerpunktHoehe, -zSp));
    gl.useProgram(T.p);
    for (let i = 0; i < 16; i++) T.pv[i] = pv[i];
    gl.uniformMatrix4fv(u.m, false, T.pv);
    vfTzSetzen(gl, u);
    gl.uniform1i(u.tx, 0);
    // v1.3.124 (nur Quality): Blickpunkt fuer den Glanz und Selbst-Schatten aus der Schattenkarte
    // (Textur-Einheit 1) - die Autos empfangen ihre eigenen Schatten.
    const hatSch = !!(T.qual && VF.schatte && VF.schM);
    if (T.qual) {
      gl.uniform3f(u.auge, auge[0], auge[1], auge[2]);
      gl.uniform1f(u.schatt, hatSch ? 1 : 0);
      if (hatSch) { for (let i = 0; i < 16; i++) T.schM[i] = VF.schM[i]; gl.uniformMatrix4fv(u.schM, false, T.schM); }
      else gl.uniformMatrix4fv(u.schM, false, VF_EINS);
      gl.uniform1f(u.bias, VF_SCHATTEN_BIAS);
      gl.uniform1f(u.biasPixel, VF.schatte ? VF_SCHATTEN_PCF / VF.schatte.size : 0);
      gl.uniform1i(u.sch, 1);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, VF.schatte ? VF.schatte.tex : null);
      // v1.5.94 (G2): Umgebungskarte auf Einheit 2.
      const umw = VF.umw && VF.umw.fertig ? VF.umw.tex : null;
      gl.uniform1i(u.umw, 2); gl.uniform1f(u.umwAn, umw ? 1 : 0);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, umw);
      gl.activeTexture(gl.TEXTURE0);
      if (T.ultra) vfUltraAutoSetzen(gl, u);   // v1.7.116
    }
    gl.enableVertexAttribArray(T.ap); gl.enableVertexAttribArray(T.an); gl.enableVertexAttribArray(T.auv);
    let dreckJetzt = 0;   // v1.7.26 (Ultra): Dreck nur auf Karosserieteilen
    const nassJetzt = vfUltraAn() ? vfRegenStaerke() : 0;
    let wGleich = false;   // erst nach dem ersten Upload in diesem Aufruf gueltig
    const setze = (w, tint, emis, alpha, am, hell, klar, glas, lackF) => {
      if (u.dreck) { gl.uniform1f(u.dreck, dreckJetzt); gl.uniform1f(u.nass, nassJetzt); }
      // v1.7.116: gleiche Matrix wie das vorige Teil (alle Karosserieteile): Upload und Normalenmatrix sparen
      let gleich = wGleich;
      for (let i = 0; gleich && i < 16; i++) if (T.f16[i] !== w[i]) gleich = false;
      if (!gleich) {
        for (let i = 0; i < 16; i++) T.f16[i] = w[i];
        gl.uniformMatrix4fv(u.w, false, T.f16);
        const nm = vfNormalen(w);
        for (let i = 0; i < 9; i++) T.f9[i] = nm[i];
        gl.uniformMatrix3fv(u.nm, false, T.f9);
        wGleich = true;
      }
      gl.uniform3f(u.tint, tint[0], tint[1], tint[2]); gl.uniform1f(u.emis, emis);
      gl.uniform1f(u.alpha, vfGeistA ? alpha * vfGeistA : alpha); gl.uniform1f(u.am, am); gl.uniform1f(u.licht, hell); gl.uniform1f(u.lack, lackF || 0);
      if (T.qual) gl.uniform1f(u.klar, klar || 0);
      if (u.glas) gl.uniform1f(u.glas, glas || 0);   // v1.7.30: auch Performance (glaenzende Scheiben)
    };
    const teil = (t) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, Q.vbo);
      gl.vertexAttribPointer(T.ap, 3, gl.FLOAT, false, 32, t.ecke0 * 32);
      gl.vertexAttribPointer(T.an, 3, gl.FLOAT, false, 32, t.ecke0 * 32 + 12);
      gl.vertexAttribPointer(T.auv, 2, gl.FLOAT, false, 32, t.ecke0 * 32 + 24);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, Q.ibo);
      // v1.6.85 (Issue #17): swap the base paint texture for the chosen livery (same UV layout).
      let tx = M.tex[t.tex];
      if (livreeId && t.tex === M.livree.paint && M.livreeTex[livreeId]) tx = M.livreeTex[livreeId];
      else if (livreeId && M.livreeTex[livreeId + ':' + t.tex]) tx = M.livreeTex[livreeId + ':' + t.tex];   // v1.7.128 Anbauteile
      // v1.7.13 GEMELDET (Porsche 992): "There is always the black grounding underneath them" - mit einer Lackfarbe faerbte
      // der Shader die schwarze Grundlackierung um, das Auto wurde dunkel. Mit Lackfarbe die neutrale helle Textur.
      else if (lackHex && M.livree && t.tex === M.livree.paint && M.livreeTex.__neutral) tx = M.livreeTex.__neutral;
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.drawElements(gl.TRIANGLES, t.indizes, gl.UNSIGNED_SHORT, t.index0 * 2);
    };
    const flaeche = (ecken, tx) => {      // ecken: je Ecke x y z u v (Welt)
      // v1.6.48: ein fester Puffer je Modell statt eines neuen Arrays je Bild (weniger Muellsammlung auf dem Handy).
      const a = M.quadF || (M.quadF = new Float32Array(6 * 8));
      ecken.forEach((e, i) => a.set([e[0], e[1], e[2], 0, 1, 0, e[3], e[4]], i * 8));
      gl.bindBuffer(gl.ARRAY_BUFFER, M.quad);
      gl.bufferData(gl.ARRAY_BUFFER, ecken.length === 6 ? a : a.subarray(0, ecken.length * 8), gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(T.ap, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(T.an, 3, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(T.auv, 2, gl.FLOAT, false, 32, 24);
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.drawArrays(gl.TRIANGLES, 0, ecken.length);
    };
    const ort = (w, p) => [w[0] * p[0] + w[4] * p[1] + w[8] * p[2] + w[12], w[1] * p[0] + w[5] * p[1] + w[9] * p[2] + w[13], w[2] * p[0] + w[6] * p[1] + w[10] * p[2] + w[14]];
    // 1. Schatten unter dem Auto (Boden, nicht mitgeneigt); der Geist wirft keinen.
    // v1.5.156: Bei echter Schattenkarte (Quality) nicht mehr zeichnen - der Blob war ein
    // hellgrauer Fleck unter dem Auto, der nicht mit der Sonne wanderte, waehrend die
    // Schattenkarte den richtigen (sonnenabhaengigen) Schatten schon wirft. Ohne Schattenkarte
    // (Performance, oder wenn das Framebuffer scheitert) bleibt er als weicher Kontaktschatten
    // der Fallback, damit das Auto nicht "schwebt".
    if (M.schatten && !vfGeistA && !hatSch) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      // Weicher Blob (nur noch als Fallback ohne Schattenkarte): voller Umriss, gut sichtbar.
      const kd = 1;
      setze(VF_EINS, [1, 1, 1], 0, 0.75, 1, 0, 0, 0);
      const hb = d.breite * 0.62 * kd, hl = d.laenge * 0.55 * kd;
      const q = [[hb, 0.012, hl + zSp, 0, 0], [-hb, 0.012, hl + zSp, 1, 0], [-hb, 0.012, -hl + zSp, 1, 1], [hb, 0.012, -hl + zSp, 0, 1]].map((p) => ort(lage, p).concat(p.slice(3)));
      flaeche([q[0], q[1], q[2], q[0], q[2], q[3]], M.schatten);
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    // 2. Aufbau, undurchsichtige Teile; Scheinwerfer und Ruecklicht leuchten selbst
    // v1.6.81 GEMELDET: "Bremslicht in AR ist zu hell (und die anderen Lichter evtl. auch)". Vor dem Kamerabild
    // (AR, Marker-AR) leuchten Lichter schwaecher und die Lichtpunkte sind kleiner (VF_AR_LICHT).
    const arL = (VF.ar || VF.marker) ? VF_AR_LICHT : null;
    // v1.7.32 GEMELDET: "Lichterleuchten realistischer machen (aktuell sehr extrem vor allem beim bremsen)". Seit 1.7.31
    // wirkt auch das Leuchten (Bloom); Selbstleuchten, Lichtpunkte und Kegel sind deshalb deutlich zurueckgenommen.
    const ruecklichtEmis = (bremst ? 0.9 : (licht ? 0.4 : 0)) * (arL ? arL.emis : 1);
    const lackTint = vfLackTint(lackHex);
    // v1.8.105: Glanz der Lackierung (auto.json list[].glanz): Klarlack der lackierten Karosserie 0,5 * glanz (Quality; Ultra
    // liest klar ueber 0,5 als staerkere Spiegelung, VF_ULTRA_AUTO_PLASTIK). Performance hat keinen Klarlack: unveraendert.
    const klarLack = 0.5 * ((livreeId && !lackHex && M.livreeGlanz && M.livreeGlanz[livreeId]) || 1);
    // v1.7.32 (Leistung): ab gut drei Wagenlaengen sieht man den Innenraum durch die Scheiben nicht mehr - weglassen.
    for (const t of Q.aufbauTeile) {
      if (fern && vfIstInnen(t)) continue;
      const emis = t.rolle === 'scheinwerfer' ? (licht ? 1.3 * (arL ? arL.emis : 1) : 0) : t.rolle === 'ruecklicht' ? ruecklichtEmis : 0;
      // Karosserie mit leichtem Clear-Coat-Glanz (klar, nur Quality), Scheiben/Glas dagegen nicht.
      // Der Lack betrifft nur Karosserieteile: Scheinwerfer, Ruecklichter und Scheiben bleiben unveraendert.
      // v1.6.91 BESTELLT: "exhaust pipes, lights, etc. still get colored. this shouldn't happen." Die
      // Auspuffrohre, der Motorraum, Antenne, Kennzeichen, Gitter, Unterboden und Scheibenwischer sind
      // eigene Teile, aber in auto.json als 'karosserie' abgelegt - sie wuerden also mitgefärbt. Ihr
      // Name beginnt mit einem Nicht-Lack-Praefix, deshalb bleiben sie beim Umfaerben unveraendert.
      const lackTeil = (!t.rolle || t.rolle === 'karosserie' || t.rolle === 'lack')
        && !/^(EXHAUST|ENGINE|ANTENNA|PLATE|GRILLE|REARGRILLE|WIPER|UNDER)/.test(t.name);
      // v1.5.157: klar 0.3 -> 0.5 (mehr Klarlack-Glanz in Quality). Die Raeder bleiben bei 0.2, das
      // Glas unveraendert - nur die Karosserie bekommt den naesseren Glanz.
      dreckJetzt = lackTeil ? vfUltraDreckFuer(x, y) : 0;
      setze(M.wrackW && M.wrackW.get(t) ? M.wrackW.get(t) : M.stellW && M.stellW.get(t) ? M.stellW.get(t) : t.prop && M.propW ? M.propW : t.nabe && M.radW && M.radW.get(t) ? M.radW.get(t) : aufbau, lackTeil ? lackTint : VF_WEISS, emis, 1, 0, 1, (M.livree && t.tex === M.livree.paint) ? klarLack : 0.5, 0, lackTeil && lackHex ? 1 : 0);
      teil(t);
    }
    dreckJetzt = 0;
    // 3. Raeder: Mitte auf Reifenradius, vorn eingeschlagen, alle drehen; rechts gespiegelt (Muttern aussen)
    const radTeile = Q.radTeile;
    const halbW = d.breite / 2;
    [[1, 'vorn', d.vorderachse], [-1, 'vorn', d.vorderachse], [1, 'hinten', d.hinterachse], [-1, 'hinten', d.hinterachse]].forEach(([seite, ax, z]) => {
      const r = d.reifen[ax];
      // v1.7.6: Radwechsel - Index wie im Boxenstopp (0 vorn links, 1 vorn rechts, 2 hinten links, 3 hinten rechts).
      const radNr = (ax === 'vorn' ? 0 : 2) + (seite === 1 ? 0 : 1);
      const ab = boxAnim ? boxAnim.raus[radNr] : 0;
      if (boxAnim && boxAnim.weg[radNr]) return;          // kurz ohne Rad: das alte ist ab, das neue noch nicht dran
      const radX = seite * ab * r.breite * 2.2, radY = hub;
      const dreh = vfRy(ax === 'vorn' ? -(lenkWinkel || 0) : 0);
      // v1.5 (Quality): Reifenverformung. Der Reifen wird unten flacher und breiter, je tiefer der Aufbau an
      // diesem Rad einfedert (Hub, Wanken, Nicken aus fez wie beim Aufbau oben); die Mitte sinkt mit, damit
      // er auf dem Boden bleibt. Nicht drehend (vor vfRx), Performance unveraendert.
      const q = T.qual ? vfReifenQuetsch(fez, g, seite * r.spur / 2, z - zSp, r.radius, nick) : 0;
      const quetsch = q ? vfS(1 + 0.6 * q, 1 - q, 1) : VF_EINS;
      const w = vfKette(lage, vfT(seite * r.spur / 2 + radX, r.radius * (1 - q) + radY, z), dreh, quetsch, vfRx(raddreh || 0),
        vfS(seite * r.breite, 2 * r.radius, 2 * r.radius));
      // v1.5.104 (aus PR 3 von gnen54): Teile mit "achse" (vorn/hinten) nur an dieser Achse - eigene Raeder je Achse (Spider NG1).
      radTeile.forEach((t) => { if (t.achse && t.achse !== ax) return; setze(w, [1, 1, 1], 0, 1, 0, 1, 0.2, 0); teil(t); });
      // v1.7.26 (Ultra): Bewegungsunschaerfe - das Rad noch viermal leicht verdreht und durchscheinend.
      const unsch = radTeile.length ? vfUltraRadUnschaerfe(x, y) : 0;
      if (unsch > 0.05) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        for (const off of [-0.13, 0.13]) {   // v1.7.32 (Leistung): zwei statt vier Durchgaenge
          const w2 = vfKette(lage, vfT(seite * r.spur / 2 + radX, r.radius * (1 - q) + radY, z), dreh, quetsch, vfRx((raddreh || 0) + off),
            vfS(seite * r.breite, 2 * r.radius, 2 * r.radius));
          radTeile.forEach((t) => { if (t.achse && t.achse !== ax) return; setze(w2, [1, 1, 1], 0, 0.3 * unsch, 0, 1, 0.2, 0); teil(t); });
        }
        gl.depthMask(true); gl.disable(gl.BLEND);
      }
      if (!radTeile.length) {
        // Fallback: die echten Rad-Teile der Vulture V5.R (mit Reifen-/Felgen-Textur).
        const radM = radModell;
        if (radM && radM.teile.length) {
          // Mitte des Rads auf der halben Spur; bis 1.5.83 so weit nach aussen, dass es 12 cm UEBER die Karosserie
          // ragte (GEMELDET "stehen zu weit nach außen ab"). Jetzt endet der Reifen hoechstens 3 cm innerhalb der Flanke.
          const xW = seite * vfRadX(r, halbW);
          const wF = vfKette(lage, vfT(xW + radX, r.radius * (1 - q) + radY, z), dreh, quetsch, vfRx(raddreh || 0),
            vfS(seite * r.breite, 2 * r.radius, 2 * r.radius));
          setze(wF, [1, 1, 1], 0, 1, 0, 1, 0.2, 0);
          radM.teile.forEach((t) => {
            gl.bindBuffer(gl.ARRAY_BUFFER, radM.vbo);
            gl.vertexAttribPointer(T.ap, 3, gl.FLOAT, false, 32, t.ecke0 * 32);
            gl.vertexAttribPointer(T.an, 3, gl.FLOAT, false, 32, t.ecke0 * 32 + 12);
            gl.vertexAttribPointer(T.auv, 2, gl.FLOAT, false, 32, t.ecke0 * 32 + 24);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, radM.ibo);
            gl.bindTexture(gl.TEXTURE_2D, radM.tex[t.tex]);
            gl.drawElements(gl.TRIANGLES, t.indizes, gl.UNSIGNED_SHORT, t.index0 * 2);
          });
        }
      }
    });
    // 4. Scheiben und Scheinwerferglas (durchscheinend, getoent)
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    // v1.6.44 (gnen54, 59a9f1a): sitzt die Kamera IM Auto (Caravelle: hinter der Frontscheibe), nur ein Hauch Glas -
    // sonst waere das Bild durch die Toenung fast schwarz.
    const innen = auge && Math.hypot(auge[0] - x, auge[2] - y) < d.laenge * s * 0.45 && auge[1] < (d.hoehe || 1.4) * s;
    // v1.7.32: Glas leicht nach vorn geschoben - es liegt bei manchen Modellen deckungsgleich auf der Karosserie.
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2);
    for (const t of Q.glasTeile) {
      if (t.rolle === 'glas') { setze(aufbau, VF_GLAS_TINT, 0, innen ? Math.min(0.12, vfScheibenToenung()) : vfScheibenToenung(), 0, 1, 0, innen ? 0.2 : 1); teil(t); }
      else { setze(aufbau, VF_WEISS, licht ? 0.6 * (arL ? arL.emis : 1) : 0, 0.9, 1, 1, 0, 0.5); teil(t); }
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    // 5. Leuchten: Lichtpunkte (zur Kamera gedreht) und vorn der Lichtkegel auf der Bahn
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    const rechts = [blick[0], blick[4], blick[8]], oben = [blick[1], blick[5], blick[9]];
    const punkt = (p, gr, farbe, staerke) => {
      if (arL) { gr *= arL.gross; staerke *= arL.staerke; }
      const c = ort(aufbau, p), k = gr * s;
      const e = (a, b) => [c[0] + (rechts[0] * a + oben[0] * b) * k, c[1] + (rechts[1] * a + oben[1] * b) * k, c[2] + (rechts[2] * a + oben[2] * b) * k];
      const q = [e(-1, -1).concat([0, 0]), e(1, -1).concat([1, 0]), e(1, 1).concat([1, 1]), e(-1, 1).concat([0, 1])];
      setze(VF_EINS, farbe, 0, staerke, 1, 0, 0, 0);
      flaeche([q[0], q[1], q[2], q[0], q[2], q[3]], M.glanz);
    };
    if (licht) {
      const vorn = d.laenge / 2 + zSp;
      // v1.7.74: nachts heller, laenger und breiter (vfNachtLicht).
      const nl = vfNachtLicht(), weit = 13 + 11 * nl, breit = 3.2 + 2.2 * nl;
      const kegel = [[0.9, 0.02, vorn, 0.25, 0.5], [-0.9, 0.02, vorn, 0.75, 0.5], [-breit, 0.02, vorn + weit, 1, 1], [breit, 0.02, vorn + weit, 0, 1]]
        .map((p) => ort(lage, p).concat(p.slice(3)));
      setze(VF_EINS, [1, 0.95, 0.82], 0, 0.22 * (1 + 1.8 * nl) * (arL ? arL.kegel : 1), 1, 0, 0, 0);
      flaeche([kegel[0], kegel[1], kegel[2], kegel[0], kegel[2], kegel[3]], M.glanz);
      (M.meta.lichter.front && M.meta.lichter.front.length ? M.meta.lichter.front : [[d.breite * 0.35, d.hoehe * 0.5, d.laenge / 2 - 0.15, 0.2], [-d.breite * 0.35, d.hoehe * 0.5, d.laenge / 2 - 0.15, 0.2]])
        .forEach((l) => punkt(l, l[3] * 1.8 * (1 + 0.35 * vfNachtLicht()), [1, 0.96, 0.85], 0.6 * (1 + 0.7 * vfNachtLicht())));
      (M.meta.lichter.rueck && M.meta.lichter.rueck.length ? M.meta.lichter.rueck : [[d.breite * 0.35, d.hoehe * 0.5, -d.laenge / 2 + 0.15, 0.15], [-d.breite * 0.35, d.hoehe * 0.5, -d.laenge / 2 + 0.15, 0.15]])
        .forEach((l) => punkt(l, l[3] * 1.1, [1, 0.1, 0.06], 0.3));
    }
    if (bremst) (M.meta.lichter.brems && M.meta.lichter.brems.length ? M.meta.lichter.brems : [[d.breite * 0.35, d.hoehe * 0.5, -d.laenge / 2 + 0.15, 0.2], [-d.breite * 0.35, d.hoehe * 0.5, -d.laenge / 2 + 0.15, 0.2]])
      .forEach((l) => punkt(l, l[3] * 1.4, [1, 0.08, 0.04], 0.5));
    gl.depthMask(true); gl.disable(gl.BLEND);
    [T.ap, T.an, T.auv].forEach((a) => gl.disableVertexAttribArray(a));
  }
  // v1.6.81: Lichter vor dem Kamerabild (AR): Selbstleuchten, Groesse und Staerke der Lichtpunkte, Lichtkegel.
  const VF_AR_LICHT = { emis: 0.5, gross: 0.45, staerke: 0.4, kegel: 0.35 };
  function vfZeit(ms) { return ms === null || ms === undefined ? '–' : (ms / 1000).toFixed(2) + ' s'; }
  // ---- HUD im Stil von ACC (WIP) -----------------------------------------------------------------
  // BESTELLT: "Aendere im virtuellen Fahren das UI so, dass es so aehnlich wie Assetto Corsa
  // Competizione (ACC) aussieht, nur mit der blauen Akzentfarbe."
  // Kantige, fast schwarze Kacheln mit schmaler Akzentlinie in --k-blau: oben links Zeiten (Modus,
  // Runde, Delta, Letzte, Beste), unten Mitte der Tacho-Block (Drehzahl als Segmentbalken, Gang gross
  // in der Mitte, Tempo links, Drehzahl rechts), daneben Reifen (vier Felder in Temperaturfarbe) und
  // Tank (Wert und Balken). Nichts von vorher faellt weg.
  // KOSTEN: das HUD laeuft je Bild. Die Elemente sind beim Start einmal gesucht (VF.ui), geschrieben
  // wird nur, was sich gegenueber dem letzten Wert (VF.ui.alt) aendert - Texte, eine CSS-Variable
  // (Drehzahl in 20 Stufen, nur clip-path, kein Layout), transform am Tankbalken, Farben der Reifen
  // nur bei ganzem Grad. Keine Layout-Abfragen.
  // DELTA: Zeit dieser Runde gegen die beste Runde am selben Punkt der Mittellinie (VF.splits je
  // Punkt, beim ersten Erreichen), alle 0,1 s mit der Rundenzeit.
  function vfZeitAcc(ms, stellen) {
    if (ms === null || ms === undefined || !isFinite(ms)) return stellen === 1 ? '-:--.-' : '-:--.---';
    // Abgeschnitten wie eine Zeitnahme (nie aufgerundet, also nie "0:60.0").
    const teil = Math.pow(10, stellen), ein = Math.floor(Math.max(0, ms) * teil / 1000);
    const sek = Math.floor(ein / teil), m = Math.floor(sek / 60), s = sek % 60;
    return m + ':' + (s < 10 ? '0' : '') + s + '.' + String(ein % teil).padStart(stellen, '0');
  }
  function vfDeltaText(d) { return d === null ? '--.--' : (d > 0 ? '+' : (d < 0 ? '-' : '')) + Math.abs(d / 1000).toFixed(2); }
  function vfHudBauen(schicht) {
    const q = (sel) => schicht.querySelector(sel);
    VF.ui = { runde: q('.vf-runde'), letzte: q('.vf-letzte'), beste: q('.vf-beste'), delta: q('.vf-delta'), deltaBar: q('.vf-delta-bar > i'),
              modus: q('.vf-modus'), abseits: q('.vf-abseits'), acc: q('.vf-acc'), tempo: q('.vf-acc .vf-tempo'), gang: q('.vf-gang'),
              rpm: q('.vf-rpm'), reifen: Array.from(schicht.querySelectorAll('.vf-reifen > i')), tank: q('.vf-tank'), tankBar: q('.vf-tank-bar > i'),
              dreh: q('.vf-dreh-stab'), kamFrei: q('.vf-kamfrei'),
              hub: { box: q('.vf-hub'), z: q('.vf-hub-z'), v: q('.vf-hub-v') }, alt: {} };
    VF.wetterKnopf = q('[data-vf="wetter"]'); VF.wetterNass = null;
  }
  function vfHud() {
    const u = VF.ui;
    if (!u) return;
    // Wetter-Knopf hell, solange es regnet (auch nach einem geplanten Wechsel).
    const wk = VF.wetterKnopf;
    if (wk) {
      const nass = typeof weather !== 'undefined' && weather === 'rain';
      if (VF.wetterNass !== nass) { VF.wetterNass = nass; wk.classList.toggle('vf-an', nass); wk.setAttribute('aria-pressed', nass ? 'true' : 'false'); }
    }
    const A = u.alt, st = physEngine.state;
    const txt = (el, key, v) => { if (A[key] !== v) { A[key] = v; el.textContent = v; } };
    const kmh = Math.round(vfAnzeigeKmh(st.speedKmh));   // wie im Cockpit (race-speed); v1.8.80: ohne Weg-Faktor
    // Zeiten: Rundenzeit in 0,1 s, das Delta mit ihr.
    const lauf = VF.rundeAb ? rennZeitJetzt() - VF.rundeAb : null;
    const lq = lauf === null ? null : Math.floor(lauf / 100) * 100;
    if (A.lq !== lq) {
      A.lq = lq;
      u.runde.textContent = vfZeitAcc(lq, 1);
      const ref = VF.besteSplits && lauf !== null ? VF.besteSplits[VF.idx] : undefined;
      const d = ref === undefined ? null : lauf - ref;
      txt(u.delta, 'd', vfDeltaText(d));
      const kl = d === null ? '' : (d > 0 ? 'langsamer' : 'schneller');
      if (A.dk !== kl) { A.dk = kl; u.delta.parentNode.dataset.d = kl; }
      const f = d === null ? 0 : Math.max(-1, Math.min(1, -d / 2000));
      if (A.df !== f) { A.df = f; u.deltaBar.style.transform = 'scaleX(' + f.toFixed(3) + ')'; }
    }
    txt(u.letzte, 'l', vfZeitAcc(VF.letzte, 3));
    txt(u.beste, 'b', vfZeitAcc(VF.beste, 3));
    let modusTxt = '';
    if (VF.modus && RACE_MODES[VF.modus]) {
      if (VF.modus === 'practice') modusTxt = t('Training');
      else {
        modusTxt = RACE_MODES[VF.modus].label;
        if (VF.modus === 'laps') modusTxt += ' · ' + Math.min(VF.runden, VF.limit) + '/' + VF.limit;
        else if (VF.modus === 'derby') modusTxt += ' · ' + VF.derbyHealth + ' HP · ' + VF.derbyKills + (VF.limit > 0 ? '/' + VF.limit : '') + ' ' + t('Kills');
        else if (VF.modus === 'knockout') modusTxt += ' · ' + VF.koLeben + ' ' + t('Leben');
        else if (VF.modus === 'bestzeit') modusTxt += ' · ' + vfZeitAcc(VF.beste, 3);
        else modusTxt += ' · ' + vfZeit(Math.floor(VF.modusZeit * 1000 / 100) * 100);
        if (vfPflichtGilt()) modusTxt += ' · ' + t('Box') + ' ' + Math.min(VF.boxDurch || 0, vfPflichtBox()) + '/' + vfPflichtBox();
      }
    }
    // v1.7.115: "BOX"-Marke fuer NPCs in der Boxengasse (mit Restzeit im Stand).
    const npcBox = vfNpcBoxText();
    if (npcBox) modusTxt += (modusTxt ? ' · ' : '') + npcBox;
    txt(u.modus, 'm', modusTxt);
    if (u.abseits.hidden === VF.abseits) u.abseits.hidden = !VF.abseits;
    const frei = vfKameraGedreht();
    if (u.kamFrei.hidden === frei) u.kamFrei.hidden = !frei;
    // v1.6.27 (Issue #15): Helikopter - statt Tacho-Block die Anzeige von Hoehe und Tempo.
    if (u.hub && u.hub.box) {
      const an = !!VF.hubschrauber;
      if (A.hub !== an) { A.hub = an; u.hub.box.hidden = !an; u.acc.hidden = an; }
      if (an) {
        const F = VF.flug || { vx: 0, vy: 0 };
        if (VF.flieger) {
          // v1.7.132: RC Flugzeug - Hoehe der Raeder ueber dem Boden, Gashebel (bleibt stehen) und Fluggeschwindigkeit
          const S = F.F ? F : null, fz = S ? Math.max(0, (VF.z || 0) - vfFlugBodenZ(Math.asin(Math.max(-1, Math.min(1, S.F[1]))))) : 0;
          txt(u.hub.z, 'hz', Math.round(fz / TRACK_UNITS_PER_CM) + ' cm · ' + t('Gas') + ' ' + Math.round(100 * (S ? S.gasHalt || 0 : 0)) + ' %');
          txt(u.hub.v, 'hv', String(Math.round((VF.flugTempo || 0) * 3.6 / (100 * TRACK_UNITS_PER_CM))));
          return;
        }
        const hz = Math.max(0, Math.round((VF.z || 0) / TRACK_UNITS_PER_CM));   // Modell-cm ueber der Bahn
        txt(u.hub.z, 'hz', hz + ' cm');
        // Tempo in echten km/h (kein TACHO_SCALE: der Hubschrauber fliegt in echten Streckeneinheiten).
        const hv = Math.round(Math.hypot(F.vx, F.vy) * 3.6 / (100 * TRACK_UNITS_PER_CM));
        txt(u.hub.v, 'hv', String(hv));
        return;   // der Tacho-Block entfaellt
      }
    }
    // Tacho-Block: Tempo, Gang, Drehzahl, Reifen, Tank - dieselben Werte wie das Cockpit.
    txt(u.tempo, 'v', String(kmh));
    txt(u.rpm, 'r', String(Math.round(motorDrehzahl(st) / 10) * 10));
    // v1.5.158 GEMELDET: "erster Gang wird als N angezeigt, sollte aber 1 sein". currentGear zaehlt ab 0 (wie im
    // Cockpit, gearLabel in 50-drive.js); vorher stand im 1. Gang "N" und in jedem weiteren eine Zahl zu wenig.
    txt(u.gang, 'g', gearLabel(st));
    const t4 = st.tyreTemp4 || [st.tyreTempC];
    for (let i = 0; i < 4; i++) {
      const T = Math.round(t4[i] !== undefined ? t4[i] : t4[0]);
      if (A['t' + i] !== T) { A['t' + i] = T; u.reifen[i].textContent = T + '°'; u.reifen[i].style.background = reifenFarbe(T); }
    }
    const tank = typeof fuel !== 'undefined' ? fuel : 100;
    txt(u.tank, 'f', fuelLiters(tank) + ' L');
    const tf = Math.round(Math.max(0, Math.min(100, tank)));
    if (A.tf !== tf) { A.tf = tf; u.tankBar.style.transform = 'scaleX(' + (tf / 100) + ')'; }
    // Drehzahl in 20 Segmenten; in den letzten zwei blinkt der Gang blau (Schaltlicht).
    const seg = Math.round(Math.max(0, Math.min(1, anzRpmFrac(st) || 0)) * 20);
    if (A.seg !== seg) {
      A.seg = seg;
      u.dreh.style.setProperty('--f', String(seg / 20));
      const schalt = seg >= 19;
      if (A.schalt !== schalt) { A.schalt = schalt; u.acc.classList.toggle('vf-schalt', schalt); }
    }
  }

  // ---- Beruehrungs-Steuerung (Touch, v1.3.122) -----------------------------------------------
  // BESTELLT: "add touch controls as an option (ideally auto-selected when no gamepad is connected
  // and user is on mobile - on PC arrows are much better on the keyboard so no touch needed)."
  // Links lenken (horizontaler Joystick), rechts Gas/Bremse (vertikal: oben Gas, unten Bremse). Beide
  // schreiben ueber die Schiedsstelle (applySteerInput/applyThrottleInput) mit der eigenen Quelle
  // SRC.TOUCH - so koennen sich Tastatur, Gamepad und Touch nicht gegenseitig ueberschreiben, und die
  // Freigabe nach einer Pause (rennPause) gilt fuer alle Quellen gleich.
  const VF_TOUCH_STORE = 'omegasim-vf-touch';   // 'an'/'aus' = von Hand, sonst automatisch
  function vfTouchGeraet() {
    return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  }
  function vfTouchPadAn() {
    try { return !!(navigator.getGamepads && Array.from(navigator.getGamepads()).some((p) => p)); }
    catch (e) { return false; }
  }
  // Soll die Beruehrungs-Steuerung sichtbar sein? Automatisch auf Touch-Geraeten ohne Gamepad; ein
  // manueller Schalter (Knopf "Steuerung") kann das ueberschreiben.
  // v1.6.23 (Issue #11): drei Stellungen - 'touch' (Stick links, Pedal rechts), 'neigen' (Lenken durch Drehen des
  // Handys, rechts das Pedal) und 'aus'. Gespeichert unter VF_TOUCH_STORE als 'an' / 'neigen' / 'aus'.
  function vfTouchModus() {
    if (!vfTouchGeraet()) return 'aus';
    let manuell = null;
    try { manuell = localStorage.getItem(VF_TOUCH_STORE); } catch (e) { /* privat */ }
    if (manuell === 'neigen') return 'neigen';
    if (manuell === 'an') return 'touch';
    if (manuell === 'aus') return 'aus';
    return vfTouchPadAn() ? 'aus' : 'touch';
  }
  function vfTouchSollAn() { return vfTouchModus() !== 'aus'; }

  // ---- NEIGEN (v1.6.23, Issue #11, WIP) ----
  // BESTELLT: "Lenken durch Neigen des Handys (DeviceOrientation/Gyro, wie die Showroom-Neigung), waehlbar ueber den
  // Knopf Steuerung im virtuellen Fahren. iOS: Bewegungs-Erlaubnis einholen."
  // Das Handy wird quer gehalten und wie ein Lenkrad gedreht. Gerechnet aus der Schwerkraft (devicemotion,
  // accelerationIncludingGravity), gedreht in Bildschirmkoordinaten (screen.orientation.angle): Winkel = atan2(-sx, sy),
  // 0 = aufrecht, positiv = im Uhrzeigersinn (rechts). Die Mitte wird beim Einschalten und beim Start der Fahrt mit der
  // ersten Messung geeicht. Voller Einschlag bei VF_NEIGEN_VOLL Grad, darunter VF_NEIGEN_TOT Grad Totzone. Flach
  // gehalten (Schwerkraft fast nur senkrecht zum Bild) gibt es keinen Wert. iOS meldet die Beschleunigung mit
  // umgekehrtem Vorzeichen.
  const VF_NEIGEN_VOLL = 35, VF_NEIGEN_TOT = 2.5;
  // v1.6.85 BESTELLT: "Introduce a dead-zone setting for the #11 tilting ... Setting should live in the virtual driving
  // options." Totzone in Grad (Vorgabe 2,5 wie bisher), gespeichert unter VF_NEIGEN_TOT_STORE.
  const VF_NEIGEN_TOT_STORE = 'omegasim-vf-neigen-totzone';
  const VF_NEIGEN_TOT_WERTE = [0, 2.5, 5, 7.5, 10, 15];
  function vfNeigenTot() {
    try { const v = parseFloat(localStorage.getItem(VF_NEIGEN_TOT_STORE)); return VF_NEIGEN_TOT_WERTE.indexOf(v) >= 0 ? v : VF_NEIGEN_TOT; } catch (e) { return VF_NEIGEN_TOT; }
  }
  function vfNeigungWinkel(x, y, winkelGrad, ios) {
    const a = (winkelGrad || 0) * Math.PI / 180, s = ios ? -1 : 1;
    const sx = s * (x * Math.cos(a) - y * Math.sin(a)), sy = s * (x * Math.sin(a) + y * Math.cos(a));
    if (!(Math.hypot(sx, sy) >= 2)) return null;
    return Math.atan2(-sx, sy) * 180 / Math.PI;
  }
  // v1.7.6 BESTELLT: "virtuelle Touch-Flaeche fuers Lenken so machen, dass eine kleine Totzone da ist und die Lenkung am
  // Anfang nicht so sensitiv reagiert" und "Lenkungsstaerke nicht linear an Neigung/virtuellen Joystick koppeln, sondern
  // so, dass am Anfang nicht so viel passiert". Kennlinie wie die Lenk-Expo des echten Fahrens (lenkKennlinie,
  // 40-physics.js): Wert hoch g - kleine Ausschlaege lenken wenig, voller Ausschlag bleibt voller Einschlag. Waehlbar in
  // Optionen > Virtuell ("Lenkkurve"), Vorgabe Sanft. Der Touch-Stick hat dazu 6 % Totzone, Neigen seine eigene.
  const VF_LENKKURVE_STORE = 'omegasim-vf-lenkkurve';
  const VF_LENKKURVEN = [{ id: 'linear', n: 'Linear', g: 1 }, { id: 'sanft', n: 'Sanft', g: 1.6 }, { id: 'stark', n: 'Stark', g: 2.2 }];
  // v1.7.32 BESTELLT: "Lenkung nichtlinear machen, mit deadzone von 5 Grad (+-2,5 Grad nach links und rechts) und so, dass am
  // Anfang relativ wenig gelenkt wird." Totzone und Kurve wirken jetzt im Lenkschritt der Fahrt (vfLenkEingang) fuer JEDE
  // Eingabe (Gamepad, Tastatur, Touch, Neigen): +-2,5 Grad Radeinschlag in der Mitte tun nichts, danach die Lenkkurve. Touch
  // und Neigen haben nur noch ihre kleine Eigen-Totzone (Zittern des Fingers, Neigen 2,5 Grad) und keine eigene Kurve mehr.
  const VF_TOUCH_TOT = 0.02;
  const VF_LENK_TOT_GRAD = 2.5;
  function vfLenkEingang(x) {
    const lock = (VF.P && VF.P.lenkGrad) || 45;
    const tot = Math.min(0.2, VF_LENK_TOT_GRAD / lock);
    const v = Math.max(-1, Math.min(1, typeof x === 'number' ? x : 0)), a = Math.abs(v);
    if (a <= tot) return 0;
    return vfLenkKurveAnwenden(Math.sign(v) * Math.min(1, (a - tot) / (1 - tot)));
  }
  function vfLenkkurve() {
    let v = 'sanft';
    try { v = localStorage.getItem(VF_LENKKURVE_STORE) || 'sanft'; } catch (e) { v = 'sanft'; }
    return VF_LENKKURVEN.find((k) => k.id === v) || VF_LENKKURVEN[1];
  }
  function vfLenkKurveAnwenden(x) { return lenkKennlinie(x, vfLenkkurve().g); }
  function vfTouchLenkwert(dx) {
    const a = Math.abs(dx);
    if (a < VF_TOUCH_TOT) return 0;
    return Math.sign(dx) * Math.min(1, (a - VF_TOUCH_TOT) / (1 - VF_TOUCH_TOT));   // v1.7.32: Kurve im Lenkschritt
  }
  function vfNeigungLenkwert(grad, mitte, tot) {
    const tz = tot === undefined ? vfNeigenTot() : tot;
    const d = ((grad - (mitte || 0) + 540) % 360) - 180, b = Math.abs(d);
    if (b < tz) return 0;
    return Math.sign(d) * Math.min(1, (b - tz) / (VF_NEIGEN_VOLL - tz));
  }
  let vfNeigMitte = null;
  const vfIstIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function vfNeigenEreignis(e) {
    if (!VF.aktiv || VF.laedt || VF.hubschrauber || vfTouchModus() !== 'neigen') return;
    const g = e.accelerationIncludingGravity;
    if (!g || typeof g.x !== 'number' || typeof g.y !== 'number') return;
    const ang = screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : (+window.orientation || 0);
    const w = vfNeigungWinkel(g.x, g.y, ang, vfIstIos);
    if (w === null) return;
    if (vfNeigMitte === null) vfNeigMitte = w;
    applySteerInput(SRC.TOUCH, vfNeigungLenkwert(w, vfNeigMitte));   // v1.7.32: Totzone und Kurve im Lenkschritt (vfLenkEingang)
  }
  window.addEventListener('devicemotion', vfNeigenEreignis);
  function vfTouchElement() { return VF.schicht ? VF.schicht.querySelector('.vf-touch') : null; }
  function vfTouchAnzeigen(an) {
    const el = vfTouchElement(), m = vfTouchModus(), heli = !!VF.hubschrauber;
    // v1.6.37 BESTELLT: "The rc helicopter must get its own dual stick virtual control on mobile (if no gamepad is
    // connected)". Im Hubschrauber zwei Sticks statt Lenkung und Pedal; Neigen gilt dort nicht (zaehlt als Touch).
    if (el) { el.hidden = !an; el.classList.toggle('vf-touch-neigen', m === 'neigen' && !heli); el.classList.toggle('vf-touch-heli-an', heli); el.classList.toggle('vf-touch-drift', !heli && vfIstDrift()); }
    if (VF.schicht) VF.schicht.classList.toggle('vf-mit-touch', !!an);   // v1.7.43: kleinerer Tacho-Block neben den Touch-Flaechen
    const kn = VF.schicht ? VF.schicht.querySelector('[data-vf="touch"]') : null;
    if (kn) {
      kn.classList.toggle('vf-an', an);
      const ti = t('Steuerung') + ': ' + (m === 'neigen' ? t('Neigen') + ' (WIP)' : m === 'touch' ? t('Touch') : t('Aus'));
      kn.title = ti; kn.setAttribute('aria-label', ti);
    }
  }
  function vfTouchAktualisieren() {
    const kn = VF.schicht ? VF.schicht.querySelector('[data-vf="touch"]') : null;
    if (kn) kn.hidden = !vfTouchGeraet();   // den Knopf nur auf Touch-Geraeten zeigen
    vfTouchAnzeigen(vfTouchSollAn());
  }
  function vfTouchUmschalten() {
    // v1.6.23: reihum Touch -> Neigen -> Aus -> Touch.
    const m = vfTouchModus(), neu = m === 'touch' ? 'neigen' : m === 'neigen' ? 'aus' : 'an';
    try { localStorage.setItem(VF_TOUCH_STORE, neu); } catch (e) { /* privat */ }
    try { releaseSteerInput(SRC.TOUCH); } catch (e) { /* egal */ }
    vfNeigMitte = null;
    if (neu === 'neigen') {
      // iOS 13+: Bewegungsdaten nur nach Erlaubnis, und die Frage nur aus einem Tipp heraus (das ist dieser).
      try { if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') DeviceMotionEvent.requestPermission().catch(() => {}); } catch (e) { /* egal */ }
      showHudToast(t('Steuerung') + ': ' + t('Neigen') + ' (WIP) - ' + t('Handy quer halten und wie ein Lenkrad drehen'));
    }
    vfTouchAktualisieren();
  }
  // Zeigerzustand je Steuerelement (je ein Zeiger, damit zwei Finger sich nicht stoeren).
  function vfTouchBauen() {
    vfNeigMitte = null;   // Neigen: die Mitte mit der ersten Messung dieser Fahrt eichen
    const el = vfTouchElement();
    if (!el) return;
    // v1.6.37: die zwei Hubschrauber-Sticks (je ein Zeiger, Kreis, Wert -1..1 je Achse, Loslassen = Mitte).
    VF.touchHeli = { l: { x: 0, y: 0 }, r: { x: 0, y: 0 } };
    el.querySelectorAll('.vf-touch-heli').forEach((st) => {
      const seite = st.classList.contains('vf-touch-heli-l') ? 'l' : 'r';
      let zeiger = null;
      const kn = st.querySelector('.vf-touch-knauf');
      const setzen = (x, y) => {
        if (VF.touchHeli) VF.touchHeli[seite] = { x, y };
        if (kn) kn.style.transform = 'translate(' + (x * 38) + '%,' + (y * 38) + '%)';
      };
      const bewegen = (e) => {
        const r = st.getBoundingClientRect(), R = r.width / 2;
        if (!(R > 0)) return;
        let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
        const l = Math.hypot(x, y);
        if (l > 1) { x /= l; y /= l; }
        setzen(x, y);
      };
      const los = (e) => { if (zeiger === null || (e.pointerId !== undefined && e.pointerId !== zeiger)) return; zeiger = null; setzen(0, 0); };
      st.addEventListener('pointerdown', (e) => { zeiger = e.pointerId; try { st.setPointerCapture(e.pointerId); } catch (err) { /* egal */ } bewegen(e); e.preventDefault(); });
      st.addEventListener('pointermove', (e) => { if (zeiger !== null && e.pointerId === zeiger) bewegen(e); });
      st.addEventListener('pointerup', los);
      st.addEventListener('pointercancel', los);
    });
    // v1.6.54: Handbremse im Drift (gedrueckt halten).
    const hb = el.querySelector('.vf-touch-hb');
    if (hb) {
      const an = (e) => { vfHandbremse(true); hb.classList.add('vf-an'); try { hb.setPointerCapture(e.pointerId); } catch (err) { /* egal */ } e.preventDefault(); };
      const aus = () => { vfHandbremse(false); hb.classList.remove('vf-an'); };
      hb.addEventListener('pointerdown', an);
      hb.addEventListener('pointerup', aus);
      hb.addEventListener('pointercancel', aus);
    }
    const lenk = el.querySelector('.vf-touch-lenk');
    const gas = el.querySelector('.vf-touch-gas');
    if (lenk) {
      let zeiger = null;
      const bewegen = (e) => {
        const rect = lenk.getBoundingClientRect();
        const cx = rect.left + rect.width / 2, r = rect.width / 2;
        if (!(r > 0)) return;   // verborgen (Groesse 0): sonst 0/0 = NaN als Lenkwert
        const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / r));
        applySteerInput(SRC.TOUCH, vfTouchLenkwert(dx));   // v1.7.6: Totzone und Lenkkurve
        const kn = lenk.querySelector('.vf-touch-knauf');
        if (kn) kn.style.transform = 'translateX(' + (dx * r * 0.55) + 'px)';
      };
      const los = (e) => {
        if (zeiger === null || (e.pointerId !== undefined && e.pointerId !== zeiger)) return;
        zeiger = null;
        releaseSteerInput(SRC.TOUCH);
        const kn = lenk.querySelector('.vf-touch-knauf');
        if (kn) kn.style.transform = '';
      };
      lenk.addEventListener('pointerdown', (e) => { zeiger = e.pointerId; try { lenk.setPointerCapture(e.pointerId); } catch (err) { /* egal */ } bewegen(e); e.preventDefault(); });
      lenk.addEventListener('pointermove', (e) => { if (zeiger !== null && e.pointerId === zeiger) bewegen(e); });
      lenk.addEventListener('pointerup', los);
      lenk.addEventListener('pointercancel', los);
    }
    if (gas) {
      let zeiger = null;
      const bewegen = (e) => {
        const rect = gas.getBoundingClientRect();
        const cy = rect.top + rect.height / 2, r = rect.height / 2;
        if (!(r > 0)) return;
        const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / r));
        applyThrottleInput(SRC.TOUCH, -dy);   // oben = Gas (+), unten = Bremse (-)
        const kn = gas.querySelector('.vf-touch-knauf');
        if (kn) kn.style.transform = 'translateY(' + (dy * r * 0.55) + 'px)';
      };
      const los = (e) => {
        if (zeiger === null || (e.pointerId !== undefined && e.pointerId !== zeiger)) return;
        zeiger = null;
        releaseThrottleInput(SRC.TOUCH);
        const kn = gas.querySelector('.vf-touch-knauf');
        if (kn) kn.style.transform = '';
      };
      gas.addEventListener('pointerdown', (e) => { zeiger = e.pointerId; try { gas.setPointerCapture(e.pointerId); } catch (err) { /* egal */ } bewegen(e); e.preventDefault(); });
      gas.addEventListener('pointermove', (e) => { if (zeiger !== null && e.pointerId === zeiger) bewegen(e); });
      gas.addEventListener('pointerup', los);
      gas.addEventListener('pointercancel', los);
    }
    vfTouchAktualisieren();
  }
  // Aendert sich das Gamepad waehrend der Fahrt (angeschlossen/abgesteckt), zeigt sich die
  // Beruehrungs-Steuerung neu an bzw. verschwindet.
  window.addEventListener('gamepadconnected', vfTouchAktualisieren);
  window.addEventListener('gamepaddisconnected', vfTouchAktualisieren);

  // ---- KNOPFLEISTE ALS PIKTOGRAMME (BESTELLT: "kompakte Piktogramm-Knoepfe statt der Textleiste, dazu ein Knopf,
  // der alle aus- und einblendet") ----
  // Box, Gelbe Flagge, Licht, Wetter, Kamera, Zuruecksetzen, Steuerung (nur Touch) und Beenden als kleine Symbole
  // (Inline-SVG, Name als title und aria-label). Ganz rechts der Knopf "leiste": blendet alle anderen aus und ein, die
  // Wahl bleibt fuer die naechste Fahrt (localStorage). Die Knoepfe behalten ihr data-vf (Klick, Pad, Selbsttest).
  const VF_LEISTE_STORE = 'omegasim-vf-leiste';
  const VF_IKONEN = {
    box: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
    flag: '<path d="M5 21V4"/><path class="vf-ikon-fuell" d="M5 4h12l-2.5 4 2.5 4H5"/>',
    licht: '<path class="vf-ikon-fuell" d="M11 6a6 6 0 0 0 0 12z"/><path d="M15 8h6M15 12h6M15 16h6"/>',
    wetter: '<path d="M7 15a4 4 0 0 1 .4-8 5 5 0 0 1 9.6 1.4A3.4 3.4 0 0 1 17 15z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
    // v1.6.20: Pad-Diagnose (aus gnen54s testversion): ein Gamepad.
    paddiag: '<path d="M6 9h12a3 3 0 0 1 3 3l-1 5a2 2 0 0 1-3.4 1L15 16H9l-1.6 2A2 2 0 0 1 4 17l-1-5a3 3 0 0 1 3-3z"/><path d="M8 12v3M6.5 13.5h3"/><circle cx="16.5" cy="12.5" r="1"/>',
    kam: '<rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8.5 7l1.5-3h4l1.5 3"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/>',
    autoreset: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/><path d="M10 15.5l2-6 2 6"/><path d="M10.7 13.5h2.6"/>',
    touch: '<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11M12 10V8.5a1.5 1.5 0 0 1 3 0V11M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.5a6 6 0 0 1-5-2.7l-2.2-2.7a1.5 1.5 0 0 1 2.4-1.8L9 16"/>',
    zu: '<path d="M6 6l12 12M18 6L6 18"/>',
    leiste: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  };
  function vfIkon(id) { return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + VF_IKONEN[id] + '</svg>'; }
  // v1.6.114 BESTELLT: "virtuelles Fahren Schalter, kein Zuruecksetzen auf die Bahn -> einrichten": derselbe Schalter
  // wie in Optionen > Virtuell ("Zuruecksetzen neben der Bahn", VF_ZURUECK_STORE), als Knopf in der Fahrt.
  const VF_UI_GROESSE_STORE = 'omegasim-vf-ui-groesse';
  function vfUiGroesse() { try { const v = +localStorage.getItem(VF_UI_GROESSE_STORE); return v >= 60 && v <= 130 ? v : 100; } catch (e) { return 100; } }
  // --vf-skala multipliziert --vf-s (alle Groessen des HUDs haengen daran): 0,8 = die kleinere Touch-Fassung bei 100 %.
  function vfUiGroesseAnwenden(sch) { const s = sch || VF.schicht; if (s) s.style.setProperty('--vf-skala', (0.8 * vfUiGroesse() / 100).toFixed(3)); }
  function vfUiGroesseZeile() {
    const z = document.createElement('div');
    z.className = 'opt-row gk-zeile vf-ui-groesse';
    z.innerHTML = '<span class="gk-l opt-label"></span><span class="gk-w"><input type="range" min="60" max="130" step="5"><b></b></span>';
    const l = z.querySelector('.gk-l');
    l.textContent = t('Größe der Anzeigen');
    l.insertAdjacentHTML('beforeend', '<small>' + t('Tacho, Rundenzeiten und Knöpfe beim virtuellen Fahren. 100 % ist die kompakte Größe.') + '</small>');
    const r = z.querySelector('input'), b = z.querySelector('b');
    r.value = String(vfUiGroesse()); r.setAttribute('aria-label', t('Größe der Anzeigen'));
    b.textContent = vfUiGroesse() + ' %';
    r.addEventListener('input', () => {
      const v = Math.max(60, Math.min(130, Math.round(+r.value / 5) * 5));
      try { localStorage.setItem(VF_UI_GROESSE_STORE, String(v)); } catch (e) { /* egal */ }
      b.textContent = v + ' %';
      vfUiGroesseAnwenden();
    });
    return z;
  }
  function vfAutoResetTitel() { return t('Automatisch zurücksetzen') + ': ' + (vfZuruecksetzenAn() ? t('An') : t('Aus')); }
  function vfAutoResetUmschalten(b) {
    const an = !vfZuruecksetzenAn();
    try { localStorage.setItem(VF_ZURUECK_STORE, an ? 'an' : 'aus'); } catch (e) { /* egal */ }
    VF.abseitsSeit = rennZeitJetzt();   // die 2,5 s laufen ab jetzt
    if (b) { const ti = vfAutoResetTitel(); b.title = ti; b.setAttribute('aria-label', ti); b.setAttribute('aria-pressed', an ? 'true' : 'false'); }
    showHudToast(vfAutoResetTitel());
    if (typeof vfOptionenSeiteOffen === 'function' && vfOptionenSeiteOffen('opt-virtuell')) vfOptionenSeite('opt-virtuell');
  }
  const VF_LEISTE_RUHE_MS = 5000, VF_LEISTE_OBEN_PX = 140;
  // v1.8.13: Pad-Taste gedrueckt -> Leiste zeigen und die 5 s neu starten (aus pollGamepad, 90-ghosts.js).
  function vfLeisteWecken() {
    const kn = VF.schicht ? VF.schicht.querySelector('.vf-knoepfe') : null;
    if (kn && typeof kn._zeigen === 'function') kn._zeigen();
  }
  function vfLeisteZu() { try { return localStorage.getItem(VF_LEISTE_STORE) === 'zu'; } catch (e) { return false; } }
  // v1.6.20 (aus gnen54s testversion, 22.11.): F8 oder Knopf: Pad-Diagnose ueber der Fahrt (padDiagText, 90-ghosts.js).
  var vfPadDiagIv = 0;
  function vfPadDiagUmschalten() {
    let el = document.getElementById('vf-pad-diag');
    if (el) { el.remove(); clearInterval(vfPadDiagIv); return; }
    el = document.createElement('pre');
    el.id = 'vf-pad-diag';
    el.setAttribute('data-i18n-skip', '');
    el.style.cssText = 'position:fixed;left:8px;top:180px;z-index:99999;margin:0;padding:8px 10px;max-width:70vw;'
      + 'white-space:pre-wrap;font:12px/1.4 monospace;color:#fff;background:rgba(0,0,0,.78);border:1px solid #29b6f6;pointer-events:none';
    document.body.appendChild(el);
    const zeichne = () => {
      if (!el.isConnected || !VF.aktiv) { el.remove(); clearInterval(vfPadDiagIv); return; }
      el.textContent = t('Pad-Diagnose (F8 oder Knopf schließt)') + '\n' + (typeof padDiagText === 'function' ? padDiagText() : '-')
        + '\n' + t('Strecke') + ': ' + (() => { try { return VF.frei ? vfFreiWahl() : trackToCode(VF.tiles || currentTrackTiles); } catch (e) { return '-'; } })();   // v1.6.44 (gnen54, 899d27a)
    };
    zeichne();
    vfPadDiagIv = setInterval(zeichne, 200);
  }
  window.addEventListener('keydown', (e) => { if (typeof VF !== 'undefined' && VF.aktiv && e.key === 'F8' && !e.repeat) { e.preventDefault(); vfPadDiagUmschalten(); } });
  function vfKnopfLeisteHtml() {
    const a = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const k = (id, titel, extra) => '<button type="button" class="vf-ikon" data-vf="' + id + '" title="' + a(titel) + '" aria-label="' + a(titel) + '"'
      + (extra || '') + '>' + vfIkon(id) + '</button>';
    const zu = vfLeisteZu();
    return '<div class="vf-knoepfe' + (zu ? ' vf-knoepfe-zu' : '') + '" role="toolbar" aria-label="' + a(t('Knöpfe der virtuellen Fahrt')) + '">'
      + k('box', t('Box')) + k('flag', t('Gelbe Flagge')) + k('licht', t('Licht')) + k('wetter', t('Wetter')) + k('kam', t('Kamera')) + k('paddiag', t('Pad-Diagnose'))
      + k('reset', t('Zurücksetzen')) + k('autoreset', vfAutoResetTitel(), ' aria-pressed="' + (vfZuruecksetzenAn() ? 'true' : 'false') + '"')
      + k('touch', t('Steuerung'), ' hidden') + k('zu', t('Beenden'))
      + k('leiste', t(zu ? 'Knöpfe einblenden' : 'Knöpfe ausblenden'), ' aria-pressed="' + (zu ? 'true' : 'false') + '"')
      + '</div>';
  }
  // zu: true = ausblenden, false = einblenden, undefined = umschalten.
  function vfLeisteUmschalten(zu) {
    const L = VF.schicht ? VF.schicht.querySelector('.vf-knoepfe') : null;
    if (!L) return;
    if (zu === undefined) zu = !L.classList.contains('vf-knoepfe-zu');
    L.classList.toggle('vf-knoepfe-zu', zu);
    const b = L.querySelector('[data-vf="leiste"]');
    if (b) { const ti = t(zu ? 'Knöpfe einblenden' : 'Knöpfe ausblenden'); b.title = ti; b.setAttribute('aria-label', ti); b.setAttribute('aria-pressed', zu ? 'true' : 'false'); }
    try { localStorage.setItem(VF_LEISTE_STORE, zu ? 'zu' : 'auf'); } catch (e) { /* egal */ }
  }

  // ---- LADEBILD (BESTELLT: "Ladebildschirm, solange Klaenge, Texturen und Automodelle laden; kein HUD, ... und ein
  // Fortschrittsbalken"). v1.6.20 BESTELLT: "schoener, wenn die Strecke das ganze Bild einnimmt und nicht unten links ist.
  // Auch, wenn es ein Bild der aktuellen Strecke (wie aus dem Editor von oben) ist. Die Lade-Animation kann dann einfach
  // das sich drehende Teil sein." ----
  // Also: die Strecke von oben fuellt das Bild (Carrera-Bahn: derselbe Zeichner wie der Editor, renderTrackPreview mit
  // Gitter; freie Strecke: ihr Umriss mit weissen Randlinien, die Bruecke obenauf), darueber in der Mitte das drehende
  // Streckenteil (ladeAnimationHtml aus 59-lade.js, reines CSS, kostet den Hauptfaden nichts), Titel, Balken und was noch
  // fehlt. Das Bild entsteht EINMAL beim Start, je Takt werden nur Balken und Text gesetzt.
  // Die Bahn-, Rand- und Bodentexturen entstehen schon beim Start (synchron), das Ladebild wartet auf das, was danach
  // kommt: Rad-Modell, eigenes Auto, jeder NPC (je ein Promise, Fehler zaehlen als fertig), die Bilder der Modelle
  // (VF.texOffen, vfTextur) und den Motorklang (hoechstens VF_LADE_TON_MAX_MS). Spaetestens nach VF_LADE_MAX_MS geht es los.
  const VF_LADE_MAX_MS = 60000, VF_LADE_TON_MAX_MS = 20000;
  function vfLadeTonFertig(jetzt) {
    try {
      if (!soundEnabled || location.protocol === 'file:') return true;
      // v1.6.27 (Issue #15): der Hubschrauber hat keinen Motorsound - der Ladebildschirm soll nicht auf ihn warten.
      if (VF.hubschrauber) return true;
      if (jetzt - (VF.ladeAb || 0) > VF_LADE_TON_MAX_MS) return true;
      if (vfTonGeladen(vfMotorZiel())) return true;
      return !sampleEngine.loading;
    } catch (e) { return true; }
  }
  // Stand des Ladens: anteil 0..1, fertig, und was noch fehlt (Text).
  function vfLadeStand(jetzt) {
    const tp = !!VF.tprog, npcs = VF.npcs || [];
    // v1.7.135 GEMELDET: "Flugzeug: ewiger Ladebildschirm" - das Flugzeug laedt kein Rad-Modell (eigenes Fahrwerk im
    // Modell), das Ladebild wartete darauf bis VF_LADE_MAX_MS.
    const autoDa = !tp || !!VF.modell || !!VF.modellFehl, radDa = !tp || !!VF.flieger || !!VF.radModell || !!VF.radFehl;
    const npcDa = npcs.filter((n) => n.modell || n.modellFehl).length;
    const autos = 1 + npcs.length, autosDa = (autoDa ? 1 : 0) + npcDa;
    const modelle = autoDa && radDa && npcDa === npcs.length;
    const texG = VF.texGesamt || 0, texO = VF.texOffen || 0;
    const texDa = modelle && texO <= 0;
    const tonDa = vfLadeTonFertig(jetzt);
    // Gewichte: Strecke 1 (fertig), Rad 1, Autos je 2, Texturen 2, Klang 1.
    const texAnteil = texG > 0 ? (texG - texO) / texG : (modelle ? 1 : 0);
    const summe = 1 + (radDa ? 1 : 0) + 2 * autosDa + 2 * (modelle ? texAnteil : texAnteil * 0.5) + (tonDa ? 1 : 0);
    const gesamt = 1 + 1 + 2 * autos + 2 + 1;
    const fehlt = [];
    if (autosDa < autos || !radDa) fehlt.push(t('Fahrzeuge') + ' ' + autosDa + '/' + autos);
    if (!texDa) fehlt.push(t('Texturen') + (texG ? ' ' + (texG - texO) + '/' + texG : ''));
    if (!tonDa) fehlt.push(t('Motorklang'));
    return { anteil: Math.max(0, Math.min(1, summe / gesamt)), fertig: modelle && texDa && tonDa, text: fehlt.join(' · ') };
  }
  // Die Strecke von oben als SVG. Carrera-Bahn wie im Editor; freie Strecke (eigene Punkte, keine Carrera-Teile) als Band.
  function vfLadeKarteSvg(tiles, freiPts) {
    if (!freiPts) {
      try {
        const html = renderTrackPreview(tiles, null, { detailed: true, echt: true, ohneLinie: true, ohneLinieRechnen: true, grid: true }).html;
        if (/^<svg/.test(html)) return html.replace('class="tp-karte"', 'class="tp-karte vf-laden-svg"');
      } catch (e) { /* unten: als Band */ }
    }
    const pts = freiPts || trackCenterline(tiles);
    if (!pts || pts.length < 2) return '';
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, zMax = 0;
    for (const q of pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); zMax = Math.max(zMax, q.z || 0); }
    const half = TRACK_HALF_W, rand = half + 14, w = x1 - x0 + 2 * rand, h = y1 - y0 + 2 * rand;
    const P = (q) => (q.x - x0 + rand).toFixed(1) + ' ' + (q.y - y0 + rand).toFixed(1);
    const band = (d) => '<path d="' + d + '" fill="none" stroke="#e8ecf2" stroke-width="' + (half * 2).toFixed(1) + '" stroke-linejoin="round"/>'
      + '<path d="' + d + '" fill="none" stroke="#0d0f13" stroke-width="' + (half * 2 - 3.2).toFixed(1) + '" stroke-linejoin="round"/>';
    let body = band('M ' + pts.map(P).join(' L ') + ' Z');
    // Bruecke: was hoch liegt, noch einmal obenauf (sonst verschwindet sie unter der Strasse darunter).
    if (zMax > 0) {
      let stueck = [];
      const fertig = () => { if (stueck.length > 1) body += band('M ' + stueck.map(P).join(' L ')).replace(/stroke-linejoin/g, 'stroke-linecap="butt" stroke-linejoin'); stueck = []; };
      for (const q of pts) { if ((q.z || 0) > zMax * 0.5) stueck.push(q); else fertig(); }
      fertig();
    }
    // Start/Ziel: weisser Strich quer zur Fahrtrichtung bei Punkt 0.
    const p0 = pts[0], p1 = pts[1], l = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1, nx = -(p1.y - p0.y) / l, ny = (p1.x - p0.x) / l;
    body += '<path d="M ' + P({ x: p0.x + nx * half, y: p0.y + ny * half }) + ' L ' + P({ x: p0.x - nx * half, y: p0.y - ny * half })
      + '" stroke="#ffffff" stroke-width="4"/>';
    return '<svg class="tp-karte vf-laden-svg" viewBox="0 0 ' + w.toFixed(0) + ' ' + h.toFixed(0) + '">' + body + '</svg>';
  }
  // Hochkant-Strecke auf Querformat (oder umgekehrt): um 90 Grad im Uhrzeigersinn drehen, wenn sie dadurch mindestens
  // 15 % groesser wird ("die Strecke nimmt das ganze Bild ein"). Punkt (x, y) wird zu (H - y, x).
  function vfLadeKarteDrehen(svg, bw, bh) {
    const m = /^<svg([^>]*) viewBox="0 0 ([\d.]+) ([\d.]+)">/.exec(svg || '');
    if (!m || !(bw > 0 && bh > 0)) return svg;
    const W = +m[2], H = +m[3];
    if (!(Math.min(bw / H, bh / W) > 1.15 * Math.min(bw / W, bh / H))) return svg;
    return '<svg' + m[1] + ' data-gedreht="1" viewBox="0 0 ' + m[3] + ' ' + m[2] + '"><g transform="translate(' + m[3] + ' 0) rotate(90)">'
      + svg.slice(m[0].length).replace(/<\/svg>\s*$/, '') + '</g></svg>';
  }
  function vfLadebildHtml(karte) {
    return '<div class="vf-laden" role="status" aria-live="polite">'
      + '<div class="vf-laden-karte" aria-hidden="true">' + (karte || '') + '</div>'
      + '<div class="vf-laden-mitte">' + (typeof ladeAnimationHtml === 'function' ? ladeAnimationHtml('') : '')
      + '<div class="vf-laden-titel">' + t('Virtuelle Fahrt wird geladen') + '</div>'
      + '<div class="vf-laden-balken" role="progressbar" aria-label="' + t('Ladefortschritt') + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>'
      + '<div class="vf-laden-was"></div></div>'
      + '<button type="button" class="vf-laden-zu" data-vf="laden-zu" title="' + t('Laden abbrechen') + '" aria-label="' + t('Laden abbrechen') + '">' + vfIkon('zu') + '</button>'
      + '</div>';
  }
  // Je Bild waehrend des Ladens: true = laedt noch (vfBild tut sonst nichts), false = fertig, das HUD kommt.
  function vfLadeSchritt(jetzt) {
    if (!VF.laedt) return false;
    const S = vfLadeStand(jetzt);
    if (S.fertig || jetzt - (VF.ladeAb || jetzt) > VF_LADE_MAX_MS) { vfLadenEnde(); return false; }
    const el = VF.schicht ? VF.schicht.querySelector('.vf-laden') : null;
    if (el) {
      const pz = Math.round(S.anteil * 100), bal = el.querySelector('.vf-laden-balken');
      if (bal && bal.getAttribute('aria-valuenow') !== String(pz)) { bal.setAttribute('aria-valuenow', String(pz)); bal.firstChild.style.transform = 'scaleX(' + (pz / 100) + ')'; }
      const was = el.querySelector('.vf-laden-was');
      if (was && was.textContent !== S.text) was.textContent = S.text;
    }
    return true;
  }
  // v1.6.44 aus gnen54s PR 4 (cc0dae3): im Rennen (alles ausser Training) nach dem Laden die Startampel - fuenf rote
  // Lichter, jede Sekunde eins mehr, nach 5 s plus 0,3 bis 1,5 s alle aus = Start. Bis dahin steht das Auto am Start.
  function vfAmpelSchritt(now) {
    const A = VF.ampel, schicht = VF.schicht;
    let el = schicht ? schicht.querySelector('.vf-ampel') : null;
    if (!A) { VF.ampelAn = 0; if (el) el.remove(); return false; }
    const dt = now - A.t0;
    if (dt >= A.aus) {
      VF.ampel = null; VF.letzt = 0; VF.ampelAn = 0;
      if (el) el.remove();
      try { showHudToast(t('Los!')); } catch (e) { /* ohne */ }
      return false;
    }
    if (!el && schicht) {
      el = document.createElement('div');
      el.className = 'vf-ampel';
      el.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 5; i++) el.appendChild(document.createElement('span'));
      schicht.appendChild(el);
    }
    const an = Math.min(5, Math.floor(dt / 1000) + 1);
    VF.ampelAn = an;   // v1.7.68: die Startampel aus dem Deko-Editor leuchtet mit (vfSzeneMalen)
    if (el) [...el.children].forEach((l, i) => l.classList.toggle('an', i < an));
    if (physEngine && physEngine.state) physEngine.state.speedKmh = 0;
    VF.x = VF.startX; VF.y = VF.startY; VF.h = VF.startH;
    return true;
  }
  // v1.6.91 BESTELLT: "In virtual driving, tank is not refilled on restart; make tank, tires, etc. always
  // 100% at race start." Im virtuellen Fahren geht es ums Fahren, nicht um Sprit- und Reifenmanagement -
  // jede Fahrt beginnt mit vollem Tank und frischen Reifen (wie ein Service vor dem Start). Nur die eigene
  // Fahrt (nicht VF.extern): ein Rennen der App verwaltet Sprit und Reifen selbst.
  function vfRennenFrisch() {
    if (typeof fuel !== 'undefined' && fuel !== 100) fuel = 100;
    if (!VF.hubschrauber) {
      try {
        if (typeof resetTyres === 'function') resetTyres(physEngine);
        else if (physEngine && physEngine.state) {
          const st = physEngine.state, amb = physEngine.config.tyreAmbientC;
          st.tyreWear = 0; st.tyreWearL = 0; st.tyreWearR = 0; st.tyreGrip = 1; st.tyreTempC = amb;
          for (let i = 0; i < 4; i++) { st.tyreWear4[i] = 0; st.tyreTemp4[i] = amb; }
        }
      } catch (e) { /* egal */ }
    }
    VF.tyreTemp = 0;   // das Reifengriff-Modell der virtuellen Fahrt beginnt ebenfalls kalt.
  }
  function vfLadenEnde() {
    VF.laedt = false;
    if (!VF.extern) vfRennenFrisch();   // v1.6.91: volle Tanks und frische Reifen zu Rennbeginn
    if (VF.modus && VF.modus !== 'practice' && !VF.studie && !VF.hubschrauber) {
      VF.ampel = { t0: performance.now(), aus: 5300 + Math.random() * 1200 };
      if (typeof startAnsageSprechen === 'function') startAnsageSprechen();   // v1.6.46 (gnen54): "Gentlemen, start your engines"
    }
    if (VF.schicht) {
      VF.schicht.classList.remove('vf-laedt');
      const el = VF.schicht.querySelector('.vf-laden');
      if (el) el.remove();
    }
    VF.letzt = 0; VF.kam = null;
    if (physEngine && physEngine.state) physEngine.state.speedKmh = 0;
  }

  // ---- GEGENRICHTUNG (BESTELLT: "die virtuelle Strecke in der Gegenrichtung fahren", WIP) ----
  // Die gefahrene Mittellinie laeuft andersherum: Punkt j der neuen Linie ist Punkt (n - j) mod n der alten (Punkt 0
  // bleibt), der Kurs dreht um 180 Grad, und weil Abschnitt i zum Teil pts[i+1].tile gehoert, ruecken die Teile um einen
  // Punkt. Gezeichnet wird weiter die Bahn in der alten Richtung - Ziellinie, Sektoren und Boxengasse liegen also am
  // selben Ort; die Ziellinie (VF.zielIdx) wird nur auf den neuen Index umgerechnet, die Boxenbucht je Punkt mitgedreht,
  // und die Boxenseite in Fahrtrichtung ist die andere (VF.boxSeite).
  const VF_RICHTUNG_STORE = 'omegasim-vf-richtung';
  function vfGegenAn() { try { return localStorage.getItem(VF_RICHTUNG_STORE) === 'gegen'; } catch (e) { return false; } }
  function vfRichtungWechseln() { const g = !vfGegenAn(); try { localStorage.setItem(VF_RICHTUNG_STORE, g ? 'gegen' : 'normal'); } catch (e) { /* egal */ } return g; }
  function vfGegenrichtung(pts, B) {
    const n = pts.length, idx = (i) => ((n - i) % n + n) % n;
    const R = [];
    for (let j = 0; j < n; j++) {
      const p = pts[idx(j)], vor = pts[(idx(j) + 1) % n];
      R.push(Object.assign({}, p, { heading: (p.heading || 0) + 180, tile: vor.tile }));
    }
    let bucht = null;
    if (B) {
      const b = new Float32Array(n), u = new Float32Array(n).fill(-1);
      for (let j = 0; j < n; j++) { const i = idx(j); b[j] = B.b[i]; u[j] = B.u[i] >= 0 ? 1 - B.u[i] : -1; }
      bucht = { b, u };
    }
    return { pts: R, bucht, idx };
  }

  // ---- Starten und Beenden ------------------------------------------------------------------
  // opts.tiles: diese Strecke statt der des Editors (die Studie faehrt Homington), opts.studie: die
  // Fahrt gehoert der Studie (beim Beenden nicht in die Garage). true = gestartet.
  const VF_FREIGABE_MS = 60000;
  var vfFreigabeTimer = 0;   // var: virtuellBeenden kann vor dieser Zeile laufen (Selbsttest beim Laden)
  function vfSpeicherFreigeben() {
    if (VF.aktiv) return;
    vfTexDaten.bahn = null; vfTexDaten.rand = null; vfTexDaten.boden = null; vfTexDaten.bodenId = null;
    vfTexLauf.bahn = null; vfTexLauf.boden = null; vfTexLauf.bodenId = null;
    vfModellLaden = {}; vfRadModell = null;
    log('Virtuell: Texturen und Automodelle aus dem Speicher freigegeben.', 'info');
  }
  // v1.6.44 aus gnen54s PR 4 (2c46531): Hinweise beim Start auch dort sichtbar, wo der HUD-Toast nicht steht (Garage).
  function vfStartHinweis(msg) {
    showHudToast(msg);
    const el = $('hud-toast');
    if (el && el.offsetParent) return;
    const d = document.createElement('div');
    d.setAttribute('role', 'status');
    d.className = 'vf-start-hinweis';
    d.textContent = msg;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 4000);
  }
  function virtuellStarten(opts) {
    clearTimeout(vfFreigabeTimer);
    opts = opts || {};
    if (VF.aktiv) return false;
    Object.assign(VF_AUTO, VF_AUTO_START);
    vfHandlingCache = null;   // einmal frisch lesen (z. B. in einem anderen Tab geaendert)
    if (!physicsEnabled) { vfStartHinweis(t('Virtuell braucht ein Fahrgefühl mit Physik (nicht RC)')); return false; }
    // Rundenuhr der vorigen Fahrt nicht mitnehmen (aus PR 4 von gnen54: "Zeitansage sofort beim Start nach
    // Ueberfahren von Start/Ziel"): die erste Ueberfahrt startet die Uhr, angesagt wird erst die erste ganze Runde.
    try { dashLapTimes = []; dashLapStart = null; } catch (e) { /* ohne */ }
    // Editor-Strecke und gemerkte Rollen gehoeren dem Fahrer: die Ersatzstrecke (Balkonia) und die Rolle
    // des virtuellen Autos werden beim Beenden wieder zurueckgenommen.
    VF.tilesVorher = currentTrackTiles;
    try { VF.editorVorher = localStorage.getItem(EDITOR_STRECKE_STORE); } catch (e) { VF.editorVorher = undefined; }
    // v1.5.150: freie Strecke (nur virtuell) statt der gebauten Bahn - erst laden, dann neu starten.
    const freiK = !(opts.tiles && opts.tiles.length >= 3) && !opts.studie && !opts.extern ? vfFreiWahl() : '';
    if (freiK && !vfFreiCache[freiK]) {
      vfFreiLaden(freiK).then(() => virtuellStarten(opts), () => vfStartHinweis(t('Strecke konnte nicht geladen werden')));
      return true;
    }
    const frei = freiK ? vfFreiCache[freiK] : null;
    VF.frei = frei;
    VF.freiId = freiK || '';   // v1.6.60: Schluessel der virtuellen Streckenzeiten (frei:<id>)
    VF.zeitLauf = { runden: [] };
    VF_BOX_SEITE = frei ? frei.seite : -1;   // freie Strecken: Box auf der Seite der DXF (boxSeite)
    const tiles = frei ? frei.tiles : (opts.tiles && opts.tiles.length >= 3 ? opts.tiles : vfTilesWaehlen());
    if (!tiles) { vfStartHinweis(t('Erst eine Strecke bauen')); return false; }
    // v1.6.102: Mindestzeit fuer die beste 3er-Serie (freie Strecke 1 s, sonst aus dem Code).
    try { VF.zeitLauf.minMs = freiK ? 1000 : chMinRundeMs({ code: trackToCode(tiles), runden: 1 }); } catch (e) { VF.zeitLauf.minMs = 1000; }
    VF.studie = !!opts.studie;
    // v1.6.56: extern = ein Rennen der App (Challenge, Karriere, Meisterschaft) nutzt das virtuelle Auto; die virtuelle
    // Fahrt fuehrt dann kein eigenes Rennen (Training, keine eigene Ampel) und endet mit dem Rennen.
    VF.extern = opts.extern || null;
    const schicht = document.createElement('div');
    schicht.className = 'vf-schicht';
    const lbl = (txt) => '<span class="vf-lbl">' + txt + '</span>';
    schicht.innerHTML = '<canvas class="vf-bild"></canvas>' + (vfGrafikQual() ? '<div class="vf-vignette"></div>' : '')
      // Zeiten oben links (ACC: Positions-/Zeitenblock).
      + '<div class="vf-hud vf-kachel" data-i18n-skip><div class="vf-modus"></div>'
      + '<div class="vf-z vf-z-akt">' + lbl(t('Runde')) + '<b class="vf-runde"></b></div>'
      + '<div class="vf-z vf-z-delta">' + lbl(t('Delta')) + '<span class="vf-delta"></span><i class="vf-delta-bar"><i></i></i></div>'
      + '<div class="vf-z">' + lbl(t('Letzte')) + '<span class="vf-letzte"></span></div>'
      + '<div class="vf-z">' + lbl(t('Beste')) + '<span class="vf-beste"></span></div>'
      + '<span class="vf-abseits" hidden>' + t('Neben der Bahn') + '</span></div>'
      // Tacho-Block unten Mitte: Reifen | Drehzahl, Tempo, Gang | Tank.
      + '<div class="vf-acc" data-i18n-skip>'
      + '<div class="vf-kachel vf-acc-reifen">' + lbl(t('Reifen')) + '<div class="vf-reifen"><i></i><i></i><i></i><i></i></div></div>'
      + '<div class="vf-kachel vf-acc-kern"><div class="vf-acc-dreh"><i class="vf-dreh-stab"></i></div>'
      + '<div class="vf-acc-werte"><div class="vf-acc-wert"><b class="vf-tempo"></b>' + lbl('km/h') + '</div>'
      + '<b class="vf-gang"></b><div class="vf-acc-wert"><b class="vf-rpm"></b>' + lbl('1/min') + '</div></div></div>'
      + '<div class="vf-kachel vf-acc-tank">' + lbl(t('Tank')) + '<b class="vf-tank"></b><i class="vf-tank-bar"><i></i></i></div></div>'
      // v1.6.27 (Issue #15): Helikopter-Anzeige (Hoehe + Tempo) statt des Tacho-Blocks.
      + '<div class="vf-acc vf-hub" hidden data-i18n-skip>'
      + '<div class="vf-kachel vf-hub-k"><div class="vf-hub-lbl">' + lbl(t('Höhe')) + '</div><b class="vf-hub-z"></b></div>'
      + '<div class="vf-kachel vf-hub-k"><div class="vf-hub-lbl">' + lbl(t('Tempo')) + '</div><b class="vf-hub-v"></b></div></div>'
      + vfKnopfLeisteHtml()
      + '<span class="vf-kamfrei" hidden data-i18n-skip>' + t('Kamera frei') + ' · R3 / V: ' + t('Standard') + ' <span class="wip-tag">WIP</span></span>'
      // v1.7.93 BESTELLT: "Remove the 'Virtuell WIP' label at the bottom left corner" - das Schild unten links ist weg.
      + '<div class="vf-touch" hidden><div class="vf-touch-lenk"><div class="vf-touch-knauf"></div><span class="vf-touch-hinweis">' + t('Lenken') + '</span></div>'
      + '<div class="vf-touch-gas"><div class="vf-touch-knauf"></div><span class="vf-touch-hinweis vf-touch-gas-oben">' + t('Gas') + '</span><span class="vf-touch-hinweis vf-touch-gas-unten">' + t('Bremse') + '</span></div>'
      + '<button type="button" class="vf-touch-hb" aria-label="' + t('Handbremse') + '">' + t('Handbremse') + '</button>'
      + '<div class="vf-touch-heli vf-touch-heli-l"><div class="vf-touch-knauf"></div><span class="vf-touch-hinweis">' + t('Steigen / Drehen') + '</span></div>'
      + '<div class="vf-touch-heli vf-touch-heli-r"><div class="vf-touch-knauf"></div><span class="vf-touch-hinweis">' + t('Neigen / Rollen') + '</span></div></div>'
      + vfLadebildHtml((() => { try { return vfLadeKarteDrehen(vfLadeKarteSvg(tiles, frei ? frei.pts : null), window.innerWidth, window.innerHeight); } catch (e) { return ''; } })());
    schicht.classList.add('vf-laedt');
    // v1.7.10 BESTELLT: im RC DRIFT Geschwindigkeit, Gang und Drehzahl ausblenden (CSS .vf-rcdrift .vf-acc-kern).
    schicht.classList.toggle('vf-rcdrift', vfHandling() === 'rcdrift' && !vfHubschrauber());
    vfUiGroesseAnwenden(schicht);   // v1.7.68
    // v1.6.60: in AR liegt die Schicht im Wurzelelement der AR-Ueberlagerung (dom-overlay), durchsichtig.
    VF.ar = opts.ar || null;
    VF.himmelRaum = false;   // v1.8.95: wird unten gesetzt (nach VF.marker), vor dem Bau der Programme
    VF.marker = opts.marker || null;   // v1.6.67: Marker-AR (60f-ar-marker.js) - Kamerabild hinter durchsichtiger Leinwand
    if (VF.ar) { schicht.classList.add('vf-ar'); (VF.ar.wurzel || document.body).appendChild(schicht); }
    else document.body.appendChild(schicht);
    if (VF.marker) schicht.classList.add('vf-ar', 'vf-mk');
    // v1.6.44 aus gnen54s testversion (aba1968): die Knopfleiste blendet sich nach 4 s Ruhe aus und kommt bei Mausbewegung,
    // Tippen oder Klick zurueck (Lenken auf den Touch-Flaechen zaehlt nicht). Der Knopf zum dauerhaften Ausblenden bleibt.
    { const kn = schicht.querySelector('.vf-knoepfe');
      if (kn) {
        // v1.8.13 BESTELLT: "Wenn die Knoepfe am oberen Rand 5 s nicht benutzt werden, ausblenden." Jetzt 5 s und ganz
        // unsichtbar (vorher 4 s und .3 Deckkraft). Zurueck bei Mausbewegung/Tippen im oberen Bereich, bei jedem Tippen
        // ausserhalb der Touch-Flaechen, bei einer Pad-Taste (vfLeisteWecken, aus pollGamepad) und mit Tastaturfokus.
        // Nie ausgeblendet in der Pause oder mit Fokus/Maus auf der Leiste. Ausgeblendet bleibt sie fokussierbar.
        let uhr = 0;
        const zeigen = () => {
          kn.classList.remove('vf-knoepfe-ruht');
          clearTimeout(uhr);
          uhr = setTimeout(() => {
            if (!VF.schicht || !kn.isConnected) return;
            let pause = false; try { pause = rennPauseAktiv(); } catch (e) { pause = false; }
            if (pause || kn.matches(':hover') || kn.contains(document.activeElement)) zeigen();
            else kn.classList.add('vf-knoepfe-ruht');
          }, VF_LEISTE_RUHE_MS);
        };
        kn._zeigen = zeigen;
        const wecken = (e) => {
          if (e.target && e.target.closest && e.target.closest('.vf-touch')) return;
          if (e.type === 'mousemove' || e.type === 'pointermove') { if (e.clientY > VF_LEISTE_OBEN_PX) return; }
          zeigen();
        };
        ['mousemove', 'pointerdown', 'touchstart'].forEach((ev) => schicht.addEventListener(ev, wecken, { passive: true }));
        kn.addEventListener('focusin', zeigen);
        zeigen();
      } }
    let cv = schicht.querySelector('canvas');
    // v1.6.63: in AR die Leinwand der Sitzung (60e-ar.js) - ihr Kontext ist schon XR-faehig und die AR-Ebene laeuft seit
    // dem ersten Bild der Sitzung (sonst lieferte die Seite waehrend des Aufbaus der Fahrt kein Bild, und Chrome beendete
    // die Sitzung nach einem kurzen eingefrorenen Kamerabild).
    if (VF.ar && VF.ar.cv) { cv.replaceWith(VF.ar.cv); cv = VF.ar.cv; }
    // v1.6.46 GEMELDET: "der Schatten unter den virtuellen Autos im Performance-Modus ist heller als die Strasse". Mit dem
    // Alphakanal der Leinwand (Vorgabe) senkte jede halbdurchsichtige Flaeche (Schatten, Geist, Rauch) die Deckkraft des
    // Bildes, und der helle Seitenhintergrund schien durch. alpha: false = undurchsichtige Leinwand.
    const gl = cv.getContext('webgl', { antialias: true, alpha: false, xrCompatible: !!opts.ar }) || cv.getContext('experimental-webgl', { alpha: false });
    if (!gl) { schicht.remove(); showHudToast(t('Dieses Gerät kann kein WebGL')); return false; }
    if (VF.ar) cv.style.visibility = 'hidden';
    // v1.6.73: in AR (WebXR und Marker) kein Dunst/Nebel - er beginnt 250 Einheiten vor dem Auge, in AR (1:2) also schon
    // ~67 cm vor der Kamera, und alles wurde zur hellen Dunstfarbe hin verwaschen ("alles ist viel zu hell"). Jede Fahrt
    // hat einen eigenen Grafikkontext; nur dessen Shader werden ohne den Nebelterm uebersetzt.
    if (opts.ar || opts.marker) {
      const quelle = gl.shaderSource.bind(gl);
      // v1.7.140 GEMELDET: "AR: die Strecke sieht sehr blass aus" - seit v1.7.80 (alles drinnen) lautet der Nebelterm anders
      // (vfNebelF), der feste Ausdruck passte nicht mehr und AR hatte wieder Nebel ab 60 cm. Jetzt wird genau vfNebelF() ersetzt.
      const nebel = vfNebelF();
      gl.shaderSource = (sh, src) => quelle(sh, vfOhneNebel(src, nebel));
    }   // v1.6.60: in AR zeichnet die Sitzung, die Leinwand bleibt unsichtbar
    // v1.5.154: OES_standard_derivatives (fwidth) fuer den bildschirm-adaptiven Schatten-PCF des Autos.
    // Ohne die Erweiterung bleibt der feste Kern; der Shader prueft das selbst ueber GL_OES_standard_derivatives.
    gl.getExtension('OES_standard_derivatives');
    // Verliert das Handy den Grafikkontext (Speicherdruck, App im Hintergrund), sauber beenden statt
    // mit toten Puffern weiterzuzeichnen. Wiederherstellen lohnt nicht: die Fahrt startet neu in Sekunden.
    cv.addEventListener('webglcontextlost', () => {
      if (!VF.aktiv || VF.cv !== cv) return;
      showHudToast(t('Grafik verloren: virtuelle Fahrt beendet'));
      virtuellBeenden();
    });
    // v1.8.95: ohne Zimmerwaende (Vorgabe) unter dem gemalten Himmel; nicht in AR und nicht bei den echten Strecken (die haben es).
    VF.himmelRaum = !VF.ar && !VF.marker && !(frei && frei.himmel) && !vfZimmerAn();
    try {
      VF.prog = vfProgramm(gl);
    } catch (e) { schicht.remove(); showHudToast('WebGL: ' + e.message); return false; }
    VF.loc = null; VF.lenkIst = 0; VF.kam = null; VF.himmelProg = null; VF.himmel = null;
    // Die Seite unter der 3D-Schicht ruht (kein Neuzeichnen); Startaufstellung, Ampel und Meldungen
    // kommen per CSS darueber (body.vf-an).
    document.body.classList.add('vf-an');
    gl.enable(gl.DEPTH_TEST);
    VF.gl = gl; VF.cv = cv; VF.schicht = schicht; VF.hud = schicht.querySelector('.vf-hud');
    VF.grafik = vfGrafikQual();   // v1.3.113: einmal je Fahrt, damit kein localStorage je Bild
    VF.ultra = vfGrafikUltra(); VF.spuren = null; VF.spurLetzt = null; VF.ultraRauch = undefined;   // v1.7.17 (neuer Grafikkontext je Fahrt)
    VF.wache = null; VF.letztRoh = 0;   // v1.5: Bildraten-Wache je Fahrt neu
    VF.tz = vfTzMitHimmel(vfTageszeit(), vfHimmelArt());   // v1.5: Tageszeit je Fahrt einmal; v1.7.70 mit Bewoelkung
    VF.dunstF = vfDunstFarbe(vfTz());   // v1.5.94 (G3)
    VF.sichtAn = vfSichtTempoAn();      // v1.5.94 (G7)
    VF.fovPlus = 0; VF.kerbJetzt = false; VF.umw = null; VF.umwKaputt = false;
    VF.physRest = 0;                     // v1.5.96 (V1)
    VF.lhV = 0;                          // v1.5.101 (H1)
    VF.bloom = null; VF.bloomKaputt = false; VF.foto = undefined; VF.fotoKaputt = false; VF.bahnStaub = null;   // v1.7.116: Fotolook je Fahrt neu versuchen
    // v1.3.113 Quality: echte Schattenkarte (Depth-Textur) aus Richtung der Sonne. Ohne die
    // Erweiterung bleibt der weiche Blob-Schatten (M.schatten).
    VF.schatte = null; VF.schatteProg = null;
    if (VF.grafik) {
      // v1.3.124: 1024er Karte auf Desktop, 512er auf Touch (das Handy-GPU kann die 2048er Fill-Last nicht;
      // v1.5.141: nochmal halbiert, damit auch der Desktop ohne Ruckeln mitkommt - Performance-Modus hat
      // ohnehin keine Schatten). v1.5.152: auf Desktop 2048er Karte (feinere Texel, weichere Schattenkante auf
      // dem Auto); kleine Touch-Geraete bleiben bei 512. Faellt auf die jeweils kleinere Karte zurueck, wenn der
      // Framebuffer sonst unvollstaendig bleibt.
      try { const mobil = navigator.maxTouchPoints > 0 && Math.min(screen.width || 1024, screen.height || 768) < 700; const sz = mobil ? 512 : 2048; VF.schatte = vfSchattenBauen(gl, sz) || vfSchattenBauen(gl, sz / 2) || vfSchattenBauen(gl, sz / 4); VF.schatteProg = VF.schatte ? vfProgrammSchatten(gl) : null; } catch (e) { VF.schatte = null; VF.schatteProg = null; }
    }
    vfHudBauen(schicht);
    vfDrehNull(); VF.stick = null; VF.tasten = {};
    vfTouchBauen();   // v1.3.122: Beruehrungs-Steuerung (Touch), falls Geraet und kein Gamepad
    VF.splits = null; VF.besteSplits = null;
    VF.tiles = tiles;
    // Gezeichnet wird die volle Mittellinie (sonst klafft an der Schliessstelle ein Loch in der Bahn),
    // gefahren, gezaehlt und von den NPCs befahren die an der Schliessstelle gekuerzte: die freie Strecke
    // schliesst die Schleife mit einem letzten Punkt gleich dem ersten (vfSchliessstelle nimmt ihn ab).
    // Aus PR 4 von gnen54: die Schliessstelle auch bei gebauten Bahnen kuerzen ("Pendel der NPCs" an der
    // Startlinie: schliessen die Teile nicht genau, lief die Spur ein Stueck ueber den Start hinaus und sprang
    // zurueck, ein NPC fuhr dort hin und her).
    const ptsVoll = frei ? frei.pts : trackGeschlossen(trackCenterline(tiles));   // v1.6.114: Restluecke verteilt
    // v1.8.70: echte Strecke (Hockenheim, Zolder): Hoehenraster vor allem anderen (Bahn, Boden, Baeume, Mauern lesen es).
    try { VF.gel = frei ? vfEchtVorbereiten(frei) : null; } catch (e) { VF.gel = null; log('Gelaende: ' + e.message, 'warn'); }
    VF.pts = vfSchliessstelle(ptsVoll);
    VF.nrm = trackNormals(VF.pts);
    vfHoeheVorbereiten();   // Bruecke (freie Strecke): Hoehe je Abschnitt, sonst VF.hoehe = null
    // v1.3.39: Flaechen mit Texturen (die Pixel entstehen nur beim ersten Mal) und der feste Platz der
    // Kamera "Fahrer am Rand".
    try { VF.flaeche = vfFlaechenBauen(gl, ptsVoll, ptsVoll === VF.pts ? VF.nrm : trackNormals(ptsVoll), tiles, VF.grafik); } catch (e) { schicht.remove(); document.body.classList.remove('vf-an'); showHudToast('WebGL: ' + e.message); return false; }
    // v1.5: Baeume in der Ferne, nur auf Rasen (ein Puffer, 6 Zahlen je Ecke wie die Farbmodelle).
    // v1.5.84: Boxenbucht je Punkt (Abseits, Randstein) und die Parkstriche.
    VF.boxBucht = vfBoxBucht(VF.pts, tiles); VF.boxStriche = null;
    try {
      // Freie Strecken haben statt der Carrera-Parkstriche ihre echte Boxengasse mit Steg (vfBahnGeometrie).
      const S = frei ? [] : vfBoxStriche(VF.pts, VF.nrm, tiles, VF.boxBucht);
      if (S.length) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(S), gl.STATIC_DRAW); VF.boxStriche = { b, n: S.length / 6 }; }
    } catch (e) { VF.boxStriche = null; }
    VF.baeume = null; VF.weh = null; VF.waende = null; VF.kbaum = null; VF.kbaumSzene = []; VF.kbaumDeko = []; VF.kbaumStil = null;   // v1.7.88
    if (frei && frei.szene && VF_KMODELLE[frei.szene]) VF.kbaumDeko = [[0, 0, 0, 100, 0, frei.szene]];   // v1.8.45: Szenerie der freien Strecke
    VF.himBaeume = null;
    // v1.7.64 (WIP): Deko aus dem Deko-Editor (60k-deko.js) - nur auf der gebauten Strecke, vor den Baeumen (die meiden sie).
    VF.deko = null; VF.dekoKasten = []; VF.dekoOrte = null; VF.dekoLampen = null; VF.ampelAn = 0; VF.dekoLicht = null; VF.dekoFleck = null; VF.dekoGlanz = null;
    // v1.7.76: Rollrennstrecken (frei) bekommen eine graue Boxenmauer auf dem Steg, mit Stosskaesten wie die Deko.
    if (tiles[0] && tiles[0].frei && typeof vfBoxMauerBauen === 'function') {
      try {
        const M = vfBoxMauerBauen(tiles);
        if (M && VF.gel) vfGelAnheben(M.daten, 6, 'h');   // v1.8.70: Boxenmauer auf der Hoehe der Bahn
        if (M) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(M.daten), gl.STATIC_DRAW); VF.deko = { b, n: M.daten.length / 6 }; VF.dekoKasten = M.kasten; }
      } catch (e) { VF.deko = null; VF.dekoKasten = []; log('Boxenmauer: ' + e.message, 'warn'); }
    }
    if (!(tiles[0] && tiles[0].frei) && typeof vfDekoBauen === 'function') {
      try {
        const D = vfDekoBauen(tiles);
        if (D) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D.daten), gl.STATIC_DRAW); VF.deko = { b, n: D.daten.length / 6 }; VF.dekoKasten = D.kasten; VF.dekoOrte = D.orte;
          // v1.7.68: Lampen der Startampel(n) je Lampe an/aus als eigene Puffer (leuchten mit der Startampel der Fahrt).
          const puffer = (arr) => { if (!arr.length) return null; const bb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return { b: bb, n: arr.length / 6 }; };
          VF.dekoLampen = D.lampen ? { an: D.lampen.an.map(puffer), aus: D.lampen.aus.map(puffer) } : null;
          VF.dekoLicht = D.licht || null;   // v1.7.70: Licht der Flutlichter
          VF.kbaumDeko = D.baeume || []; }   // v1.7.88: Baeume aus dem Deko-Editor (v1.7.90: auch Stadion und Reifenstapel)
      } catch (e) { VF.deko = null; VF.dekoKasten = []; log('Deko: ' + e.message, 'warn'); }
    }
    // v1.7.93 BESTELLT: "Include an option where walls are automatically placed close to the track" (gebaute Strecken; die
    // Rollrennstrecken haben ihre eigene Boxenmauer). Eigener Puffer, Stosskaesten zu denen der Deko.
    VF.autoMauer = null; VF.autoMauerKasten = null;
    vfAutoMauernSetzen(gl, tiles, VF_BOX_SEITE);
    // v1.7.34 BESTELLT: "When the floor is not the grass, add barriers or walls on the horizon (but make sure that they are not
    // limiting the track room size)". Am Rand des Bodens (VF_BODEN_RAND hinter der Strecke), nur zum Ansehen - keine Kollision.
    // v1.7.81: auch auf Rasen (Modellanlage im Zimmer, Waende mit Waldpostern).
    if (VF.flaeche && VF.flaeche.art && !VF.ar && !VF.marker && !vfHimmelStatt()) {   // v1.8.45: mit Himmel keine Zimmerwaende (v1.8.95: auch Carrera ab Werk)
      try { const W = vfWaendeBauen(VF.pts, VF.flaeche.art); if (VF.ultra) Array.prototype.push.apply(W, vfDeckeDaten(VF.pts, VF.flaeche.art)); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(W), gl.STATIC_DRAW); VF.waende = { b, n: W.length / 6 }; } catch (e) { VF.waende = null; }
    }
    if (VF.flaeche && VF.flaeche.art && VF.flaeche.art.art === 'rasen') {
      // v1.7.84: Baeume abschaltbar (vfBaeumeAn); die Grasbueschel bleiben.
      // v1.7.88: Stil (Modell, Low-Poly, aus); Low-Poly nur die Orte, gezeichnet von vfKbaumMalen.
      const stil = vfBaumStil(); VF.kbaumStil = stil;   // v1.7.90: auch 'laub'
      try { const B = stil === 'aus' ? { daten: [], orte: [], gewicht: [], anzahl: 0 } : vfBaeumeBauen(VF.pts, { nurOrte: vfBaumDatei(stil) }); VF.baumOrte = B.orte;
        if (VF.gel) vfGelAnheben(B.daten, 6, 'g');   // v1.8.70: Baeume auf dem Gelaende
        if (vfBaumDatei(stil)) VF.kbaumSzene = vfKbaumOrte(B.orte); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(B.daten), gl.STATIC_DRAW); VF.baeume = B.daten.length ? { b, n: B.daten.length / 6 } : null;
        // v1.5.94 (G4, nur Quality): Baeume und Grasbueschel wehen im Wind.
        if (VF.grafik) {
          // v1.7.26 (Ultra): doppelt so viele Grasbueschel am Rand.
          const jeAlt = VF_GRAS.je;
          if (VF.ultra) VF_GRAS.je = jeAlt * 2;
          let G;
          try { G = vfGrasBueschel(VF.pts, VF.nrm, VF.boxBucht ? VF.boxBucht.b : null); } finally { VF_GRAS.je = jeAlt; }
          if (VF.gel) { G.daten = vfGelNurRasen(G.daten, 7); vfGelAnheben(G.daten, 7, 'g'); }   // v1.8.70: kein Gras im Kies
          const bg = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bg); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(G.daten), gl.STATIC_DRAW);
          VF.weh = { prog: vfProgrammWehen(gl), baeume: vfWehPuffer(gl, B.daten, B.gewicht), gras: { b: bg, n: G.daten.length / 7 } };
        }
      } catch (e) { VF.baeume = VF.baeume || null; VF.weh = null; }
    }
    if (!VF.kbaumStil) VF.kbaumStil = vfBaumStil();   // v1.7.90: Deko-Baeume folgen dem Stil (auch ohne Rasen)
    vfKbaumAktualisieren();   // v1.7.88: Low-Poly-Baeume (Szene und Deko), laden im Hintergrund
    // v1.7.20 (Ultra): Licht einbrennen (Baeume nur auf Rasen), nach den Baeumen.
    VF.lm = null;
    if (VF.ultra && VF.flaeche && VF.flaeche.qual) { try { VF.lm = vfUltraLichtBacken(gl, VF.pts, VF.nrm, VF.baeume ? VF.baumOrte : []); } catch (e) { VF.lm = null; log('Virtuell: Licht einbrennen: ' + e.message, 'warn'); } }
    // v1.7.26 (Ultra): Kiesbetten, Teilchen, Dreck; die Programme gehoeren zum Grafikkontext dieser Fahrt.
    VF.kies = null; VF.fx = []; VF.dreck = 0; VF.bremsGlut = 0; VF.ultra2 = undefined;
    // v1.8.70: echte Strecken haben ihre Kiesbetten aus OSM (Belag), kein erfundenes Ultra-Kies.
    if (VF.ultra && VF.flaeche && VF.flaeche.qual && !VF.gel) { try { VF.kies = vfUltraKiesBauen(gl, VF.pts, VF.nrm); } catch (e) { VF.kies = null; } }
    // Ziellinie und Startplatz in der gezeichneten Richtung; in der Gegenrichtung danach umgerechnet.
    const s = Math.max(0, VF.pts.findIndex((p) => p.tile >= 0 && tiles[p.tile] && tiles[p.tile].type === TILE_TYPE.START));
    let start = ((s - Math.round(TRACK_SAMPLES_PER_TILE / 2)) % VF.pts.length + VF.pts.length) % VF.pts.length;
    VF.zielIdx = vfZielIdx(VF.pts, tiles);
    VF.gegen = opts.gegen !== undefined ? !!opts.gegen : (vfGegenAn() && !opts.studie && !opts.extern);
    if (VF.gegen) {
      const n = VF.pts.length, G = vfGegenrichtung(VF.pts, VF.boxBucht);
      const vorLinie = ((VF.zielIdx - start) % n + n) % n;   // so weit vor der Linie steht das Auto
      VF.pts = G.pts; VF.nrm = trackNormals(VF.pts); VF.boxBucht = G.bucht;
      VF.zielIdx = G.idx(VF.zielIdx);
      start = ((VF.zielIdx - vorLinie) % n + n) % n;
      vfHoeheVorbereiten();
    }
    VF.boxSeite = VF.gegen ? -VF_BOX_SEITE : VF_BOX_SEITE;
    VF.fahrer = { ort: vfFahrerOrt(VF.pts, VF.nrm, tiles), z: {}, k: null };
    try { VF.tv = { posten: vfTvPosten(VF.pts, VF.nrm, tiles), aktiv: -1, seit: 0, uhr: 0 }; } catch (e) { VF.tv = null; }
    // Das Auto: ein Garagenauto ohne Funk. Ein gesteuertes Auto gibt seine Rolle so lange ab.
    VF.vorherSpieler = playerCar;
    VF.vorherRolle = playerCar ? playerCar.role : null;
    VF.trackModeVorher = trackMode;
    trackMode = 'on';
    // Schaltung fuer die virtuelle Fahrt anwenden (beim Beenden kommt die vorherige wieder).
    VF.autoShiftVorher = physEngine.config.autoShift;
    physEngine.config.autoShift = vfSchaltungAuto();
    const rx = { properties: { writeWithoutResponse: true }, writeValueWithoutResponse: async () => {}, writeValueWithResponse: async () => {} };
    const car = { device: { id: 'virtuell', name: 'Virtuell' }, server: null, rx, tx: null, role: 'none', writeInFlight: false,
                  blinking: false, tileCode: 0xff, tileCount: null, lastCodeAt: 0, yaw: 0, ghost: null, timer: null,
                  trennend: false, virtuell: true, alias: t('Virtuell') };
    garage.push(car);
    carAssign(car);
    if (playerCar) setCarRole(playerCar, 'none');
    setCarRole(car, 'player');
    VF.car = car;
    // v1.8.13 (Issue #1): das echte Auto bekommt ab hier keine Pakete mehr und haelt sonst den letzten Befehl (Licht an,
    // Lenkung eingeschlagen). Ein letztes Paket "steh": Lenkung 0, Gas 0, Licht aus.
    vfEchtesAutoNeutral(VF.vorherSpieler);
    // v1.6.27 (Issue #15): RC Stunt Copter - fliegt statt zu fahren. Kein auto.json/auto.bin, keine
    // Fahrphysik, kein Motorsound, kein Geist und keine NPC-Autos; der Hubschrauber wird aus Kasten gebaut.
    VF.hubschrauber = vfHubschrauber();
    VF.flieger = VF.hubschrauber && vfFlugzeug();   // v1.7.132: RC Flugzeug (Modell, eigenes Flugmodell)
    VF.flugRaum = null; VF.prop = 0;
    // Lackfarbe (Garage) gilt auch fuer den Hubschrauber: gesetzt -> die gewaehlte Farbe, sonst Autofarbe.
    const hubFarbe = VF.hubschrauber ? (vfLack() ? vfHex(vfLack()) : vfHex(carColor(car).hex)) : vfHex(carColor(car).hex);
    VF.auto = VF.hubschrauber && !VF.flieger ? vfHubschrauberBauen(gl, hubFarbe) : vfAutoBauen(gl, hubFarbe);
    VF.hubFarbe = hubFarbe; VF.hubWrack = null;   // v1.7.95: Lack der Splitter, kein altes Wrack
    VF.hubRotor = VF.hubschrauber && !VF.flieger ? vfHubRotorBauen(gl) : null;
    if (VF.hubschrauber && !VF.flieger) vfHubModellLaden(gl);   // TREX 700 nachladen (Kasten bleibt bis dahin)
    VF.geistAuto = vfAutoBauen(gl, [0.45, 0.75, 1.0]);
    VF.geist = { an: vfGeistAn() && !VF.hubschrauber, aufzeichnung: [], beste: null, aktiv: false, zeit: 0, t: 0, i: 0, x: 0, y: 0, h: 0 };
    VF.modell = null; VF.modellFehl = false; VF.radModell = null; VF.radFehl = false; VF.P = vfHandlingProfil(VF_GT3); VF.feder = null; VF.raddreh = 0;
    VF.texOffen = 0; VF.texGesamt = 0;   // Ladebild: Bilder der Modelle dieser Fahrt
    VF.tyreTemp = 0;   // v1.3.5: jede Fahrt beginnt mit kalten Reifen (vorher blieb die alte Temperatur stehen)
    VF.rauch = []; VF.rauchPuffer = null; VF.driftHitze = 0; VF.rauchSoll = 0;   // v1.6.27 Drift-Rauch
    VF.dp = null; VF.dpKmh = 0; VF.handbremse = false;   // v1.6.54 Drift mit Physik
    VF.tempoFaktor = vfTempoFaktor();
    VF.z = 0; VF.roll = 0; VF.pitch = 0; VF.rotor = 0; VF.flug = null; VF.hubTasten = {};   // Flugzustand
    VF.hubLuft = false; VF.hubLast = 0; VF.hubSpeed = 0;   // Copter: Bodenflag + Werte fuer den Rotor-Ton
    // Quality-Autoshader, sonst (oder wenn er nicht kompiliert) der von Performance; ohne beide bleibt der Kasten.
    // Der Hubschrauber hat kein Auto-Modell, braucht also keinen Textur-Shader.
    VF.tprog = null;
    if (VF.flieger) {
      // v1.7.132: das Flugzeug hat ein Modell (Auto-Shader), aber keine Raeder und keine Fahrdaten.
      if (VF.grafik) { try { VF.tprog = vfProgrammTex(gl, true); } catch (e) { VF.tprog = null; } }
      if (!VF.tprog) { try { VF.tprog = vfProgrammTex(gl, false); } catch (e) { VF.tprog = null; } }
      if (VF.tprog) {
        vfModellDaten(vfModellPfad(VF_FLUGZEUG)).then((daten) => {
          if (!VF.aktiv || VF.gl !== gl) return;
          VF.modell = vfModellBauen(gl, daten, vfModellPfad(VF_FLUGZEUG));
          if (VF.flug && VF.flug.boden && VF.flug.F) VF.z = vfFlugBodenZ(Math.asin(Math.max(-1, Math.min(1, VF.flug.F[1]))));
        }).catch(() => { if (VF.gl === gl) VF.modellFehl = true; });
      }
    } else if (!VF.hubschrauber) {
      if (VF.grafik) { try { VF.tprog = vfProgrammTex(gl, true); } catch (e) { VF.tprog = null; VF.qualFehler = String(e && e.message || e).slice(0, 300); log('Virtuell: Quality-Autoshader kompiliert nicht, Performance statt dessen: ' + VF.qualFehler, 'warn'); } }
      if (!VF.tprog) { try { VF.tprog = vfProgrammTex(gl, false); } catch (e) { VF.tprog = null; } }
      if (VF.tprog) {
        vfRadModellBauen(gl).then((rad) => { if (VF.aktiv && VF.gl === gl) VF.radModell = rad; }, () => { if (VF.gl === gl) VF.radFehl = true; });
        vfModellDaten().then((daten) => {
          if (!VF.aktiv || VF.gl !== gl) return;
          VF.modell = vfModellBauen(gl, daten);
          vfModellLodLaden(gl, VF.modell);   // v1.7.32
          // Ausgaben mit festem Fahrverhalten (ManyLaps, BESTELLT: "say that they all drive the same") setzen
          // window.OMEGA_PHYSIK (Fahrdaten eines Autos); jedes Modell faehrt dann damit. OmegaSim: die Daten des Modells.
          // PR 24 (gnen54): Kasten (Kollision, Rand) aus den Massen des Modells; mit festen Fahrdaten aus diesen.
          vfAutoMasseSetzen((typeof window !== 'undefined' && window.OMEGA_PHYSIK) || daten.meta.physik);
          VF.P = vfHandlingProfil(vfPhysikAus((typeof window !== 'undefined' && window.OMEGA_PHYSIK) || daten.meta.physik));
          // PR von gnen54 (06.12.2026): eigene Rueckschaltdrehzahl je Auto (physik.rueckschaltRpm), z. B. AMG GT
          // schaltet frueher herunter. Hoechstens 5300 U/min (mindestens 1000 U/min unter der kleinsten Drehzahl nach dem
          // Hochschalten, GT3-Getriebe 5585), sonst schaltet die Automatik hoch und sofort wieder herunter. Beim Beenden zurueck.
          const phR = daten.meta.physik || {};
          if (phR.rueckschaltRpm && physEngine && physEngine.config) {
            if (VF.downshiftVorher === undefined) VF.downshiftVorher = physEngine.config.downshiftRpm;
            physEngine.config.downshiftRpm = Math.min(phR.rueckschaltRpm, 5300);
          }
        }).catch(() => { if (VF.gl === gl) VF.modellFehl = true; showHudToast(t('Auto-Modell nicht ladbar – es fährt der Kasten')); });
      }
    }
    // Start eine halbe Kachel vor Start/Ziel, in Fahrtrichtung (oben berechnet, auch fuer die Gegenrichtung).
    VF.zielVor = null; VF.zielRueck = 0; VF.zielAt = 0;
    VF.fort = 0; VF.fortVor = null;
    // Pflicht-Boxendurchfahrt (aus PR 4 von gnen54): Tiefe und Laenge der Bucht, gezaehlte Durchfahrten.
    { const bb = VF.boxBucht ? VF.boxBucht.b : null; let bm = 0;
      if (bb) for (let i = 0; i < bb.length; i++) bm = Math.max(bm, bb[i] || 0);
      VF.boxMax = bm; VF.boxN = bm > 0 ? Array.prototype.filter.call(bb, (x) => (x || 0) > bm * 0.5).length : 0;
      VF.boxDurch = 0; VF.boxBesucht = null; VF.inBox = false; }
    // Freie Strecke mit Startaufstellung (aus dem Fork gnen54): der Spieler steht auf dem ersten Platz (Pole).
    const pole = VF.gegen ? null : vfGitterPlatz(0);
    if (pole) start = pole.idx;
    Object.assign(VF, { x: pole ? pole.x : VF.pts[start].x, y: pole ? pole.y : VF.pts[start].y, h: VF.pts[start].heading, idx: start, zaehler: 0, kachel: -2,
                        abseits: false, letzt: 0, kam: null, rundeAb: 0, letzte: null, beste: null, aktiv: true,
                        startX: pole ? pole.x : VF.pts[start].x, startY: pole ? pole.y : VF.pts[start].y, startH: VF.pts[start].heading });
    VF.besteGeladen = false;
    if (!VF.extern && !VF.studie) vfZeitenLaden();   // v1.6.60 (Gnen54): Bestzeit und Zwischenzeiten dieser Strecke
    // v1.7.24: zwei Gamepads -> geteilter Bildschirm, dann ohne NPCs (sie wichen nur Spieler 1 aus).
    VF.p2 = null;
    VF.splitWunsch = vfSplitMoeglich(opts);
    if (VF.splitWunsch) vfNpcFest = 0;
    if (!VF.hubschrauber) vfNpcStarten(gl, start);
    VF.hubTorPuffer = null;
    VF.hubTore = null;
    if (VF.hubschrauber) { try { VF.hubTore = vfHubToreBauen(); } catch (e) { VF.hubTore = null; } }
    try { vfTouchAktualisieren(); } catch (e) { /* egal */ }   // v1.6.37: Heli-Sticks erst jetzt bekannt (VF.hubschrauber)
    physEngine.state.speedKmh = 0;
    // Ladebild (siehe vfLadeSchritt): ab hier zaehlt die Ladezeit.
    VF.laedt = true; VF.ladeAb = performance.now(); VF.ampel = null;
    schicht.addEventListener('click', (e) => {
      const b = e.target.closest('[data-vf]');
      if (!b) return;
      if (b.dataset.vf === 'zu' || b.dataset.vf === 'laden-zu') virtuellBeenden();
      else if (b.dataset.vf === 'leiste') vfLeisteUmschalten();
      else if (b.dataset.vf === 'reset') vfZuruecksetzen();
      else if (b.dataset.vf === 'autoreset') vfAutoResetUmschalten(b);
      else if (b.dataset.vf === 'kam') vfKameraWechseln();
      else if (b.dataset.vf === 'paddiag') vfPadDiagUmschalten();
      else if (b.dataset.vf === 'touch') vfTouchUmschalten();
      else if (b.dataset.vf === 'box') {
        if (VF.modus === 'derby') showHudToast(t('Derby: kein Boxenstopp'));
        else if (typeof requestPitStop === 'function') {
          requestPitStop();
          if (typeof pitState !== 'undefined' && pitState === 'limited') showHudToast(VF.boxN ? t('Boxenstopp: in der Boxenbucht anhalten') : t('Boxenstopp: anhalten'));
        }
      }
      else if (b.dataset.vf === 'flag') {
        if (typeof flagState !== 'undefined' && flagState === 'green') { if (typeof setFlag === 'function') setFlag('yellow'); }
        else if (typeof yellowRestart === 'function') yellowRestart();
      }
      else if (b.dataset.vf === 'wetter') vfWetterKnopf();
      else if (b.dataset.vf === 'licht') {
        // Dasselbe wie Dreieck im Cockpit: der Schalter im Armaturenbrett bleibt gleich.
        headlightsOn = !headlightsOn;
        const cb = $('dash-head-toggle');
        if (cb) cb.checked = headlightsOn;
        showHudToast(t(headlightsOn ? 'Licht an' : 'Licht aus'));
      }
    });
    VF.dyn = { vy: 0, r: 0 };
    // Rennmodus: Runden, Endurance, Qualifying und Training werden uebernommen; seit v1.3.95 auch
    // Time Attack (bestzeit), NPC-Knockout und Derby - mit eigener Wertung fuer die virtuellen NPCs
    // (die Geister-Wertung aus 90-ghosts/90d-challenger greift hier nicht).
    VF.modus = VF.extern ? 'practice' : raceMode;
    if (VF.modus !== 'laps' && VF.modus !== 'endurance' && VF.modus !== 'qualifying' && VF.modus !== 'practice'
        && VF.modus !== 'bestzeit' && VF.modus !== 'knockout' && VF.modus !== 'derby') {
      showHudToast(t('Rennmodus im virtuellen Fahren nicht verfügbar') + ' – ' + t('Training'));
      VF.modus = 'practice';
    }
    // v1.7.116: vfNpcBoxRennen (in vfNpcStarten) lief vor dem Setzen von VF.modus und sah den Modus der vorigen Fahrt.
    VF.npcBoxAn = vfNpcBoxAn() && VF.modus !== 'derby' && VF.modus !== 'knockout';
    const md = (typeof RACE_MODES !== 'undefined') ? RACE_MODES[VF.modus] : null;
    VF.limit = VF.modus === 'laps' ? Math.max(1, raceLimit)
             : (md && md.timed) ? Math.max(1, raceLimit)
             : VF.modus === 'derby' ? Math.max(0, raceLimit)   // 0 = letzter auf der Bahn
             : 0;
    VF.runden = 0;
    VF.modusZeit = 0;
    VF.rennenEnde = false;
    VF.kollisionsBis = 0;
    // Schaden und Flagge gehoeren dem echten Fahren: beim Start merken, die virtuelle Fahrt beginnt
    // heil, und virtuellBeenden stellt beides wieder her (bis 1.3.131 loeschte der Start den echten
    // Schaden, und virtuelle Zusammenstoesse blieben danach im Cockpit stehen).
    VF.schadenVorher = (typeof damage === 'number') ? damage : null;
    // Akku (aus PR 4 von gnen54): das virtuelle Auto meldet ueber seine Pakete einen Rohwert, der danach in
    // dashBattery stehen blieb - nach dem Beenden kam dann "Session abbrechen, Box anfahren!".
    VF.akkuVorher = (typeof dashBattery === 'undefined') ? null : dashBattery;
    VF.flaggeVorher = (typeof flagState !== 'undefined') ? flagState : null;
    // v1.5.90 BESTELLT: virtuell faehrt man ab Werk ohne Licht ("Licht" oben schaltet es an). Der Schalter des echten
    // Fahrens kommt beim Beenden zurueck.
    VF.lichtVorher = (typeof headlightsOn === 'undefined') ? null : headlightsOn;
    if (VF.lichtVorher !== null) { headlightsOn = false; const cbL = $('dash-head-toggle'); if (cbL) cbL.checked = false; }
    // v1.7.70: nachts faehrt man mit Licht.
    if (VF.lichtVorher !== null && VF.tz && VF.tz.id === 'nacht') { headlightsOn = true; const cbL = $('dash-head-toggle'); if (cbL) cbL.checked = true; }
    if (typeof damage === 'number') damage = 0;
    vfRennEinstellungen();
    // Zustand der virtuellen Wertung (derby/knockout): Spieler und NPCs.
    VF.koLeben = 3;
    VF.derbyHealth = 100;
    VF.derbyKills = 0;
    VF.derbyTot = false;
    for (const npc of (VF.npcs || [])) {
      npc.koLeben = 3; npc.koAus = false;
      npc.derbyHealth = 100; npc.derbyKills = 0; npc.derbyAus = false;
    }
    if (VF.modus === 'knockout') showHudToast(t('NPC-Knockout') + ': ' + (VF.npcs ? VF.npcs.length : 0) + ' ' + t('Gegner') + ' · 3 ' + t('Leben'));
    else if (VF.modus === 'derby') showHudToast(t('Derby') + ': ' + (VF.npcs ? VF.npcs.length : 0) + ' ' + t('Gegner') + ' · ' + t('Health') + ' 100');
    if (!VF.hubschrauber) vfMotorsound();
    if (VF.splitWunsch) { try { vfSplitStarten(start); } catch (e) { vfSplitAufraeumen(); log('Virtuell: geteilter Bildschirm: ' + e.message, 'warn'); } }
    vfAmbienceAnwenden();   // v1.6.46: Ambience-Schalter der virtuellen Fahrt
    if (typeof showTab === 'function') showTab('race');
    VF.takt = setInterval(vfPaket, VF_TAKT_MS);
    VF.raf = VF.ar ? 0 : requestAnimationFrame(vfBild);   // v1.6.63: in AR laeuft der Takt der Sitzung schon (vfArBild)
    showHudToast(t('Virtuelle Fahrt: frei fahren, ✕ beendet'));
    return true;
  }
  // ---- Optionen rechts in der Garage (v1.1.3) ---------------------------------------------
  // BESTELLT: "Wenn ich virtuell klicke, dann sollen rechts noch Optionen kommen - aktuell erstmal nur
  // Motorsound, den ich da aus den ueblichen Optionen auswaehlen kann." Dieselbe Liste wie Optionen ->
  // Ton, eigene Wahl fuer die virtuelle Fahrt ("Wie in Optionen" = die dortige). Darunter steht, was
  // der Ton gerade tut - GEMELDET war zweimal "Motorsound funktioniert nicht", und ohne Anzeige ist
  // nicht zu sehen, ob die Aufnahme fehlt, noch laedt oder der Ersatzton spielt.
  const VF_MOTOR_STORE = 'omegasim-vf-motor';
  // "Wie in Optionen" wird als Sentinel gespeichert, damit es sich vom Standard (Vulture V5.R) unterscheidet.
  const VF_MOTOR_GLOBAL = '~global';
  // Standard ist der Vulture V5.R (wie das Auto); "Wie in Optionen" folgt dem globalen Ton (sentinel).
  function vfMotorGewaehlt() {
    if (vfMotorFest()) return vfMotorFest();
    const def = ({ v5r: 'sd_v5r', lynx220: 'sd_lynx', fmcgt4: 'sd_fmc', boxer96: 'sd_boxer', kaefer: 'boxster986', spider: 'listerstorm', caravelle: 'boxster986' })[vfAutoWahl()] || 'sd_v5r';
    try { const v = localStorage.getItem(VF_MOTOR_STORE); return v === null ? def : v; } catch (e) { return def; }
  }
  function vfMotorZiel() { const g = vfMotorGewaehlt(); if (g && g !== VF_MOTOR_GLOBAL) return g; return $('sound-profile') ? $('sound-profile').value : ''; }
  // Wirklich geladen: buffers[k] steht schon als {} da, waehrend die Schleifen noch laden.
  function vfTonGeladen(k) { return !!(k && sampleEngine.buffers[k] && powerBands(k).length); }
  // Aus einem Klick heraus: Tonausgabe anwerfen und die Aufnahmen holen (auch ein zweites Mal, wenn
  // das erste Laden gescheitert ist).
  function vfTonVorbereiten() {
    try {
      if (!soundEnabled) return;
      initEngineSound();
      if (audioCtx && audioCtx.state !== 'running') audioCtx.resume();
      if (!sampleEngine.ready && !sampleEngine.loading) loadEngineSamples();
    } catch (e) { /* ohne Ton weiter */ }
  }

  // ---- VIRTUELLE GARAGE (v1.6.32, WIP) ----
  // BESTELLT: "Zur virtuellen Garage: Diese sollte komplett eigenstaendig sein und mit der Vorschau fuer Handy optimiert."
  // Eine eigene Seite (#tab-vgarage) statt der rechten Spalte der echten Garage: links (Hochformat: oben) das Vorschaubild
  // des gewaehlten Autos mit Name, Losfahren und "?", rechts die Optionen der virtuellen Fahrt (vfGarageOptionen). Jede
  // Aenderung zeichnet die Seite neu, auf der sie gemacht wurde (vfGarageNeu).
  function vfGarageSeiteOffen() { const el = $('tab-vgarage'); return !!(el && el.classList.contains('active')); }
  // v1.6.41 BESTELLT: "Es braucht dann noch Menues fuer virtuelle Dinge in einer extra Kachel in den Optionen (zB VIRTUELL
  // Kachel und RC Heli Kachel)." Die Zeilen entstehen weiter in vfGarageOptionen; je Seite werden die passenden genommen:
  // Optionen > Virtuell die Einstellungen der Fahrt (VF_OPT_FAHRT), Optionen > RC Heli die des Hubschraubers (VF_OPT_HELI),
  // die virtuelle Garage den Rest (Auto, Lack, Boden, Strecke, Richtung, Handling, NPCs, Losfahren).
  // v1.7.38 BESTELLT: "move the options to virtual settings and an own sub-menu 'Appearance' where also the graphics go. Make
  // a useful division of settings. The garage should of course still have the NPCs, car, driving feel." Optionen > Virtuell:
  // Steuerung, Strecke und Regeln, Ton. Optionen > Darstellung: Grafik, Bahn und Umgebung, Kamera und Auto. Die Garage
  // behaelt Auto, Lackfarbe, Strecke, Handling (Fahrgefuehl), Reifen und NPCs.
  const VF_OPT_FAHRT_GRUPPEN = [['Steuerung', ['Schaltung', 'Lenkkurve', 'Totzone Neigen', 'Drift-Gyro']],
    ['Strecke und Regeln', ['Kein Tempoverlust neben der Bahn', 'Zurücksetzen neben der Bahn', 'Pflicht-Boxendurchfahrt', 'Geist folgt meiner Linie']],
    ['Ton', ['Strecken-Ambience']]];
  // v1.7.93 BESTELLT: "Create a sub-menu for virtual driving where all the track settings (floor, tree type, background, time of
  // day, etc.) are stored. Graphics should be in another menu (ultra/performance, smoke)." Optionen > Strecke und Umgebung
  // (opt-vstrecke): Fahrbahn, Boden, Baeume, Waldposter, Mauern, Tageszeit, Himmel. Optionen > Grafik (weiter opt-vdarstellung):
  // Grafik (Ultra/Quality/Performance), Rauch, Kamera und Auto, Anzeigen.
  const VF_OPT_DARSTELLUNG_GRUPPEN = [['Bildqualität', ['Grafik', 'Rauch-Auflösung']],
    ['Kamera und Auto', ['Sichtfeld mit Tempo', 'Rückspiegel (Motorhaube)', 'Neigung sichtbar', 'Scheibentönung']], ['Anzeigen', ['Größe der Anzeigen']]];
  const VF_OPT_STRECKE_GRUPPEN = [['Belag der Bahn', ['Fahrbahn (gebaute Bahn)', 'Fahrbahn (Törnerringe)']],
    ['Rund um die Bahn', ['Boden', 'Bäume', 'Waldposter', 'Zimmerwände', 'Mauern an der Strecke', 'Randstreifen eben']],
    ['Tageszeit und Wetter', ['Tageszeit', 'Himmel']]];
  // v1.7.115 BESTELLT (04.12.2026): "there should be virtual npc options like there are normal npc options. you can also put
  // the difficulty option there". Optionen > Virtuelle NPCs (opt-vnpc): Anzahl, Staerke, Drivatare und die Boxenstopps. Die
  // Anzahl bleibt zusaetzlich in der Garage (v1.7.78 BESTELLT: NPC-Zahl in die Garage).
  const VF_OPT_NPC_GRUPPEN = [['Gegner', ['NPCs', 'NPC-Stärke', 'Drivatare']], ['Boxenstopps', ['NPC-Boxenstopps']]];
  const VF_OPT_NPC = VF_OPT_NPC_GRUPPEN.flatMap((g) => g[1]);
  const VF_OPT_FAHRT = VF_OPT_FAHRT_GRUPPEN.flatMap((g) => g[1]);
  const VF_OPT_DARSTELLUNG = VF_OPT_DARSTELLUNG_GRUPPEN.flatMap((g) => g[1]);
  const VF_OPT_STRECKE = VF_OPT_STRECKE_GRUPPEN.flatMap((g) => g[1]);
  // v1.6.46 BESTELLT: "fuer Strecken Ambience extra Option im virtuellen Fahren" (aus gnen54s 817c361: ab Werk aus).
  // Waehrend einer virtuellen Fahrt gilt dieser Schalter statt Optionen > Ton (ambienceAktiv, 80-sound.js).
  const VF_AMBIENCE_STORE = 'omegasim-vf-ambience';
  function vfAmbienceAn() { try { return localStorage.getItem(VF_AMBIENCE_STORE) === 'an'; } catch (e) { return false; } }
  function vfAmbienceAnwenden() {
    try {
      if (typeof ambienceAktiv !== 'function') return;
      if (ambienceAktiv()) startAmbienceBeds();
      refreshAmbienceGains();
    } catch (e) { /* ohne Ton */ }
  }
  const VF_OPT_HELI = ['Gyro-Stabilisierung', 'Rollen umkehren', 'Nicken umkehren'];
  function vfZeileTitel(z) {
    const l = z.querySelector(':scope > .gk-l');
    if (!l) return '';
    const n = l.firstChild;
    return (n && n.nodeType === 3 ? n.nodeValue : l.textContent).trim();
  }
  function vfZeilenWahl(host, liste) { const titel = liste.map((x) => t(x)); return [...host.children].filter((z) => titel.indexOf(vfZeileTitel(z)) >= 0); }
  function vfOptionenSeiteOffen(key) { const p = $('sub-' + key); return !!(p && p.classList.contains('on') && p.closest('.tabpage.active')); }
  function vfOptionenSeite(key) {
    const host = $(key + '-inhalt');
    if (!host) return;
    const tmp = document.createElement('div');
    vfGarageOptionen(tmp, { heliImmer: true });
    host.innerHTML = '';
    // v1.7.38: Optionen > Virtuell fuehrt oben zur Darstellung. v1.7.93: zu Strecke und Umgebung und zu Grafik.
    if (key === 'opt-virtuell') {
      for (const [ziel, name] of [['opt-vstrecke', 'Strecke und Umgebung'], ['opt-vdarstellung', 'Grafik'], ['opt-vnpc', 'Virtuelle NPCs']]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'vf-opt-weiter';
        b.dataset.ziel = ziel;
        b.textContent = t(name) + ' ▸';
        b.addEventListener('click', () => { if (typeof konsoleZeige === 'function') konsoleZeige('options', ziel); else if (typeof showSubpage === 'function') showSubpage(ziel); });
        host.appendChild(b);
      }
    }
    const gruppen = key === 'opt-heli' ? [['', VF_OPT_HELI]] : key === 'opt-vdarstellung' ? VF_OPT_DARSTELLUNG_GRUPPEN : key === 'opt-vstrecke' ? VF_OPT_STRECKE_GRUPPEN
      : key === 'opt-vnpc' ? VF_OPT_NPC_GRUPPEN : VF_OPT_FAHRT_GRUPPEN;
    for (const [kopf, liste] of gruppen) {
      const zeilen = vfZeilenWahl(tmp, liste).sort((a, b) => liste.map((x) => t(x)).indexOf(vfZeileTitel(a)) - liste.map((x) => t(x)).indexOf(vfZeileTitel(b)));
      if (!zeilen.length) continue;
      if (kopf) { const h = document.createElement('div'); h.className = 'opt-head'; h.textContent = t(kopf); host.appendChild(h); }
      zeilen.forEach((z) => host.appendChild(z));
    }
    if (host.querySelector('.opt-label small:not(.opt-info-versteckt)') && typeof optInfoEinrichten === 'function') optInfoEinrichten();
  }
  // v1.8.63 BESTELLT: "Wenn ich bei Virtuell auf die Strecke drücke, mach ein pop-up menü: Dort soll die Editor-Strecke sein,
  // die Törnerringe, Hockenheim, Zolder." Die Liste kommt aus vfStreckenListe()/VF_FREIE (neue Strecken erscheinen von selbst):
  // erst die gebaute Bahn des Editors, dann die Törner-Varianten, dann der Rest. Auswahl wie freiWahl der Garagenzeile.
  function vfStreckePopupListe() {
    const l = vfStreckenListe().filter((k) => k);
    const toerner = (k) => /^t(ö|oe)rner/i.test(VF_FREIE[k].name);
    return ['', ...l.filter(toerner), ...l.filter((k) => !toerner(k))];
  }
  function vfStreckePopupOffen() { const f = document.getElementById('vf-strecke-popup'); return !!(f && !f.hidden); }
  function vfStreckePopupZu() {
    const f = document.getElementById('vf-strecke-popup');
    if (!f || f.hidden) return false;
    f.hidden = true;
    if (typeof menuNavEnsureContext === 'function') { menuNavEnsureContext(); menuNavRender(); }
    return true;
  }
  function vfStreckePopupWaehlen(k) {
    try { localStorage.setItem(VF_STRECKE_STORE, k); } catch (e) { /* egal */ }
    // v1.8.95: das Popup oeffnet jetzt auch die Kachel STRECKE auf FAHREN; deren Bild und Name nach dem Laden neu zeichnen.
    const fahren = () => { if (typeof konsoleFahrenZeichnen === 'function' && typeof kAktiverTab === 'function' && kAktiverTab() === 'fahren') konsoleFahrenZeichnen(); };
    if (k) vfFreiLaden(k).then(fahren, () => {});
    vfStreckePopupZu();
    vfGarageNeu();
    fahren();
    if (typeof kAktiverTab === 'function' && kAktiverTab() === 'fahren' && typeof konsoleFokusAuf === 'function') konsoleFokusAuf('fa-strecke');
  }
  // v1.8.70 BESTELLT: "Strecken-Popup im virtuellen fahren mit kacheln und bildern der streckenlayouts ersetzen." Kachelraster
  // (src/60d2-wahl-popup.js): je Strecke das Layout von oben (aus ihren eigenen Daten gezeichnet, gemerkt) und der Name; die
  // aktuelle Strecke ist markiert. Die freien Strecken werden dafuer vorgeladen und ihre Kachel danach gefuellt.
  function vfStreckePopupOeffnen() {
    let f = document.getElementById('vf-strecke-popup');
    if (!f) {
      f = document.createElement('div');
      f.className = 'k-pause vf-gp'; f.id = 'vf-strecke-popup'; f.hidden = true;
      f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true');
      f.addEventListener('click', (e) => { if (e.target === f) vfStreckePopupZu(); });
      document.body.appendChild(f);
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && vfStreckePopupOffen()) { e.preventDefault(); e.stopImmediatePropagation(); vfStreckePopupZu(); }
      }, true);
      if (typeof i18nOnLangChange === 'function') i18nOnLangChange(() => { if (vfStreckePopupOffen()) vfStreckePopupOeffnen(); });
    }
    const jetzt = vfFreiWahl();
    const G = vfWahlGeruest(f, 'Strecke wählen', '', t('Schließen'), () => vfStreckePopupZu());
    const E = vfEditorBahnTeile();
    vfStreckePopupListe().forEach((k) => {
      const kachel = vfWahlKachel({
        daten: { strecke: k }, name: k ? t(VF_FREIE[k].name) : t('Gebaute Bahn') + (E.ersatz ? ' (' + vfErsatzName() + ')' : ''),
        aktuell: k === jetzt, bildHtml: vfStreckenBildSvg(k), onclick: () => vfStreckePopupWaehlen(k),
      });
      G.raster.appendChild(kachel);
      if (k && !vfStreckenBildSvg(k)) {
        kachel.classList.add('laedt');
        vfFreiLaden(k).then(() => {
          const svg = vfStreckenBildSvg(k);
          if (svg) { kachel.querySelector('.vf-gk-bild').innerHTML = svg; kachel.classList.remove('laedt'); }
        }).catch(() => { kachel.classList.remove('laedt'); });
      }
    });
    if (typeof i18nApply === 'function') i18nApply(f);
    f.hidden = false;
    vfWahlFokus(Math.max(0, vfStreckePopupListe().indexOf(jetzt)));
    return true;
  }
  function vfGarageNeu() {
    if (vfOptionenSeiteOffen('opt-virtuell')) vfOptionenSeite('opt-virtuell');
    else if (vfOptionenSeiteOffen('opt-vdarstellung')) vfOptionenSeite('opt-vdarstellung');
    else if (vfOptionenSeiteOffen('opt-vstrecke')) vfOptionenSeite('opt-vstrecke');
    else if (vfOptionenSeiteOffen('opt-heli')) vfOptionenSeite('opt-heli');
    else if (vfOptionenSeiteOffen('opt-vnpc')) vfOptionenSeite('opt-vnpc');
    else if (vfGarageSeiteOffen()) vfGarageSeite();
    else renderGarage();
  }
  // v1.6.56 BESTELLT: "In der Vorschau in der Garage bei virtuell fehlt das Helikopter Modell": eigenes Bild
  // (tools/heli_vorschau.py), die Autos wie bisher aus tools/vorschau_bilder.py.
  // v1.8.78 (BESTELLT: "the new app is over 100mb big ... Should be less than 50 mb ideally"): die Autos als WebP
  // (tools/bilder_klein.py, tools/vorschau_bilder.py), ein Zehntel der PNG-Groesse; der Hubschrauber bleibt PNG.
  function vfVorschauUrl(id) { return id === VF_HELIKOPTER ? 'img/vf/vorschau.png' : vfLivreeVorschauUrl(id, vfLivree(id)); }
  // v1.8.95: das Vorschaubild eines Autos in einer Lackierung ('' = Grundlackierung). Nur Autos mit Vorgabe-Lackierung
  // haben Bilder je Lackierung; sonst immer vorschau.webp.
  function vfLivreeVorschauUrl(id, livree) {
    const p = vfModellPfad(id), vg = VF_LIVREE_VORGABE[id];
    if (!vg || livree === vg) return p + 'vorschau.webp';
    return p + 'vorschau_' + (livree || 'original') + '.webp';
  }
  function vfGarageSeite() {
    const host = $('vg-optionen'), vor = $('vg-vorschau');
    if (!host || !vor) return;
    const y = host.scrollTop;
    host.innerHTML = '';
    vfGarageOptionen(host);
    // v1.6.41: Einstellungen der Fahrt und des Hubschraubers stehen in den Optionen (Kacheln Virtuell und RC Heli).
    // v1.7.78 BESTELLT: "Bestzeiten aus der virtuellen Garage rausnehmen, dafuer NPC-Zahl und Tageszeit und Wetter einfuegen" -
    // Tageszeit und Himmel stehen jetzt auch in der Garage (zusaetzlich zu Optionen > Darstellung).
    // v1.7.115: NPC-Staerke, Drivatare und NPC-Boxenstopps stehen unter Optionen > Virtuelle NPCs, die Anzahl bleibt hier,
    // darunter ein Knopf zur NPC-Seite.
    const auchGarage = ['Tageszeit', 'Himmel', 'NPCs'];
    vfZeilenWahl(host, VF_OPT_FAHRT.concat(VF_OPT_DARSTELLUNG, VF_OPT_STRECKE, VF_OPT_HELI, VF_OPT_NPC).filter((x) => auchGarage.indexOf(x) < 0)).forEach((z) => z.remove());
    {
      const npcZ = vfZeilenWahl(host, ['NPCs'])[0];
      if (npcZ) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'vf-opt-weiter';
        b.dataset.ziel = 'opt-vnpc';
        b.textContent = t('Virtuelle NPCs') + ' ▸';
        b.addEventListener('click', () => { if (typeof konsoleZeige === 'function') konsoleZeige('options', 'opt-vnpc'); else if (typeof showSubpage === 'function') showSubpage('opt-vnpc'); });
        npcZ.after(b);
      }
    }
    vor.innerHTML = '';
    // v1.6.56 BESTELLT: "Mach einfach den ganzen Hintergrund durchsichtig und die Menue-Hintergrundfarbe ist dann da" -
    // kein Boden mehr hinter dem Bild, nur das transparente Auto bzw. der Hubschrauber.
    const bild = host.querySelector('.vf-vorschau');
    if (bild) vor.appendChild(bild);
    const name = document.createElement('div');
    name.className = 'vg-name';
    name.setAttribute('data-i18n-skip', '');
    name.textContent = vfAutoName(vfAutoWahl()) + ' · ' + vfStreckeName();
    vor.appendChild(name);
    vfSteckbriefZeigen(vor, vfAutoWahl());
    const los = host.querySelector('.vf-los-zeile');
    if (los) vor.appendChild(los);
    host.scrollTop = y;
    if (host.querySelector('.opt-label small:not(.opt-info-versteckt)') && typeof optInfoEinrichten === 'function') optInfoEinrichten();
  }
  // STECKBRIEF (WIP, BESTELLT Gnen54 06.12.2026: "Steckbrief der Fahrzeuge, damit der Fahrer weiss, mit welchem
  // Fahrverhalten er zu rechnen hat"). Unter dem Vorschaubild der Garage: Lenkung, Gewicht und Kurvenlage als
  // Fuenferskala, gerechnet aus den Fahrdaten des Autos (physik.lenkGrad, masse, schwerpunktHoehe), dazu Charakter und
  // Motor aus auto.json "steckbrief" ({de, en, es}), wenn das Auto einen hat. Die Spannen decken die Autos der App ab.
  const VF_STECKBRIEF_SKALEN = [
    { k: 'lenkGrad', name: 'Lenkung', lo: 20, hi: 45, links: 'träge', rechts: 'direkt' },
    { k: 'masse', name: 'Gewicht', lo: 900, hi: 1750, links: 'leicht', rechts: 'schwer' },
    { k: 'schwerpunktHoehe', name: 'Kurvenlage', lo: 0.2, hi: 0.6, links: 'satt', rechts: 'wankend' },
  ];
  const vfSteckbriefDaten = {};
  function vfSteckbriefStufe(wert, lo, hi) {
    const f = Math.max(0, Math.min(1, (wert - lo) / (hi - lo)));
    return 1 + Math.round(f * 4);   // 1..5
  }
  function vfSteckbriefText(x) {
    if (!x) return '';
    if (typeof x === 'string') return x;
    const sp = typeof lang !== 'undefined' ? lang : 'de';
    return x[sp] || x.en || x.de || '';
  }
  function vfSteckbriefZeigen(vor, auto) {
    if (!vor || !auto || auto === VF_HELIKOPTER) return;
    const kasten = document.createElement('div');
    kasten.className = 'vg-steckbrief';
    kasten.setAttribute('data-i18n-skip', '');
    vor.appendChild(kasten);
    const fuellen = (meta) => {
      const ph = (meta && meta.physik) || {};
      const sb = (meta && meta.steckbrief) || {};
      let html = '<div class="vg-sb-kopf">' + t('Steckbrief') + ' <span class="wip-tag">WIP</span></div>';
      for (const sk of VF_STECKBRIEF_SKALEN) {
        if (typeof ph[sk.k] !== 'number') continue;
        const st = vfSteckbriefStufe(ph[sk.k], sk.lo, sk.hi);
        let punkte = '';
        for (let i = 1; i <= 5; i++) punkte += '<i class="' + (i <= st ? 'an' : '') + '"></i>';
        html += '<div class="vg-sb-zeile"><span class="vg-sb-name">' + t(sk.name) + '</span><span class="vg-sb-l">'
          + t(sk.links) + '</span><span class="vg-sb-punkte">' + punkte + '</span><span class="vg-sb-r">' + t(sk.rechts) + '</span></div>';
      }
      const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const ch = vfSteckbriefText(sb.charakter), mo = vfSteckbriefText(sb.motor);
      if (ch) html += '<div class="vg-sb-text"><b>' + t('Charakter') + ':</b> ' + esc(ch) + '</div>';
      if (mo) html += '<div class="vg-sb-text"><b>' + t('Motor') + ':</b> ' + esc(mo) + '</div>';
      kasten.innerHTML = html;
    };
    if (vfSteckbriefDaten[auto]) { fuellen(vfSteckbriefDaten[auto]); return; }
    fetch(vfModellPfad(auto) + 'auto.json').then((r) => (r.ok ? r.json() : null)).then((meta) => {
      if (!meta) { kasten.remove(); return; }
      vfSteckbriefDaten[auto] = { physik: meta.physik, steckbrief: meta.steckbrief };
      fuellen(vfSteckbriefDaten[auto]);
    }).catch(() => kasten.remove());
  }
  function vfGarageZeigen() {
    if (typeof fahrModusSetzen === 'function' && !fahrModusVirtuell()) fahrModusSetzen('virtuell');
    if (typeof showTab === 'function') showTab('vgarage');
    vfGarageSeite();
  }
  function vfGarageOptionen(rechts, opts) {
    vfTonVorbereiten();
    vfTexturenVorbereiten();   // v1.3.39: Bahn- und Bodentexturen im Leerlauf rechnen
    const kopf = document.createElement('h3');
    kopf.className = 'gar-a-titel';
    kopf.textContent = t('Virtuelles Auto');
    rechts.appendChild(kopf);
    // v1.6.56 BESTELLT: "Engine Sound Option entfernen fuer virtuelle Garage" - jedes Auto hat seinen festen Motorklang
    // (VF_MOTOR_FEST), die Zeile zeigte nur noch den gesperrten Wert.
    // v1.1.9: welches Auto, und wie deutlich die Federung sichtbar neigt.
    const autos = vfAutoListe();
    const ja = Math.max(0, autos.findIndex((a) => a.v === vfAutoWahl()));
    // v1.8.70 BESTELLT: "in virtueller garage so ein popup fuer die fahrzeugwahl machen statt pfeile links/rechts. also, ich druecke
    // auf das fahrzeug thumbnail, dann waehle ich aus allen bildern der autos aus (hoch und runterscrollen) und dann waehle ich
    // die farbe aus aus einem weiteren grid." Keine Pfeile mehr: die Zeile (Tipp oder Bestaetigen) und das Vorschaubild
    // oeffnen das Fahrzeugpopup (src/60d2-wahl-popup.js).
    {
      const z = garWertZeile(t('Auto'), autos[ja].name, () => {}, () => {});
      z.querySelectorAll('[data-d], .gk-pad').forEach((x) => x.remove());
      z.dataset.vfAuto = '1';
      z.classList.add('vf-wahl-zeile');
      z.onclick = () => vfAutoPopupOeffnen();
      z._bestaetigen = () => vfAutoPopupOeffnen();
      rechts.appendChild(z);
    }
    // v1.6.32: die Steuer-Optionen des RC Stunt Copters stehen in der virtuellen Garage (vorher Optionen > Virtuell).
    if (vfHubschrauber() || (opts && opts.heliImmer)) {
      const umsch = (lbl, an, key, info) => {
        const w = () => { vfHubSetzen(key, !an); vfGarageNeu(); };
        const z = garWertZeile(t(lbl), an ? t('An') : t('Aus'), w, w);
        const l = z.querySelector('.gk-l');
        l.classList.add('opt-label');
        l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t(info) + '</small>');
        z.dataset.vfHub = key;
        rechts.appendChild(z);
      };
      umsch('Gyro-Stabilisierung', vfHubGyro(), VF_HUB_GYRO_STORE, 'An (Vorgabe): ohne Eingang richtet sich der Hubschrauber von selbst wieder auf. Aus: die Schräglage bleibt stehen.');
      umsch('Rollen umkehren', vfHubInvertRoll(), VF_HUB_INVERT_ROLL_STORE, 'Rechter Stick nach links kippt den Hubschrauber nach rechts statt nach links.');
      umsch('Nicken umkehren', vfHubInvertPitch(), VF_HUB_INVERT_PITCH_STORE, 'Rechter Stick nach vorn kippt die Nase nach hinten statt nach vorn.');
    }
    // v1.5.10 (WIP): Vorschau des gewaehlten Autos (Seitenansicht in der Originalfarbe) und die Lackfarbe.
    // Die Vorschau ist ein Bild je Auto (img/autos/<modell>/vorschau.jpg, tools/vorschau_bilder.py);
    // fehlt ein Bild, verschwindet die Zeile still.
    // v1.6.85 (Issue #17): Lackfarbe und die alternativen Lackierungen der Speed-Dreams-Autos sind eine
    // gemeinsame Auswahl in der Zeile "Lackfarbe": mit den Pfeilen blättert man durch Original, die
    // Lackfarben und (wenn das Auto welche hat) die Lackierungen. Farbe und Lackierung schließen sich
    // gegenseitig aus (die eine Auswahl löscht die andere). Die Palette zeigt nur die Lackfarben als
    // Punkte (schnelle Wahl); die Lackierungen sind eigene Texturen und nur über die Pfeile zu erreichen.
    {
      const optListe = vfLackOptionen(autos[ja].v);
      const ji = vfLackIndex(autos[ja].v);
      const lackWahl = (dd) => {
        const o = optListe[(ji + dd + optListe.length) % optListe.length];
        vfLackSetzen(o.v); vfLivreeSetzen(o.livree); vfGarageNeu();
      };
      const zeile = garWertZeile(t('Lackfarbe'), t(optListe[ji].n), () => lackWahl(-1), () => lackWahl(1));
      zeile.querySelector('.gk-l').insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span>');
      // Palette: nur die Lackfarben; ist eine Lackierung gewaehlt, ist kein Punkt aktiv.
      // v1.8.95: ohne die Farben, die bei diesem Auto eine Lackierung ersetzt (vfLackFarbenFuer).
      const paletteFarben = [VF_LACK_FARBEN[0]].concat(vfLackFarbenFuer(autos[ja].v));
      const jl = vfLivree() ? -1 : Math.max(0, paletteFarben.findIndex((f) => f.v === vfLack()));
      const palette = document.createElement('span');
      palette.className = 'vf-lack-palette';
      paletteFarben.forEach((f, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'vf-lack' + (i === jl ? ' aktiv' : '');
        b.style.background = f.v || 'linear-gradient(135deg,#c8102e 0%,#0057b8 50%,#e8e8e8 100%)';
        b.title = t(f.n); b.setAttribute('aria-label', t(f.n));
        b.onclick = (e) => { e.stopPropagation(); vfLackSetzen(f.v); vfLivreeSetzen(''); vfGarageNeu(); };
        palette.appendChild(b);
      });
      if (!vfNurLivrees(autos[ja].v)) zeile.querySelector('.gk-w').appendChild(palette);   // v1.8.105: nur Lackierungen - keine Farbpunkte
      const vor = document.createElement('div');
      vor.className = 'opt-row opt-breit vf-vorschau';
      const img = document.createElement('img');
      img.className = 'vf-vorschau-bild';
      img.alt = autos[ja].name;
      img.src = vfVorschauUrl(autos[ja].v);   // grauer Verlauf seit v1.6.81 (alles: python tools/vorschau_bilder.py)
      img.onerror = () => { vor.remove(); };
      vor.appendChild(img);
      // v1.8.70: Tipp auf das Vorschaubild (oder Bestaetigen per Gamepad) oeffnet die Fahrzeugwahl.
      const hint = document.createElement('span');
      hint.className = 'vf-vorschau-hinweis';
      hint.textContent = t('Fahrzeug wählen') + ' ▾';
      vor.appendChild(hint);
      vor.dataset.vfAutoWahl = '1';
      vor.setAttribute('role', 'button'); vor.tabIndex = 0;
      vor.setAttribute('aria-label', t('Fahrzeug wählen'));
      vor.onclick = () => vfAutoPopupOeffnen();
      vor.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); vfAutoPopupOeffnen(); } };
      rechts.appendChild(vor);
      rechts.appendChild(zeile);
    }
    // v1.3.39 (WIP): der Fussboden unter der Bahn, Dielen in echten Massen (siehe VF_BOEDEN).
    const jb = Math.max(0, VF_BOEDEN.findIndex((b) => b.id === vfBodenWahl()));
    const bodenWahl = (dd) => { vfBodenSetzen(VF_BOEDEN[(jb + dd + VF_BOEDEN.length) % VF_BOEDEN.length].id); vfGarageNeu(); };
    const bodenZeile = garWertZeile(t('Boden'), t(VF_BOEDEN[jb].name), () => bodenWahl(-1), () => bodenWahl(1));
    bodenZeile.dataset.vfBoden = '1';
    rechts.appendChild(bodenZeile);
    // v1.7.84: Baeume (nur Rasen) ein/aus.
    {
      // v1.7.88: Modellbaeume, Low-Poly (00amza, CC BY 4.0) oder aus. v1.7.90: Laubbaeume (RandyGF, CC BY 4.0).
      const ST = [{ id: 'an', name: 'Modellbäume' }, { id: 'lowpoly', name: 'Low-Poly' }, { id: 'laub', name: 'Laubbäume' }, { id: 'aus', name: 'Aus' }];
      const st = vfBaumStil(), j = Math.max(0, ST.findIndex((x) => x.id === (st === 'modell' ? 'an' : st)));
      const wahl = (d) => { try { localStorage.setItem(VF_BAEUME_STORE, ST[(j + d + ST.length) % ST.length].id); } catch (e) { /* egal */ } vfBaeumeUmschalten(); vfGarageNeu(); };
      const z = garWertZeile(t('Bäume'), t(ST[j].name), () => wahl(-1), () => wahl(1));
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Nur auf Rasen (Modellanlage). Modellbäume: Schaumstoff-Bäume in Gruppen neben der Strecke. Low-Poly: Modell „Tree low poly lowpoly“ von 00amza (Sketchfab), CC BY 4.0. Laubbäume: Modell „Tree Animate“ von RandyGF (Sketchfab), CC BY 4.0, drei Bäume, die Kronen wiegen im Wind; kostet am meisten Bildrate. Beide für OmegaSim umgewandelt. Aus: freie Sicht und mehr Bildrate auf dem Handy. Gilt sofort, auch während der Fahrt.') + '</small>');
      z.dataset.vfBaeume = '1';
      rechts.appendChild(z);
    }
    // v1.7.86: Waldposter (gemalt oder Foto), steht unter Optionen > Darstellung, nicht in der Garage.
    {
      const A = VF_POSTER_ARTEN, j = Math.max(0, A.indexOf(vfPosterWahl()));
      const wahl = (d) => { try { localStorage.setItem(VF_POSTER_STORE, A[(j + d + A.length) % A.length].id); } catch (e) { /* egal */ } vfPosterNeu(); vfGarageNeu(); };
      const z = garWertZeile(t('Waldposter'), t(A[j].name), () => wahl(-1), () => wahl(1));
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Nur auf Rasen: was die Poster an den Wänden zeigen. Gemalt: im Spiel erzeugte Waldbilder. Foto: echtes Waldfoto (Wikimedia Commons, CC0). Gilt sofort, auch während der Fahrt.') + '</small>');
      z.dataset.vfPoster = '1';
      rechts.appendChild(z);
    }
    // v1.8.95 BESTELLT: "Entferne die Wände des Raumes und nimm stattdessen nur die prozedural generierte Skybox (im gemalten Stil)."
    // Das alte Zimmer (Waende, Fenster, Poster, Decke in Ultra) bleibt als Schalter, ab Werk aus.
    {
      const an = vfZimmerAn();
      const w = () => { try { localStorage.setItem(VF_ZIMMER_STORE, an ? 'aus' : 'an'); } catch (e) { /* egal */ } vfGarageNeu(); };
      const z = garWertZeile(t('Zimmerwände'), an ? t('An') : t('Aus'), w, w);
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Aus (Vorgabe): keine Wände, Fenster und Waldposter, die Bahn steht unter dem gemalten Himmel mit Baumring am Horizont, der Boden verläuft im Dunst. An: das alte Zimmer mit Wänden, Fenstern, Postern und Fensterlicht. Gilt ab der nächsten Fahrt. Echte Strecken (Hockenheim, Zolder) haben immer den Himmel.') + '</small>');
      z.dataset.vfZimmer = '1';
      rechts.appendChild(z);
    }
    // v1.7.93 BESTELLT: "Include an option where walls are automatically placed close to the track".
    // v1.7.95: Aus, Betonmauer mit Fangzaun oder Leitplanke mit Fangzaun (wie an der Nordschleife).
    {
      const A = VF_MAUERN_ARTEN, j = Math.max(0, A.findIndex((x) => x.id === vfMauernArt()));
      const wahl = (d) => { try { localStorage.setItem(VF_MAUERN_STORE, A[(j + d + A.length) % A.length].id); } catch (e) { /* egal */ } vfAutoMauernUmschalten(); vfGarageNeu(); };
      const z = garWertZeile(t('Mauern an der Strecke'), t(A[j].name), () => wahl(-1), () => wahl(1));
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Begrenzung gut 1,6 m hinter dem Randstein auf beiden Seiten der gebauten Bahn, mit Anstoßen: Betonmauer mit Fangzaun oder doppelte Leitplanke mit Fangzaun dahinter (wie an der Nordschleife). Wo sie auf die Bahn käme (enge Kurven, nahe Abschnitte) oder Deko steht, bleibt eine Lücke; Bäume rücken dahinter. Gilt sofort, auch während der Fahrt.') + '</small>');
      z.dataset.vfMauern = '1';
      rechts.appendChild(z);
    }
    {
      const an = vfRandFlach();
      const w = () => { try { localStorage.setItem(VF_RANDFLACH_STORE, an ? 'aus' : 'an'); } catch (e) { /* egal */ } vfGarageNeu(); };
      const z = garWertZeile(t('Randstreifen eben'), an ? t('An') : t('Aus'), w, w);
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Die Randstreifen (links blau/weiß, rechts rot/weiß) liegen bündig in der Fahrbahn wie auf der echten Carrera-Bahn: aufgedruckt, ohne Höhenstufe und ohne Rattern beim Überfahren. Aus: erhabener Randstein wie bisher. Gilt ab der nächsten Fahrt.') + '</small>');
      z.dataset.vfRandflach = '1';
      rechts.appendChild(z);
    }
    // v1.7.32: Fahrbahn (Kunststoff, Carrera-Matte, Asphalt). v1.7.38: je Streckenart eine Zeile (gebaute Bahn: Vorgabe
    // Kunststoff, Toernerringe: Vorgabe Asphalt); beide stehen in Optionen > Darstellung.
    for (const frei of [false, true]) {
      const art = vfBahnArt(frei), jj = Math.max(0, VF_BAHNEN.findIndex((b) => b.id === art));
      const wahl = (dd) => { vfBahnSetzen(VF_BAHNEN[(jj + dd + VF_BAHNEN.length) % VF_BAHNEN.length].id, frei); vfGarageNeu(); };
      const z = garWertZeile(t(frei ? 'Fahrbahn (Törnerringe)' : 'Fahrbahn (gebaute Bahn)'), t(VF_BAHNEN[jj].name), () => wahl(-1), () => wahl(1));
      z.querySelector('.gk-l').insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span>');
      z.dataset.vfBahn = frei ? 'frei' : 'bahn';
      rechts.appendChild(z);
    }
    // v1.5.150: freie Strecke (Törnerschleife, nur virtuell) oder die gebaute Bahn des Editors.
    const freiListe = vfStreckenListe();
    const jf = Math.max(0, freiListe.indexOf(vfFreiWahl()));
    const freiWahl = (dd) => {
      const ni = (jf + dd + freiListe.length) % freiListe.length;
      try { localStorage.setItem(VF_STRECKE_STORE, freiListe[ni]); } catch (e) { /* egal */ }
      if (freiListe[ni]) vfFreiLaden(freiListe[ni]).catch(() => {});   // schon vorladen (aus PR 4 von gnen54)
      vfGarageNeu();
    };
    // Aus PR 4 von gnen54: beide Toernerschleifen (mit und ohne Bruecke) sind waehlbar.
    const freiZeile = garWertZeile(t('Strecke'), freiListe[jf] ? t(VF_FREIE[freiListe[jf]].name) + ' (' + t('nur virtuell') + ')' : t('Gebaute Bahn'), () => freiWahl(-1), () => freiWahl(1));
    freiZeile.dataset.vfStrecke = '1';
    // v1.8.63 BESTELLT: Tipp auf den Wert oder Bestaetigen (Steuerkreuz) oeffnet das Streckenmenue statt zu blaettern.
    freiZeile.querySelector('b').onclick = (e) => { e.stopPropagation(); vfStreckePopupOeffnen(); };
    freiZeile.querySelector('b').style.cursor = 'pointer';
    freiZeile.querySelector('b').style.minWidth = '44px';
    freiZeile._bestaetigen = () => vfStreckePopupOeffnen();
    rechts.appendChild(freiZeile);
    // v1.6.56 BESTELLT: "Direction entfernen aus virtual garage, das ist ja in der Streckenkachel schon" (Knopf fa-richtung).
    // Schaltung: Automatik oder Manuell (schalten dann mit I/K).
    const autoSch = vfSchaltungAuto();
    const schaltWahl = () => {
      try { localStorage.setItem(VF_SCHALTUNG_STORE, autoSch ? 'manuell' : 'auto'); } catch (e) { /* egal */ }
      vfGarageNeu();
    };
    rechts.appendChild(garWertZeile(t('Schaltung'), autoSch ? t('Automatik') : t('Manuell'), schaltWahl, schaltWahl));
    // Handling: GT3 (praezise wie in ACC) oder Schnell (mehr Grip, mehr Einschlag, hoeheres Tempo).
    const hId = vfHandling();
    const hWahl = (dd) => {
      const i = Math.max(0, VF_HANDLING_MODI.findIndex((m) => m.id === hId));
      vfHandlingSetzen(VF_HANDLING_MODI[(i + dd + VF_HANDLING_MODI.length) % VF_HANDLING_MODI.length].id);
      vfGarageNeu();
    };
    rechts.appendChild(garWertZeile(t('Handling'), vfHandlingName(hId), () => hWahl(-1), () => hWahl(1)));
    // Grafik: Performance (wie bisher, fuer schwache Handys) oder Quality (Schatten, Tonemapping,
    // besseres Licht, Vignette).
    const gId = vfGrafik();
    // v1.7.17: drei Stufen, Performance - Quality - Ultra.
    const gI = Math.max(0, VF_GRAFIK_MODI.findIndex((m) => m.id === gId));
    const gWahl = (dd) => { vfGrafikSetzen(VF_GRAFIK_MODI[(gI + dd + VF_GRAFIK_MODI.length) % VF_GRAFIK_MODI.length].id); vfGarageNeu(); };
    const grafikZeile = garWertZeile(t('Grafik'), t(VF_GRAFIK_MODI[gI].name), () => gWahl(-1), () => gWahl(1));
    grafikZeile.querySelector('.gk-l').insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span>');
    rechts.appendChild(grafikZeile);
    // v1.6.52 BESTELLT: "Reifenwahl einbauen, damit ich bei Regen fahren kann". Dieselbe Mischung wie beim echten Fahren (tyres,
    // TYRE_MIX in 70-race.js): applySurface() rechnet daraus mit dem Wetter den Griff (gripScale), den die virtuelle Fahrt nutzt -
    // Slicks im Nassen langsam und rutschig, Regenreifen im Trockenen etwas langsamer.
    if (typeof tyres !== 'undefined' && typeof TYRE_MIX !== 'undefined') {
      const mixe = Object.keys(TYRE_MIX), jm = Math.max(0, mixe.indexOf(tyres));
      const mw = (dd) => { tyres = mixe[(jm + dd + mixe.length) % mixe.length]; try { applySurface(); } catch (e) { /* egal */ } vfGarageNeu(); };
      const z = garWertZeile(t('Reifen'), mischungName(mixe[jm]), () => mw(-1), () => mw(1));
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Mischung wie beim echten Fahren: Slicks (weich, mittel, hart) greifen im Trockenen, im Regen rutschen sie; Regenreifen greifen im Nassen und sind im Trockenen etwas langsamer. Regen schaltest du mit dem Wetter-Knopf in der Fahrt.') + '</small>');
      z.dataset.vfReifen = '1';
      rechts.appendChild(z);
    }
    // v1.6.52 BESTELLT: "Slider fuer die Rauch-Aufloesung (Performance: so wie jetzt, Quality: etwas hoeher; noch viel hoeher moeglich)".
    {
      const ws = VF_RAUCH_STUFEN, js = Math.max(0, ws.indexOf(vfRauchStufeWahl()));
      const rw = (dd) => { try { localStorage.setItem(VF_RAUCH_STORE, String(ws[(js + dd + ws.length) % ws.length])); } catch (e) { /* egal */ } VF.rauchPuffer = null; vfGarageNeu(); };
      const v = ws[js];
      const z = garWertZeile(t('Rauch-Auflösung'), v === 'auto' ? t('Automatisch') + ' (' + vfRauchStufe() + '×)' : v + '×', () => rw(-1), () => rw(1));
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Drift-Rauch: Automatisch = 1× in Performance, 1,5× in Quality. Höher: mehr, feinere und rundere Wolken, kostet Bildrate.') + '</small>');
      rechts.appendChild(z);
    }
    // v1.6.46: Gyro-Staerke des Drift-Fahrgefuehls und die Strecken-Ambience der virtuellen Fahrt (stehen unter Optionen > Virtuell).
    {
      const jg = Math.max(0, VF_DRIFT_GYRO_WERTE.indexOf(vfDriftGyro()));
      const gw = (dd) => { try { localStorage.setItem(VF_DRIFT_GYRO_STORE, String(VF_DRIFT_GYRO_WERTE[(jg + dd + VF_DRIFT_GYRO_WERTE.length) % VF_DRIFT_GYRO_WERTE.length])); } catch (e) { /* egal */ } vfGarageNeu(); };
      const v = VF_DRIFT_GYRO_WERTE[jg];
      const z = garWertZeile(t('Drift-Gyro'), v === 0 ? t('Aus') : Math.round(v * 100) + ' %' + (v === 1 ? ' (' + t('Vorgabe') + ')' : ''), () => gw(-1), () => gw(1));
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Nur im Fahrgefühl Drift: Gegenlenk-Hilfe wie der Gyro eines RC-Driftautos. Mit Hilfe lenkt der Stick relativ zur Fahrtrichtung (Mitte = Räder in Fahrtrichtung) und der Gyro fängt das Eindrehen ab. Aus = reine Physik, für Lenkräder. X ist im Drift die Handbremse.') + '</small>');
      rechts.appendChild(z);
      // v1.8.13 BESTELLT (ACC-Gefuehl): ABS- und TC-Stufe des LibreCorsa-Zweispurmodells (0 = aus, 10 = maximal, Vorgabe 4).
      // v1.8.45 BESTELLT: "Only show the traction and abs settings for librecorsa handling" (die Zeilen entstehen nur dort;
      // Handling-Wechsel baut die Seite neu, versteckte Zeilen gibt es nicht und sind darum auch per Pad nicht erreichbar).
      for (const art of (vfHandling() === 'librecorsa' ? ['tc', 'abs'] : [])) {
        const n = vfLcStufen()[art];
        const zl = garWertZeile(art === 'tc' ? t('Traktionskontrolle (LibreCorsa)') : t('ABS (LibreCorsa)'), n === 0 ? t('Aus') : String(n) + (n === VF_LC_STUFE_VORGABE ? ' (' + t('Vorgabe') + ')' : ''),
          () => { vfLcStufeSetzen(art, n - 1 < 0 ? 10 : n - 1); vfGarageNeu(); }, () => { vfLcStufeSetzen(art, n + 1 > 10 ? 0 : n + 1); vfGarageNeu(); });
        const ll = zl.querySelector('.gk-l'); ll.classList.add('opt-label');
        ll.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + (art === 'tc'
          ? t('Nur im Fahrgefühl LibreCorsa (Vierrad-Modell): Stufe 0 = aus, das Heck kommt unter Gas am Kurvenausgang (Leistungsübersteuern); höhere Stufen nehmen Antriebskraft weg. Wie die TC-Stufen im Assetto Corsa Competizione. Vorgabe 5.')
          : t('Nur im Fahrgefühl LibreCorsa (Vierrad-Modell): Stufe 0 = aus, die Räder können beim Bremsen blockieren; höhere Stufen regeln früher. Wie die ABS-Stufen im Assetto Corsa Competizione. Vorgabe 5.')) + '</small>');
        rechts.appendChild(zl);
      }
      const amb = vfAmbienceAn();
      const aw = () => { try { localStorage.setItem(VF_AMBIENCE_STORE, amb ? 'aus' : 'an'); } catch (e) { /* egal */ } if (VF.aktiv) vfAmbienceAnwenden(); vfGarageNeu(); };
      const za = garWertZeile(t('Strecken-Ambience'), amb ? t('An') : t('Aus'), aw, aw);
      const la = za.querySelector('.gk-l'); la.classList.add('opt-label');
      la.insertAdjacentHTML('beforeend', '<small>' + t('Teppich und Vorbeifahrten der Strecke während der virtuellen Fahrt (ab Werk aus). Beim echten Fahren gilt der Schalter unter Optionen > Ton.') + '</small>');
      rechts.appendChild(za);
    }
    // v1.5 (WIP): Tageszeit (Farbstimmung), in Performance und Quality.
    const tzA = VF_TAGESZEITEN.indexOf(vfTageszeit());
    const tzWahl = (d) => { vfTageszeitSetzen(VF_TAGESZEITEN[(tzA + d + VF_TAGESZEITEN.length) % VF_TAGESZEITEN.length].id); vfGarageNeu(); };
    const tzZeile = garWertZeile(t('Tageszeit'), t(VF_TAGESZEITEN[tzA].name), () => tzWahl(-1), () => tzWahl(1));
    tzZeile.querySelector('.gk-l').insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span>');
    tzZeile.dataset.feld = 'tageszeit';
    rechts.appendChild(tzZeile);
    {
      const hA = VF_HIMMEL.findIndex((x) => x.id === vfHimmelArt());
      const hWahl = () => { vfHimmelSetzen(VF_HIMMEL[(hA + 1) % VF_HIMMEL.length].id); vfGarageNeu(); };
      const hz = garWertZeile(t('Himmel'), t(VF_HIMMEL[hA].name), hWahl, hWahl);
      hz.querySelector('.gk-l').insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span>');
      hz.dataset.feld = 'himmel';
      rechts.appendChild(hz);
    }
    // v1.5.94 (G7) BESTELLT: abschaltbar. Erklaerung im (i).
    const sichtAn = vfSichtTempoAn();
    const sichtWahl = () => { try { localStorage.setItem(VF_SICHT_STORE, sichtAn ? 'aus' : 'an'); } catch (e) { /* egal */ } vfGarageNeu(); };
    const sichtZeile = garWertZeile(t('Sichtfeld mit Tempo'), sichtAn ? t('An') : t('Aus'), sichtWahl, sichtWahl);
    const sichtL = sichtZeile.querySelector('.gk-l');
    sichtL.classList.add('opt-label');
    sichtL.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Das Sichtfeld wird mit dem Tempo weiter, auf Randsteinen wackelt das Bild leicht (Verfolger- und Motorhaubenkamera).') + '</small>');
    sichtZeile.dataset.feld = 'sicht-tempo';
    rechts.appendChild(sichtZeile);   // das (i) richtet renderGarage ein, sobald die Zeile im Dokument steht
    // Geist: eine Kopie faehrt nach der ersten Runde die aufgezeichnete Linie ab (Standard an).
    const geistAn = vfGeistAn();
    const geistWahl = () => {
      try { localStorage.setItem(VF_GEIST_STORE, geistAn ? 'aus' : 'an'); } catch (e) { /* egal */ }
      vfGarageNeu();
    };
    rechts.appendChild(garWertZeile(t('Geist folgt meiner Linie'), geistAn ? t('An') : t('Aus'), geistWahl, geistWahl));
    // Rueckspiegel in der Motorhauben-Kamera (aus PR 4 von gnen54, Standard aus).
    {
      const stufen = ['aus', 'an', 'aussen'], namen = { aus: t('Aus'), an: t('Innenspiegel'), aussen: t('Außenspiegel') };
      const jetzt = ({ innen: 'an', aussen: 'aussen' })[vfSpiegelArt()] || 'aus';
      const spWahl = (r) => () => { try { localStorage.setItem(VF_SPIEGEL_STORE, stufen[(stufen.indexOf(jetzt) + r + 3) % 3]); } catch (e) { /* egal */ } vfGarageNeu(); };
      const spZeile = garWertZeile(t('Rückspiegel (Motorhaube)'), namen[jetzt], spWahl(-1), spWahl(1));
      const spL = spZeile.querySelector('.gk-l');
      spL.classList.add('opt-label');
      spL.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('In der Kamera Motorhaube: Innenspiegel als schmaler Streifen ganz oben am Bildrand (beim offenen Spider zwei kleine Außenspiegel) oder zwei runde Außenspiegel links und rechts am Bildrand. Kostet etwas Bildrate.') + '</small>');
      spZeile.dataset.feld = 'spiegel';
      rechts.appendChild(spZeile);
    }
    // Neben der Bahn: Vorgabe bremst der Teppich. Die Option schaltet den Tempoverlust ab, das Auto
    // faehrt daneben ungebremst weiter (Standard Aus = wie bisher).
    const abseitsBremse = vfAbseitsBremseAn();
    const abseitsWahl = () => {
      try { localStorage.setItem(VF_ABSEITS_BREMSE_STORE, abseitsBremse ? 'aus' : 'an'); } catch (e) { /* egal */ }
      vfGarageNeu();
    };
    const abseitsZeile = garWertZeile(t('Kein Tempoverlust neben der Bahn'), abseitsBremse ? t('Aus') : t('An'), abseitsWahl, abseitsWahl);
    abseitsZeile.querySelector('.gk-l').insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('An (Vorgabe): neben der Bahn bremst nichts das Auto, weder Rasen noch Kies. Aus: neben der Bahn verliert das Auto Tempo, Gas und Griff (auf den echten Strecken auch im Kiesbett). Gilt sofort.') + '</small>');
    rechts.appendChild(abseitsZeile);
    // v1.6.69: automatisches Zuruecksetzen neben der Bahn abschaltbar.
    {
      const an = vfZuruecksetzenAn();
      const w = () => { try { localStorage.setItem(VF_ZURUECK_STORE, an ? 'aus' : 'an'); } catch (e) { /* egal */ } vfGarageNeu(); };
      const z = garWertZeile(t('Zurücksetzen neben der Bahn'), an ? t('An') : t('Aus'), w, w);
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', '<small>' + t('An (Vorgabe): steht das Auto 2,5 s neben der Bahn, kommt es zurück auf die Strecke. Aus: du fährst neben der Bahn weiter, zurück nur mit dem Knopf „Zurücksetzen“.') + '</small>');
      z.dataset.vfZurueck = '1';
      rechts.appendChild(z);
    }
    // v1.7.6: Lenkkurve fuer Touch und Neigen, WIP.
    {
      const k = vfLenkkurve(), i = Math.max(0, VF_LENKKURVEN.indexOf(k));
      const w = (dd) => {
        const n = VF_LENKKURVEN[(i + dd + VF_LENKKURVEN.length) % VF_LENKKURVEN.length];
        try { localStorage.setItem(VF_LENKKURVE_STORE, n.id); } catch (e) { /* egal */ }
        vfGarageNeu();
      };
      const z = garWertZeile(t('Lenkkurve'), t(k.n), () => w(-1), () => w(1));
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Wie stark kleine Lenkbewegungen lenken, mit Gamepad, Tastatur, Touch und Neigen. In der Mitte tun ±2,5 Grad Radeinschlag nichts (Totzone). Sanft und Stark: am Anfang wenig, zum Rand hin mehr; voller Ausschlag bleibt voller Einschlag.') + '</small>');
      z.dataset.vfLenkkurve = '1';
      rechts.appendChild(z);
    }
    // v1.6.85: Totzone der Steuerung Neigen (Issue #11), WIP.
    {
      const tz = vfNeigenTot(), i = Math.max(0, VF_NEIGEN_TOT_WERTE.indexOf(tz));
      const w = (dd) => {
        const n = VF_NEIGEN_TOT_WERTE[(i + dd + VF_NEIGEN_TOT_WERTE.length) % VF_NEIGEN_TOT_WERTE.length];
        try { localStorage.setItem(VF_NEIGEN_TOT_STORE, String(n)); } catch (e) { /* egal */ }
        vfGarageNeu();
      };
      const fmt = (g) => String(g).replace('.', lang === 'en' ? '.' : ',') + '°';
      const z = garWertZeile(t('Totzone Neigen'), fmt(tz), () => w(-1), () => w(1));
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Steuerung „Neigen“: so viele Grad um die Mitte lenkt das Auto noch nicht. Größer = ruhiger geradeaus, kleiner = feiner. Voller Einschlag bleibt bei 35°.') + '</small>');
      z.dataset.vfNeigenTot = '1';
      rechts.appendChild(z);
    }
    // v1.8.13 BESTELLT (Luuke42/omegasim #22): Toenung der Scheiben (Vorgabe 86 %), WIP.
    {
      const tn = vfScheibenToenung(), i = Math.max(0, VF_SCHEIBE_WERTE.indexOf(tn));
      const w = (dd) => {
        const n = VF_SCHEIBE_WERTE[(i + dd + VF_SCHEIBE_WERTE.length) % VF_SCHEIBE_WERTE.length];
        try { localStorage.setItem(VF_SCHEIBE_STORE, String(n)); } catch (e) { /* egal */ }
        vfGarageNeu();
      };
      const z = garWertZeile(t('Scheibentönung'), Math.round(tn * 100) + ' %', () => w(-1), () => w(1));
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Wie dunkel die Scheiben der Autos von außen aussehen. 18 % ist hell und lässt dich die Fahrer und den Innenraum der Gegner sehen, 86 % ist das frühere, sehr dunkle Glas.') + '</small>');
      z.dataset.vfScheibe = '1';
      rechts.appendChild(z);
    }
    // NPCs: wie viele andere Autos mitfahren (0-3), zufaellige Skins aus den echten Modellen.
    const nNpc = vfNpcAnzahl();
    const npcWahl = (dd) => {
      try { localStorage.setItem(VF_NPC_STORE, String(Math.max(0, Math.min(3, nNpc + dd)))); } catch (e) { /* egal */ }
      vfGarageNeu();
    };
    rechts.appendChild(garWertZeile(t('NPCs'), nNpc === 0 ? t('Aus') : String(nNpc), () => npcWahl(-1), () => npcWahl(1)));
    {
      const sI = Math.max(0, VF_NPC_STUFEN.findIndex((x) => x.id === vfNpcStufe()));
      const w = (d) => { try { localStorage.setItem(VF_NPC_STUFE_STORE, VF_NPC_STUFEN[(sI + d + VF_NPC_STUFEN.length) % VF_NPC_STUFEN.length].id); } catch (e) { /* egal */ } vfGarageNeu(); };
      const z = garWertZeile(t('NPC-Stärke'), (lang !== 'de' && VF_NPC_STUFEN[sI][lang]) || VF_NPC_STUFEN[sI].name, () => w(-1), () => w(1));
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Leicht: wie bisher. Mittel: rund 12 % schneller. Dynamisch: passt sich dir an (Gummiband), liegst du weit vorn, holen sie auf, liegen sie vorn, werden sie langsamer.') + '</small>');
      z.dataset.feld = 'npc-stufe';
      rechts.appendChild(z);
    }
    // v1.7.86: Drivatare fuer die virtuellen NPCs (Namen der Personen, die mitfahren).
    {
      const an = vfDvAn();
      const L = an ? vfDvListe(currentTrackTiles, vfGegenAn(), vfFreiWahl() !== '').slice(0, nNpc) : [];
      const wert = !an ? t('Aus') : L.length ? t('An') + ': ' + L.map((x) => x.fahrer).join(', ') : t('An') + ' (' + t('keiner für diese Strecke') + ')';
      const w = () => { try { localStorage.setItem(VF_DV_STORE, an ? 'aus' : 'an'); } catch (e) { /* egal */ } vfGarageNeu(); };
      const z = garWertZeile(t('Drivatare'), wert, w, w);
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Die NPCs fahren im Rhythmus echter Personen: je NPC ein Drivatar dieser Strecke (schnellster zuerst), aus der schnellsten Runde mit den Zeiten je Bahnteil. Der NPC fährt auf jedem Teil so schnell, dass er dort die Zeit der Person erreicht, ab der ersten Runde, und misst nach. Ersetzt für diese NPCs die NPC-Stärke. Nur gebaute Strecken in normaler Richtung. Drivatare entstehen beim Hochladen von Zeiten (Optionen > Online).') + '</small>');
      z.dataset.feld = 'npc-drivatar';
      rechts.appendChild(z);
    }
    // v1.7.115: Boxenstopps der virtuellen NPCs (ab Werk an).
    {
      const an = vfNpcBoxAn();
      const w = () => { try { localStorage.setItem(VF_NPC_BOX_STORE, an ? 'aus' : 'an'); } catch (e) { /* egal */ } vfGarageNeu(); };
      const z = garWertZeile(t('NPC-Boxenstopps'), an ? t('An') : t('Aus'), w, w);
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Die NPCs verbrauchen Sprit und Reifen wie dein Auto und fahren an die Box, wenn der Tank nicht bis ins Ziel reicht oder die Reifen abgefahren sind (in der letzten Runde nicht mehr). Sie halten in der Boxenbucht, tanken und wechseln die Reifen etwa so schnell wie du und erfüllen auch die Pflicht-Boxendurchfahrt. Ist Spritverbrauch oder Reifenverschleiß aus, zählt das auch für sie.') + '</small>');
      z.dataset.feld = 'npc-box';
      rechts.appendChild(z);
    }
    // v1.8.78 BESTELLT: "in der virtuellen garage bitte tankverbrauch einstellen lassen, sonst hält er in zolder nichtmal eine runde".
    {
      // Die Stufe wird beim Tippen frisch gelesen (nicht beim Zeichnen), damit zwei schnelle Tipps nacheinander weiterschalten.
      const w = (d) => { const sI = Math.max(0, VF_SPRIT_STUFEN.findIndex((x) => x.id === vfSpritStufe().id)); try { localStorage.setItem(VF_SPRIT_STORE, VF_SPRIT_STUFEN[(sI + d + VF_SPRIT_STUFEN.length) % VF_SPRIT_STUFEN.length].id); } catch (e) { /* egal */ } vfGarageNeu(); };
      const z = garWertZeile(t('Tankverbrauch'), vfSpritStufe().f === 0 ? t('Aus') : vfSpritStufe().name, () => w(-1), () => w(1));
      const l = z.querySelector('.gk-l'); l.classList.add('opt-label');
      l.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Wie schnell der Tank in der virtuellen Fahrt leerläuft (Aus, 0,5x, 1x, 2x). Auf langen Strecken wie Zolder oder Hockenheim wird der Verbrauch automatisch an die Rundenlänge angepasst, so dass ein Tank bei 1x für mehrere Runden reicht. Gilt auch für die NPCs. Das echte Fahren bleibt unverändert.') + '</small>');
      z.dataset.feld = 'sprit';
      rechts.appendChild(z);
    }
    // v1.7.78: Wetter zum Start, dieselbe Auswahl wie in den Renneinstellungen (race-wx-start, gilt auch virtuell).
    {
      const sel = $('race-wx-start');
      if (sel && sel.options.length) {
        // v1.8.45 BESTELLT: "In the garage, why is there no snow under weather?" Schnee steht in der Wetter-Reihe hinter
        // Regen: Regen + Schnee-Merker (vfSchneeSetzen). Jede andere Wahl loescht den Merker (auch das change-Ereignis
        // von race-wx-start in 70-race.js), im echten Fahren gibt es keinen Schnee.
        const opts = [...sel.options].map((o) => ({ wert: o.value, schnee: false, name: o.textContent.trim() }));
        const ri = opts.findIndex((o) => o.wert === 'rain');
        if (ri >= 0) opts.splice(ri + 1, 0, { wert: 'rain', schnee: true, name: t('Schnee') });
        const ji = Math.max(0, opts.findIndex((o) => o.wert === sel.value && o.schnee === (sel.value === 'rain' && vfSchneeAn())));
        const w = (d) => {
          const n = opts[(ji + d + opts.length) % opts.length];
          sel.value = n.wert; sel.dispatchEvent(new Event('change', { bubbles: true }));   // loescht den Schnee-Merker
          vfSchneeSetzen(n.schnee);
          vfGarageNeu();
        };
        const z = garWertZeile(t('Wetter'), opts[ji].name, () => w(-1), () => w(1));
        z.dataset.feld = 'wetter';
        rechts.appendChild(z);
      }
    }
    // Pflicht-Boxendurchfahrt im Rennen (Runden, Langstrecke): Aus, 1, 2 oder 3 (aus PR 4 von gnen54).
    {
      const pfl = vfPflichtBox();
      const pflWahl = (d) => { try { localStorage.setItem(VF_PFLICHTBOX_STORE, String((pfl + d + 4) % 4)); } catch (e) { /* egal */ } vfGarageNeu(); };
      const pflZeile = garWertZeile(t('Pflicht-Boxendurchfahrt'), pfl ? String(pfl) : t('Aus'), () => pflWahl(-1), () => pflWahl(1));
      const pflL = pflZeile.querySelector('.gk-l');
      pflL.classList.add('opt-label');
      pflL.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span><small>' + t('Im Rennen nach Runden oder auf Zeit muss so oft durch die Boxengasse gefahren werden. Jede fehlende Durchfahrt kostet die Strafzeit aus den Renneinstellungen.') + '</small>');
      pflZeile.dataset.feld = 'pflicht-box';
      rechts.appendChild(pflZeile);
    }
    // v1.7.68 BESTELLT: "das UI im virtuellen Fahren verkleinern, sodass es immer so gross ist wie die kleinere Version im
    // Touch Modus ... Fuege in den passenden virtuellen Funktionen einen Slider fuer die Groesse ein." 100 % = die bisherige
    // kleinere Fassung (80 % der alten Groesse), 60 bis 130 %.
    rechts.appendChild(vfUiGroesseZeile());
    {
      const jf = VF_FEDER_WERTE.indexOf(vfFederSicht());
      const federWahl = (dd) => {
        try { localStorage.setItem(VF_FEDER_STORE, String(VF_FEDER_WERTE[Math.max(0, Math.min(VF_FEDER_WERTE.length - 1, jf + dd))])); } catch (e) { /* egal */ }
        vfGarageNeu();
      };
      rechts.appendChild(garWertZeile(t('Neigung sichtbar'), VF_FEDER_WERTE[jf] + '×', () => federWahl(-1), () => federWahl(1)));
    }
    // v1.6.56: die Zeile zum Ladezustand des Motorklangs entfaellt mit der Motorsound-Zeile.
    const z = document.createElement('div');
    z.className = 'opt-row opt-breit gar-a-aktion';
    const los = document.createElement('button');
    los.type = 'button';
    los.className = 'primary';
    los.dataset.vf = 'los';
    los.textContent = t('Losfahren');
    los.onclick = () => vfLosfahrenWahl();
    z.appendChild(los);
    // v1.6.60 (WIP): Augmented Reality: Strecke und Auto bzw. Hubschrauber im Zimmer.
    // v1.7.55 BESTELLT: "Add another AR button and call them "AR with Marker" and "Gyro AR"." Zwei Knoepfe nebeneinander:
    // Marker-AR (60f-ar-marker.js, ueberall mit Kamera) und Gyro-AR (60i-ar-gyro.js, Kamera und Lagesensor). Die
    // WebXR-AR mit ARCore (60e-ar.js) bleibt als dritter Knopf, nur wo Chrome sie anbietet (nicht in der App).
    // v1.7.115 BESTELLT (04.12.2026): "Improve the AR-gyro mode and call the other one "AR-printout"." Die Knoepfe heissen
    // jetzt AR-Ausdruck (Marker zum Ausdrucken) und AR-Gyro.
    {
      const kamera = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
      const knopf = (vf, text, titel, los, sichtbar) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'vf-ar-knopf';
        b.dataset.vf = vf;
        b.innerHTML = text + ' <span class="wip-tag">WIP</span>';
        b.title = titel;
        b.onclick = (e) => { e.stopPropagation(); los(); };
        b.hidden = !sichtbar;
        z.appendChild(b);
      };
      knopf('ar', t('AR-Ausdruck'), t('AR mit ausgedrucktem Marker: die Strecke liegt auf dem Marker, du kannst um sie herumgehen.'),
        () => { if (typeof vfMarkerStarten === 'function') vfMarkerStarten(); }, kamera);
      knopf('ar-gyro', t('AR-Gyro'), t('AR ohne Ausdruck: die Strecke wird auf den Boden gesetzt und bleibt dort liegen, wenn du das Handy drehst, hebst oder damit umhergehst (der Boden braucht etwas Muster).'),
        () => { if (typeof vfGyroArStarten === 'function') vfGyroArStarten(); }, typeof vfGyMoeglich === 'function' && vfGyMoeglich());
      knopf('ar-xr', t('AR mit ARCore'), t('Augmented Reality: die Strecke im Zimmer (Chrome auf Android mit ARCore)'),
        () => { if (typeof vfArStarten === 'function') vfArStarten(); }, typeof vfArMoeglich === 'function' && vfArMoeglich());
    }
    // v1.6.60 (aus Gnen54s Fork): Bestzeiten je Strecke und Auto, zugeklappt unter den Optionen der Garage.
    // v1.7.78: die Bestzeiten stehen nicht mehr in der Garage (BESTELLT), sie bleiben unter Challenges > Strecken.
    // Anleitung zum virtuellen Fahren (aus PR 4 von gnen54): Knopf "?" neben Losfahren, oeffnet
    // hilfe/virtuelles-fahren.html als Fenster ueber der Garage.
    const hilfe = document.createElement('button');
    hilfe.type = 'button';
    hilfe.className = 'vf-hilfe';
    hilfe.dataset.vf = 'hilfe';
    hilfe.textContent = '?';
    hilfe.title = t('Anleitung virtuelles Fahren');
    hilfe.setAttribute('aria-label', t('Anleitung virtuelles Fahren'));
    hilfe.onclick = () => vfHilfeZeigen();
    z.classList.add('vf-los-zeile');
    z.appendChild(hilfe);
    rechts.appendChild(z);
  }
  // Anleitung als Fenster ueber der Garage (aus PR 4 von gnen54: "moechte ich gleich wieder an den Punkt zum virtuellen
  // Fahren zurueckkommen") statt eines neuen Tabs: x oben rechts, Esc oder ein Klick daneben schliesst.
  function vfHilfeZeigen() {
    if (document.querySelector('.vf-hilfe-fenster')) return null;
    const hg = document.createElement('div');
    hg.className = 'vf-hilfe-fenster';
    hg.setAttribute('role', 'dialog');
    hg.setAttribute('aria-modal', 'true');
    hg.setAttribute('aria-label', t('Anleitung virtuelles Fahren'));
    const box = document.createElement('div');
    box.className = 'vf-hilfe-box';
    const fr = document.createElement('iframe');
    fr.src = 'hilfe/virtuelles-fahren.html';
    fr.title = t('Anleitung virtuelles Fahren');
    const zu = document.createElement('button');
    zu.type = 'button';
    zu.className = 'vf-hilfe-zu';
    zu.textContent = '✕';
    zu.setAttribute('aria-label', t('Schließen'));
    zu.title = t('Schließen');
    const nachricht = (e) => { if (e.source === fr.contentWindow && e.data === 'vf-hilfe-zu') schliessen(); };
    const taste = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); schliessen(); } };
    const schliessen = () => { hg.remove(); document.removeEventListener('keydown', taste, true); window.removeEventListener('message', nachricht); };
    window.addEventListener('message', nachricht);
    document.addEventListener('keydown', taste, true);
    zu.onclick = schliessen;
    hg.addEventListener('click', (e) => { if (e.target === hg) schliessen(); });
    box.appendChild(fr); box.appendChild(zu); hg.appendChild(box);
    document.body.appendChild(hg);
    zu.focus();
    return hg;
  }

  // v1.3.39 BESTELLT: "Verbessere den Randstein-Sound. Aktuell ist es ein hohes Klicken ... Es soll
  // dumpf sein, eher wie bei Assetto Corsa Competizione." Das Rumpeln selbst steht in 80-sound.js
  // (randsteinKlang); hier nur, was die Bahn dazu weiss:
  //   Takt  = Rippen je Sekunde = VF_KERB_RIPPEN * Weg je Sekunde / Laenge eines Farbfelds. Ein Farbfeld
  //           (rot oder weiss) sind zwei Mittellinienpunkte (vfTilesWaehlen: Math.floor(i / 2) % 2), also
  //           2 * TRACK_STEP / TRACK_SAMPLES_PER_TILE Einheiten auf der Geraden. Drei Rippen je Feld:
  //           Tacho 40 km/h -> 8, 120 km/h -> 24, ab 200 km/h 40 Schlaege/s (Grenzen 8..40).
  //   Menge = wie weit das Auto auf dem Stein ist (0 = Kante beruehrt, 1 = Mitte auf dem Rand) und Tempo.
  // Mit "Randstein-Klang: alt" bleibt das neue Rumpeln stumm und vfRattern spielt wie bis v1.3.38.
  const VF_KERB_STREIFEN = 2 * TRACK_STEP / TRACK_SAMPLES_PER_TILE;
  const VF_KERB_RIPPEN = 3;
  function vfRandsteinTakt(kmh) {
    const vE = Math.abs(kmh) / 3.6 * 100 * TRACK_UNITS_PER_CM;
    return Math.max(8, Math.min(40, VF_KERB_RIPPEN * vE / VF_KERB_STREIFEN));
  }
  function vfRandsteinMenge(kerb, q, kmh) {
    if (!kerb || randsteinKlangAlt || !(Math.abs(kmh) > 0.05)) return 0;
    const tiefe = Math.max(0, Math.min(1, (q - (vfHalbW() - VF_AUTO.B * 0.5)) / (VF_AUTO.B * 0.5)));
    return (0.45 + 0.55 * tiefe) * Math.min(1, 0.35 + Math.abs(kmh) * TACHO_SCALE / 160);
  }
  function vfRandsteinTon(kerb, q, kmh) {
    randsteinKlang(vfRandsteinMenge(kerb, q, kmh), vfRandsteinTakt(kmh));
  }

  // v1.2.62: ein kurzes "Rattern" (weisses Rauschen) fuer die Randsteine, ueber audioCtx (80-sound.js).
  // Seit v1.3.39 nur noch mit dem Schalter "Randstein-Klang: alt".
  // BESTELLT: Latenz. Korrektur nach 1.2.66: der Rauschpuffer (60 ms, abklingend) wird EINMAL je
  // AudioContext angelegt und wiederverwendet. Vorher entstand alle 70 ms ein neuer Puffer samt
  // 2.880 Zufallszahlen - Muell fuer die Speicherbereinigung, die auf schwachen Handys als
  // Ruckler im Bild und im Funktakt ankommt. Ein AudioBuffer darf von beliebig vielen
  // BufferSources gleichzeitig gespielt werden.
  let vfRatternPuffer = null, vfRatternCtx = null;
  function vfRattern(staerke) {
    if (!audioCtx || !soundEnabled) return;
    try {
      if (!vfRatternPuffer || vfRatternCtx !== audioCtx) {
        const dauer = 0.06, n = Math.max(1, Math.floor(audioCtx.sampleRate * dauer));
        const buf = audioCtx.createBuffer(1, n, audioCtx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        vfRatternPuffer = buf; vfRatternCtx = audioCtx;
      }
      const src = audioCtx.createBufferSource();
      src.buffer = vfRatternPuffer;
      const g = audioCtx.createGain();
      g.gain.value = staerke;
      src.connect(g); g.connect(audioCtx.destination);
      src.start();
    } catch (e) { /* ohne Ton */ }
  }

  // v1.1.3 GEMELDET: "ein komischer hoher Ton ab und zu" und BESTELLT "auch Motorensounds". Ohne
  // gestarteten Aufnahme-Motor spielt die App den einfachen Oszillator (ein Ton, der mit der Drehzahl
  // steigt). Der Start ist ein Klick, also darf der Ton hier anlaufen: Aufnahmen laden und den
  // gewaehlten Motor starten, sonst den ersten geladenen.
  // Der gewaehlte Motor (Optionen rechts in der Garage). Ist er noch nicht geladen, spielt solange ein
  // geladener, und der Takt wechselt, sobald der gewaehlte da ist. Beim Beenden kommt der vorherige
  // Motor wieder.
  function vfMotorsound() {
    try {
      if (!soundEnabled) return;
      vfTonVorbereiten();
      VF.motorVorher = sampleEngine.nodes ? sampleEngine.car : null;
      const starte = () => {
        const k = vfMotorZiel();
        const nimm = vfTonGeladen(k) ? k : SAMPLE_CARS.find(vfTonGeladen);
        if (!nimm) return false;
        if (!(sampleEngine.nodes && sampleEngine.car === nimm)) {
          if (!startSampleEngine(nimm)) return false;
          VF.motorVonUns = true;
        }
        return nimm === k || (!sampleEngine.loading && !vfTonGeladen(k));
      };
      clearInterval(VF.tonIv);
      if (!starte()) {
        let n = 0;
        VF.tonIv = setInterval(() => { n++; if (!VF.aktiv || starte() || n > 240) clearInterval(VF.tonIv); }, 250);
      }
    } catch (e) { /* ohne Ton weiterfahren */ }
  }
  // v1.6.60: Schluessel und Name der Strecke fuer die virtuellen Zeiten, und das Fahrgefuehl als 'vf-<handling>'.
  function vfFahrgefuehlId() {
    if (VF.aktiv ? VF.flieger : vfFlugzeug()) return 'vf-flug';   // v1.7.132: eigene Zeiten fuer das RC Flugzeug
    return VF.hubschrauber || vfHubschrauber() ? 'vf-heli' : 'vf-' + vfHandling();
  }
  function vfFahrgefuehlName(fg) {
    const id = String(fg || '').replace(/^vf-/, '');
    if (id === 'heli') return t('RC Heli');
    return t('Virtuell') + ' · ' + vfHandlingName(id);
  }
  function vfZeitSchluessel() {
    let key = '';
    if (VF.freiId) key = 'frei:' + VF.freiId;
    else if (VF.tiles && VF.tiles.length >= 3 && typeof skSchluessel === 'function') key = skSchluessel(VF.tiles);
    return key ? key + (VF.gegen ? '|gegen' : '') : '';
  }
  function vfZeitName() {
    if (VF.freiId && VF_FREIE[VF.freiId]) return t(VF_FREIE[VF.freiId].name) + (VF.gegen ? ' (' + t('Gegenrichtung') + ')' : '');
    const k = VF.tiles && typeof skSchluessel === 'function' ? skSchluessel(VF.tiles) : '';
    return (k && typeof skStreckenName === 'function' ? skStreckenName(k) : '') + (VF.gegen ? ' (' + t('Gegenrichtung') + ')' : '');
  }
  function vfZeitenAbschluss() {
    const lauf = VF.zeitLauf;
    VF.zeitLauf = null;
    if (!lauf || !lauf.runden.length || VF.extern || VF.studie || typeof skVirtuellFahrtEnde !== 'function') return;
    const key = vfZeitSchluessel();
    if (!key) return;
    let minMs = 1000;
    try { if (!VF.freiId) minMs = chMinRundeMs({ code: key.split('|')[0], runden: 1 }); } catch (e) { /* 1 s */ }
    try {
      skVirtuellFahrtEnde({ key, name: vfZeitName(), runden: lauf.runden, fahrgefuehl: vfFahrgefuehlId(),
        auto: VF.flieger ? t('RC Flugzeug') : VF.hubschrauber ? t('RC Stunt Copter') : vfAutoName(vfAutoWahl()), minMs });
    } catch (e) { if (typeof log === 'function') log('Virtuelle Streckenzeiten: ' + e.message, 'warn'); }
  }
  // v1.8.13 (Issue #1): ein Paket "steh" an das echte Auto (Lenkung 0, Gas 0). Gibt true zurueck, wenn eins ging.
  function vfEchtesAutoNeutral(c, licht) {
    if (!c || c.virtuell || garage.indexOf(c) < 0 || (!c.rx && !c.testSenke)) return false;
    try { writeToCar(c, 0, 0, trackModeBit() | (licht ? LIGHT_HEAD : 0)).catch(() => {}); } catch (e) { return false; }
    return true;
  }
  function virtuellBeenden() {
    if (VF.aktiv) vfZeitenAbschluss();
    if (VF.ar) { const ar = VF.ar; VF.ar = null; try { if (typeof vfArAufraeumen === 'function') vfArAufraeumen(ar); } catch (e) { /* egal */ } }
    if (VF.marker) { const mk = VF.marker; VF.marker = null; try { if (typeof vfMkAufraeumen === 'function') vfMkAufraeumen(mk); } catch (e) { /* egal */ } }
    VF.frei = undefined;
    VF.himmelRaum = false;   // v1.8.95
    VF.freiId = '';
    VF_BOX_SEITE = -1;   // zurueck auf die Editor-Boxenseite (rechts)
    VF.hoehe = null;
    VF.gel = null;   // v1.8.70
    rennPauseBeenden();
    if (VF.hubschrauber) vfHubTon.ausblenden();
    vfRcTon.aus(); vfFlugTon.aus();   // v1.7.6
    vfNpcStimmenAus();   // v1.7.10
    vfSplitEnde();   // v1.7.24
    vfNpcFest = null;   // v1.7.8
    if (!VF.aktiv) return;
    setTimeout(vfAmbienceAnwenden, 0);   // v1.6.46: nach dem Ende wieder der Schalter unter Optionen > Ton
    // Laeuft eine Challenge (z. B. die Studienfahrt) mit dem virtuellen Auto, endet sie mit: abgebrochen,
    // nicht gewertet (VF.abbruch sagt das der Studie, 98f-studie.js).
    if (typeof chLauf !== 'undefined' && chLauf) {
      VF.abbruch = true;
      try { if (kRennenLaeuft()) requestRaceStop(); else challengeAbbrechen(); } catch (e) { /* weiter */ }
      VF.abbruch = false;
    }
    VF.aktiv = false;
    for (const e of [physEngine, physEngine2]) { if (e && e.state) { e.state.anzGang = undefined; e.state.anzRpmFrac = undefined; } }   // v1.8.12
    VF.laedt = false;
    VF.npcs = null; VF.npcBogen = null; VF.npcRunde = 0;
    VF.schatte = null; VF.schatteProg = null; VF.grafik = false; VF.regen = null; VF.schnee = null; VF.schleier = null;
    // Was die virtuelle Fahrt am echten Fahren veraendert hat, zuruecknehmen: Schaden wie beim Start,
    // eine hier gesetzte gelbe Flagge (Knopf "Gelbe Flagge") aufheben, gehaltene Touch-Eingaben loslassen
    // (die Schicht verschwindet, ein pointerup kaeme nie mehr) und keine dreckige Luft mitnehmen.
    if (VF.schadenVorher !== null && VF.schadenVorher !== undefined && typeof damage === 'number') {
      damage = VF.schadenVorher;
      if (typeof updateDamageFuelUI === 'function') { try { updateDamageFuelUI(); } catch (e) { /* egal */ } }
    }
    VF.schadenVorher = null;
    if (typeof dashBattery !== 'undefined' && VF.akkuVorher !== undefined) dashBattery = VF.akkuVorher;
    VF.akkuVorher = undefined;
    vfRennEinstellungenZurueck();
    if (VF.flaggeVorher === 'green' && typeof flagState !== 'undefined' && flagState !== 'green') {
      try {
        if (typeof gelbBeenden === 'function') gelbBeenden();
        if (typeof safetyCarHeim === 'function') safetyCarHeim();
      } catch (e) { /* weiter */ }
    }
    VF.flaggeVorher = null;
    if (VF.lichtVorher !== null && VF.lichtVorher !== undefined && typeof headlightsOn !== 'undefined') {
      headlightsOn = VF.lichtVorher; const cbL = $('dash-head-toggle'); if (cbL) cbL.checked = headlightsOn;
    }
    VF.lichtVorher = null;
    try { releaseInput(SRC.TOUCH); } catch (e) { /* egal */ }
    if (physEngine && physEngine.state) { physEngine.state.dirtyAir = 0; physEngine.state.vfNutzung = 0; }
    document.body.classList.remove('vf-an');
    cancelAnimationFrame(VF.raf);
    clearInterval(VF.takt);
    const car = VF.car;
    VF.car = null;
    if (car) removeCar(car);
    try {
      const r = JSON.parse(localStorage.getItem(CAR_ROLLEN_STORE) || '{}');
      if (r && r.virtuell) { delete r.virtuell; localStorage.setItem(CAR_ROLLEN_STORE, JSON.stringify(r)); }
    } catch (e) { /* egal */ }
    if (VF.tilesVorher !== undefined && currentTrackTiles !== VF.tilesVorher) {
      currentTrackTiles = VF.tilesVorher;
      if (typeof refreshTrackPreview === 'function') refreshTrackPreview();
      try {
        if (VF.editorVorher === null) localStorage.removeItem(EDITOR_STRECKE_STORE);
        else if (VF.editorVorher !== undefined) localStorage.setItem(EDITOR_STRECKE_STORE, VF.editorVorher);
      } catch (e) { /* egal */ }
    }
    VF.tilesVorher = undefined;
    // Den selbst gestarteten Motor wieder aus, wenn kein echtes Auto mehr da ist.
    clearInterval(VF.tonIv);
    try {
      if (VF.motorVorher && sampleEngine.car !== VF.motorVorher) startSampleEngine(VF.motorVorher);
      else if (VF.motorVonUns && !VF.motorVorher && !garage.length) stopSampleEngine();
    } catch (e) { /* egal */ }
    VF.motorVonUns = false; VF.motorVorher = null;
    if (VF.vorherSpieler && garage.indexOf(VF.vorherSpieler) >= 0 && VF.vorherRolle) setCarRole(VF.vorherSpieler, VF.vorherRolle);
    trackMode = VF.trackModeVorher || trackMode;
    // v1.8.13 (Issue #1): das echte Auto wieder in Neutral (Lenkung 0, Gas 0) mit dem Licht wie vor der Fahrt; danach
    // uebernimmt der Sendetakt. Ohne das stand es mit dem letzten Befehl (Licht, Lenkung) da, bis eine Eingabe kam.
    vfEchtesAutoNeutral(VF.vorherSpieler, typeof headlightsOn !== 'undefined' && headlightsOn);
    VF.vorherSpieler = null;
    if (VF.autoShiftVorher !== undefined) physEngine.config.autoShift = VF.autoShiftVorher;
    VF.autoShiftVorher = undefined;
    if (VF.downshiftVorher !== undefined && physEngine && physEngine.config) physEngine.config.downshiftRpm = VF.downshiftVorher;
    VF.downshiftVorher = undefined;
    // v1.3.66 BESTELLT: "Wenn ich aus dem virtuellen Fahren zurueckkomme, das Auto-Tempo auf 0 km/h
    // zuruecksetzen." Die Fahrphysik ist dieselbe wie im Cockpit; ohne Reset stand dort noch das
    // Tempo (und der Gang) der virtuellen Fahrt, bis das echte Auto sich bewegte.
    if (typeof physEngine !== 'undefined' && physEngine && typeof physEngine.reset === 'function') physEngine.reset();
    if (VF.schicht) VF.schicht.remove();
    // v1.5.159 (Latenz/Speicher): den Grafikkontext sofort abgeben (GPU-Puffer und Texturen frei) und die Texturdaten
    // und Automodelle im JS-Speicher nach VF_FREIGABE_MS freigeben, wenn keine neue Fahrt beginnt. Bis 1.5.158 blieben
    // sie fuer schnelle Neustarts liegen (Bahn 16 MB, Rasenatlas 8 MB, Randstreifen 4 MB, je Automodell bis 45 MB) und
    // belegten beim echten Fahren Speicher - mit wenig freiem Speicher stockte dann der Sendetakt.
    try { const ext = VF.gl && VF.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) { /* egal */ }
    clearTimeout(vfFreigabeTimer);
    vfFreigabeTimer = setTimeout(vfSpeicherFreigeben, VF_FREIGABE_MS);
    vfSpiegelRahmen(null);
    VF.hubWrack = null; VF.deko = null; VF.autoMauer = null; VF.autoMauerGitter = null; VF.dekoKasten = []; VF.dekoOrte = null; VF.schicht = null; VF.gl = null; VF.flaeche = null; VF.baeume = null; VF.weh = null; VF.kbaum = null; VF.kbaumGpu = null; VF.umw = null; VF.boxStriche = null; VF.boxBucht = null; VF.fahrer = null; VF.fahrerZoom = null; VF.tv = null; VF.ui = null; VF.wetterKnopf = null; VF.stick = null; VF.tasten = {};
    renderGarage();
    // Zurueck in die Garage, wo die Optionen der virtuellen Fahrt stehen (dort startet die naechste).
    // Eine Studienfahrt geht zurueck in die Studie (98f-studie.js zeigt sie selbst).
    if (VF.extern === 'challenge' && typeof showTab === 'function') showTab('challenges');
    else if (VF.extern === 'rennen' && typeof raceState !== 'undefined' && raceState === 'finished' && typeof showTab === 'function') {
      // v1.6.114 BESTELLT: "Rennen-Ende-Screen mit Ergebnissen wie beim echten Fahren anzeigen" und GEMELDET: "wenn ich
      // ein Rennen beende und dann zurueck gehe, lande ich im realen Cockpit". Bisher sprang die Fahrt nach FAHREN, die
      // Uebersicht mit den Ergebnissen (race-ovscreen) blieb ungesehen, und Options fuehrte dann ins Cockpit. Jetzt
      // bleibt die Uebersicht offen; Options/Zurueck fuehrt von dort nach FAHREN (konsoleZumMenue mit kMenueRueck).
      showTab('race');
      if (typeof cockpitScreenZu === 'function') cockpitScreenZu('uebersicht');
      if (typeof kMenueRueck !== 'undefined') kMenueRueck = { tab: 'fahren', sub: '' };
      if (typeof kErgebnisWartet !== 'undefined') { kErgebnisWartet = false; const kb = $('k-ergebnis'); if (kb) kb.hidden = true; }
    }
    else if (VF.extern && typeof showTab === 'function') showTab('fahren');
    else if (!VF.studie && typeof showTab === 'function') { showTab('vgarage'); vfGarageSeite(); }   // v1.6.32: zurueck in die virtuelle Garage
    VF.studie = false; VF.extern = null;
    vfTutFahrtZu();   // v1.7.10
    // ManyLaps-Ausgabe: erfaehrt, dass die Fahrt zu Ende ist (auch mit Escape/Beenden). In OmegaSim nie gesetzt.
    const ende = VF.endeHook;
    VF.endeHook = null; VF.rundeHook = null;
    if (typeof ende === 'function') { try { ende(); } catch (e) { /* Ausgabe */ } }
  }
  window.addEventListener('keydown', (e) => { if (VF.aktiv && e.key === 'Escape') { e.stopImmediatePropagation(); virtuellBeenden(); } }, true);
