
  // =========================================================================
  // ANDROID-APP: Web Bluetooth aus dem nativen Plugin nachgebaut
  // =========================================================================
  //
  // Laeuft NUR in der Android-App (Capacitor) und ist im Browser ein einziger Vergleich.
  // Der Android-WebView hat kein Web Bluetooth; die App bringt dafuer das Plugin
  // @capacitor-community/bluetooth-le mit. Dieser Abschnitt baut daraus genau das Stueck
  // navigator.bluetooth nach, das OmegaSim benutzt - requestDevice, gatt.connect,
  // getPrimaryService(s), getCharacteristic(s), writeValueWithoutResponse/WithResponse,
  // startNotifications, die Ereignisse characteristicvaluechanged und gattserverdisconnected.
  // Der ganze uebrige Code merkt nicht, dass er in einer App laeuft.
  //
  // WARUM IN index.html UND NICHT IN DER APK: so kommt jede Berichtigung hier mit der
  // naechsten Web-Aktualisierung aufs Telefon, ohne neue APK (BESTELLT: "App einfach updaten,
  // ohne die APK neu installieren zu muessen").
  //
  // EIGENE IIFE und VOR allem anderen: 10-ble-explorer.js und 90-ghosts.js fragen
  // navigator.bluetooth schon beim Laden ab.
(() => {
  'use strict';

  // Kurznamen, wie Web Bluetooth sie annimmt, auf volle 128-Bit-UUIDs. Das Plugin kennt nur
  // die volle, kleingeschriebene Form.
  const NAMEN = { battery_service: 0x180f, device_information: 0x180a,
                  generic_access: 0x1800, generic_attribute: 0x1801,
                  heart_rate: 0x180d, device_name: 0x2a00, appearance: 0x2a01 };
  function uuid(u) {
    if (typeof u === 'string' && NAMEN[u] !== undefined) u = NAMEN[u];
    if (typeof u === 'number') {
      return ('0000' + u.toString(16)).slice(-4).padStart(8, '0') + '-0000-1000-8000-00805f9b34fb';
    }
    const s = String(u).toLowerCase();
    if (/^[0-9a-f]{4}$/.test(s)) return '0000' + s + '-0000-1000-8000-00805f9b34fb';
    if (/^[0-9a-f]{8}$/.test(s)) return s + '-0000-1000-8000-00805f9b34fb';
    return s;
  }

  function zuHex(daten) {
    const b = daten instanceof ArrayBuffer ? new Uint8Array(daten)
      : new Uint8Array(daten.buffer, daten.byteOffset || 0, daten.byteLength);
    let s = '';
    for (let i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16);
    return s;
  }
  // Per Tabelle statt Regex und parseInt (v0.8.41): rund 22 Meldungen je Sekunde und Auto
  // laufen hier durch, auf einem schwachen Handy auf demselben Faden wie die Antworten.
  const HEX_WERT = new Int8Array(128).fill(-1);
  '0123456789abcdef'.split('').forEach((c, i) => { HEX_WERT[c.charCodeAt(0)] = i; HEX_WERT[c.toUpperCase().charCodeAt(0)] = i; });
  function ausHex(hex) {
    const s = String(hex || '');
    const b = new Uint8Array(s.length >> 1);
    let j = 0, hoch = -1;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      const v = c < 128 ? HEX_WERT[c] : -1;
      if (v < 0) continue;
      if (hoch < 0) hoch = v; else { b[j++] = (hoch << 4) | v; hoch = -1; }
    }
    return new DataView(b.buffer, 0, j);
  }

  // Die reinen Umrechnungen sind auch im Browser erreichbar - fuer den Selbsttest, der sie
  // ohne Telefon pruefen soll. Sie tun nichts, solange niemand sie ruft.
  window.OMEGA_BRUECKE = { uuid, zuHex, ausHex };

  // Neue APK: native Queue unmittelbar sperren. Alte APKs bleiben kompatibel:
  // der JS-Egress ersetzt dort jeden wartenden Befehl durch Neutralgas.
  window.OMEGA_BRUECKE.rennPause = an => {
    try {
      if (window.OmegaDirekt && typeof window.OmegaDirekt.rennPause === 'function') {
        window.OmegaDirekt.rennPause(!!an);
      }
    } catch (_) { /* JS-Paketsperre bleibt aktiv */ }
  };
  // ---- BEIM LADEN IMMER LOESEN (v1.2.25) -------------------------------------------
  // rennPausiert lebt im Plugin (OmegaBlePlugin.java), nicht in der Seite. Wurde die Seite
  // waehrend einer Pause neu geladen (Web-Aktualisierung, Absturz, direktNeu), hat niemand
  // rennPause(false) gerufen - das Plugin neutralisierte danach jedes Fahrpaket, und das Auto
  // fuhr nicht mehr. Eine frisch geladene Seite hat nie eine Pause, also hier sofort frei.
  // Das Plugin setzt sich bei jedem Seitenstart ausserdem selbst zurueck (neue APK).
  window.OMEGA_BRUECKE.rennPauseLadenFrei = () => window.OMEGA_BRUECKE.rennPause(false);
  window.OMEGA_BRUECKE.rennPauseLadenFrei();

  // ---- VERBINDUNGSPROTOKOLL (v1.5, WIP) --------------------------------------------------
  // GEMELDET (Pixel 9, App, PS4-Controller): Auto wird gefunden, Lichter 3 s heller, dann "nicht
  // verbunden"; im Browser geht es. Warum, stand nur im Live-Log. Hier werden die SCHRITTE des Verbindens
  // mitgeschrieben (connect, Dienste, Abo, Prioritaet, Trennung) - ein kleiner Ring fester Laenge, je
  // Schritt ein Eintrag, nichts im 45-ms-Takt. Die Garage legt die letzten Zeilen samt Kopf (Version,
  // Android/Browser, Gamepad) in die Zwischenablage ("Protokoll kopieren", 90-ghosts.js). Auch im Browser.
  const PROTO_MAX = 80;
  const protoRing = [];
  function proto(geraet, schritt, ergebnis) {
    if (protoRing.length >= PROTO_MAX) protoRing.shift();
    protoRing.push({ t: Date.now(), g: String(geraet || ''), s: String(schritt || ''),
                     e: ergebnis === undefined || ergebnis === null ? '' : String(ergebnis) });
  }
  const zwei = (n, l) => String(n).padStart(l || 2, '0');
  function protoZeilen(n) {
    const liste = n > 0 ? protoRing.slice(-n) : protoRing.slice();
    return liste.map((z) => {
      const d = new Date(z.t);
      return zwei(d.getHours()) + ':' + zwei(d.getMinutes()) + ':' + zwei(d.getSeconds()) + '.' + zwei(d.getMilliseconds(), 3)
        + '  ' + z.g + '  ' + z.s + (z.e ? ': ' + z.e : '');
    });
  }
  // Name fuers Protokoll: Geraetename und die letzten Zeichen der Kennung (zwei Autos heissen oft gleich).
  function protoName(name, id) { return (name || 'Auto') + ' [' + String(id === undefined ? '?' : id).slice(-5) + ']'; }
  const fehlerText = (e) => String((e && (e.message || e.code)) || e || 'Fehler');
  window.OMEGA_BRUECKE.proto = proto;
  window.OMEGA_BRUECKE.protoZeilen = protoZeilen;
  window.OMEGA_BRUECKE.protoName = protoName;
  window.OMEGA_BRUECKE.protoLeeren = () => { protoRing.length = 0; };

  // GEMELDET (Xbox- und PS4-Controller): ein gekoppeltes Bluetooth-Gamepad haengt am selben Funkchip wie
  // die Autos, und eine Prioritaets-Verhandlung kurz nach dem Verbinden kann die Verbindung abreissen.
  // Diese Pruefung sagt, ob ein Gamepad anliegt. Die Web-Gamepad-API meldet ein Pad erst nach der ersten
  // Eingabe; die App kennt es ueber OmegaPad (OmegaPadNativ.java, Feld 7 = Zahl der Geraete) schon vorher.
  // v1.5: bis hierher toter Code. Jetzt verdrahtet: liegt in der App ein Gamepad an, wird von Anfang an
  // SCHONEND verbunden (siehe Gatt._verbinden).
  function gamepadGekoppelt() {
    try {
      if (navigator.getGamepads) {
        const pads = Array.from(navigator.getGamepads());
        if (pads.some((p) => (typeof window.istEchtesGamepad === 'function' ? window.istEchtesGamepad(p) : !!(p && p.connected !== false)))) return true;
      }
    } catch (e) { /* ohne Gamepad-API */ }
    try {
      const o = window.OmegaPad;
      if (o && typeof o.lesen === 'function') return +String(o.lesen()).split(',')[7] >= 1;
    } catch (e) { /* aeltere APK */ }
    return false;
  }
  window.OMEGA_BRUECKE.gamepadGekoppelt = gamepadGekoppelt;

  // ---- DIE BRUECKE ALS FUNKTION (v1.5) ---------------------------------------------------
  // Alles ab hier baute bisher direkt auf window.Capacitor und lief nur in der App - im Pruefstand war
  // davon nichts erreichbar. Jetzt eine Funktion: C ist Capacitor (im Selbsttest eine Attrappe), B das
  // Objekt, an das die Hilfen gehaengt werden (in der App window.OMEGA_BRUECKE), opt nur fuer den
  // Selbsttest (planen/warten statt echter Zeitgeber, gamepad statt gamepadGekoppelt). Rueckgabe: das
  // nachgebaute navigator.bluetooth. Der Rumpf ist absichtlich NICHT neu eingerueckt (kleiner Diff).
  // Im Browser wird sie nie gerufen: der Web-Bluetooth-Weg bleibt, wie er ist.
  const SCHONEND_PAUSE_MS = 600;      // schonend: Pause zwischen connect und der Dienstsuche
  const PRIO_NACH_ABO_MS = 1000;      // erste HIGH-Anfrage erst so lange nach dem Abo der Meldungen
  function brueckeBauen(C, B, opt) {
  opt = opt || {};
  const planen = opt.planen || ((fn, ms) => setTimeout(fn, ms));
  const warten = opt.warten || ((ms) => new Promise((ok) => setTimeout(ok, ms)));
  const padDa = opt.gamepad || gamepadGekoppelt;

  const PLUGIN = 'BluetoothLe';
  const ruf = (methode, optionen) => C.nativePromise(PLUGIN, methode, optionen || {});

  // Ist das OmegaBle-Plugin registriert (neue APK)? Einmal geprueft und gemerkt, damit der
  // Steuertakt nicht bei jedem Befehl einen fehlgeschlagenen Aufruf bezahlt.
  let omegaBleDa = null;
  function omegaBleVerfuegbar() {
    if (omegaBleDa === null) {
      try { omegaBleDa = !!(C && typeof C.isPluginAvailable === 'function' && C.isPluginAvailable('OmegaBle')); }
      catch (e) { omegaBleDa = false; }
    }
    return omegaBleDa;
  }
  // Natives Direktschreiben, FEUER UND WEG (v0.9.2 neu): toNative OHNE gespeicherten Rueckruf -
  // writeControl antwortet ab APK 0.9.2 gar nicht (RETURN_NONE), es bleibt also auch kein Promise
  // je Takt liegen. Aeltere OmegaBle-Fassungen antworten noch; ohne Rueckruf verfaellt die Antwort.
  //
  // EHRLICHER RUECKFALL: OmegaBle meldet ueber status(), ob es die Verbindung findet. Solange das
  // nicht feststeht oder "nein" heisst, schreibt das Community-Plugin. Geprueft wird beim ersten
  // Befehl und danach alle 2 s, im Hintergrund. Kennt das Plugin status() nicht (APK 0.8.124-126),
  // bleibt es beim alten Verhalten: OmegaBle schreibt.
  const omegaLage = new Map();
  // v1.1.23 GEMELDET: "Das Bluetooth wechselt die ganze Zeit hin und her, ich kann nicht mit NPCs fahren."
  // Bis 1.1.22 kippte der Weg im Kreis: schreibt OmegaBle fuer ein Auto nicht mehr (nichts geschrieben,
  // nur verworfen), ging es nach zwei Blicken (~4 s) aufs Plugin - und beim naechsten Blick 2 s spaeter
  // wieder zurueck, denn ueber das Plugin verwirft OmegaBle ja nichts mehr. In ~4 von 6 s gingen alle
  // Befehle an dieses Auto verloren, auch die Haltebefehle. Jetzt bleibt der Rueckfall stehen: das Auto
  // faehrt OMEGA_SPERRE_MS lang ueber das Plugin, dann wird OmegaBle kurz geprueft (Blick alle 500 ms);
  // schreibt es wieder nicht, verdoppelt sich die Sperre (hoechstens OMEGA_SPERRE_MAX_MS).
  const OMEGA_SPERRE_MS = 30000, OMEGA_SPERRE_MAX_MS = 600000, OMEGA_PROBE_MS = 1500;
  function omegaBleBereit(z) {
    let l = omegaLage.get(z.deviceId);
    if (!l) { l = { bereit: null, geprueft: 0, fragt: false, zaehler: null, alt: false, sperreBis: 0, sperreMs: 0, probeBis: 0 }; omegaLage.set(z.deviceId, l); }
    const jetzt = performance.now();
    if (l.sperreBis) {
      if (jetzt < l.sperreBis) return false;
      // Sperre um: OmegaBle wieder versuchen und gleich genau hinsehen.
      l.sperreBis = 0; l.probeBis = jetzt + OMEGA_PROBE_MS; l.geprueft = 0; l.zaehler = null;
    }
    const takt = l.probeBis > jetzt ? 500 : 2000;
    if (!l.fragt && jetzt - l.geprueft > takt) {
      l.fragt = true;
      C.nativePromise('OmegaBle', 'status', z)
        .then((r) => {
          // Schreibt es nicht mehr (mehr verworfen als geschrieben seit dem letzten Blick)? Verworfenes
          // waehrend einer Pause fuer das Community-Plugin (Verbinden, Abo) zaehlt nicht (v1.1.18).
          const v = l.zaehler;
          const dG = v && r ? r.geschrieben - v.geschrieben : 0, dV = v && r ? r.verworfen - v.verworfen : 0;
          const pauseImFenster = omegaPausen > 0 || performance.now() - omegaPauseZuletzt < 2500;
          // v1.1.24: nur, wenn GAR NICHTS mehr geschrieben wird, und das zwei Blicke in Folge (bzw. einmal
          // waehrend der Probe). Bei vielen Autos verwirft OmegaBle auch im Normalbetrieb, weil der Adapter
          // belegt ist - das ist Funklast und kein toter Weg, und das Plugin waere dort nur langsamer.
          const tot = !!(v && r && dV > 0 && dG === 0 && !pauseImFenster);
          l.tot = tot ? (l.tot || 0) + 1 : 0;
          const kaputt = tot && (l.tot >= 2 || l.probeBis > 0);
          l.zaehler = r || null;
          if (kaputt) {
            l.sperreMs = l.sperreMs ? Math.min(OMEGA_SPERRE_MAX_MS, l.sperreMs * 2) : OMEGA_SPERRE_MS;
            l.sperreBis = performance.now() + l.sperreMs;
            l.probeBis = 0;
            l.bereit = false;
            l.wechsel = (l.wechsel || 0) + 1;
            return;
          }
          if (l.probeBis && dG > 0) l.probeBis = 0;          // Probe bestanden
          l.bereit = !!(r && r.bereit);
        })
        .catch(() => { l.bereit = true; l.alt = true; })
        .then(() => { l.fragt = false; l.geprueft = performance.now(); });
    }
    return l.bereit === true;
  }
  // v0.10.4: DER DIREKTE WEG zuerst (window.OmegaDirekt, ab APK 0.10.4): synchron auf dem
  // JavaBridge-Thread, ohne JSON ueber den Android-Hauptthread. Aeltere APKs haben ihn nicht,
  // dann wie bisher ueber Capacitor. Date.now() geht mit: die APK misst daran die Brueckenzeit.
  function omegaBleSchreiben(z, hex) {
    try {
      const d = window.OmegaDirekt;
      if (d && typeof d.schreibe === 'function') {
        d.schreibe(z.deviceId, z.service, z.characteristic, hex, Date.now());
        omegaDirektBenutzt = true;
        return true;
      }
      C.toNative('OmegaBle', 'writeControl', { deviceId: z.deviceId, service: z.service,
                                               characteristic: z.characteristic, value: hex, t: Date.now() });
      return true;
    } catch (e) { return false; }
  }
  let omegaDirektBenutzt = false;
  // ---- DER DIREKTWEG FEHLT: EINMAL NEU ANMELDEN (v1.0.40) -------------------------------
  // GEMELDET (Messzeile der APK): "Weg OmegaBle" statt "OmegaBle direkt", kein "Pad direkt" -
  // die Direktwege aus v0.10.4 waren in der Seite nicht angekommen, jeder Steuerbefehl ging als
  // JSON ueber den Android-Hauptthread (in Chrome gibt es diesen Umweg nicht). Gleich beim Start,
  // bevor ein Auto verbunden ist: fehlt window.OmegaDirekt, meldet OmegaBle die Direktwege neu
  // an und laedt die Seite einmal neu (direktNeu). Hoechstens einmal je Sitzung (sessionStorage),
  // damit nichts im Kreis laeuft; klappt es dann immer noch nicht, sagt es die Messzeile.
  let omegaDirektVersucht = false;
  setTimeout(() => {
    if (window.OmegaDirekt || !omegaBleVerfuegbar()) return;
    let schon = null;
    try { schon = sessionStorage.getItem('omegaDirektNeu'); } catch (e) { /* privat */ }
    omegaDirektVersucht = !!schon;
    if (schon) return;
    try { sessionStorage.setItem('omegaDirektNeu', '1'); } catch (e) { /* privat */ }
    C.nativePromise('OmegaBle', 'direktNeu', {}).catch(() => {});
  }, 0);
  // Waehrend das Community-Plugin selbst ans GATT geht (Abo, Lesen, Schreiben mit Antwort),
  // schreibt OmegaBle nicht: Android erlaubt nur EINEN GATT-Vorgang zugleich. Gezaehlt, weil
  // mehrere Vorgaenge ueberlappen koennen; das Plugin hebt die Pause nach 1,5 s selbst auf.
  let omegaPausen = 0, omegaPauseZuletzt = 0;
  async function mitOmegaPause(fn) {
    if (!omegaBleVerfuegbar()) return fn();
    omegaPauseZuletzt = performance.now();
    if (omegaPausen++ === 0) await C.nativePromise('OmegaBle', 'pause', { an: true }).catch(() => {});
    try { return await fn(); } finally {
      omegaPauseZuletzt = performance.now();
      if (--omegaPausen === 0) C.nativePromise('OmegaBle', 'pause', { an: false }).catch(() => {});
    }
  }
  // Fuer die Anzeige "Funk-Rundlauf" (Optionen > System).
  B.omegaInfo = () => {
    if (!omegaBleVerfuegbar()) return { weg: 'Plugin' };
    const l = [...omegaLage.values()][0];
    const gesperrt = [...omegaLage.values()].filter((x) => x.sperreBis > performance.now()).length;
    return { weg: l && l.bereit ? (omegaDirektBenutzt ? 'OmegaBle direkt' : 'OmegaBle') : 'Plugin', gesperrt,
             alt: !!(l && l.alt), zaehler: l && l.zaehler,
             // v1.0.40: ob die Direktwege da sind, und warum nicht.
             direkt: !!window.OmegaDirekt, pad: !!window.OmegaPad, neuVersucht: omegaDirektVersucht,
             direktFehler: (l && l.zaehler && l.zaehler.direktFehler) || '' };
  };
  // Latenz (WIP): dasselbe je Geraet (Optionen > System, "Funk je Auto"). Vorher sah man nur das erste Auto.
  B.omegaInfoAuto = (deviceId) => {
    if (!omegaBleVerfuegbar()) return { weg: 'Plugin', gesperrtMs: 0, zaehler: null };
    const l = omegaLage.get(deviceId) || omegaLage.get(String(deviceId));
    if (!l) return { weg: 'Plugin', gesperrtMs: 0, zaehler: null };
    const rest = l.sperreBis ? Math.max(0, l.sperreBis - performance.now()) : 0;
    return { weg: !rest && l.bereit ? (omegaDirektBenutzt ? 'OmegaBle direkt' : 'OmegaBle') : 'Plugin',
             gesperrtMs: rest, zaehler: l.zaehler || null, alt: !!l.alt };
  };
  // Ein Abo je Ereignisname (siehe Merkmal.startNotifications).
  const aboJeName = new Map();
  let bereit = null;
  function starten() {
    // androidNeverForLocation passt zum Manifest (BLUETOOTH_SCAN mit neverForLocation): ab
    // Android 12 wird nicht nach dem Standort gefragt.
    if (!bereit) {
      bereit = ruf('initialize', { androidNeverForLocation: true }).catch((e) => {
        bereit = null;
        throw e;
      });
    }
    return bereit;
  }

  class Merkmal extends EventTarget {
    constructor(dienst, roh) {
      super();
      this.service = dienst;
      this.uuid = roh.uuid;
      this.properties = Object.assign({ read: false, write: false, writeWithoutResponse: false,
                                        notify: false, indicate: false }, roh.properties || {});
      this.value = null;
      this._abo = null;
    }
    get _ziel() {
      if (!this._zielCache) {
        this._zielCache = { deviceId: this.service.device.id, service: this.service.uuid,
                            characteristic: this.uuid };
      }
      return this._zielCache;
    }
    // TIMEOUT 300 ms statt der 5 s des Plugins (BluetoothLe.kt liest "timeout"): ein
    // Schreibvorgang, dessen Antwort verloren ist, haelt die Lenkung sonst fuenf Sekunden fest.
    //
    // NATIVES DIREKTSCHREIBEN (OmegaBlePlugin): der Community-Weg wartet auf onCharacteristicWrite,
    // und der Bridge-Rundlauf JS <-> nativ legt sich auf jede Lenk-/Gaseingabe. OmegaBle schreibt
    // mit WRITE_TYPE_NO_RESPONSE und loest sofort auf; die Web-Seite wartet NICHT auf den
    // Bridge-Rundlauf (fire-and-forget), damit der Steuertakt nie an ihm haengt. Faellt auf das
    // Community-Plugin zurueck, wenn OmegaBle fehlt oder nicht verbunden ist.
    writeValueWithoutResponse(daten) {
      const z = this._ziel;
      const hex = zuHex(daten);
      if (omegaBleVerfuegbar() && omegaBleBereit(z) && omegaBleSchreiben(z, hex)) return Promise.resolve();
      return ruf('writeWithoutResponse', { deviceId: z.deviceId, service: z.service,
                                           characteristic: z.characteristic, value: hex, timeout: 300 });
    }
    async writeValueWithResponse(daten) {
      const z = this._ziel;
      await mitOmegaPause(() => ruf('write', { deviceId: z.deviceId, service: z.service,
                                               characteristic: z.characteristic, value: zuHex(daten), timeout: 300 }));
    }
    writeValue(daten) { return this.writeValueWithResponse(daten); }
    // v1.6.60 (aus Gnen54s Fork): FUER EINZELNE BEFEHLE (Startampel, 74c-startampel.js): ohne Antwort, aber NICHT ueber
    // OmegaBle - dort gilt "neuester gewinnt", und von "START", "GRUEN 1" kurz hintereinander kaeme nur der letzte an.
    _befehlSchreiben(daten) {
      const z = this._ziel;
      return ruf('writeWithoutResponse', { deviceId: z.deviceId, service: z.service,
                                           characteristic: z.characteristic, value: zuHex(daten), timeout: 1000 });
    }
    async readValue() {
      const r = await mitOmegaPause(() => ruf('read', this._ziel));
      this.value = ausHex(r && r.value);
      return this.value;
    }
    async startNotifications() {
      const z = this._ziel;
      if (!this._abo) {
        // Der Ereignisname ist der, unter dem das Plugin meldet (BluetoothLe.kt):
        // notification|<Geraet>|<Dienst>|<Merkmal>, die UUIDs klein geschrieben.
        const name = 'notification|' + z.deviceId + '|' + z.service + '|' + z.characteristic;
        // v1.1.3: nach einem Neuverbinden entstehen neue Merkmal-Objekte; das Abo des alten blieb
        // stehen, und jedes Paket lief danach doppelt (dreifach, ...) durch die Auswertung.
        const alt = aboJeName.get(name);
        if (alt) { try { alt.remove(); } catch (e) { /* schon weg */ } }
        this._abo = C.addListener(PLUGIN, name, (d) => {
          this.value = ausHex(d && d.value);
          this.dispatchEvent(new Event('characteristicvaluechanged'));
        });
        aboJeName.set(name, this._abo);
      }
      try {
        await mitOmegaPause(() => ruf('startNotifications', z));
      } catch (e) {
        proto(protoName(this.service.device.name, z.deviceId), 'Abo (App)', 'Fehler: ' + fehlerText(e));
        throw e;
      }
      // v1.5: erst JETZT, nach dem erfolgreichen Abo, darf die erste HIGH-Anfrage kommen (Gatt._nachAbo).
      try { this.service.device.gatt._nachAbo(); } catch (e) { /* nur die Prioritaet */ }
      return this;
    }
    async stopNotifications() {
      await mitOmegaPause(() => ruf('stopNotifications', this._ziel));
      if (this._abo) { this._abo.remove(); this._abo = null; }
      return this;
    }
  }

  class Dienst {
    constructor(geraet, roh) {
      this.device = geraet;
      this.uuid = roh.uuid;
      this.isPrimary = true;
      this._merkmale = (roh.characteristics || []).map((c) => new Merkmal(this, c));
    }
    async getCharacteristic(u) {
      const m = this._merkmale.find((c) => c.uuid === uuid(u));
      if (!m) throw new DOMException('Merkmal ' + u + ' nicht gefunden', 'NotFoundError');
      return m;
    }
    async getCharacteristics(u) {
      if (u === undefined) return this._merkmale.slice();
      return this._merkmale.filter((c) => c.uuid === uuid(u));
    }
  }

  // ---- VERWAISTE VERBINDUNGEN (v1.1.45) --------------------------------------------------
  // GEMELDET: das Auto zeigt das helle "verbunden"-Licht, die App ist aber nicht verbunden, und erst das
  // Ladegeraet hilft. Ursachen im Plugin: zwei ueberlappende connect-Aufrufe (der zweite ueberschreibt den
  // Rueckruf des ersten), eine gescheiterte Dienstsuche ohne Trennen, und disconnect, das nur bei einer
  // Trennmeldung wirklich schliesst. Darum: je Geraet nur EIN Verbindungsaufbau, bei jedem Fehler hart
  // aufraeumen (Plugin-disconnect UND OmegaBle.schliessen), und disconnect() immer nativ.
  const verbindetJe = new Map();
  function omegaSchliessen(deviceId) {
    if (!omegaBleVerfuegbar()) return Promise.resolve();
    return C.nativePromise('OmegaBle', 'schliessen', { deviceId }).catch(() => {});
  }
  function omegaAlleSchliessen() {
    if (!omegaBleVerfuegbar()) return Promise.resolve(null);
    return C.nativePromise('OmegaBle', 'alleSchliessen', {}).catch(() => null);
  }
  B.alleSchliessen = omegaAlleSchliessen;
  B.prioritaetHoch = (deviceId) =>
    ruf('requestConnectionPriority', { deviceId, connectionPriority: 1 }).catch(() => {});
  // ---- PRIORITAET JE ROLLE (v1.3.15, WIP) ------------------------------------------------
  // Zu Beginn der Startampel: gesteuerte Autos 'hoch', NPCs & Co. 'ausgewogen' (funkPrioritaetVorStart,
  // 90-ghosts.js). Zuerst ueber OmegaBle.prioritaetSetzen (neue APK, meldet ehrlich, warum etwas nicht
  // ging). FEATURE-ERKENNUNG ueber die Methodenliste, die Capacitor beim Start in PluginHeaders legt:
  // eine unbekannte Methode beantwortet Capacitor gar nicht (nur ein Log-Eintrag), das Promise bliebe
  // ewig offen. Fehlt die Methode (aeltere APK), geht dieselbe Anfrage ueber das Community-Plugin, das
  // requestConnectionPriority mit allen drei Android-Stufen kennt (0 BALANCED, 1 HIGH, 2 LOW_POWER).
  // Antwortet nie mit einem Fehler: { ok, grund, weg }.
  const PRIO_WERT = { hoch: 1, ausgewogen: 0, sparsam: 2 };
  let omegaPrioDa = null;
  function omegaPrioVerfuegbar() {
    if (omegaPrioDa === null) {
      try {
        const h = omegaBleVerfuegbar() && (C.PluginHeaders || []).find((p) => p && p.name === 'OmegaBle');
        omegaPrioDa = !!(h && Array.isArray(h.methods) && h.methods.some((m) => m && m.name === 'prioritaetSetzen'));
      } catch (e) { omegaPrioDa = false; }
    }
    return omegaPrioDa;
  }
  B.prioritaetSetzen = (deviceId, stufe) => {
    if (!deviceId || !Object.prototype.hasOwnProperty.call(PRIO_WERT, stufe)) {
      return Promise.resolve({ ok: false, grund: 'ungueltig', weg: '' });
    }
    const text = (e) => String((e && (e.message || e.code)) || e || 'Fehler');
    if (omegaPrioVerfuegbar()) {
      return C.nativePromise('OmegaBle', 'prioritaetSetzen', { deviceId: String(deviceId), stufe })
        .then((r) => ({ ok: !!(r && r.ok), grund: (r && r.grund) || '', weg: 'OmegaBle' }),
              (e) => ({ ok: false, grund: text(e), weg: 'OmegaBle' }));
    }
    return ruf('requestConnectionPriority', { deviceId: String(deviceId), connectionPriority: PRIO_WERT[stufe] })
      .then(() => ({ ok: true, grund: 'angenommen', weg: 'Plugin' }),
            (e) => ({ ok: false, grund: text(e), weg: 'Plugin' }));
  };
  B.schliessen = omegaSchliessen;
  // Haengende Verbindungen: vom System als verbunden gemeldete HYBRID-Autos, die nicht in der Garage stehen.
  // Erst trennen und schliessen; ist eines danach immer noch verbunden (Verbindung ohne eigenen Griff), einmal
  // kurz verbinden und sauber trennen. Rueckgabe: wie viele es waren.
  B.verwaisteTrennen = async (behalten) => {
    const keep = new Set((behalten || []).map(String));
    const liste = async () => {
      try {
        const v = await ruf('getConnectedDevices', { services: [] });
        return ((v && v.devices) || []).filter((d) => d && d.deviceId && !keep.has(String(d.deviceId))
          && String(d.name || '').indexOf('HYBRID') === 0);
      } catch (e) { return []; }
    };
    const erste = await liste();
    for (const d of erste) {
      await ruf('disconnect', { deviceId: d.deviceId, timeout: 2000 }).catch(() => {});
      await omegaSchliessen(d.deviceId);
    }
    for (const d of await liste()) {
      try {
        await ruf('connect', { deviceId: d.deviceId, timeout: 5000 });
        await ruf('disconnect', { deviceId: d.deviceId, timeout: 2000 });
      } catch (e) { /* nicht erreichbar */ }
      await omegaSchliessen(d.deviceId);
    }
    return erste.length;
  };

  class Gatt {
    constructor(geraet) {
      this.device = geraet; this.connected = false; this._dienste = null;
      // v1.5: woran 90-ghosts.js die Bruecke erkennt (ein echtes Web-Bluetooth-Geraet hat das nicht).
      this.omegaBruecke = true;
      // schonend: von aussen gesetzt (zweiter Versuch nach einem Fehlschlag). schonendAktiv: gilt fuer
      // die laufende Verbindung (auch wegen eines Gamepads).
      this.schonend = false; this.schonendAktiv = false;
    }
    get _pname() { return protoName(this.device.name, this.device.id); }
    async connect() {
      const id = this.device.id;
      const laeuft = verbindetJe.get(id);
      if (laeuft) {
        try { await laeuft; } catch (e) { /* der eigene Versuch folgt */ }
        if (this.connected) return this;
      }
      const p = this._verbinden();
      verbindetJe.set(id, p);
      try { return await p; } finally { if (verbindetJe.get(id) === p) verbindetJe.delete(id); }
    }
    async _aufraeumen() {
      const id = this.device.id;
      this.connected = false;
      this._dienste = null;
      clearTimeout(this._prio); clearTimeout(this._prioErst);
      await ruf('disconnect', { deviceId: id, timeout: 2000 }).catch(() => {});
      await omegaSchliessen(id);
      omegaLage.delete(id);
    }
    async _verbinden() {
      await starten();
      const id = this.device.id;
      // ---- SCHONEND VERBINDEN (v1.5, WIP) ----------------------------------------------
      // GEMELDET (Pixel 9, PS4-Controller): Lichter 3 s heller, dann getrennt. Anders als Chrome fragte
      // die App direkt nach dem Verbinden HIGH an, mitten in Dienstsuche und Abo, waehrend ein Bluetooth-
      // Controller am selben Funkchip haengt. Schonend heisst: SCHONEND_PAUSE_MS Pause vor der
      // Dienstsuche und KEINE Prioritaetsanfrage in den ersten 5 s. Gilt, wenn ein Gamepad anliegt, oder
      // wenn 90-ghosts.js es nach einem Fehlschlag verlangt (gatt.schonend, der zweite Versuch).
      let pad = false, mehrAutos = false;
      try { pad = !!padDa(); } catch (e) { pad = false; }
      try { mehrAutos = !!(B && typeof B.mehrereAutosAktiv === 'function' && B.mehrereAutosAktiv(id)); } catch (e) { mehrAutos = false; }
      this.schonendAktiv = !!this.schonend || pad || mehrAutos;
      this._pauseOffen = this.schonendAktiv;
      this._prioErstDran = false;
      clearTimeout(this._prioErst);
      if (this.schonendAktiv) {
        const grund = this.schonend ? 'zweiter Versuch' : (mehrAutos && pad ? 'Gamepad & weiteres Auto' : mehrAutos ? 'weiteres Auto aktiv' : 'Gamepad verbunden');
        proto(this._pname, 'schonend', grund);
      }
      if (!this.device._trennAbo) {
        this.device._trennAbo = C.addListener(PLUGIN, 'disconnected|' + id, () => {
          const war = this.connected;
          this.connected = false;
          this._dienste = null;
          if (war) proto(this._pname, 'getrennt (App)', this._verbundenAt ? 'nach ' + Math.round(performance.now() - this._verbundenAt) + ' ms' : '');
          this.device.dispatchEvent(new Event('gattserverdisconnected'));
        });
      }
      // Neue Verbindung, neue Dienste - eine alte (oder leere) Liste nie weiterverwenden.
      this._dienste = null;
      // v1.1.45 (Latenz): die Weg-Sperre gehoert zur alten Verbindung. GEMELDET: nach Neuverbinden war es
      // erst nach einer Runde wieder fluessig - die Sperre auf den langsamen Plugin-Weg lief noch.
      omegaLage.delete(id);
      try {
        await ruf('connect', { deviceId: id, timeout: 15000 });
      } catch (e) {
        await this._aufraeumen();
        throw e;
      }
      this.connected = true;
      this._verbundenAt = performance.now();
      // SCHNELLES VERBINDUNGSINTERVALL. Android waehlt sonst 30-50 ms, und der Sendetakt ist
      // 45 ms - dann faellt jedes zweite Paket auf das naechste Intervall. 1 = HIGH.
      // v1.5: NICHT MEHR HIER. Die Anfrage kam direkt nach dem Verbinden und lief damit in Dienstsuche
      // und Abo hinein. Jetzt erst PRIO_NACH_ABO_MS nach dem erfolgreichen Abo der Meldungen (_nachAbo),
      // schonend gar nicht in den ersten 5 s.
      // v0.10.4: EINMAL nachlegen, nach 5 s, statt alle 10 s. Jede Anfrage kann eine neue
      // Aushandlung des Verbindungsintervalls ausloesen - und waehrend der stockt der Funk
      // kurz. Alle zehn Sekunden war das ein regelmaessiger kleiner Haenger je Auto.
      // GEMELDET (Xbox/PS4-Controller): ist gleichzeitig ein Bluetooth-Gamepad gekoppelt,
      // reisst diese Nachverhandlung die Auto-Verbindung ab. Dann auslassen - die erste
      // HIGH-Anfrage reicht, und ohne Neuverhandlung bleibt der Funk stabiler.
      // v1.1.3 GEMELDET: "auf meinem alten Android-Handy stockt das Auto und reagiert kaum" (seit
      // 1.0.73). Mit Pad fiel diese Anfrage weg, und Android geht nach der Dienstsuche oft wieder auf
      // 30-50 ms zurueck - die 45-ms-Pakete stauten sich. Die Abrisse mit Xbox/PS4-Controller wurden
      // unter Windows gemeldet, wo diese Bruecke gar nicht laeuft. Also wieder immer nachlegen.
      clearTimeout(this._prio);
      // Latenz (WIP): uebernimmt die App die Stufe je Rolle (Schalter "Funkprioritaet beim Start" an, Auto der
      // Garage), fragt SIE nach 5 s an (funkPrioNachVerbinden, 90-ghosts.js): Spieler HIGH, NPCs BALANCED.
      // Sonst wie bisher HIGH. Vorher bekam hier jedes Auto blind HIGH, auch jeder NPC.
      this._prio = setTimeout(() => {
        if (!this.connected) return;
        const b = B;
        try { if (b && typeof b.prioNachVerbindenSelbst === 'function' && b.prioNachVerbindenSelbst(id)) return; }
        catch (e) { /* dann wie bisher */ }
        ruf('requestConnectionPriority', { deviceId: id, connectionPriority: 1 })
          .then(() => proto(this._pname, 'Priorität', 'HIGH angefragt (5 s nach dem Verbinden)'),
                (e) => proto(this._pname, 'Priorität', 'HIGH nach 5 s: ' + fehlerText(e)));
      }, 5000);
      return this;
    }
    // v1.5: die ERSTE HIGH-Anfrage einer Verbindung - einmal, PRIO_NACH_ABO_MS nach dem ersten
    // erfolgreichen Abo (Merkmal.startNotifications). Schonend entfaellt sie; dann fragt erst die
    // Nachforderung nach 5 s (oben bzw. funkPrioNachVerbinden in 90-ghosts.js).
    _nachAbo() {
      if (this._prioErstDran || !this.connected) return;
      this._prioErstDran = true;
      const id = this.device.id;
      if (this.schonendAktiv) {
        proto(this._pname, 'Priorität', 'keine Anfrage in den ersten 5 s (schonend)');
        return;
      }
      clearTimeout(this._prioErst);
      this._prioErst = planen(() => {
        if (!this.connected) return;
        ruf('requestConnectionPriority', { deviceId: id, connectionPriority: 1 })
          .then(() => proto(this._pname, 'Priorität', 'HIGH angefragt (1 s nach dem Abo)'),
                (e) => proto(this._pname, 'Priorität', 'HIGH nach dem Abo: ' + fehlerText(e)));
      }, PRIO_NACH_ABO_MS);
    }
    disconnect() {
      // v1.1.45: IMMER nativ trennen - auch wenn wir uns fuer getrennt halten (gescheiterter oder
      // abgelaufener Aufbau). Genau dann haelt das Plugin oft noch eine Verbindung, und das Auto leuchtet hell.
      const war = this.connected;
      const id = this.device.id;
      ruf('disconnect', { deviceId: id, timeout: 2000 }).catch(() => {}).then(() => omegaSchliessen(id));
      // Web Bluetooth meldet die Trennung auch dann, wenn man selbst trennt.
      this.connected = false;
      this._dienste = null;
      clearTimeout(this._prio); clearTimeout(this._prioErst);
      if (war) setTimeout(() => this.device.dispatchEvent(new Event('gattserverdisconnected')), 0);
    }
    async _laden() {
      if (!this._dienste) {
        // v1.5 schonend: einmal je Verbindung kurz warten, bevor die Dienste geholt werden.
        if (this._pauseOffen) {
          this._pauseOffen = false;
          proto(this._pname, 'Pause', SCHONEND_PAUSE_MS + ' ms vor der Dienstsuche (schonend)');
          await warten(SCHONEND_PAUSE_MS);
        }
        const r = await ruf('getServices', { deviceId: this.device.id });
        const liste = ((r && r.services) || []).map((s) => new Dienst(this.device, s));
        // v1.1.45: eine leere Liste nicht merken - sie kam aus einer noch laufenden Dienstsuche, und gemerkt
        // scheiterte danach jeder Versuch mit "Dienst nicht gefunden", bis die Seite neu lud.
        if (!liste.length) return liste;
        this._dienste = liste;
      }
      return this._dienste;
    }
    async getPrimaryService(u) {
      const d = (await this._laden()).find((s) => s.uuid === uuid(u));
      if (!d) throw new DOMException('Dienst ' + u + ' nicht gefunden', 'NotFoundError');
      return d;
    }
    async getPrimaryServices(u) {
      const alle = await this._laden();
      return u === undefined ? alle.slice() : alle.filter((s) => s.uuid === uuid(u));
    }
  }

  class Geraet extends EventTarget {
    constructor(id, name) {
      super();
      // Die Kennung ist hier die MAC-Adresse - anders als im Browser STABIL ueber Neustarts.
      // Gemerkte Autos (Name, Farbe) finden ihr Auto damit wieder.
      this.id = id;
      this.name = name || '';
      this.gatt = new Gatt(this);
    }
  }

  const bekannte = new Map();

  // FILTER: Web Bluetooth verknuepft mehrere Filter mit ODER, das Plugin kennt einen. Steht
  // irgendwo ein Namensanfang, gilt er allein (so findet es auch Autos, die ihren Dienst
  // nicht bewerben); sonst die Dienste.
  async function requestDevice(o) {
    await starten();
    o = o || {};
    const filter = o.filters || [];
    const praefix = (filter.find((f) => f.namePrefix) || {}).namePrefix;
    const name = (filter.find((f) => f.name) || {}).name;
    const opt = { optionalServices: (o.optionalServices || []).map(uuid) };
    if (praefix) opt.namePrefix = praefix;
    else if (name) opt.name = name;
    else if (!o.acceptAllDevices) {
      const d = [];
      filter.forEach((f) => (f.services || []).forEach((s) => d.push(uuid(s))));
      if (d.length) opt.services = d;
    }
    // NOCH VERBUNDEN VOM LETZTEN MAL. GEMELDET: "Wenn ich die App schliesse und oeffne,
    // zeigt das Auto an, es waere noch verbunden, ist es aber nicht. Und neu verbinden geht
    // dann auch nicht." Das Plugin schliesst seine Verbindungen nicht, wenn die App zugeht:
    // der Prozess lebt weiter, die alte Verbindung auch, nur die Seite ist neu und weiss
    // nichts davon. Das Auto haelt sich fuer verbunden, wirbt deshalb nicht mehr - und die
    // Suche findet es nie. Also zuerst nachsehen, ob das System ein passendes Auto schon
    // verbunden hat, und das direkt nehmen; connect() legt darueber eine neue, eigene
    // Verbindung an, und die Verbindung zum Auto selbst steht ja noch.
    if (praefix) {
      try {
        const v = await ruf('getConnectedDevices', { services: [] });
        const frei = ((v && v.devices) || []).find((d) => d && d.deviceId && d.name
          && d.name.indexOf(praefix) === 0
          && !(bekannte.get(d.deviceId) && bekannte.get(d.deviceId).gatt.connected));
        if (frei) {
          let g0 = bekannte.get(frei.deviceId);
          if (!g0) { g0 = new Geraet(frei.deviceId, frei.name); bekannte.set(frei.deviceId, g0); }
          return g0;
        }
      } catch (e) { /* aeltere Plugins oder ohne Recht: dann eben suchen */ }
    }
    let r;
    try {
      r = await ruf('requestDevice', opt);
    } catch (e) {
      // Wie im Browser: Abbruch der Auswahl ist ein NotFoundError.
      throw new DOMException(String((e && e.message) || e), 'NotFoundError');
    }
    let g = bekannte.get(r.deviceId);
    if (!g) { g = new Geraet(r.deviceId, r.name); bekannte.set(r.deviceId, g); }
    else if (r.name) g.name = r.name;
    return g;
  }

  // getAvailability fragt NICHT nach Rechten: ein Info-Screen braucht kein Bluetooth, und eine
  // Rechteabfrage beim Oeffnen der App waere fuer ihn nur laestig. Solange nicht gestartet
  // wurde, heisst es "vorhanden"; der erste Klick auf Verbinden fragt dann.
  async function getAvailability() {
    if (!bereit) return true;
    try {
      await bereit;
      const r = await ruf('isEnabled');
      return !!(r && r.value);
    } catch (e) { return false; }
  }

  const bt = new EventTarget();
  bt.requestDevice = requestDevice;
  bt.getAvailability = getAvailability;
  bt.getDevices = async () => Array.from(bekannte.values());
  // v1.1.3: ein bekanntes Auto ueber seine MAC-Adresse, ohne Auswahlfenster (fuer das
  // automatische Verbinden beim Start). connect() geht dann direkt auf die Adresse - ein Auto,
  // das gerade mit einem anderen Geraet verbunden ist, wirbt nicht und laeuft in die Zeitgrenze.
  bt.bekanntesGeraet = async (id, name) => {
    await starten();
    let g = bekannte.get(id);
    if (!g) { g = new Geraet(id, name || ''); bekannte.set(id, g); }
    return g;
  };
  return bt;
  }
  // Fuer den Selbsttest (Attrappe von Capacitor): baut die Bruecke, ohne navigator.bluetooth anzufassen.
  window.OMEGA_BRUECKE.bauen = brueckeBauen;

  const C = window.Capacitor;
  if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform()
      || typeof C.nativePromise !== 'function') return;
  window.OMEGA_APP = { nativ: true, plattform: C.getPlatform ? C.getPlatform() : 'android' };
  if (navigator.bluetooth) return;   // sollte ein WebView es einmal koennen: dann das echte
  const bt = brueckeBauen(C, window.OMEGA_BRUECKE);
  try {
    Object.defineProperty(navigator, 'bluetooth', { value: bt, configurable: true });
  } catch (e) { /* ohne Bluetooth bleibt die App ein Info-Screen */ }
})();

