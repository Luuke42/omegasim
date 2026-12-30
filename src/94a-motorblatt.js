  // =========================================================================
  // MOTOR AUS DATENBLATT: neue Motoren in der App bauen, anhoeren, speichern (v2.0.12, WIP)
  // =========================================================================
  // BESTELLT (23.12.2026): "baue die motorsound engine auch so, dass ich einfach neue sounds hinzufügen kann wenn neue autos
  // dazukommen".
  //
  // Dieselben Angaben wie im Motorenkatalog (80f2), als Regler. Ein gespeicherter Motor heisst 'eigen:<Name>', liegt in
  // omegasim-motorblaetter (und damit in der Sicherung) und wird beim Start wie ein mitgelieferter angemeldet (motorAnmelden,
  // 80g). Die Textzeile ist das Datenblatt in der Schreibweise des Katalogs: herauskopieren, in 80f2 einfuegen, fertig.
  const MB_STORE = 'omegasim-motorblaetter', MB_PRAEFIX = 'eigen:', MB_PROBE = '~probe';
  // Feld -> Einheit und Nachkommastellen der Anzeige
  const MB_REGLER = { liter: [' l', 1], leerlauf: ['/min', 0], begrenzer: ['/min', 0], lader: [' bar', 1], rohr: [' m', 1], groesse: ['×', 2], ungleich: ['', 2], knallen: ['', 2], ansaugen: ['', 2], mechanik: ['', 2], hoehen: [' dB', 1], bass: [' dB', 1] };
  const MB_BAUNAMEN = { R2: 'Reihen-2', R3: 'Reihen-3', R4: 'Reihen-4', 'R4-421': 'Reihen-4, Fächer 4-2-1', R5: 'Reihen-5', R6: 'Reihen-6', V4: 'V4', B4: 'Boxer-4, ungleiche Krümmer', 'B4-gleich': 'Boxer-4, gleiche Krümmer', V6: 'V6', 'V6-90': 'V6, 90 Grad', B6: 'Boxer-6', V8: 'V8, Cross-Plane', 'V8-X': 'V8, Cross-Plane, Bänke verbunden', 'V8-flach': 'V8, Flat-Plane', V10: 'V10', V12: 'V12' };
  const MB_AUSPUFFNAMEN = { offen: 'offene Rohre', renn: 'Rennanlage', kurz: 'kurze Rohre', sport: 'Sportauspuff', kernig: 'kerniger Sportauspuff', serie: 'Serienauspuff', dumpf: 'dumpfe Töpfe', topf: 'kleiner Topf' };
  const MB_STIMMNAMEN = { neutral: 'neutral', dunkel: 'dunkel', rund: 'rund', hohl: 'hohl', nasal: 'nasal', blechern: 'blechern', heiser: 'heiser', scharf: 'scharf', voll: 'voll und breit' };
  let mbBasis = {}, mbProbe = null;
  const mbEl = (id) => $('mb-' + id);
  function mbAblage() { try { const o = JSON.parse(localStorage.getItem(MB_STORE) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
  function mbAblegen(o) { try { localStorage.setItem(MB_STORE, JSON.stringify(o)); return true; } catch (e) { mbSagen(t('Speicher voll oder gesperrt.')); return false; } }
  let mbSagtBis = 0;   // eine Meldung bleibt stehen, bevor die Probefahrt wieder die Drehzahl zeigt
  function mbSagen(x, fluechtig) { if (fluechtig && performance.now() < mbSagtBis) return; if (!fluechtig) mbSagtBis = x.trim() ? performance.now() + 3000 : 0; if (mbEl('status')) mbEl('status').textContent = x; }

  // ---- Datenblatt <-> Regler <-> Zeile ----
  // Was ein Datenblatt nicht nennt, zeigt der Regler mit dem Wert, den 80f dafuer nimmt.
  function mbVorgabe(D) {
    const X = MOTOR_AUSPUFF[D.auspuff || 'sport'] || MOTOR_AUSPUFF.sport, B = MOTOR_BAUARTEN[D.bau] || {};
    return { lader: 0, rohr: X.rohr, groesse: 1, ungleich: B.ungleich !== undefined ? B.ungleich : D.begrenzer > 7000 ? 0.02 : 0.07, knallen: 0.4, ansaugen: 0, mechanik: 0, hoehen: 0, bass: 0 };
  }
  function mbSchreiben(D) {
    mbBasis = Object.assign({}, D); const V = Object.assign(mbVorgabe(D), D);
    mbEl('bau').value = D.bau; mbEl('auspuff').value = D.auspuff || 'sport';
    mbEl('farbe').options[0].disabled = !Array.isArray(D.farbe); mbEl('farbe').value = motorStimme(D, mbEl('name').value.trim());   // '' = eigene Kurve
    for (const k of Object.keys(MB_REGLER)) mbEl(k).value = V[k];
    mbEl('auto').value = (D.autos || [])[0] || ''; if (mbEl('auto').selectedIndex < 0) mbEl('auto').value = '';
    mbZeigen();
  }
  function mbLesen() {
    const D = Object.assign({}, mbBasis, { bau: mbEl('bau').value, auspuff: mbEl('auspuff').value }), V = mbVorgabe(D);
    delete D.autos; delete D.name;
    // Die Klangfarbe steht immer dabei, sonst suchte sich der Motor nach dem Speichern eine andere aus, als man gehoert hat.
    if (mbEl('farbe').value) D.farbe = mbEl('farbe').value; else if (!Array.isArray(D.farbe)) D.farbe = 'neutral';
    // Zuendfolge und Bankwinkel gehoeren zur Bauart: mit einer anderen gelten sie nicht mehr.
    if (mbBasis.bau !== D.bau) for (const k of ['folge', 'enden', 'vereint', 'bohrung', 'hub', 'sammel', 'kruemmer', 'bankweg', 'bank2', 'fern']) delete D[k];
    if (Math.abs(+mbEl('liter').value - (mbBasis.liter || 0)) > 0.051) { delete D.bohrung; delete D.hub; }
    for (const k of Object.keys(MB_REGLER)) {
      const v = +mbEl(k).value, schritt = +mbEl(k).step || 1, alt = mbBasis[k];
      if (typeof alt === 'number' && Math.abs(alt - v) <= schritt / 2 + 1e-9) D[k] = alt;   // unveraendert: genau der alte Wert
      else if (V[k] !== undefined && Math.abs(V[k] - v) <= schritt / 2 + 1e-9) delete D[k]; else D[k] = v;
    }
    if (!D.lader) { delete D.lader; delete D.kompressor; }
    const a = mbEl('auto').value, n = mbEl('name').value.trim(); if (n) D.name = n; if (a) D.autos = [a];
    return D;
  }
  function mbZeile(D) {
    const w = (v) => typeof v === 'string' ? "'" + v.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'" : Array.isArray(v) ? '[' + v.map(w).join(', ') + ']' : String(v);
    const erst = ['name', 'bau', 'liter', 'bohrung', 'hub', 'leerlauf', 'begrenzer', 'lader', 'kompressor', 'auspuff'], alle = [...erst, ...Object.keys(D).filter((k) => !erst.includes(k) && k !== 'autos'), 'autos'];
    const kurz = String(D.name || 'meinmotor').normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'motor';
    return (/^\d/.test(kurz) ? 'm' + kurz : kurz) + ': { ' + alle.filter((k) => D[k] !== undefined).map((k) => k + ': ' + w(D[k])).join(', ') + ' },';
  }
  const MB_FELDER = ['name', 'bau', 'liter', 'leerlauf', 'begrenzer', 'lader', 'kompressor', 'auspuff', 'rohr', 'groesse', 'nocken', 'kruemmer', 'ungleich', 'bohrung', 'hub', 'verdichtung', 'knallen', 'ansaugen', 'mechanik', 'unrund', 'rau', 'farbe', 'hoehen', 'bass', 'laut', 'anstieg', 'schub', 'leer', 'enden', 'vereint', 'bankweg', 'bank2', 'fern', 'sammel', 'saugrohr', 'folge', 'schleifen', 'autos'];
  // Liest eine Katalogzeile oder JSON, ohne sie auszufuehren. Gibt { D } oder { fehler: [...] } zurueck.
  function mbZeileLesen(text) {
    let s = String(text || '').replace(/\/\/[^\n]*$/gm, '').trim().replace(/,\s*$/, ''); const a = s.indexOf('{'); if (a < 0) return { fehler: ['{ … }'] };
    s = s.slice(a); let raus = '', i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === "'" || c === '"') { let x = ''; i++; while (i < s.length && s[i] !== c) { if (s[i] === '\\') i++; x += s[i++] || ''; } i++; raus += JSON.stringify(x); }
      else { const m = /^[A-Za-z_]\w*/.exec(s.slice(i)); if (m) { i += m[0].length; raus += /^\s*:/.test(s.slice(i)) ? '"' + m[0] + '"' : m[0]; } else { raus += c; i++; } }
    }
    let o = null; try { o = JSON.parse(raus.replace(/,\s*([}\]])/g, '$1')); } catch (e) { return { fehler: [e.message] }; }
    const D = {}; for (const k of MB_FELDER) if (o[k] !== undefined) D[k] = o[k];
    if (D.name !== undefined) D.name = String(D.name).slice(0, 48);
    if (D.autos !== undefined) D.autos = Array.isArray(D.autos) ? D.autos.map(String) : [String(D.autos)];
    if (D.folge !== undefined && !/^[A-D]{3,12}$/.test(D.folge)) return { fehler: ['folge'] };
    if (D.enden !== undefined && D.enden !== 1 && D.enden !== 2) return { fehler: ['enden'] };
    const f = motorBlattFehler(D); return f.length ? { fehler: f } : { D };
  }
  function mbZeigen() {
    for (const k of Object.keys(MB_REGLER)) mbEl(k + '-val').textContent = (+mbEl(k).value).toFixed(MB_REGLER[k][1]) + MB_REGLER[k][0];
    if (document.activeElement !== mbEl('zeile')) mbEl('zeile').value = mbZeile(mbLesen());
  }

  // ---- Anhoeren: eine eigene Stimme, die nichts am laufenden Motor aendert ----
  async function mbStimme() {
    const D = mbLesen(), f = motorBlattFehler(D); if (f.length) { mbSagen(f[0]); return false; }
    const P = mbProbe, lauf = ++P.lauf;
    motorSynthSaetze[MB_PROBE] = motorSynthRechne(D, D.name || 'probe'); delete MS.antwort[MB_PROBE]; delete MS.offen[MB_PROBE]; delete MS.tafelOffen[MB_PROBE];
    const da = await (MS.leicht ? motorKlangHolenFern(MB_PROBE) : motorKlangHolen(MB_PROBE));
    if (!da || mbProbe !== P || lauf !== P.lauf) return false;
    const K = motorSynthStimme(MB_PROBE, P.aus, false, P.rpm); if (!K) return false;
    if (P.K) motorSynthEnde(P.K); P.K = K; P.D = D; K.node.port.onmessage = null;
    mbSagen(''); return true;
  }
  async function mbStart(art) {
    if (mbProbe) { mbProbe.art = art; mbProbe.t = 0; return; }
    if (!soundEnabled) { mbSagen(t('Ton ist aus, erst oben einschalten.')); return; }
    initEngineSound(); if (audioCtx.state !== 'running') tonWecken(true);
    const P = mbProbe = { art, t: 0, rpm: +mbEl('leerlauf').value, last: 0, gas: false, gang: 0, lauf: 0, K: null, iv: 0, aus: audioCtx.createGain() };
    P.aus.gain.value = engineVolume; P.aus.connect(motorAusgang()); mbSagen(t('rechnet …'));
    if (!MS.an && !(await motorSynthLaden())) { mbStopp(); mbSagen(t('Dieses Gerät kann Motoren nicht live rechnen.')); return; }
    if (mbProbe !== P) return;
    await mbStimme(); if (mbProbe === P) P.iv = setInterval(mbTakt, 45);
  }
  // Probefahrt: Leerlauf, durch drei Gaenge ziehen, Gas weg, rollen, von vorn. Oder von Hand mit dem Gasknopf.
  function mbTakt() {
    const P = mbProbe; if (!P) return; if (!P.K) return; if (!mbEl('block').getClientRects().length) { mbStopp(); return; }   // Seite verlassen
    const S = P.K.P, dt = 0.045, sag = (e) => P.K.node.port.postMessage(e); P.t += dt; let ziel = S.min, last = 0, tau = 0.5;
    if (P.art === 'gas') { ziel = P.gas ? S.max * 1.01 : S.min; last = P.gas ? 1 : 0; tau = P.gas ? 0.45 : 0.7; const b = P.gas && P.rpm > S.max * 0.985; if (b !== P.begr) { P.begr = b; sag({ begr: b }); } P.rpm += (ziel - P.rpm) * (1 - Math.exp(-dt / tau)); }
    else {
      const g = Math.floor((P.t - 1.2) / 2.2), x = (P.t - 1.2) / 2.2 - g; if (P.begr) { P.begr = false; sag({ begr: false }); }
      if (P.t < 1.2) { P.rpm += (S.min - P.rpm) * 0.2; P.gang = 0; }
      else if (g < 3) { const von = g ? 0.66 : 0.2; P.rpm = S.max * (von + (0.97 - von) * Math.pow(x, 0.85)); last = 1; if (g !== P.gang) { P.gang = g; sag({ schnitt: 50, knall: S.knall * 0.95 }); } }
      else if (P.t < 11) P.rpm = Math.max(S.min, S.max * (0.97 - 0.2 * (P.t - 7.8))); else if (P.t < 13) { P.rpm += (S.max * 0.45 - P.rpm) * 0.2; last = 0.35; } else { P.t = 0; P.gang = 0; }
    }
    const t0 = audioCtx.currentTime; motorSynthRampe(P.K.rpm, P.K.r, P.rpm, t0, 0.05); motorSynthRampe(P.K.last, P.K.l, last, t0, 0.03); P.aus.gain.setTargetAtTime(engineVolume, t0, 0.05);
    mbSagen(Math.round(P.rpm / 10) * 10 + '/min', true);
  }
  function mbStopp() {
    const P = mbProbe; if (!P) return; mbProbe = null; clearInterval(P.iv); if (P.K) motorSynthEnde(P.K); setTimeout(() => { try { P.aus.disconnect(); } catch (e) { /* schon weg */ } }, 200);
    mbSagen(' ');
  }
  let mbSpaeter = 0;
  function mbGeaendert() { mbZeigen(); clearTimeout(mbSpaeter); if (mbProbe) mbSpaeter = setTimeout(() => { if (mbProbe) mbStimme(); }, 180); }

  // ---- Speichern ----
  function mbListen() {
    const fuelle = (id, L, leer) => { const s = mbEl(id), alt = s.value; s.textContent = ''; if (leer !== undefined) { const o = document.createElement('option'); o.value = ''; o.textContent = leer; s.appendChild(o); } for (const [v, n, roh] of L) { const o = document.createElement('option'); o.value = v; o.textContent = n; if (roh) o.setAttribute('data-i18n-skip', ''); s.appendChild(o); } if ([...s.options].some((o) => o.value === alt)) s.value = alt; };
    const namen = {}; for (const o of $('sound-profile').options) namen[o.value] = o.textContent;
    const auto = {}; for (const a of vfAutoListe()) if (MOTOR_SYNTH_AUTO[a.v]) auto[MOTOR_SYNTH_AUTO[a.v]] = a.name;
    fuelle('vorlage', Object.keys(MOTOR_SYNTH).map((k) => [k, MOTOR_SYNTH[k].name || namen[k] || auto[k] || k.replace(/^ral_/, 'Rallye: '), true]), t('Vorlage wählen'));
    fuelle('bau', Object.keys(MOTOR_BAUARTEN).map((k) => [k, t(MB_BAUNAMEN[k] || k)]));
    fuelle('auspuff', Object.keys(MOTOR_AUSPUFF).map((k) => [k, t(MB_AUSPUFFNAMEN[k] || k)]));
    fuelle('farbe', Object.keys(MOTOR_STIMMEN).map((k) => [k, t(MB_STIMMNAMEN[k] || k)]), t('eigene Kurve'));
    fuelle('auto', vfAutoListe().concat(typeof VF_RALLYE_NUR_AUTOS !== 'undefined' ? VF_RALLYE_NUR_AUTOS : []).filter((a) => (typeof vfIstLuftId === 'function' ? !vfIstLuftId(a.v) : a.v !== 'hubschrauber')).map((a) => [a.v, a.name, true]), t('keinem'));
    fuelle('liste', Object.keys(mbAblage()).sort().map((n) => [n, n, true]), t('eigene Motoren'));
  }
  function mbMenueNeu() { mbListen(); if (typeof echtMotortonListe === 'function') { try { echtMotortonListe(); if (typeof echtMotortonZeigen === 'function') echtMotortonZeigen(); } catch (e) { /* Optionen noch nicht gebaut */ } } }
  function mbSpeichern() {
    const D = mbLesen(), f = motorBlattFehler(D); if (!D.name) { mbSagen(t('Erst einen Namen eingeben.')); mbEl('name').focus(); return false; } if (f.length) { mbSagen(f[0]); return false; }
    const o = mbAblage(), k = MB_PRAEFIX + D.name; o[D.name] = D; if (!mbAblegen(o)) return false;
    motorAnmelden(k, D, 'Eigene Motoren'); mbMenueNeu(); mbEl('liste').value = D.name; mbBasis = Object.assign({}, D);
    if (sampleEngine.car === k && MS.an) motorKlangHolen(k).then((da) => { if (da && sampleEngine.car === k) startSampleEngine(k); });
    mbSagen(D.name + ': ' + t('gespeichert, steht jetzt in der Motorauswahl.')); return true;
  }
  function mbLoeschen(n) { const o = mbAblage(); if (!o[n]) return false; delete o[n]; if (!mbAblegen(o)) return false; motorAbmelden(MB_PRAEFIX + n); mbMenueNeu(); return true; }
  // Beim Start: gespeicherte Motoren anmelden. Ein kaputtes Blatt (alte Sicherung) wird uebergangen, nicht geloescht.
  for (const [n, D] of Object.entries(mbAblage())) { try { if (!motorBlattFehler(D).length) motorAnmelden(MB_PRAEFIX + n, Object.assign({}, D, { name: n }), 'Eigene Motoren'); } catch (e) { log('Eigener Motor "' + n + '" nicht lesbar: ' + e.message, 'warn'); } }

  if (mbEl('block')) {
    mbListen(); mbSchreiben(MOTOR_SYNTH.sd_v8gt);
    for (const k of ['bau', 'auspuff', 'farbe', 'auto', ...Object.keys(MB_REGLER)]) mbEl(k).addEventListener(/^(bau|auspuff|farbe|auto)$/.test(k) ? 'change' : 'input', mbGeaendert);
    mbEl('name').addEventListener('input', mbZeigen);
    mbEl('vorlage').addEventListener('change', () => { const D = MOTOR_SYNTH[mbEl('vorlage').value]; if (!D) return; mbSchreiben(Object.assign({}, D, { autos: undefined })); mbGeaendert(); });
    mbEl('listen').addEventListener('click', () => mbStart('fahrt'));
    mbEl('stop').addEventListener('click', mbStopp);
    const gas = (an) => (e) => { if (an) { e.preventDefault(); if (!mbProbe) mbStart('gas'); else mbProbe.art = 'gas'; } if (mbProbe) mbProbe.gas = an; };
    mbEl('gas').addEventListener('pointerdown', gas(true)); for (const w of ['pointerup', 'pointerleave', 'pointercancel']) mbEl('gas').addEventListener(w, gas(false));
    mbEl('save').addEventListener('click', mbSpeichern);
    mbEl('load').addEventListener('click', () => { const n = mbEl('liste').value, D = mbAblage()[n]; if (!D) return; mbEl('name').value = n; mbSchreiben(D); mbGeaendert(); });
    mbEl('del').addEventListener('click', () => { const n = mbEl('liste').value; if (n && mbLoeschen(n)) mbSagen(n + ': ' + t('gelöscht.')); });
    mbEl('kopieren').addEventListener('click', () => { const z = mbEl('zeile'); z.value = mbZeile(mbLesen()); const ok = () => mbSagen(t('kopiert')); if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(z.value).then(ok, () => z.select()); else z.select(); });
    mbEl('lesen').addEventListener('click', () => { const r = mbZeileLesen(mbEl('zeile').value); if (r.fehler) { mbSagen(t('Die Zeile passt nicht:') + ' ' + r.fehler[0]); return; } mbEl('name').value = r.D.name || ''; mbEl('zeile').blur(); mbSchreiben(r.D); mbGeaendert(); mbSagen(t('übernommen')); });
  }
