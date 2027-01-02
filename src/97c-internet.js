  // ============================== INTERNET MULTIPLAYER (v1.8.105, WIP) ==============================
  //
  // BESTELLT: "Online racing: I want an online mode where each of the racers drives individually and sees each other's
  // times. That mode should work with all existing real and virtual things. Players should not have to share their IP
  // addresses [...]. For virtual racing, each player should be able to see the other but without collisions. For this,
  // the multiplayer button should have a third option "Internet Multiplayer", that is independent of the device."
  //
  // ---- WEG DER DATEN -----------------------------------------------------------------------------------------------
  // Kein direkter Kontakt zwischen den Geraeten (kein WebRTC): jedes Geraet spricht nur mit der Web-App der Online-Zeiten
  // (Apps Script, chOnline().url, Block RAUM in tools/challenges-apps-script.gs). So sieht kein Mitspieler eine
  // IP-Adresse, und es lernt auch keine neue Stelle etwas: Google sieht die Anfragen ohnehin schon (Online-Zeiten).
  // Ein "geheimer Hash im Repo" haette nichts verborgen, das Repo ist oeffentlich; der Umweg ueber den Server schon.
  // Der Server haelt alles nur im CacheService (1 h nach der letzten Aenderung weg), nie im Sheet.
  //
  // ---- ABLAUF ------------------------------------------------------------------------------------------------------
  // Raum erstellen -> 5 Zeichen Raumcode (ohne I, L, O, 0, 1). Beitreten mit dem Code. Wer erstellt, ist Host; ist er
  // 45 s still, wird der naechste Spieler Host (der Server entscheidet). Der Host setzt den Rennplan aus den eigenen
  // Renneinstellungen (mpPlanBauen wie im WLAN) und startet: der Server nennt eine Startzeit 15 s voraus in SEINER Uhr,
  // jedes Geraet rechnet sie mit dem Uhrversatz (kuerzester Hin- und Rueckweg, wie mpUhrProbe, aber ohne die 300-ms-Grenze:
  // ueber das Internet dauert ein Aufruf 0,5 bis 2 s) in die eigene Uhr um und laesst seine eigene Ampel laufen.
  // Im Rennen jede Sekunde ein Aufruf (eigener Stand rein, Raum raus), in der Lobby alle 3 s.
  // Gelb: das Feld `gelb` wie im WLAN (autoGelbMpFeld), dazu Gelb von Hand; auf echten Bahnen folgt die eigene Bahn ueber
  // denselben Weg wie im WLAN (autoGelb.fremd, 74b-autogelb.js). Virtuell: die Autos der anderen mit Namensschild, ohne Kollision (v1.8.136; imGeisterMalen,
  // aus vfSzeneMalen in 60d gerufen), nicht in VF.npcs, also kein NPC, keine Physik, keine Wertung.
  const IM_RAUM_STORE = 'omegasim-im-raum';
  const IM_JA_STORE = 'omegasim-im-zustimmung';
  const IM_TURN_STORE = 'omegasim-im-turn';   // v1.8.179: optionaler eigener TURN-Server (nur lokal)
  // v1.8.183 BESTELLT: "Can you now do a free GDPR compliant online multiplayer server for OmegaSim that works for real
  // car synchronization and virtual cars?" ("This must be free")
  const IM_CF_STANDARD_URL = 'https://omegasim-mp.omegasim.workers.dev';  // v1.8.191: kostenloser DSGVO-EU-WebSocket-Server (Cloudflare Workers + EU Durable Objects)
  const IM_CF_STORE = 'omegasim-im-cf-url';
  const IM_CF_POS_MS = 25;                     // 40 Hz virtuelle Positionsproben ueber Cloudflare EU WebSocket (< POS_RATE_MAX = 45)
  const IM_CF_ECHT_POS_MS = 45;                // ~22 Hz echtes Fahren (passend zum 45-ms-BLE-Takt)
  const IM_CF_ECHT_STILL_MS = 250;             // stehendes echtes Auto frisch halten
  const IM_CF_PING_MS = 2000;                  // Uhrabgleich und RTT alle 2 s
  const IM_CF_STAND_MS = 1000;                 // Rennstand und Lobby-Plan ueber WebSocket (0 HTTP-Polls)
  const IM_CF_CLOCK_WIN = 12;                  // gleitendes Fenster fuer den eigenen CF-Uhrabgleich
  const IM_CF_RECONN_MS = [500, 1000, 2000, 4000];
  const IM_CF_INIT_MS = 6000;                  // v1.8.194/v1.8.245: Initial-WebSocket-Timeout (inkl. IPv6->IPv4 Happy-Eyeballs)
  const IM_CF_OK_MS = 300000;                  // 5 min Positiv-Cache fuer erfolgreiche /ws-ping Pruefung
  const IM_CF_BLOCK_MS = 15000;                // v1.8.245: nur 15 s Cooldown bei fehlgeschlagener Probe (jeder Klick prueft frisch)
  const IM_CF_WS_PROBE_MS = 5500;              // v1.8.245: /ws-ping Budget > 2,3 s Happy-Eyeballs-Fallback (0 DO-Aufrufe)
  const IM_CF_HTTP_TIMEOUT_MS = 6000;          // v1.8.232/v1.8.245: Schutz vor haengenden HTTP-Anfragen ohne Fehlalarm bei Kaltstart
  const IM_CF_STANDBY_MS = 2000;               // v1.8.236: schneller Wechsel auf Apps Script, wenn ein Mitspieler hinter Firewall beitritt
  const IM_ZEICHEN = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const IM_CODE_LAENGE = 5;
  // v1.8.278 BESTELLT: "Taegliche Strecken sollten laenger sein im Multiplayer-Raum. Im Singleplayer-Raum ist die
  // Laenge ok. Multiplayer-Laenge: mindestens so lang wie die Fallback-Strecke, mit Pitstop."
  // SPIEGEL der Tagesstrecken des Servers (DAILY_TRACKS in tools/cf-multiplayer/src/index.js). Der Server waehlt die
  // Strecke und schickt den Code im Plan; der Client braucht die Liste nur fuer den Selbsttest (Laenge >= Balkonia,
  // Boxengasse B, Schluss, kreuzungsfrei). test_worker.mjs prueft, dass beide Listen gleich sind.
  const IM_TAGES_STRECKEN = [
    { c: 'SBRLGR3LGHLGLJR4G3R2', n: 'Balkonia 50 Kilometers' },
    { c: 'SRLGRGRLBHGLGLR3GRGJG4R2GR', n: 'Wellental' },
    { c: 'SLG2LHGRG2JR3GR2GL2GR2BHLG', n: 'Windrad' },
    { c: 'SG3R2GRGL2GLGR3G2BGR2LGRLRGRG', n: 'Hufeisenring' },
    { c: 'SRG2R2JGLRHLGRG2RBRGRJH', n: 'Kehrenwald' },
    { c: 'SG2RJGLG4R3GLGLJR2GLG2L2B', n: 'Langer Haken' },
    { c: 'SRGLR2LGHGL2BRGR2G2RJRGR2', n: 'Kurvenwerk' },
    { c: 'SGR2G2RJGLGRHLBRGRG3R2GJGHG', n: 'Ostbucht' },
    { c: 'SG2RGRBLGLHG2RG2JRHLGRGLR2', n: 'Uferweg' },
    { c: 'SRGRG2RGRJG2LHGRGLRG2HLGLBR', n: 'Zickzackhof' },
    { c: 'SRLRHLGJGRG3HGLGBR2GLRGR', n: 'Gabelberg' },
    { c: 'SGRLR2GLGHG2L2GR3GRGJBR3', n: 'Kiesbucht' },
    { c: 'SGR2LGLGHG2RG2JGRGBHG2LRLGR2', n: 'Pfeilspitze' }
  ];
  const IM_POLL_LOBBY_MS = 3000, IM_POLL_LOBBY_HOST_MS = 1500, IM_POLL_RENNEN_MS = 620, IM_POLL_VERSTECKT_MS = 5000, IM_POLL_FEHLER_MAX_MS = 10000;
  const IM_AKTIV_S = 20;             // so lange ohne Lebenszeichen: blass, zaehlt nicht fuer Ziel und Gelb
  // v1.8.155/v1.8.245: Probe alle 160 ms (4 Proben decken 640 ms > 620 ms Renntakt lueckenlos ab), plus frische Probe in imStandJetzt.
  const IM_PROBE_MS = 160;           // Positionsprobe im Rennen (bis zu 4 gehen je Aufruf mit)
  const IM_GEIST_GLAETTEN_S = 0.12;  // Nachfuehren der Querlage (Bildtakt)
  // v1.8.155: Hochrechnen (dead reckoning) statt Anzeige weit hinter der neuesten Probe, siehe imGeistZiel/imGeistSchritt.
  const IM_EXTRA_MIN_MS = 600, IM_EXTRA_MAX_MS = 4000;   // so weit ueber die neueste Probe hinaus wird hochgerechnet
  const IM_KORR_TAU_S = 0.22;        // Zeitkonstante der Korrektur zur hochgerechneten Lage (Relais/WLAN)
  // v1.8.171 BESTELLT: "Lag in multiplayer is still too high. Is there a way to reduce it to less than 100ms with the
  // current way multiplayer works?" / "30-80 ms ueber internet ist gut"
  const IM_P2P_KORR_TAU_S = 0.055;   // schnelle Laengskorrektur bei direktem WebRTC (55 ms)
  const IM_P2P_QUER_TAU_S = 0.035;   // schnelle Querglaettung bei direktem WebRTC (35 ms)
  const IM_P2P_LENK_TAU_S = 0.03;    // schnelle Lenkglaettung bei direktem WebRTC (30 ms)
  const IM_P2P_FRISCH_MS = 500;      // so lange nach einer direkten Probe gelten die schnellen Konstanten
  const IM_P2P_CLOCK_WIN = 12;       // gleitendes Fenster fuer den eigenen P2P-Uhrabgleich
  const IM_LENK_MAX = 0.6;           // rad: Lenkwinkel in der Probe (6 Bit, -31..31)
  const IM_START_MAX_MS = 30000;     // so lange hoechstens das Ladesymbol auf "Rennen fuer alle starten"
  // v1.8.162/v1.8.171/v1.8.175/v1.8.179: WebRTC-Stern (Host = Hub, Gaeste verbinden sich zum Host) + Server-Browser.
  // v1.8.179 BESTELLT: "Verbindung über server führt mehrfach zu Zeitüberschreitung (pc browser = host, handy apk = guest).
  // Bitte fixen, eine schnelle Verbindung ist auch wichtig für Multiplayer mit echten autos im echten fahren."
  const IM_RTC_STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const IM_RTC_SIG_TIMEOUT_MS = 20000; // Phase 1: Signalisierung (Offer/Answer ueber langsames Apps Script)
  const IM_RTC_ICE_TIMEOUT_MS = 15000; // Phase 2 (mit TURN): frisches Budget fuer ICE-Pruefung inkl. Relay-Allocation
  const IM_RTC_ICE_NO_TURN_MS = 5500;  // Phase 2 (ohne TURN, v1.8.240): STUN klappt in < 2,5 s oder wird durch VPN/CGNAT blockiert
  const IM_RTC_TIMEOUT_MS = IM_RTC_SIG_TIMEOUT_MS;
  const IM_RTC_GATHER_MS = 1200;       // v1.8.179: bis 1200 ms, loest aber frueh auf ~150 ms nach erstem srflx/relay
  const IM_RTC_GATHER_NACH_MS = 150;
  const IM_RTC_ICE_BATCH = 6;          // v1.8.175: hoechstens 6 Kandidaten je sig_send (immer sicher unter 4000 Byte)
  const IM_RTC_SIG_RETRY_MS = [350, 700, 1200];   // v1.8.175: Wiederholungen bei "zu schnell" oder Netzfehler
  const IM_P2P_POS_MS = 20;            // ~50 Hz Positionsproben ueber unzuverlaessigen Datenkanal (~2 KB/s)
  const IM_P2P_ECHT_POS_MS = 45;       // v1.8.179: echtes Fahren folgt dem ~45-ms-BLE-Takt (sofort bei Kachelwechsel)
  const IM_P2P_ECHT_STILL_MS = 250;    // v1.8.179: stehendes echtes Auto ohne Duplikat-Flut frisch halten
  const IM_P2P_PING_MS = 2000;         // Ping/Pong fuer Latenzanzeige und eigenen P2P-Uhrabgleich
  const IM_SIG_POLL_MS = 800;          // schneller Signalisierungs-Abruf waehrend des Verbindungsaufbaus
  const IM_BROWSER_MS = 7000;          // Server-Browser: alle 7 s auffrischen, solange offen; 0 wenn zu
  var IM_REJOIN_STORE = 'omegasim-im-rejoin';
  var IM_REJOIN_TTL_MS = 90 * 60000;
  const im = { an: false, code: '', pid: '', tok: '', name: '', raum: null, timer: null, laeuft: false, fehler: 0,
               proben: [], offset: 0, rennenNr: 0, rennen: null, endeNr: -1, host: '', posPuffer: [], posTimer: null,
               geister: {}, frageUmgehen: false, zuletztOk: 0, planTimer: null, gelbToast: '', status: '',
               uebernehmen: null, startLaeuft: false, startUhr: null, infoGesendet: '', stGesendet: '', planGesendet: '',
               ortVor: null, ortVorMap: {}, stUebernommen: '', stHinweisCode: '', stPopupGefragt: '', stAbgelehnt: '', eigenVorher: null,
               letzteServerZeit: 0, letzteServerLokal: 0, meisterStand: null, meisterStandId: 0,
               druck: null, fotoVor: '', fotoVorText: '', foto: { ver: 0, daten: '', sendet: false, laedt: false, fehler: '', wartenBis: 0 } };   // v1.9.31: Raum auf Ausdruck (97bz-raum-ausdruck.js)

  function imRejoinLesen(code, raceNr) {
    try {
      const roh = localStorage.getItem(IM_REJOIN_STORE);
      if (!roh) return null;
      const d = JSON.parse(roh);
      if (!d || typeof d !== 'object') return null;
      if (Date.now() - (Number(d.savedAt) || 0) > IM_REJOIN_TTL_MS) { localStorage.removeItem(IM_REJOIN_STORE); return null; }
      if (code && d.code !== code) return null;
      if (raceNr !== undefined && Number(raceNr) > 0 && Number(d.raceNr) !== Number(raceNr)) return null;
      return d;
    } catch (e) { return null; }
  }
  function imRejoinLoeschen() {
    try { localStorage.removeItem(IM_REJOIN_STORE); } catch (e) { /* privat */ }
  }
  function imRejoinKey(code) {
    const alt = imRejoinLesen(code);
    if (alt && alt.rkey) return String(alt.rkey);
    return 'rk' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);
  }
  function imRejoinSpeichern(abgebrochen) {
    if (!im.an || !im.code || !im.rennen || !im.rennen.nr || imIstHost()) return;
    if (typeof raceLapTimes === 'undefined') return;
    try {
      const rkey = imRejoinKey(im.code);
      const extraCars = [];
      if (typeof garage !== 'undefined' && Array.isArray(garage)) {
        for (const c of garage) {
          if (!c || c === playerCar || c.role === 'safetycar' || c.role === 'reinig' || c.role === 'online') continue;
          const laps = (c.race && Array.isArray(c.race.laps)) ? c.race.laps.map((l) => ({ lap: l.lap, ms: l.ms, off: l.off || 0 })) : [];
          if (!laps.length && !(c.race && c.race.bahnStat)) continue;
          extraCars.push({
            deviceId: c.device ? String(c.device.id) : '',
            role: c.role || 'none',
            laps,
            vorlauf: (c.race && Number(c.race.vorlauf)) || 0,
            bahnStat: c.race && c.race.bahnStat ? {
              fehllesRunden: c.race.bahnStat.fehllesRunden | 0,
              gepruefteRunden: c.race.bahnStat.gepruefteRunden | 0,
              timeOn: c.race.bahnStat.timeOn || 0,
              timeOff: c.race.bahnStat.timeOff || 0,
            } : null,
          });
        }
      }
      const snap = {
        code: im.code,
        raceNr: im.rennen.nr | 0,
        pid: im.pid,
        tok: im.tok,
        rkey,
        cf: imCf.aktiv ? imCf.url : '',
        savedAt: Date.now(),
        abgebrochen: !!abgebrochen,
        laps: raceLapTimes.map((l, i) => ({ lap: l && l.lap ? l.lap : i + 1, ms: Number(l && l.ms) || 0 })).filter((l) => l.ms > 0),
        vorlauf: typeof raceVorlaufMs === 'number' ? raceVorlaufMs : 0,
        pitDone: typeof racePitDone === 'number' ? racePitDone : 0,
        lapEvents: typeof raceLapEvents !== 'undefined' && Array.isArray(raceLapEvents) ? raceLapEvents.slice() : [],
        sektoren: typeof sectorHistory !== 'undefined' && Array.isArray(sectorHistory) ? sectorHistory.slice() : [],
        besteMs: im.rennen.besteMs || 0,
        besteAuto: im.rennen.besteAuto || '',
        bahnStat: typeof bahnStatP1Snapshot === 'function' ? bahnStatP1Snapshot() : null,
        extraCars,
      };
      localStorage.setItem(IM_REJOIN_STORE, JSON.stringify(snap));
    } catch (e) { /* Speicher voll / privat */ }
  }
  const imP2p = { gen: 0, hostPid: '', peers: {}, pendingIce: {}, serverIce: [], grund: '', posMs: IM_P2P_POS_MS, posTimer: null, sigTimer: null, sigLaeuft: false,
                  pingTimer: null, burstTimers: [], autoRetryTimer: null, retryDone: false, hostP2pSet: {}, aktiv: true, rtcCtor: null,
                  clockProben: [], clockOff: 0, clockReady: false, clockRtt: null, lastPosSendAt: 0, lastVfOrtAt: 0,
                  lastEchtSendAt: 0, lastEchtV: null, lastEchtAbseits: false, lastEchtLicht: null,
                  hudBadgeAt: 0, hudBadgeTxt: '', hudBadgeKl: '', raceBadgeTxt: '', raceBadgeKl: '' };
  const imCf = { aktiv: false, url: '', ws: null, state: 'off', wsCtor: null, clockProben: [], clockOff: 0, clockReady: false,
                 rtt: null, posTimer: null, pingTimer: null, standTimer: null, burstTimers: [], reconnTimer: null, reconnTry: 0,
                 lastPosSendAt: 0, lastVfOrtAt: 0, lastEchtSendAt: 0, lastEchtV: null, lastEchtAbseits: false, lastEchtLicht: null, lastStandKey: '', lastInfoKey: '',
                 geschlossen: false, fallbackToastAt: 0,
                 hatteOpen: false, initTimer: null, initFallback: null, lastCloseCode: 0,
                 wsBlockiertBis: 0, wsOkBis: 0, wsProbeLaeuft: null, standby: null };
  const IM_BROWSER_LADE_MS = 2000;
  const imBrowser = { timer: null, laeuft: false, raeume: [], zuletzt: 0, fehler: '', ladeBis: 0, ladeTimer: null };

  // ---- Reine Helfer (Selbsttests) ----------------------------------------------------------------------------------
  function imCodeGueltig(c) {
    return typeof c === 'string' && c.length === IM_CODE_LAENGE && c.split('').every((z) => IM_ZEICHEN.indexOf(z) >= 0);
  }
  // Eingabe aufraeumen: Grossbuchstaben, Leerzeichen und Striche weg. Verwechselbare Zeichen sind im Code nie dabei, also
  // wird nichts geraten (ein O bleibt ungueltig).
  function imCodeNorm(s) {
    const c = String(s || '').toUpperCase().replace(/[\s\-_.]/g, '');
    return imCodeGueltig(c) ? c : '';
  }
  function imEsc(x) { return String(x === undefined || x === null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
  // Uhrversatz zur Server-Uhr: Probe mit dem kuerzesten Weg der letzten 10. Ueber das Internet sind Wege von 0,5-2 s
  // normal; der Fehler ist die halbe Asymmetrie des Weges (Google leitet die Antwort um, also eher spaet).
  function imUhrProbe(t0, t1, zeit) {
    if (!Number.isFinite(zeit)) return;
    const weg = t1 - t0;
    const maxWeg = im.proben.length ? 10000 : 30000;
    if (!(weg >= 0) || weg > maxWeg) return;
    im.proben.push({ weg, off: zeit - (t0 + t1) / 2 });
    if (im.proben.length > 10) im.proben.shift();
    im.offset = im.proben.reduce((a, x) => (x.weg < a.weg ? x : a)).off;
  }
  function imServerJetzt() { return Date.now() + im.offset; }
  // v1.8.236: Sprungfreie Server-Uhr waehrend eines laufenden Rennens (am Rennen gespeichert, kein Zustand zwischen Rennen):
  // gleicht Schwankungen von im.offset durch asymmetrische HTTP-Antworten sanft mit max. 50 ms/s aus statt hart zu springen.
  function imRennenServerJetzt() {
    const now = Date.now(), ziel = im.offset, r = im.rennen;
    if (!im.an || !r) return now + ziel;
    if (!Number.isFinite(r.uhrOff) || Math.abs(ziel - r.uhrOff) > 5000) {
      r.uhrOff = ziel;
      r.uhrAt = now;
      return now + ziel;
    }
    const dt = Math.max(0, Math.min(2, (now - (r.uhrAt || now)) / 1000));
    r.uhrAt = now;
    const diff = ziel - r.uhrOff, maxStep = 50 * dt;
    if (Math.abs(diff) <= maxStep) r.uhrOff = ziel;
    else r.uhrOff += Math.sign(diff) * maxStep;
    return now + r.uhrOff;
  }
  // v1.8.171: Eigener P2P-Uhrabgleich gegen die Host-Uhr (Date.now() des Hosts), voellig getrennt von den
  // Apps-Script-HTTP-Abrufen (im.offset). Nutzt nur die kuerzesten P2P-Umlaufzeiten (RTT), also +-2 bis 10 ms genau.
  function imP2pClockProbe(t0, t1, hts) {
    if (!Number.isFinite(hts)) return false;
    const rtt = t1 - t0;
    if (!(rtt >= 0) || rtt > 2000) return false;
    imP2p.clockProben.push({ rtt, off: hts - (t0 + t1) / 2 });
    if (imP2p.clockProben.length > IM_P2P_CLOCK_WIN) imP2p.clockProben.shift();
    let best = imP2p.clockProben[0];
    for (let i = 1; i < imP2p.clockProben.length; i++) if (imP2p.clockProben[i].rtt < best.rtt) best = imP2p.clockProben[i];
    let sum = 0, cnt = 0;
    for (let i = 0; i < imP2p.clockProben.length; i++) {
      if (imP2p.clockProben[i].rtt <= best.rtt + 6) { sum += imP2p.clockProben[i].off; cnt++; }
    }
    imP2p.clockOff = cnt ? sum / cnt : best.off;
    imP2p.clockReady = true;
    imP2p.clockRtt = Math.round(best.rtt);
    return true;
  }
  function imP2pJetzt() {
    if (imCf.aktiv) return imCfJetzt();
    if (imIstHost()) return Date.now();
    return imP2p.clockReady ? Date.now() + imP2p.clockOff : Date.now();
  }
  function imAktiv(p) { return !(p && Number.isFinite(p.alter) && p.alter > IM_AKTIV_S); }
  // Der Stand eines Spielers zaehlt nur fuer das laufende Rennen (Feld r = Rennnummer).
  function imStandVon(p, nr) { return p && p.s && String(p.s.r) === String(nr) ? p.s : null; }
  function imIstTraining(modus) { return modus === 'practice' || modus === 'qualifying'; }
  function imAutoKurzName(idOderName, istVirt) {
    const raw = String(idOderName || '').trim();
    if (!raw) return '';
    if (istVirt && typeof vfAutoName === 'function') {
      const n = vfAutoName(raw);
      if (n && n !== raw) return n;
    }
    return raw;
  }
  function imAktuellesAutoId() {
    try {
      const virt = (typeof vfAktiv === 'function' && vfAktiv()) || (typeof fahrModusVirtuell === 'function' && fahrModusVirtuell());
      if (virt && typeof vfAutoWahl === 'function') {
        if (typeof VF !== 'undefined' && VF.aktiv && VF.hubschrauber) {
          const w = vfAutoWahl();
          if (typeof vfIstLuftId === 'function' && vfIstLuftId(w)) return w;
          return VF.flieger && typeof VF_FLUGZEUG !== 'undefined' ? VF_FLUGZEUG
            : (typeof VF_HELIKOPTER !== 'undefined' ? VF_HELIKOPTER : w);
        }
        return vfAutoWahl();
      }
      if (typeof playerCar !== 'undefined' && playerCar) {
        return typeof garageLabel === 'function' ? String(garageLabel(playerCar) || '').slice(0, 32)
          : String(carModellWert(playerCar.modellId) || '').slice(0, 32);
      }
    } catch (e) { /* egal */ }
    return '';
  }
  function imStandAutoAktualisieren(besteMs) {
    if (!im.rennen) return imAktuellesAutoId();
    const aktuell = imAktuellesAutoId();
    if (Number.isFinite(besteMs) && besteMs > 0) {
      if (!im.rennen.besteMs || besteMs < im.rennen.besteMs) {
        im.rennen.besteMs = besteMs;
        im.rennen.besteAuto = aktuell;
      }
      return im.rennen.besteAuto || aktuell;
    }
    return im.rennen.besteAuto || aktuell;
  }
  // Prueft, ob sich die gefahrenen Fahrzeuge in einer Rangliste unterscheiden (mind. 2 verschiedene Autos).
  function imAutosUnterscheiden(zeilen) {
    const gesehen = new Set();
    for (const z of (zeilen || [])) {
      const a = String((z && z.auto) || '').trim();
      if (a) gesehen.add(a);
      if (gesehen.size >= 2) return true;
    }
    return false;
  }
  // Rangliste aus Sicht dieses Geraets: Spieler auf derselben Strecke (Schluessel sk) werden gewertet, die anderen stehen
  // darunter mit "andere Strecke" (Zeiten nicht vergleichbar). Rennen: Runden, dann Gesamtzeit; Training/Qualifying:
  // beste Runde. Abstand zum Ersten in s, bei weniger Runden in Runden.
  function imStandZeilen(spieler, meinSk, modus, nr, meinPid, extraAutos) {
    const hatExtra = Array.isArray(extraAutos) && extraAutos.length > 0;
    const nurZusatzByPid = {};
    const spielerByPid = {};
    if (hatExtra) {
      for (const a of extraAutos) {
        if (a && a.pid !== undefined && a.nurZusatz) nurZusatzByPid[String(a.pid)] = true;
      }
    }
    const zeilen = [];
    (spieler || []).forEach((p, i) => {
      if (hatExtra && p && p.pid !== undefined) spielerByPid[String(p.pid)] = { p, ord: i * 16 };
      const s = imStandVon(p, nr) || {};
      if (hatExtra && p && p.pid !== undefined && nurZusatzByPid[String(p.pid)] && !(s.n > 0 || s.f)) return;
      const info = p.info || {};
      const istV = info.m === 'v';
      const autoRoh = s.a || info.a || '';
      const nichtAuto = istV && imGeistIstFlug({ auto: autoRoh });
      zeilen.push({
        pid: p.pid, name: p.name || '?', m: istV ? 'v' : 'r', ich: p.pid === meinPid,
        auto: imAutoKurzName(autoRoh, istV), nichtAuto,
        anders: !(meinSk && info.sk && info.sk === meinSk), n: nichtAuto ? 0 : (s.n || 0), z: nichtAuto ? null : (Number.isFinite(s.z) ? s.z : null),
        l: nichtAuto ? null : (Number.isFinite(s.l) ? s.l : null), b: nichtAuto ? null : (Number.isFinite(s.b) ? s.b : null), f: !nichtAuto && !!s.f, g: !nichtAuto && !!s.g,
        aktiv: imAktiv(p), ord: hatExtra ? i * 16 : i, rang: null, abstand: nichtAuto ? t('ohne Wertung') : '',
      });
    });
    if (hatExtra) {
      extraAutos.forEach((a, idx) => {
        if (!a || a.pid === undefined) return;
        const eintrag = spielerByPid[String(a.pid)];
        if (!eintrag || !eintrag.p) return;
        const p = eintrag.p;
        const info = p.info || {};
        const istV = info.m === 'v';
        const autoNm = String(a.name || '').trim() || ('Auto ' + ((a.slot || 0) + 1));
        zeilen.push({
          pid: p.pid, name: p.name || '?', m: istV ? 'v' : 'r', ich: p.pid === meinPid,
          auto: autoNm, zusatzAuto: true,
          anders: !(meinSk && info.sk && info.sk === meinSk),
          n: Number(a.runden) || 0,
          z: a.summe > 0 ? a.summe : null,
          l: a.letzte > 0 ? a.letzte : null,
          b: a.beste > 0 ? a.beste : null,
          f: !!a.fertig, g: false,
          aktiv: p.pid === meinPid || imAktiv(p),
          ord: eintrag.ord + 1 + ((a.slot !== undefined ? a.slot : idx) & 15),
          rang: null, abstand: '',
        });
      });
    }
    const nachZeit = (a, b) => (a === null ? Infinity : a) - (b === null ? Infinity : b);
    const ordnen = imIstTraining(modus)
      ? (a, b) => nachZeit(a.b, b.b) || a.ord - b.ord
      : (a, b) => (b.n - a.n) || nachZeit(a.z, b.z) || a.ord - b.ord;
    const gleich = zeilen.filter((z) => !z.anders && !z.nichtAuto).sort(ordnen);
    const unbewertet = zeilen.filter((z) => !z.anders && z.nichtAuto);
    const andere = zeilen.filter((z) => z.anders).sort(ordnen);
    const erster = gleich[0];
    gleich.forEach((z, i) => {
      z.rang = i + 1;
      if (!i) return;
      if (imIstTraining(modus)) { if (z.b !== null && erster.b !== null) z.abstand = '+' + ((z.b - erster.b) / 1000).toFixed(3); }
      else if (z.n < erster.n) z.abstand = '+' + (erster.n - z.n) + ' ' + t('Rd.');
      else if (z.z !== null && erster.z !== null) z.abstand = '+' + ((z.z - erster.z) / 1000).toFixed(3);
    });
    return gleich.concat(unbewertet, andere);
  }
  // Das erste fremde Gelb im Raum (aktiver Spieler, laufendes Rennen): { feld, name } oder null.
  function imGelbAusRaum(raum, meinPid, nr) {
    for (const p of ((raum && raum.spieler) || [])) {
      if (!p || p.pid === meinPid || !imAktiv(p)) continue;
      const s = imStandVon(p, nr);
      if (s && s.g) return { feld: String(s.g), name: String(p.name || '') };
    }
    return null;
  }
  // Das eigene Gelb fuer den Stand: automatisch (autoGelbMpFeld, wie im WLAN) oder von Hand (Rennleitung).
  // Ein uebernommenes fremdes Gelb wird nie weitergemeldet (autoGelb.phase 'gelb' mit leerer Liste -> '').
  function imGelbFeld() {
    const auto = typeof autoGelbMpFeld === 'function' ? autoGelbMpFeld() : '';
    if (auto) return auto;
    const vonHand = typeof flagState !== 'undefined' && flagState === 'yellow'
      && typeof autoGelb !== 'undefined' && autoGelb.phase === 'aus'
      && typeof raceState !== 'undefined' && (raceState === 'racing' || raceState === 'finishing');
    return vonHand ? '0|||' + String(im.name || '').replace(/\|/g, ' ').slice(0, 30) : '';
  }
  function imGelbAktiv() { return im.an && !!im.rennen; }

  // ---- Proben: Format, Empfang (v1.8.155, unabhaengig vom Weg) -----------------------------------------------------
  // v1.8.155 BESTELLT: "Ich habe einen Lag von ca. 4 Sekunden zwischen den Autos beim Multiplayer [...]. Das andere Auto
  // soll einen möglichst kleinen Lag haben. Außerdem sollten die Räder richtig lenken und das Bremslicht und richtige Licht
  // (z. B. auch Lichthupe) gut synchronisiert werden."
  // Eine Probe ist das Feld [t, v, q, k]:
  //   t  Zeit in der Uhr der Quelle (Internet: Server-Uhr, WLAN: Host-Uhr), ms
  //   v  Ort auf der Runde, auf 3 Stellen gerundet (virtuell: Anteil 0..1, echt: Teil + Anteil im Teil, Periode = Teilezahl)
  //   q  Querlage in Einheiten (virtuell), 2 Stellen
  //   k  (neu, ganze Zahl; alte Fassungen lesen nur t, v, q und uebergehen k) =
  //        Schalter (Bit 0 Bremslicht, 1 Licht, 2 Lichthupe, 3 faehrt rueckwaerts, 4 = k gueltig)
  //      + 32 * (Lenkung + 32)        Lenkwinkel in 31steln von IM_LENK_MAX (-31..31)
  //      + 2048 * (Rest + 50)         feiner Ort: v - gerundetes v in 1e-5 Runden (-50..50)
  //      + 262144 * Tempo             Runden je s mal 1e5 (0..131071, also Runden ab 0,77 s)
  //      + 34359738368 * Richtung     v1.8.245/v1.8.249: Gierwinkel dh (-180..+180 Grad -> 1..254; 0 = ohne; 255 = echtes Auto neben der Bahn)
  // Das Apps Script (raumStand) laesst 4 Zahlen je Probe durch und rundet auf 3 Nachkommastellen; ganze Zahlen bis ~8,8e12
  // (k * 1000 < Number.MAX_SAFE_INTEGER) bleiben ohne Rundungsverlust heil, es braucht KEIN neues Skript.
  const IM_FLUG_Z_SCHRITT = 0.35;   // v1.8.265: 9-Bit-Hoehe (0..511 -> 0..178,85 Einheiten) fuer Hubschrauber & Flugzeug
  const IM_FLUG_Z_SCHRITT_OW = 1.85; // Costa Corsa Open World & Infinite Autobahn: 511 * 1,85 ~ 945 Einheiten (~512 m AGL/ASL)
  const IM_AB_SPAN_M = 1000;         // Infinite Autobahn (A7): 1 km je v-Einheit (1e-5 => 1 cm Aufloesung, linear unbegrenzt)
  const IM_AB_STD_SEED = 7007007;    // Deterministischer Standard-A7-Seed fuer Mehrspieler-Raeume
  function imFlugZSchritt() {
    return (typeof VF !== 'undefined' && VF && ((VF.frei && VF.frei.openWorld) || VF.autobahn)) ? IM_FLUG_Z_SCHRITT_OW : IM_FLUG_Z_SCHRITT;
  }
  function imGeistIstFlug(g) {
    return !!(g && ((typeof vfIstLuftId === 'function' && vfIstLuftId(g.auto))
      || (typeof VF_HELIKOPTER !== 'undefined' && g.auto === VF_HELIKOPTER)
      || (typeof VF_FLUGZEUG !== 'undefined' && g.auto === VF_FLUGZEUG)));
  }
  function imSampleEncode(s) {
    const v = Number(s && s.v) || 0, v3 = Math.round(v * 1000) / 1000;
    let fl, lenkSlot;
    if (s && s.flug) {
      const zCode = Math.max(0, Math.min(511, Math.round((Number(s.z) || 0) / imFlugZSchritt())));
      fl = (zCode & 7) | (Number(s.rate) < 0 ? 8 : 0) | 16;
      lenkSlot = (zCode >> 3) & 63;
    } else {
      fl = (s.br ? 1 : 0) | (s.li ? 2 : 0) | (s.fl ? 4 : 0) | (Number(s.rate) < 0 ? 8 : 0) | 16;
      const lenk = Number.isFinite(s.lenk) ? Math.max(-31, Math.min(31, Math.round(s.lenk / IM_LENK_MAX * 31))) : 0;
      lenkSlot = lenk + 32;
    }
    const rest = Math.max(-50, Math.min(50, Math.round((v - v3) * 1e5)));
    const tempo = Math.max(0, Math.min(131071, Math.round(Math.abs(Number(s.rate) || 0) * 1e5)));
    const dhCode = (s && s.abseits) ? 255 : (Number.isFinite(s && s.dh)
      ? Math.max(1, Math.min(254, Math.round(((((s.dh % 360) + 540) % 360 - 180) + 180) / 360 * 253) + 1))
      : 0);
    return [Math.round(Number(s.t) || 0), v3, Math.round((Number(s.q) || 0) * 100) / 100,
      fl + 32 * lenkSlot + 2048 * (rest + 50) + 262144 * tempo + 34359738368 * dhCode];
  }
  // Gegenstueck: { t, v, q, mehr, br, li, fl, lenk (rad), rate (Runden je s, rueckwaerts negativ), dh, hatDh, abseits, z }. Ohne k (alte Fassung)
  // ist mehr false, Licht an, keine Bremse, Lenkung 0 und rate null (dann aus den Proben). Kaputt: null.
  function imSampleDecode(a) {
    if (!Array.isArray(a)) return null;
    const t = Number(a[0]), v = Number(a[1]), q = Number(a[2]);
    if (!Number.isFinite(t) || !Number.isFinite(v)) return null;
    const s = { t, v, q: Number.isFinite(q) ? q : 0, mehr: false, br: false, li: true, fl: false, lenk: 0, rate: null, dh: 0, hatDh: false, abseits: false, z: 0 };
    const k = Number(a[3]);
    if (!Number.isFinite(k) || k < 16 || k > 9e12 || Math.floor(k) !== k || !((k % 32) & 16)) return s;
    const fl = k % 32;
    const lenkSlot = Math.floor(k / 32) % 64;
    s.mehr = true;
    s.br = !!(fl & 1); s.li = !!(fl & 2); s.fl = !!(fl & 4);
    s.lenk = (lenkSlot - 32) / 31 * IM_LENK_MAX;
    s.z = ((fl & 7) | (lenkSlot << 3)) * imFlugZSchritt();
    s.v = v + (Math.floor(k / 2048) % 128 - 50) / 1e5;
    s.rate = (Math.floor(k / 262144) % 131072) / 1e5 * ((fl & 8) ? -1 : 1);
    const dhCode = Math.floor(k / 34359738368) % 256;
    if (dhCode === 255) {
      s.abseits = true;
    } else if (dhCode > 0) {
      s.hatDh = true;
      s.dh = (dhCode - 1) / 253 * 360 - 180;
    }
    return s;
  }
  // DER Einstieg fuer neue Proben eines Mitspielers (Internet, WLAN, spaeter ein direkter Weg): proben = entschluesselte
  // Proben (imSampleDecode), periode wie bei imGeistProbe, jetzt = Uhr der Quelle beim Eintreffen (fuer die Verspaetung).
  // Gibt true zurueck, wenn mindestens eine neue dabei war.
  function imGeistFuettern(g, proben, periode, jetzt) {
    let neu = null, flNeu = false;
    const istFlug = imGeistIstFlug(g);
    for (const s of (proben || [])) {
      if (!s || !imGeistProbe(g, s.t, s.v, s.q, periode)) continue;
      const p = g.proben[g.proben.length - 1];
      p.r = Number.isFinite(s.rate) ? s.rate * (g.periode > 0 ? g.periode : 1) : null;   // in Einheiten von v je s
      p.z = (s.mehr && Number.isFinite(s.z)) ? Math.max(0, s.z) : 0;
      p.br = !istFlug && !!(s.mehr && s.br);
      p.abseits = !istFlug && !!(s.mehr && s.abseits);
      if (g.periode >= 3 && typeof eoStilProbe === 'function') eoStilProbe(g, g.proben.length > 1 ? g.proben[g.proben.length - 2] : null, p);
      if (!istFlug && s.mehr && s.fl) flNeu = true;
      neu = s;
    }
    if (!neu) return false;
    g.mehr = !!neu.mehr;
    if (neu.mehr) {
      g.br = !istFlug && neu.br; g.li = !istFlug && neu.li; g.fl = !istFlug && neu.fl; g.lenkZiel = istFlug ? 0 : neu.lenk;
      g.hatDh = !!neu.hatDh;
      g.dhZiel = neu.hatDh ? neu.dh : 0;
      g.abseits = !istFlug && !!neu.abseits;
      if (flNeu) g.flBis = performance.now() + (typeof FLASH_MS !== 'undefined' ? FLASH_MS : 920);
    } else {
      g.abseits = false;
    }
    if (Number.isFinite(jetzt)) imGeistLag(g, jetzt - g.proben[g.proben.length - 1].t);
    return true;
  }
  // Licht eines Mitspielers jetzt: Licht an/aus, mit Lichthupe im selben Takt wie am eigenen Auto (vfLichtMitHupe).
  // Alte Fassung ohne Angaben: wie bisher an (wie ein NPC).
  function imGeistLicht(g, jetzt) {
    if (!g.mehr) return true;
    const tJetzt = jetzt === undefined ? performance.now() : jetzt;
    const flAn = jetzt !== undefined ? !!g.fl : tJetzt < (g.flBis || 0);
    if (!flAn) return !!g.li;
    const per = typeof FLASH_PERIOD_MS !== 'undefined' ? FLASH_PERIOD_MS : 350, an = typeof FLASH_ON_MS !== 'undefined' ? FLASH_ON_MS : 220;
    return (tJetzt % per) < an ? !g.li : !!g.li;
  }
  // v1.8.171/v1.8.175: Momentanes Vorwaertstempo in Runden/s direkt aus der virtuellen Fahrphysik (projiziert auf die
  // Streckentangente), ohne Nachlauf durch Differenzenbildung oder EMA-Glaettung. Nutzt vorrangig die exakte gemessene
  // Weltgeschwindigkeit VF.vxW/VF.vyW aus vfSpielerSchritt (stimmt in allen Physikmodi, Rueckwaertsgang, Massstab, Stoessen).
  function imVfTempoRate(ort) {
    if (typeof VF === 'undefined' || !VF.aktiv) return null;
    if (VF.autobahn && typeof vfAbWeltZuSpline === 'function') {
      const sp = vfAbWeltZuSpline(VF.x, VF.y);
      if (!sp) return null;
      const hSp = sp.hDeg !== undefined ? sp.hDeg : (sp.roadH !== undefined ? sp.roadH : (sp.h || 0));
      const hr = hSp * Math.PI / 180;
      const tx = Math.sin(hr), ty = -Math.cos(hr);
      let vxW = 0, vyW = 0;
      if (Number.isFinite(VF.vxW) && Number.isFinite(VF.vyW) && VF.vWAt && (Date.now() - VF.vWAt) < 500) {
        vxW = VF.vxW; vyW = VF.vyW;
      } else if (VF.hubschrauber) {
        if (VF.flieger && VF.flug && Array.isArray(VF.flug.v)) { vxW = VF.flug.v[0] || 0; vyW = VF.flug.v[2] || 0; }
        else if (VF.flug) { vxW = VF.flug.vx || 0; vyW = VF.flug.vy || 0; }
      }
      const sc = (typeof VF_AB_MASSSTAB === 'number' && VF_AB_MASSSTAB > 0) ? VF_AB_MASSSTAB : 1.845;
      return ((vxW * tx + vyW * ty) / sc) / IM_AB_SPAN_M;
    }
    if (VF.frei && VF.frei.openWorld) {
      return (VF.vxW || 0) / (4400 * (VF.frei.massstab || 1.845));
    }
    if (!VF.pts || !VF.pts.length) return null;
    const P = VF.pts, N = VF.nrm, n = P.length, i0 = ((VF.idx || 0) % n + n) % n;
    if (!P[i0]) return null;
    const B = imBogen(P);
    if (!(B.runde > 0)) return null;
    const o = ort || (N ? imVfOrt() : null);
    let j = i0;
    if (o && N && N[i0]) {
      const p = imPfadPunkt(B, P, N, o.v * B.runde);
      if (p && P[p.j]) j = p.j;
    }
    const a = P[j], b = P[(j + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
    const tx = dx / L, ty = dy / L;
    let vxW = 0, vyW = 0;
    if (Number.isFinite(VF.vxW) && Number.isFinite(VF.vyW) && VF.vWAt && (Date.now() - VF.vWAt) < 500) {
      vxW = VF.vxW; vyW = VF.vyW;
    } else if (VF.hubschrauber) {
      if (VF.flieger && VF.flug && Array.isArray(VF.flug.v)) {
        vxW = VF.flug.v[0] || 0; vyW = VF.flug.v[2] || 0;
      } else if (VF.flug) {
        vxW = VF.flug.vx || 0; vyW = VF.flug.vy || 0;
      }
    } else {
      let vE = 0, rich = (VF.h || 0) * Math.PI / 180;
      const rs = typeof REAL_SCALE !== 'undefined' && REAL_SCALE > 0 ? REAL_SCALE : 1;
      const upc = typeof TRACK_UNITS_PER_CM !== 'undefined' && TRACK_UNITS_PER_CM > 0 ? TRACK_UNITS_PER_CM : 1;
      if (VF.dp && Number.isFinite(VF.dp.vx)) {
        const sp = Math.hypot(VF.dp.vx, VF.dp.vy || 0);
        if (sp > 0.05) rich += Math.atan2(VF.dp.vy || 0, VF.dp.vx);
        vE = sp / rs * 100 * upc;
      } else if (VF.lp && Number.isFinite(VF.lp.vx)) {
        const sp = Math.hypot(VF.lp.vx, VF.lp.vy || 0);
        if (sp > 0.05) rich += Math.atan2(VF.lp.vy || 0, VF.lp.vx);
        const jeM = (VF.frei && VF.frei.massstab > 0) ? VF.frei.massstab : VF_EINHEITEN_JE_M;
        vE = sp * jeM;
      } else if (typeof physEngine !== 'undefined' && physEngine && physEngine.state && Number.isFinite(physEngine.state.speedKmh)) {
        const kmh = physEngine.state.speedKmh * (VF.tempoFaktor || 1);
        const vVoll = kmh * rs / 3.6;
        const beta = (VF.dyn && Number.isFinite(VF.dyn.vy) && kmh > 0) ? Math.atan2(VF.dyn.vy, Math.max(0.1, vVoll)) : 0;
        rich += beta;
        vE = kmh / 3.6 * 100 * upc;
      } else {
        return null;
      }
      vxW = Math.sin(rich) * vE; vyW = -Math.cos(rich) * vE;
    }
    const vTang = vxW * tx + vyW * ty;
    // v1.8.245: Innen-/Aussenspur-Kruemmungsfaktor 1 + q * (dn/ds · t): auf Kurven legt s = v * B.runde innen schneller und
    // aussen langsamer Bogenlaenge je Meter Weltweg zurueck (bei q = 0 exakt 1).
    let skal = 1;
    if (o && o.q && N && N[j] && N[(j + 1) % n]) {
      const na = N[j], nb = N[(j + 1) % n];
      const cn = ((nb.x - na.x) * tx + (nb.y - na.y) * ty) / L;
      skal = Math.max(0.4, Math.min(2.2, 1 + o.q * cn));
    }
    return (vTang / skal) / B.runde;
  }
  // Die eigene Probe (Internet und WLAN): Ort o = { v, q, dh } (imVfOrt / imEchtOrt), Tempo virtuell direkt aus der Physik
  // (imVfTempoRate, kein Nachlauf beim Bremsen/Beschleunigen), sonst aus der vorigen Probe (je Kanal getrennt), Lenkung,
  // Bremslicht, Licht und Lichthupe wie am eigenen Auto (vfModellMalen).
  function imEigeneProbe(tz, virt, o, periode, vorSlot) {
    const P = periode > 0 ? periode : 1;
    const s = { t: tz, v: o.v, q: o.q || 0, rate: 0, lenk: 0, br: false, li: false, fl: false };
    if (virt && Number.isFinite(o.dh)) s.dh = o.dh;
    if (virt && o && o.flug) { s.flug = true; s.z = Math.max(0, Number(o.z) || 0); }
    if (!virt && o && o.abseits) s.abseits = true;
    const direktRate = virt ? imVfTempoRate(o) : null;
    if (direktRate !== null && Number.isFinite(direktRate)) {
      s.rate = direktRate;
    } else {
      const vor = vorSlot ? (im.ortVorMap && im.ortVorMap[vorSlot]) : im.ortVor;
      if (vor && vor.virt === virt && vor.P === P && tz > vor.t && tz - vor.t < 3000) {
        let d = o.v - vor.v;
        if (!(typeof VF !== 'undefined' && VF && VF.autobahn)) d -= Math.round(d / P) * P;
        const r = d / P / ((tz - vor.t) / 1000);
        s.rate = Number.isFinite(vor.rate) ? vor.rate * 0.35 + r * 0.65 : r;
      }
    }
    const merk = { t: tz, v: o.v, virt, P, rate: s.rate };
    if (vorSlot) {
      if (!im.ortVorMap) im.ortVorMap = {};
      im.ortVorMap[vorSlot] = merk;
    } else {
      im.ortVor = merk;
    }
    if (!s.flug) {
      try {
        s.li = typeof headlightsOn !== 'undefined' ? !!headlightsOn : false;
        s.fl = typeof lightFx !== 'undefined' && typeof rennZeitJetzt === 'function' && rennZeitJetzt() < lightFx.flashUntil;
        s.br = !!((typeof physEngine !== 'undefined' && physEngine.outputs && physEngine.outputs.lights && physEngine.outputs.lights.brake)
          || (!virt && typeof lightBits === 'number' && typeof LIGHT_BRAKE === 'number' && (lightBits & LIGHT_BRAKE)));
        if (virt && typeof VF !== 'undefined' && Number.isFinite(VF.lenkWinkel)) s.lenk = VF.lenkWinkel;
      } catch (e) { /* ohne Angaben */ }
    }
    return s;
  }
  function imEchtLichtMaske() {
    let m = 0;
    try {
      if (typeof lightFx !== 'undefined' && typeof rennZeitJetzt === 'function' && rennZeitJetzt() < lightFx.flashUntil) m |= 2;
      if ((typeof physEngine !== 'undefined' && physEngine.outputs && physEngine.outputs.lights && physEngine.outputs.lights.brake)
          || (typeof lightBits === 'number' && typeof LIGHT_BRAKE === 'number' && (lightBits & LIGHT_BRAKE))) m |= 1;
    } catch (e) { /* egal */ }
    return m;
  }

  // ---- Geist: Proben, Zwischenwerte, Anzeige -----------------------------------------------------------------------
  // Eine Probe ist [t (Server-Uhr oder P2P-Host-Uhr), v, q]: v ist der Ort auf der Runde (virtuell: Anteil 0..1, echt:
  // Teil + Anteil im Teil, Periode = Teilezahl), q die Querlage (virtuell, Einheiten). v wird beim Eintreffen entwickelt
  // (stetig ueber den Rundenwechsel), damit das Zwischenrechnen nie ueber die Ziellinie zurueckspringt.
  // v1.8.155: verzug ist 0 (die Anzeige wird auf JETZT hochgerechnet), horizont = wie weit hochgerechnet werden darf.
  function imGeistNeu(pid) { return { pid, proben: [], periode: 1, verzug: 0, verzugZiel: 1500, horizont: IM_EXTRA_MAX_MS, lags: [], anz: null, hatTempo: false, auto: 'v5r', lack: '', livree: '', echt: false, kollision: false, npc: false, mehr: false, br: false, li: true, fl: false, flBis: 0, lenk: 0, lenkZiel: 0, dh: 0, dhZiel: 0, hatDh: false, abseits: false, p2pClock: false, p2pAt: 0, lanSchnellAt: 0, p2pRtt: null }; }
  function imGeistIstP2p(g, mono) {
    if (!g) return false;
    const now = Number.isFinite(mono) ? mono : performance.now();
    if (g.p2pAt && (now - g.p2pAt) < IM_P2P_FRISCH_MS) return true;
    // v1.8.175: Schneller WLAN-LAN-Takt (< 150 ms) nutzt dieselben knackigen Glaettungskonstanten wie direktes WebRTC.
    if (g.lanSchnellAt && (now - g.lanSchnellAt) < IM_P2P_FRISCH_MS) return true;
    return false;
  }
  function imGeistProbe(g, tz, v, q, periode) {
    if (!Number.isFinite(tz) || !Number.isFinite(v)) return false;
    if (periode > 0 && periode !== g.periode) { g.periode = periode; g.proben.length = 0; g.anz = null; g.hatTempo = false; }
    const P = g.periode, l = g.proben[g.proben.length - 1];
    if (l && tz <= l.t) return false;   // doppelt oder veraltet
    let wert;
    if (typeof VF !== 'undefined' && VF && VF.autobahn) {
      wert = v;
    } else {
      wert = ((v % P) + P) % P;
      if (l) {
        let d = wert - (((l.v % P) + P) % P);
        d -= Math.round(d / P) * P;          // kuerzester Weg ueber die Ziellinie
        wert = l.v + d;
      }
    }
    g.proben.push({ t: tz, v: wert, q: Number.isFinite(q) ? q : 0, z: 0 });
    if (g.proben.length > 16) g.proben.shift();
    return true;
  }
  // Wert zur Zeit t: zwischen zwei Proben linear, danach hoechstens 1,5 s mit dem letzten Tempo weiter, davor die erste.
  function imGeistWert(g, t) {
    const P = g.proben;
    if (!P.length) return null;
    if (t <= P[0].t) return { v: P[0].v, q: P[0].q, z: P[0].z || 0 };
    for (let i = 1; i < P.length; i++) {
      if (t <= P[i].t) {
        const a = P[i - 1], b = P[i], f = (t - a.t) / Math.max(1, b.t - a.t);
        return { v: a.v + (b.v - a.v) * f, q: a.q + (b.q - a.q) * f, z: (a.z || 0) + ((b.z || 0) - (a.z || 0)) * f };
      }
    }
    const b = P[P.length - 1], a = P.length > 1 ? P[P.length - 2] : null;
    const tempo = a && b.t > a.t ? (b.v - a.v) / (b.t - a.t) : 0;
    return { v: b.v + tempo * Math.min(1500, t - b.t), q: b.q, z: b.z || 0 };
  }
  // Verspaetungen der Proben merken. v1.8.155: daraus der Horizont des Hochrechnens: groesste Verspaetung plus ein
  // Abrufabstand (bis das naechste Paket kommt, 1,5 s), 0,6 bis 4 s. verzugZiel bleibt als Messwert, wird nicht mehr benutzt.
  function imGeistLag(g, lag) {
    if (!Number.isFinite(lag)) return;
    g.lags.push(Math.max(0, lag));
    if (g.lags.length > 8) g.lags.shift();
    const m = Math.max.apply(null, g.lags);
    g.verzugZiel = Math.max(600, Math.min(4500, m + 250));
    g.horizont = Math.max(IM_EXTRA_MIN_MS, Math.min(IM_EXTRA_MAX_MS, m + 1500));
  }
  // Tempo an der neuesten Probe in Einheiten von v je s: mitgeschickt (k) oder aus den letzten zwei Proben.
  function imGeistTempo(g) {
    const P = g.proben, b = P[P.length - 1], a = P.length > 1 ? P[P.length - 2] : null;
    if (!b) return 0;
    let r = Number.isFinite(b.r) ? b.r : (a && b.t > a.t ? (b.v - a.v) / (b.t - a.t) * 1000 : 0);
    const grenze = 2 * (g.periode || 1);   // mehr als 2 Runden je s ist Unsinn
    return Math.max(-grenze, Math.min(grenze, r));
  }
  // v1.8.236: Mittleres Reisetempo der laufenden Fahrt (letzte ~2,4 s im Probenpuffer, ohne Standzeiten vor dem Start).
  // Auf Konstantfahrt exakt === r; auf kurvigen Strecken entspannt die Server-Relay-Hochrechnung nach kurzem Impuls sanft
  // auf dieses Streckentempo statt Geradengeschwindigkeit oder Vollbremsung sekundenlang blind weiterzuziehen.
  function imGeistMittelTempo(g, rFallback) {
    const P = g.proben, per = g.periode || 1;
    if (!P || P.length < 3) return rFallback;
    const b = P[P.length - 1];
    let a = b;
    for (let i = P.length - 2; i >= 0; i--) {
      const p = P[i], q = P[i + 1];
      const segR = Number.isFinite(p.r) ? Math.abs(p.r) : (q.t > p.t ? Math.abs(q.v - p.v) / (q.t - p.t) * 1000 : 0);
      if (segR < 0.005 * per) break;
      a = p;
      if (b.t - a.t >= 2400) break;
    }
    const dt = (b.t - a.t) / 1000;
    if (!(dt >= 0.4)) return rFallback;
    const rm = (b.v - a.v) / dt;
    const grenze = 2 * per;
    return Math.max(-grenze, Math.min(grenze, rm));
  }
  // v1.8.155/v1.8.171/v1.8.236: die Lage zur Zeit t (Uhr der Quelle). Bis zur neuesten Probe wie bisher zwischen den Proben,
  // danach HOCHGERECHNET (dead reckoning). Direkt (p2p) mit voller Beschleunigung fuer < 100 ms Horizont; ueber Server-Relay
  // mit kurzem Impuls (140 ms) + sanftem Ausgleich aufs mittlere Reisetempo, damit Kurvenfahrten ruhig gleiten statt
  // vor- und zurueckzuspringen. Gibt { v, q, r } zurueck (r = Tempo jetzt).
  function imGeistZiel(g, t, p2p) {
    const P = g.proben;
    if (!P.length) return null;
    const b = P[P.length - 1], a = P.length > 1 ? P[P.length - 2] : null;
    const r = imGeistTempo(g), per = g.periode || 1;
    if (t <= b.t) { const w = imGeistWert(g, t); return { v: w.v, q: w.q, z: w.z || 0, r }; }
    const minSpan = p2p ? 35 : 50;
    let aAcc = a;
    if (aAcc && b.t - aAcc.t < minSpan && P.length > 2) {
      for (let i = P.length - 2; i >= 0; i--) {
        if (b.t - P[i].t >= minSpan) { aAcc = P[i]; break; }
      }
    }
    let acc = 0;
    if (aAcc && Number.isFinite(aAcc.r) && Number.isFinite(b.r) && b.t - aAcc.t >= minSpan) {
      acc = (b.r - aAcc.r) / ((b.t - aAcc.t) / 1000);
      const am = p2p ? (2 * Math.abs(r) + 0.04 * per) : (Math.abs(r) + 0.02 * per);
      acc = Math.max(-am, Math.min(am, acc));
    }
    let h = Math.min(t - b.t, g.horizont || IM_EXTRA_MAX_MS) / 1000;
    const aQ = (aAcc && b.t > aAcc.t) ? aAcc : a;
    const qr = aQ && b.t > aQ.t ? (b.q - aQ.q) / (b.t - aQ.t) * 1000 : 0;
    const zr = aQ && b.t > aQ.t ? ((b.z || 0) - (aQ.z || 0)) / (b.t - aQ.t) * 1000 : 0;
    const zZiel = Math.max(0, (b.z || 0) + Math.max(-4, Math.min(4, zr * Math.min(h, p2p ? 0.08 : 0.06))));
    if (p2p) {
      const qStep = Math.max(-1.5, Math.min(1.5, qr * Math.min(h, 0.08)));
      if (acc && Math.sign(acc) !== Math.sign(r) && r) {
        h = Math.min(h, Math.abs(r / acc));   // Bremsen bis zum Stillstand
        return { v: b.v + r * h + 0.5 * acc * h * h, q: b.q + qStep, z: zZiel, r: r + acc * h };
      }
      const hAcc = Math.min(h, 0.08);
      const rEnd = r + acc * hAcc;
      return { v: b.v + r * hAcc + 0.5 * acc * hAcc * hAcc + rEnd * (h - hAcc), q: b.q + qStep, z: zZiel, r: rEnd };
    }
    const qOff = Math.max(-1.0, Math.min(1.0, qr * Math.min(h, 0.06)));
    if (acc && r && Math.sign(acc) !== Math.sign(r) && Math.abs(r) < 0.045 * per) {
      const hStop = Math.min(h, Math.abs(r / acc));
      return { v: b.v + r * hStop + 0.5 * acc * hStop * hStop, q: b.q + qOff, z: zZiel, r: r + acc * hStop };
    }
    if (Math.abs(r) < 0.003 * per) return { v: b.v, q: b.q, z: zZiel, r: 0 };
    const hImp = Math.min(h, 0.14);
    let rImp = r + acc * hImp;
    if (r > 0) rImp = Math.max(r * 0.6, Math.min(r * 1.15, rImp));
    else rImp = Math.min(r * 0.6, Math.max(r * 1.15, rImp));
    let v = b.v + 0.5 * (r + rImp) * hImp, rJetzt = rImp;
    const hRest = h - hImp;
    if (hRest > 0) {
      const rMit = imGeistMittelTempo(g, rImp);
      if (Math.sign(rMit) === Math.sign(rImp) && Math.abs(rMit) > 0.01 * per) {
        const tau = 0.50, e = Math.exp(-hRest / tau);
        v += rMit * hRest + (rImp - rMit) * tau * (1 - e);
        rJetzt = rMit + (rImp - rMit) * e;
      } else {
        v += rImp * hRest;
      }
    }
    return { v, q: b.q + qOff, z: zZiel, r: rJetzt };
  }
  // Ein Bildschritt der Anzeige (v1.8.155/v1.8.171/v1.8.236): die Anzeige faehrt mit dem hochgerechneten Tempo weiter und wird zur
  // hochgerechneten Lage gezogen. Bei frischen direkten WebRTC-Proben (imGeistIstP2p) deutlich knackigere Konstanten
  // (55 ms laengs, 35 ms quer, 30 ms Lenkung) fuer < 100 ms Gesamtverzug; ueber Relais/WLAN weites Fangfenster ohne Ruecksprung.
  function imGeistSchritt(g, tServer, dt, mono) {
    const d = Math.max(0, Math.min(0.25, dt || 0));
    const p2p = imGeistIstP2p(g, mono);
    const ziel = imGeistZiel(g, tServer - (g.verzug || 0), p2p);
    if (!ziel) return null;
    const P = g.periode || 1;
    const hatT = !!(g.mehr || (g.proben && g.proben.length > 1));
    const snapGrenze = p2p ? P * 0.25 : P * 0.75;
    if (!g.anz || (!g.hatTempo && hatT) || Math.abs(ziel.v - g.anz.v) > snapGrenze) {
      g.anz = { v: ziel.v, q: ziel.q, z: ziel.z || 0 }; g.hatTempo = hatT; g.lenk = g.lenkZiel || 0; g.dh = g.dhZiel || 0; return g.anz;
    }
    const fehl = ziel.v - g.anz.v;
    const korrTau = p2p ? IM_P2P_KORR_TAU_S : IM_KORR_TAU_S;
    const korrMax = (p2p ? (1.6 * Math.abs(ziel.r) + 0.08 * P) : (0.6 * Math.abs(ziel.r) + 0.02 * P)) * d;
    let schritt = ziel.r * d + Math.max(-korrMax, Math.min(korrMax, fehl * (1 - Math.exp(-d / korrTau))));
    const steht = 0.0004 * P, rNeu = imGeistTempo(g);   // gemeldetes Tempo der neuesten Probe (auch langsame Haarnadel auf 1:1-Kursen > steht)
    if (rNeu > steht) schritt = Math.max(p2p ? 0 : 0.35 * Math.max(0, ziel.r) * d, schritt);
    else if (rNeu < -steht) schritt = Math.min(p2p ? 0 : 0.35 * Math.min(0, ziel.r) * d, schritt);
    else {
      const sMax = (p2p ? 0.15 : 0.05) * P * d;
      schritt = Math.max(-sMax, Math.min(sMax, fehl * (1 - Math.exp(-d / (p2p ? 0.12 : 0.5)))));
    }
    g.anz.v += schritt;
    const a = 1 - Math.exp(-d / (p2p ? IM_P2P_QUER_TAU_S : IM_GEIST_GLAETTEN_S));
    g.anz.q += (ziel.q - g.anz.q) * a;
    g.anz.z = Math.max(0, (g.anz.z || 0) + ((ziel.z || 0) - (g.anz.z || 0)) * a);
    const lenkA = 1 - Math.exp(-d / (p2p ? IM_P2P_LENK_TAU_S : 0.08));
    g.lenk = (g.lenk || 0) + ((g.lenkZiel || 0) - (g.lenk || 0)) * lenkA;
    const dDh = ((((g.dhZiel || 0) - (g.dh || 0)) % 360) + 540) % 360 - 180;
    g.dh = ((((g.dh || 0) + dDh * lenkA) % 360) + 540) % 360 - 180;
    return g.anz;
  }

  // ---- Strecke, Ort auf der Strecke ------------------------------------------------------------------------------
  // v1.8.155 GEMELDET: "Ich habe sogar auf dem Gastgerät und Host 'Törnerschleife 2.0' ausgewählt, aber es wurde in eine
  // andere Strecke geladen." Bis 1.8.154 war die Strecke hier IMMER die gebaute Bahn (currentTrackTiles), auch wenn
  // virtuell eine freie Strecke (Toernerschleife, Hockenheim, ...) oder die Gegenrichtung gewaehlt war. Jetzt die Strecke,
  // die wirklich gefahren wird: virtuell die laufende Fahrt (VF.freiId bzw. die Bahn, Richtung VF.gegen) oder die Wahl im
  // Menue (vfFreiWahl, vfGegenAn; ohne gebaute Bahn die Ersatzstrecke), echt die gebaute Bahn. Kennung c / Schluessel sk:
  // freie Strecke 'frei:<id>', Bahn ihr Code; Gegenrichtung mit '|g' dahinter.
  function imVirtuell() {
    return (typeof vfAktiv === 'function' && vfAktiv()) || (typeof fahrModusVirtuell === 'function' && fahrModusVirtuell());
  }
  let imErsatzMerk = null;
  function imErsatzTiles() {
    let code = '';
    try { code = typeof vfErsatzCode === 'function' ? vfErsatzCode() : ''; } catch (e) { code = ''; }
    if (!code && typeof VF_ERSATZ_CODE !== 'undefined') code = VF_ERSATZ_CODE;
    if (imErsatzMerk && imErsatzMerk.code === code) return imErsatzMerk.tiles;
    let tiles = null;
    try { const p = codeToTrack(code); tiles = p && p.tiles && p.tiles.length >= 3 ? p.tiles : null; } catch (e) { tiles = null; }
    imErsatzMerk = { code, tiles };
    return tiles;
  }
  // Virtuelle Strecke jetzt: { f: freie Strecke oder '', g: Gegenrichtung, tiles: Bahn (ohne freie Strecke) }.
  function imVirtWahl() {
    if (typeof vfAktiv === 'function' && vfAktiv()) {
      if (VF.autobahn) return { f: 'autobahn', g: false, tiles: null };
      if (VF.freiId) return { f: VF.freiId, g: !!VF.gegen, tiles: null };
      const tl = typeof currentTrackTiles !== 'undefined' && currentTrackTiles && currentTrackTiles.length >= 3 ? currentTrackTiles : VF.tiles;
      return { f: '', g: !!VF.gegen, tiles: tl || null };
    }
    if (typeof vfStreckeWahl === 'function' && vfStreckeWahl() === 'autobahn') {
      return { f: 'autobahn', g: false, tiles: null };
    }
    const f = typeof vfFreiWahl === 'function' ? vfFreiWahl() : '';
    const g = typeof vfGegenAn === 'function' && vfGegenAn();
    if (f) return { f, g, tiles: null };
    if (typeof vfStreckeWahl === 'function' && vfStreckeWahl() === 'mp_tag' && typeof vfMpAktuelleTiles === 'function') {
      const mp = vfMpAktuelleTiles();
      if (mp && mp.tiles && mp.tiles.length >= 3) return { f: '', g, tiles: mp.tiles };
    }
    const tl = typeof currentTrackTiles !== 'undefined' && currentTrackTiles && currentTrackTiles.length >= 3 ? currentTrackTiles : imErsatzTiles();
    return { f: '', g, tiles: tl };
  }
  let imStreckeMerk = null;
  function imStrecke() {
    let tiles = null, frei = '', gegen = false;
    // v1.9.31: echt auf Ausdruck im Raum einer Ausdruckstrecke: kein Code (keine Orte auf der Bahn), nur der Name zaehlt.
    const druck = imIstEchtAusdruck() ? imDruckRaumName() : '';
    if (druck) return { c: '', sk: imDruckSk(druck), n: 0, f: '', g: false, druck };
    if (imVirtuell()) { const w = imVirtWahl(); tiles = w.tiles; frei = w.f; gegen = !!w.g; }
    else tiles = typeof currentTrackTiles !== 'undefined' ? currentTrackTiles : null;
    const zu = gegen ? '|g' : '';
    if (frei) {
      const fc = typeof vfFreiCache !== 'undefined' && vfFreiCache[frei];
      const id = 'frei:' + frei + zu;
      return { c: id, sk: id, n: fc && fc.tiles ? fc.tiles.length : 0, f: frei, g: gegen };
    }
    if (!tiles || tiles.length < 3) return { c: '', sk: '', n: 0 };
    if (imStreckeMerk && imStreckeMerk.tiles === tiles && imStreckeMerk.n === tiles.length && imStreckeMerk.zu === zu) return imStreckeMerk.w;
    let c = '', sk = '';
    try { c = trackToCode(tiles); } catch (e) { c = ''; }
    try { sk = typeof skSchluessel === 'function' ? skSchluessel(tiles) : c; } catch (e) { sk = c; }
    const w = { c: c ? String(c).slice(0, 160 - zu.length) + zu : '', sk: sk ? String(sk).slice(0, 120 - zu.length) + zu : '', n: tiles.length, f: '', g: gegen };
    imStreckeMerk = { tiles, n: tiles.length, zu, w };
    return w;
  }
  // v1.8.155 BESTELLT: "Die Strecke soll vom Host bestimmt sein [...]. Und die Strecke, auf der das Rennen stattfindet, soll
  // diejenige sein, die aktuell im Menü ist." Die Strecke im Menue (bzw. der laufenden Fahrt) fuer den Rennplan:
  // { f: freie Strecke, g: Gegenrichtung 0/1, c: Code der Bahn (ohne freie Strecke), m: 'v'/'r', n: Name }. Echt: die gebaute
  // Bahn (virtuelle Gaeste fahren dann genau diese Bahn virtuell).
  function imMenueStrecke() {
    const gespName = (tiles) => {
      try {
        if (tiles && tiles.length >= 3 && typeof skStreckenName === 'function' && typeof skSchluessel === 'function') {
          const n = skStreckenName(skSchluessel(tiles));
          if (n) return String(n).slice(0, 32);
        }
        const tn = (($('track-name') || {}).value || '').trim();
        if (tn && tiles && tiles.length >= 3 && typeof currentTrackTiles !== 'undefined' && tiles === currentTrackTiles) return tn.slice(0, 32);
      } catch (e) { /* ohne Namen */ }
      return '';
    };
    if (imVirtuell()) {
      const w = imVirtWahl();
      if (w.f === 'autobahn') {
        const curSt = (im && im.raum && im.raum.plan) ? imPlanSt(im.raum.plan) : null;
        const seed = (typeof VF !== 'undefined' && VF && VF.autobahn && VF.autobahn.seed)
          || (curSt && curSt.f === 'autobahn' && Number(curSt.s) > 0 ? (Number(curSt.s) >>> 0) : IM_AB_STD_SEED);
        return { m: 'v', f: 'autobahn', g: 0, c: '', n: 'Infinite Autobahn (A7)', s: seed };
      }
      if (w.f) return { m: 'v', f: w.f, g: w.g ? 1 : 0, c: '', n: (typeof VF_FREIE !== 'undefined' && VF_FREIE[w.f] ? VF_FREIE[w.f].name : w.f) };
      let c = '';
      try { c = w.tiles ? trackToCode(w.tiles) : ''; } catch (e) { c = ''; }
      return { m: 'v', f: '', g: w.g ? 1 : 0, c: String(c).slice(0, 600), n: gespName(w.tiles) };
    }
    // v1.9.31: Raum auf Ausdruck: nur der Name (d: 1), ft: es gibt ein Foto.
    if (im.druck && imIstEchtAusdruck()) return { m: 'r', f: '', g: 0, c: '', n: im.druck.name, d: 1, ft: (typeof IM_FOTO_ERLAUBT !== 'undefined' && IM_FOTO_ERLAUBT && (im.druck.foto === undefined ? im.druck.ft : im.druck.foto)) ? 1 : 0 };
    const tiles = typeof currentTrackTiles !== 'undefined' ? currentTrackTiles : null;
    let c = '';
    try { c = tiles && tiles.length >= 3 ? trackToCode(tiles) : ''; } catch (e) { c = ''; }
    return { m: 'r', f: '', g: 0, c: String(c).slice(0, 600), n: gespName(tiles) };
  }
  // Schluessel (wie imStrecke().sk) einer Strecke aus dem Plan, gemerkt je Code.
  const imStSkMerk = new Map();
  function imStSk(st) {
    if (!st) return '';
    if (st.d) return imDruckSk(st.n);
    const zu = st.g ? '|g' : '';
    if (st.f) return 'frei:' + st.f + zu;
    if (!st.c) return '';
    if (!imStSkMerk.has(st.c)) {
      let sk = '';
      try { const p = codeToTrack(st.c); sk = p && p.tiles && p.tiles.length >= 3 ? String(typeof skSchluessel === 'function' ? skSchluessel(p.tiles) : st.c).slice(0, 120) : ''; } catch (e) { sk = ''; }
      if (imStSkMerk.size > 20) imStSkMerk.clear();
      imStSkMerk.set(st.c, sk);
    }
    const sk = imStSkMerk.get(st.c);
    return sk ? sk.slice(0, 120 - zu.length) + zu : '';
  }
  // Die Strecke im Plan des Raums (Feld st im Text x) oder null (alter Host ohne Strecke).
  let imPlanStMerk = { x: null, st: null };
  function imPlanSt(plan) {
    if (!plan) return null;
    if (plan.st && typeof plan.st === 'object') return plan.st;
    const x = typeof plan.x === 'string' ? plan.x : '';
    if (imPlanStMerk.x !== x) {
      let st = null;
      try { const o = x ? JSON.parse(x) : null; st = o && o.st && typeof o.st === 'object' && (o.st.f || o.st.c || o.st.d) ? o.st : null; } catch (e) { st = null; }
      imPlanStMerk = { x, st };
    }
    return imPlanStMerk.st;
  }
  function imStName(st) {
    if (!st) return '';
    if (st.d) return imDruckNameNorm(st.n) || t('Ausgedruckte Strecke');   // v1.9.31
    if (st.f === 'autobahn') return t(st.n || 'Infinite Autobahn (A7)');
    const name = st.f ? t((typeof VF_FREIE !== 'undefined' && VF_FREIE[st.f] ? VF_FREIE[st.f].name : st.n) || st.f)
      : (st.n ? String(st.n).slice(0, 32) : (st.m === 'r' ? t('Echte Bahn des Hosts') : t('Gebaute Bahn des Hosts')));
    return name + (st.g ? ' (' + t('Gegenrichtung') + ')' : '');
  }
  // Was ein virtueller Fahrer fuer das gemeinsame Rennen laedt: { frei, gegen } oder { autobahn, seed } oder { tiles, gegen } oder { fehler }.
  // Ohne Strecke im Plan (Host mit alter Fassung): die eigene Wahl im Menue.
  function imPlanStreckeAufloesen(st) {
    // v1.9.31: eine ausgedruckte Strecke hat kein virtuelles Modell. Nie still auf einer anderen Strecke starten.
    if (st && st.d) return { fehler: t('Dieser Raum fährt auf einer ausgedruckten Strecke. Virtuell gibt es sie nicht, du kannst nur mit echtem Auto und derselben ausgedruckten Strecke mitfahren.') };
    if (!st || (!st.f && !st.c)) {
      const w = imVirtWahl();
      if (w.f === 'autobahn') return { autobahn: true, seed: IM_AB_STD_SEED, gegen: false };
      if (w.f) return { frei: w.f, gegen: !!w.g };
      return w.tiles && w.tiles.length >= 3 ? { tiles: w.tiles, gegen: !!w.g } : { fehler: t('Diese Runde braucht eine Strecke: erst scannen, laden oder bauen.') };
    }
    if (st.f === 'autobahn') {
      const seed = Number(st.s) > 0 ? (Number(st.s) >>> 0) : IM_AB_STD_SEED;
      return { autobahn: true, seed, gegen: false };
    }
    if (st.f) {
      return typeof VF_FREIE !== 'undefined' && VF_FREIE[st.f] ? { frei: st.f, gegen: !!st.g }
        : { fehler: t('Die Strecke des Hosts gibt es in dieser App-Fassung nicht. Bitte die App aktualisieren.') + ' (' + String(st.n || st.f).slice(0, 40) + ')' };
    }
    let p = null;
    try { p = codeToTrack(st.c); } catch (e) { p = null; }
    return p && p.tiles && p.tiles.length >= 3 ? { tiles: p.tiles, gegen: !!st.g } : { fehler: t('Die Strecke des Hosts lässt sich nicht laden.') };
  }
  // Startplatz in der gemeinsamen Aufstellung: Reihenfolge ord aus dem Plan (Host zuerst), fremde Kennung dahinter.
  function imGitterPlatz(ord) {
    let L = Array.isArray(ord) ? ord.filter((x) => typeof x === 'string' && x).slice(0, 8) : [];
    if (!L.length && im.raum && Array.isArray(im.raum.spieler)) {
      L = im.raum.spieler.map((x) => x && String(x.pid || '')).filter(Boolean).slice(0, 8);
    }
    let i = L.indexOf(im.pid);
    if (i < 0) i = L.length;
    return { platz: i, menschen: Math.max(L.length, i + 1) };
  }
  // Reihenfolge fuer den Plan: der Host (dieses Geraet) vorne, dann die aktiven anderen in der Reihenfolge des Raums.
  function imReihenfolge() {
    const L = im.pid ? [im.pid] : [];
    for (const p of ((im.raum && im.raum.spieler) || [])) if (p && p.pid && p.pid !== im.pid && imAktiv(p) && L.length < 8) L.push(String(p.pid));
    return L;
  }
  // Bogenlaenge der Mittellinie und je Teil der erste Punkt (VF.pts[i].tile), gemerkt je Punktliste.
  let imBogenMerk = null;
  function imBogen(pts) {
    if (imBogenMerk && imBogenMerk.pts === pts) return imBogenMerk;
    const n = pts.length, bogen = [0];
    for (let i = 1; i <= n; i++) { const a = pts[i - 1], b = pts[i % n]; bogen[i] = bogen[i - 1] + Math.hypot(b.x - a.x, b.y - a.y); }
    const teilS = [];
    for (let i = 0; i < n; i++) { const k = pts[i].tile; if (k >= 0 && teilS[k] === undefined) teilS[k] = bogen[i]; }
    imBogenMerk = { pts, bogen, runde: bogen[n], teilS };
    return imBogenMerk;
  }
  // Eigener Ort in der virtuellen Fahrt: exakte orthogonale Umkehrung zu imGeistLage ((VF.x, VF.y) = p(s) + q * n(s))
  // plus Gierwinkel-Versatz dh = VF.h - bahnH, damit Position (Spur, Kerb, Boxengasse, Gras) und Ausrichtung (Drift/Dreher)
  // beim Empfaenger millimetergenau uebereinstimmen.
  function imVfOrt() {
    if (typeof VF === 'undefined' || !VF.aktiv) return null;
    // Infinite Autobahn (A7): lineare Spline-Koordinaten (v = sM / 1000 km -> 1 cm Aufloesung, q = qM, dh relativ, z = AGL fuer Luftfahrzeuge)
    if (VF.autobahn && typeof vfAbWeltZuSpline === 'function') {
      const sp = vfAbWeltZuSpline(VF.x, VF.y);
      if (!sp) return null;
      const sRaw = sp.sM !== undefined ? sp.sM : sp.s;
      const qRaw = sp.qM !== undefined ? sp.qM : sp.q;
      const hSp = sp.hDeg !== undefined ? sp.hDeg : (sp.roadH !== undefined ? sp.roadH : (sp.h || 0));
      const v = (Number(sRaw) || 0) / IM_AB_SPAN_M;
      const q = Number(qRaw) || 0;
      const dh = Number.isFinite(VF.h) ? ((((VF.h - hSp) % 360) + 540) % 360 - 180) : 0;
      const out = { v, q, dh };
      if (VF.hubschrauber) {
        const bodenZ = typeof vfAbBodenHoehe === 'function' ? vfAbBodenHoehe(VF.x, VF.y) : 0;
        out.flug = true;
        out.z = Math.max(0, (Number(VF.z) || 0) - bodenZ);
      }
      return out;
    }
    // v2.2.0 Costa Corsa Open World: exakte Weltkoordinaten (x, y, h, z) im gesamten 4x4-km-Raum ohne Cloudflare-Worker-Umbau!
    if (VF.frei && VF.frei.openWorld) {
      const span = 4400 * (VF.frei.massstab || 1.845);
      const v = Math.max(0.001, Math.min(0.999, VF.x / span + 0.5));
      const dh = Number.isFinite(VF.h) ? ((((VF.h % 360) + 540) % 360) - 180) : 0;
      const out = { v, q: VF.y, dh };
      if (VF.hubschrauber) { out.flug = true; out.z = Math.max(0, Number(VF.z) || 0); }
      return out;
    }
    if (!VF.pts || !VF.nrm) return null;
    const P = VF.pts, N = VF.nrm, n = P.length;
    if (!n) return null;
    const x = VF.x, y = VF.y;
    let i0 = ((VF.idx || 0) % n + n) % n;
    // v1.8.265: Hubschrauber & Flugzeug koennen quer ueber die Anlage fliegen -> naechsten Streckenpunkt weltweit suchen.
    if (VF.hubschrauber) {
      let bestD2 = Infinity;
      for (let i = 0; i < n; i++) {
        const pi = P[i];
        if (!pi) continue;
        const dx = x - pi.x, dy = y - pi.y, d2 = dx * dx + dy * dy;
        if (d2 < bestD2) { bestD2 = d2; i0 = i; }
      }
    }
    if (!P[i0] || !N[i0]) return null;
    const B = imBogen(P);
    if (!(B.runde > 0)) return null;
    const sRef = B.bogen[i0];
    let bestS = sRef, bestErr = Infinity, bestArc = Infinity;
    const win = Math.min(6, Math.floor(n / 2));
    for (let k = -win; k <= win; k++) {
      const j = ((i0 + k) % n + n) % n, j1 = (j + 1) % n;
      const a = P[j], b = P[j1], na = N[j], nb = N[j1];
      if (!a || !b || !na || !nb) continue;
      const dx = b.x - a.x, dy = b.y - a.y, segL = B.bogen[j + 1] - B.bogen[j];
      const L2 = dx * dx + dy * dy;
      const fProj = L2 > 1e-12 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2)) : 0;
      const dnx = nb.x - na.x, dny = nb.y - na.y;
      const rx = x - a.x, ry = y - a.y;
      const c0 = -rx * na.y + ry * na.x;
      const c1 = -rx * dny + dx * na.y + ry * dnx - dy * na.x;
      const c2 = dx * dny - dy * dnx;
      const cands = [0, 1, fProj];
      if (Math.abs(c2) < 1e-12) {
        if (Math.abs(c1) > 1e-12) {
          const r = -c0 / c1;
          if (r >= 0 && r <= 1) cands.push(r);
        }
      } else {
        const disc = c1 * c1 - 4 * c2 * c0;
        if (disc >= 0) {
          const sd = Math.sqrt(disc);
          const r1 = (-c1 - sd) / (2 * c2), r2 = (-c1 + sd) / (2 * c2);
          if (r1 >= 0 && r1 <= 1) cands.push(r1);
          if (r2 >= 0 && r2 <= 1) cands.push(r2);
        }
      }
      for (let ci = 0; ci < cands.length; ci++) {
        const sCand = B.bogen[j] + cands[ci] * segL;
        const p = imPfadPunkt(B, P, N, sCand);
        const ePerp = Math.abs(-(x - p.x) * p.ny + (y - p.y) * p.nx);
        let dArc = Math.abs(sCand - sRef) % B.runde;
        if (dArc > B.runde * 0.5) dArc = B.runde - dArc;
        if (ePerp < bestErr - 1e-5 || (Math.abs(ePerp - bestErr) <= 1e-5 && dArc < bestArc)) {
          bestErr = Math.min(bestErr, ePerp);
          bestArc = dArc;
          bestS = sCand;
        }
      }
    }
    const p = imPfadPunkt(B, P, N, bestS);
    const bahnH = imBahnHeading(B, P, N, bestS);
    const dh = Number.isFinite(VF.h) ? ((((VF.h - bahnH) % 360) + 540) % 360 - 180) : 0;
    const out = { v: (((bestS / B.runde) % 1) + 1) % 1, q: (x - p.x) * p.nx + (y - p.y) * p.ny, dh };
    if (VF.hubschrauber) { out.flug = true; out.z = Math.max(0, Number(VF.z) || 0); }
    return out;
  }
  // v1.8.249: Schnelle Abseits-Erkennung des eigenen echten Autos (~350 ms durchgehend 0x00 auf der Schiene oder
  // bestaetigtes abseitsJetzt, ausserhalb der Startgnade), damit der Lokale Zwilling beim Mitspieler sofort an den
  // Streckenrand zieht statt ebenfalls abzufliegen.
  function imEchtIstAbseits() {
    try {
      if (typeof trackMode !== 'undefined' && trackMode !== 'on') return false;
      const tJetzt = typeof rennZeitJetzt === 'function' ? rennZeitJetzt() : 0;
      if (typeof abseitsGnadeBis !== 'undefined' && abseitsGnadeBis > 0 && tJetzt < abseitsGnadeBis) return false;
      if (typeof abseitsJetzt === 'function' && abseitsJetzt()) return true;
      if (typeof offtrackSeit !== 'undefined' && offtrackSeit !== null && tJetzt - offtrackSeit >= 350) return true;
    } catch (e) { /* egal */ }
    return false;
  }
  // Ort des eigenen echten Autos: Teil + Anteil (v1.8.179/v1.8.249: direkt ueber playerCar/ghostOrt/dashMinimapIndex,
  // mit Startlinien-Position 0 vor dem ersten Kachelwechsel bei verbundenem Auto im Rennen, sowie abseits-Flag).
  function imEchtOrt() {
    const abseits = imEchtIstAbseits();
    try {
      const pCar = (typeof playerCar !== 'undefined' && playerCar && playerCar.role === 'player')
        ? playerCar
        : (typeof garage !== 'undefined' && Array.isArray(garage) ? garage.find((c) => c && c.role === 'player') : null);
      if (pCar) {
        const ort = typeof ghostOrt === 'function' ? ghostOrt(pCar) : null;
        if (ort !== null && Number.isFinite(ort)) {
          const k = Math.floor(ort);
          return { v: k + Math.max(0, Math.min(0.999, ort - k)), q: 0, abseits };
        }
        if (typeof dashMinimapIndex === 'number') {
          return { v: dashMinimapIndex + Math.max(0, Math.min(0.999, typeof dashTilePhase === 'function' ? dashTilePhase() : 0.5)), q: 0, abseits };
        }
        if ((pCar.device || pCar.rx) && imImRennen()
            && typeof currentTrackTiles !== 'undefined' && currentTrackTiles && currentTrackTiles.length >= 3) {
          return { v: 0, q: 0, abseits };
        }
      }
    } catch (e) { /* Rueckfall unten */ }
    const m = typeof trackCarMarks === 'function' ? trackCarMarks().find((x) => x && x.rolle === 'player' && x.index !== null && x.index !== undefined) : null;
    return m ? { v: m.index + Math.max(0, Math.min(0.999, m.phase || 0)), q: 0, abseits } : null;
  }
  // Ort eines Geists in der eigenen virtuellen Welt: Bogenlaenge -> Punkt, Querlage entlang der normierten Normalen,
  // Richtung aus der Bahntangente plus synchronisiertem Gierwinkel-Versatz dh (Drift/Dreher/Spurwechsel).
  function imPfadPunkt(B, pts, nrm, s) {
    const n = pts.length;
    s = ((s % B.runde) + B.runde) % B.runde;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (B.bogen[m] <= s) lo = m; else hi = m - 1; }
    const j = lo, f = Math.max(0, Math.min(1, (s - B.bogen[j]) / Math.max(1e-9, B.bogen[j + 1] - B.bogen[j])));
    const a = pts[j], b = pts[(j + 1) % n], na = nrm[j], nb = nrm[(j + 1) % n];
    const nx0 = na.x + (nb.x - na.x) * f, ny0 = na.y + (nb.y - na.y) * f;
    const nl = Math.hypot(nx0, ny0) || 1;
    return { j, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, nx: nx0 / nl, ny: ny0 / nl };
  }
  function imBahnHeading(B, pts, nrm, s) {
    const a = imPfadPunkt(B, pts, nrm, s - 1.5), b = imPfadPunkt(B, pts, nrm, s + 1.5);
    return Math.atan2(b.x - a.x, -(b.y - a.y)) * 180 / Math.PI;
  }
  function imGeistLage(g, anz) {
    if (typeof VF === 'undefined' || !anz) return null;
    if (VF.autobahn && typeof vfAbSplineZuWelt === 'function') {
      const sM = (Number(anz.v) || 0) * IM_AB_SPAN_M;
      if (!Number.isFinite(sM) || sM < -500 || sM > 1500000) return null;
      const ownS = VF.autobahn.s || 0;
      if (!VF.zuschauer && Math.abs(sM - ownS) > 3500) return null;
      if (VF.zuschauer && sM > (VF.autobahn.sNext || 0) + 4000) return null;
      const qM = Number(anz.q) || 0;
      const w = vfAbSplineZuWelt(sM, qM);
      if (!w) return null;
      const roadH = w.hDeg !== undefined ? w.hDeg : (w.roadH !== undefined ? w.roadH : (w.h || 0));
      const h = roadH + (!g.echt && g.hatDh && Number.isFinite(g.dh) ? g.dh : 0);
      const istFlug = imGeistIstFlug(g);
      const sc = (typeof VF_AB_MASSSTAB === 'number' && VF_AB_MASSSTAB > 0) ? VF_AB_MASSSTAB : 1.845;
      let z;
      if (istFlug) {
        const boden = typeof vfAbBodenHoehe === 'function' ? vfAbBodenHoehe(w.x, w.y) : (w.z || 0);
        z = boden + Math.max(0, anz.z || 0);
      } else {
        const hz = typeof vfAbHz === 'function' ? vfAbHz(w.x, w.y, h) : null;
        z = hz ? hz.z : (w.z || 0);
      }
      return { x: w.x, y: w.y, h, s: sM * sc, z };
    }
    if (VF.frei && VF.frei.openWorld) {
      const span = 4400 * (VF.frei.massstab || 1.845);
      const x = (anz.v - 0.5) * span, y = anz.q;
      const h = (!g.echt && g.hatDh && Number.isFinite(g.dh)) ? g.dh : 0;
      return { x, y, h, s: anz.v * span, z: imGeistIstFlug(g) ? Math.max(0, anz.z || 0) : 0 };
    }
    if (!VF.pts || !VF.nrm) return null;
    const B = imBogen(VF.pts);
    let s;
    if (g.echt) {
      const N = g.periode, w = ((anz.v % N) + N) % N, k = Math.floor(w), f = w - k;
      const s0 = B.teilS[k], s1 = B.teilS[(k + 1) % N];
      if (s0 === undefined || s1 === undefined) return null;
      s = s0 + (((s1 - s0) % B.runde) + B.runde) % B.runde * f;
    } else s = (((anz.v % 1) + 1) % 1) * B.runde;
    const p = imPfadPunkt(B, VF.pts, VF.nrm, s);
    const q = g.echt ? 0 : anz.q;
    const h = imBahnHeading(B, VF.pts, VF.nrm, s) + (!g.echt && g.hatDh && Number.isFinite(g.dh) ? g.dh : 0);
    return { x: p.x + p.nx * q, y: p.y + p.ny * q, h, s, z: imGeistIstFlug(g) ? Math.max(0, anz.z || 0) : 0 };
  }

  // ---- Zustimmung und Name -----------------------------------------------------------------------------------------
  function imZugestimmt() { try { return localStorage.getItem(IM_JA_STORE) === '1'; } catch (e) { return false; } }
  function imNameLesen() { try { return String((chOnline().fahrer || '')).trim().slice(0, 16); } catch (e) { return ''; } }
  function imNameSetzen(n) {
    n = String(n || '').trim().slice(0, 16);
    if (!n) return;
    if (typeof skNameSetzen === 'function') skNameSetzen(n);
    else { const o = chOnline(); o.fahrer = n; chSchreiben(CH_ONLINE_STORE, o); }
  }
  // Einmal vor der ersten Nutzung (wie die Frage nach den Online-Zeiten): was gesendet wird und wie lange es bleibt.
  // Fehlt der Name, steht das Namensfeld gleich mit im Dialog.
  // v1.8.162/v1.8.183: ehrlich zum jeweils aktiven Weg (Cloudflare EU-Server: RAM-only, keine IP an Mitspieler;
  // sonst WebRTC + Apps Script wie bisher).
  function imZustimmungText() {
    if (imCfUrl()) {
      return t('Internet Multiplayer verbindet sich über den Cloudflare EU-Mehrspieler-Server (Serverstandort EU). Übertragen werden dein Name, der Raumcode, die Strecke, dein Auto, deine Rundenzeiten und im Rennen deine Position.')
        + '\n' + t('Bei einem Raum auf Ausdruck gehen auch der Name der Strecke und, nur wenn du eines auswählst, dein Foto der Strecke mit: verkleinert, ohne Aufnahmeort und Kameradaten, sichtbar für alle im Raum und gelöscht mit dem Raum.')
        + '\n' + t('Alle Raumdaten liegen ausschließlich vorübergehend im Arbeitsspeicher (RAM), es gibt keine Server-Logs und keine Cookies. Wenn der Host den Raum verlässt, wird der Raum sofort gelöscht (sonst spätestens nach 1 Stunde Inaktivität). Öffentliche Räume erscheinen mit Raumnamen, Strecke, Spielerzahl und Rennstatus in der Raumliste.')
        + '\n' + t('Hinweis zur IP-Adresse: Andere Spieler im Raum sehen deine IP-Adresse nie (keine Direktverbindung). Cloudflare verarbeitet deine IP-Adresse ausschließlich technisch, um die verschlüsselte WebSocket-Verbindung zuzustellen.');
    }
    return t('Internet Multiplayer verbindet die Geräte im Raum nach Möglichkeit direkt (WebRTC) und nutzt sonst den Server der Online-Zeiten (Google Apps Script). Übertragen werden dein Name, der Raumcode, die Strecke, dein Auto, deine Rundenzeiten und im Rennen deine Position.')
      + '\n' + t('Bei einem Raum auf Ausdruck geht auch der Name der Strecke mit (ein Foto nur über den EU-Server).')
      + '\n' + t('Raumdaten auf dem Server liegen nur vorübergehend im Zwischenspeicher und sind spätestens nach 1 Stunde gelöscht. Öffentliche Räume erscheinen mit Raumnamen, Strecke, Spielerzahl und Rennstatus in der Raumliste.')
      + '\n' + t('Hinweis zur IP-Adresse: Bei einer direkten Verbindung erfahren die Geräte der anderen Spieler im Raum technisch deine IP-Adresse (sie wird in der App nie angezeigt). Google sieht die Anfragen an den Server wie bei den Online-Zeiten.');
  }
  function imErklDruckHtml() {
    return '<p class="muted"><b>' + imEsc(t('Echtes Rennen auf Ausdruck')) + '</b> <span class="wip-tag">WIP</span> ' + imEsc(t('Alle fahren echte Autos auf derselben ausgedruckten Strecke, jeder zu Hause auf seinem eigenen Ausdruck. Du gibst der Strecke einen Namen und kannst ein Foto dazulegen, das die anderen im Raum sehen. Das Foto wird vor dem Senden verkleinert und neu gespeichert (ohne Aufnahmeort und Kameradaten), liegt nur im Arbeitsspeicher des EU-Servers und verschwindet mit dem Raum. Virtuell kann man in so einem Raum nicht mitfahren.')) + '</p>';
  }
  function imErklHtml() {
    if (imCfUrl()) {
      return '<p class="muted">' + imEsc(t('Jeder fährt auf seiner eigenen Bahn oder virtuell, alle sehen die Zeiten der anderen. Der Host startet das Rennen (oder eine Meisterschaft), die Ampel kommt überall zur selben Zeit.')) + '</p>'
        + '<p class="muted">' + imEsc(t('Die Verbindung läuft verschlüsselt über den Cloudflare EU-Mehrspieler-Server (Serverstandort EU, ~20-50 ms, für echte und virtuelle Autos). Andere Spieler sehen deine IP-Adresse nie. Alle Raumdaten liegen ausschließlich vorübergehend im Arbeitsspeicher (RAM), ohne Server-Logs und ohne Cookies, und werden sofort gelöscht, sobald der Host den Raum verlässt (sonst spätestens nach 1 Stunde).')) + '</p>'
        + '<p class="muted">' + imEsc(t('Öffentliche Räume erscheinen in der Raumliste; private Räume sind nur mit Raumcode erreichbar. Gleiche Strecke wird gewertet, eine andere Strecke steht mit dem Vermerk darunter. In der virtuellen Fahrt siehst du die Autos der anderen auf derselben Strecke mit ihrem Namen darüber, ohne Kollision.')) + '</p>' + imErklDruckHtml();
    }
    const el = $('im-erkl');
    return el ? el.innerHTML + imErklDruckHtml() : '';
  }
  function imVorbereiten(weiter) {
    const name = imNameLesen();
    const eingabe = name ? null : { label: t('Mein Name'), wert: '' };
    const nameAusDialog = () => { const feld = $('k-frage-eingabe-feld'); return ((feld ? feld.value : '') || (typeof kFrageWert !== 'undefined' ? kFrageWert : '') || '').trim(); };
    if (imZugestimmt() && name) { weiter(); return; }
    if (imZugestimmt()) {
      konsoleFrage(t('Internet Multiplayer'), t('Unter welchem Namen sehen dich die anderen?'),
        [[t('Weiter'), () => { const n = nameAusDialog(); if (!n) { imStatus(t('Ohne Namen geht es nicht.'), true); return; } imNameSetzen(n); weiter(); }],
         [t('Abbrechen'), null]], true, null, eingabe);
      return;
    }
    konsoleFrage(t('Internet Multiplayer'), imZustimmungText(),
      [[t('Einverstanden'), () => {
         if (!name) { const n = nameAusDialog(); if (!n) { imStatus(t('Ohne Namen geht es nicht.'), true); return; } imNameSetzen(n); }
         try { localStorage.setItem(IM_JA_STORE, '1'); } catch (e) { /* dann wird beim naechsten Mal wieder gefragt */ }
         weiter();
       }],
       [t('Abbrechen'), null]], true, null, eingabe);
  }

  // ---- Server ----------------------------------------------------------------------------------------------------
  function imUrl() {
    try {
      const u = chOnline().url || CH_STANDARD_URL;
      // Legacy Apps-Script-Raum-Fallback: falls CH_STANDARD_URL auf Cloudflare Zeiten (cf-zeiten) steht,
      // fuer art='raum' weiter das Apps Script nutzen (Haupt-MP laeuft ueber IM_CF_STANDARD_URL).
      if (u && /omegasim-zeiten\./.test(u) && typeof CH_ALT_GOOGLE_URL === 'string') return CH_ALT_GOOGLE_URL;
      return u;
    } catch (e) { return CH_STANDARD_URL; }
  }
  async function imPost(d, timeoutMs) {
    const t0 = Date.now();
    // text/plain ohne JSON-Kopf: kein CORS-Vorabruf (wie chEintragSenden).
    const init = { method: 'POST', body: JSON.stringify(Object.assign({ art: 'raum' }, d)), cache: 'no-store' };
    let tm = null;
    if (timeoutMs > 0 && typeof AbortController === 'function') {
      const ctrl = new AbortController();
      init.signal = ctrl.signal;
      tm = setTimeout(() => { try { ctrl.abort(); } catch (e) { /* egal */ } }, timeoutMs);
    }
    let r;
    try {
      r = await fetch(imUrl(), init);
    } finally {
      if (tm) clearTimeout(tm);
    }
    const t1 = Date.now();
    const j = await r.json();
    if (j && Number.isFinite(j.zeit)) {
      im.letzteServerZeit = j.zeit;
      im.letzteServerLokal = Math.round((t0 + t1) / 2);
      imUhrProbe(t0, t1, j.zeit);
    }
    // Ein altes Skript ohne Block RAUM antwortet mit der Pruefung der Challenge-Zeiten.
    if (j && !j.ok && j.fehler === 'unbekannte Challenge') throw Object.assign(new Error(t('Der Server kennt Internet Multiplayer noch nicht (Apps Script neu bereitstellen).')), { endgueltig: true });
    return j;
  }
  function imInfo() {
    const virt = typeof fahrModusVirtuell === 'function' && fahrModusVirtuell();
    const st = imStrecke();
    const o = { m: virt ? 'v' : 'r', sk: st.sk, c: st.c, a: '', l: '', lv: '', sn: '' };
    // v1.8.155: Name der Strecke (freie Strecke) fuer die Lobby; das Skript kennt das Feld sn schon seit 1.8.105.
    try {
      if (st.f === 'autobahn') o.sn = 'Infinite Autobahn (A7)';
      else if (st.f && typeof VF_FREIE !== 'undefined' && VF_FREIE[st.f]) o.sn = String(VF_FREIE[st.f].name).slice(0, 32);
    } catch (e) { o.sn = ''; }
    if (st.druck) o.sn = st.druck.slice(0, 32);   // v1.9.31: aeltere Apps kennen st.d nicht und zeigen diesen Namen
    try {
      if (virt && typeof vfAutoWahl === 'function') {
        const wAkt = vfAutoWahl();
        o.a = (typeof VF !== 'undefined' && VF.aktiv && VF.hubschrauber)
          ? ((typeof vfIstLuftId === 'function' && vfIstLuftId(wAkt)) ? wAkt
            : (VF.flieger && typeof VF_FLUGZEUG !== 'undefined' ? VF_FLUGZEUG : (typeof VF_HELIKOPTER !== 'undefined' ? VF_HELIKOPTER : wAkt)))
          : wAkt;
        o.l = vfLack() || ''; o.lv = vfLivree(o.a) || '';
      }
      else if (typeof playerCar !== 'undefined' && playerCar) o.a = String(carModellWert(playerCar.modellId) || '').slice(0, 24);
    } catch (e) { /* ohne Auto */ }
    return o;
  }
  function imSpeichern() {
    try {
      if (!im.an) localStorage.removeItem(IM_RAUM_STORE);
      else localStorage.setItem(IM_RAUM_STORE, JSON.stringify({ code: im.code, pid: im.pid, tok: im.tok, cf: imCf.aktiv ? imCf.url : '', at: Date.now() }));
    } catch (e) { /* privat */ }
  }
  function imGemerkt() { try { return JSON.parse(localStorage.getItem(IM_RAUM_STORE) || 'null'); } catch (e) { return null; } }
  function imStatus(text, schlecht) {
    im.status = text;
    const el = $('im-status');
    if (el) { el.textContent = text; el.style.color = schlecht ? 'var(--bad)' : ''; }
  }
  function imBeitretenFertig(j, cfUrl, initFallback) {
    im.an = true; im.code = j.code; im.pid = j.pid; im.tok = j.tok; im.name = imNameLesen();
    // v1.8.171: rennenNr zuruecksetzen! Sonst verweigerte imStartPruefen in einem neuen Raum jedes Rennen #1.
    im.rennenNr = 0; im.rennen = null; im.endeNr = -1; im.host = ''; im.fehler = 0; im.geister = {};
    im.infoGesendet = ''; im.stGesendet = ''; im.planGesendet = '';
    im.stUebernommen = ''; im.stHinweisCode = ''; im.ortVor = null; im.ortVorMap = {};
    im.meisterStand = null; im.meisterStandId = 0;
    im.foto = imFotoNeu();
    imP2pAufraeumen();
    imCfAufraeumen();
    imP2p.serverIce = Array.isArray(j && j.iceServers) ? j.iceServers.filter((x) => x && x.urls) : [];
    imP2p.hostPid = '';
    imP2p.gen++;
    if (cfUrl) {
      imCf.aktiv = true;
      imCf.url = cfUrl;
      imCf.geschlossen = false;
      imCf.state = 'connecting';
      imCf.initFallback = typeof initFallback === 'function' ? initFallback : null;
      if (im.timer) { clearTimeout(im.timer); im.timer = null; }
      im.zuletztOk = Date.now();
    }
    imSpeichern();
    imBrowserTakt();
    const p2pStart = (j && j.raum && j.raum.start && Number.isFinite(j.zeit))
      ? { inMs: Math.max(0, j.raum.start.at - j.zeit) } : null;
    if (j.raum) imRaumAufnehmen(j.raum, p2pStart);
    if (imCf.aktiv) imCfVerbinden(false);
    else imTaktPlanen(200);
  }
  async function imErstellen(opts) {
    if (im.an) { imStatus(t('Du bist schon in einem Raum.')); return; }
    // v1.9.31 BESTELLT: "Mach es so, dass ich auch einen Raum für ein echtes Rennen mit Ausdruck anlegen kann."
    const druck = opts && opts.druck !== undefined ? opts.druck : imDruckVorLesen();
    if (druck === false) { imDruckNameFehlt(); return; }
    imVorbereiten(async () => {
      imStatus(t('Raum wird erstellt …'));
      try {
        if (druck) {
          if (imAufAusdruckStellen()) showHudToast(t('Umgestellt auf echtes Fahren mit Ausdruck'));
          try { localStorage.setItem(IM_DRUCK_STORE, druck.name); } catch (e) { /* privat */ }
        }
        im.druck = druck ? { name: druck.name, foto: (typeof IM_FOTO_ERLAUBT !== 'undefined' && IM_FOTO_ERLAUBT) ? (druck.foto || '') : '' } : null;
        const pubEl = $('im-pub');
        const pub = opts && opts.pub !== undefined ? !!opts.pub : (pubEl ? !!pubEl.checked : true);
        const rnEl = $('im-raumname');
        const rname = String((opts && opts.rname !== undefined ? opts.rname : (rnEl ? rnEl.value : '')) || '').trim().slice(0, 24);
        const payload = { name: imNameLesen(), info: imInfo(), plan: imPlanBauen(), pub, rname };
        const erfolgStatus = () => {
          imStatus(pub ? t('Öffentlicher Raum erstellt. Erscheint in der Raumliste oder per Code.') : t('Privater Raum erstellt. Nur mit dem Raumcode erreichbar.'));
        };
        const appsScriptNeu = async (vorhanden) => {
          const j = (vorhanden && vorhanden.ok && vorhanden.code)
            ? vorhanden
            : await imPost(Object.assign({ a: 'neu', k: 'n' + Math.random().toString(36).slice(2, 12) }, payload));
          if (!j || !j.ok) throw new Error(t((j && j.fehler) || 'abgelehnt'));
          imBeitretenFertig(j);
          erfolgStatus();
        };
        // v1.8.245: Alte temporäre WS-Blockade bei jedem bewussten Erstellen loeschen (verhindert falschen Apps-Script-Zwang nach kurzem WLAN-/VPN-Wechsel).
        if (imCfUrl()) imCf.wsBlockiertBis = 0;
        const cfUrl = imCfUrlAktiv();
        const wsOk = cfUrl ? await imCfWsVorpruefen(cfUrl) : false;
        if (cfUrl && wsOk) {
          // v1.8.232: Begleit-Raum auf Apps Script anlegen (gleicher 5-Zeichen-Code auf CF), damit Geraete in Netzen mit
          // blockiertem *.workers.dev (z. B. Uni-/Firmen-Firewall) den Raum ebenfalls sehen und nahtlos beitreten koennen.
          let asJ = null;
          try {
            const pr = await imPost(Object.assign({ a: 'neu', k: 'n' + Math.random().toString(36).slice(2, 12) }, payload), 4000);
            if (pr && pr.ok && pr.code && pr.pid && pr.tok) asJ = pr;
          } catch (e) { asJ = null; }
          try {
            const cfPayload = asJ ? Object.assign({}, payload, { code: asJ.code }) : payload;
            const j = await imCfFetch(cfUrl, '/rooms', { method: 'POST', body: JSON.stringify(cfPayload) });
            if (!j || !j.ok) throw new Error(t((j && j.fehler) || 'abgelehnt'));
            imBeitretenFertig(j, cfUrl, () => appsScriptNeu(asJ).catch((e) => imStatus(t('Fehler') + ': ' + (e.message || e), true)));
            if (asJ) imCfStandbyStarten(asJ);
            erfolgStatus();
            return;
          } catch (cfErr) {
            if (!cfErr || !cfErr.fallback) {
              if (asJ) imPost({ a: 'weg', code: asJ.code, pid: asJ.pid, tok: asJ.tok }, 3000).catch(() => {});
              throw cfErr;
            }
            imCfFallbackToast();
            await appsScriptNeu(asJ);
            return;
          }
        }
        await appsScriptNeu();
      } catch (e) { if (!im.an) im.druck = null; imStatus(t('Fehler') + ': ' + (e.message || e), true); }
    });
  }
  async function imBeitreten(roh, quelle) {
    const code = imCodeNorm(roh !== undefined ? roh : ($('im-code-feld') || { value: '' }).value);
    if (!code) { imStatus(t('Der Raumcode hat 5 Zeichen (Buchstaben und Ziffern).'), true); return; }
    if (im.an) { imStatus(t('Du bist schon in einem Raum.')); return; }
    imVorbereiten(async () => {
      imStatus(t('Trete bei …'));
      im.druck = null;
      try {
        const alt = imGemerkt();
        const rj = imRejoinLesen(code);
        const appsScriptBei = async () => {
          // Derselbe Raum wie zuletzt (Funkloch, neu geladen): mit der alten Kennung weiter, nicht als neuer Spieler.
          if (alt && alt.code === code && alt.pid && alt.tok && !alt.cf) {
            const w = await imPost({ a: 'zug', code, pid: alt.pid, tok: alt.tok, info: imInfo() });
            if (w && w.ok) { imBeitretenFertig({ code, pid: alt.pid, tok: alt.tok, raum: w.raum }); imStatus(t('Wieder im Raum.')); return; }
          }
          const j = await imPost({ a: 'bei', k: 'n' + Math.random().toString(36).slice(2, 12), code, name: imNameLesen(), info: imInfo() });
          if (!j || !j.ok) throw new Error(t((j && j.fehler) || 'abgelehnt'));
          imBeitretenFertig(j);
          imStatus(t('Im Raum. Der Host startet das Rennen.'));
        };
        if (quelle !== 'umzug_as' && imCfUrl()) imCf.wsBlockiertBis = 0;
        const cfUrl = quelle === 'umzug_as' ? '' : imCfUrlAktiv();
        const wsOk = cfUrl ? await imCfWsVorpruefen(cfUrl) : false;
        if (cfUrl && wsOk) {
          try {
            const body = { name: imNameLesen(), info: imInfo() };
            if (alt && alt.code === code && alt.pid && alt.tok && alt.cf === cfUrl) {
              body.pid = alt.pid;
              body.tok = alt.tok;
            } else if (rj && rj.pid && rj.tok && (!rj.cf || rj.cf === cfUrl)) {
              body.pid = rj.pid;
              body.tok = rj.tok;
            }
            if (rj && rj.rkey) body.rkey = rj.rkey;
            const j = await imCfFetch(cfUrl, '/rooms/' + encodeURIComponent(code) + '/join', { method: 'POST', body: JSON.stringify(body) });
            if (j && j.ok) {
              imBeitretenFertig(j, cfUrl, () => appsScriptBei().catch((e) => imStatus(t('Fehler') + ': ' + (e.message || e), true)));
              imStatus((body.pid || j.rejoined) ? t('Wieder im Raum.') : t('Im Raum. Der Host startet das Rennen.'));
              return;
            }
            // v1.8.232: Raum existiert nur auf Apps Script (Host hinter Firewall) -> 404 nahtlos auf Apps Script pruefen.
            const fehl = String((j && j.fehler) || '');
            if (fehl !== 'Raum nicht gefunden' && fehl !== 'nicht gefunden') {
              throw new Error(t(fehl || 'abgelehnt'));
            }
          } catch (cfErr) {
            if (!cfErr || !cfErr.fallback) throw cfErr;
            imCfFallbackToast();
          }
        }
        await appsScriptBei();
      } catch (e) { imStatus(t('Fehler') + ': ' + (e.message || e), true); }
    });
  }
  function imZuruecksetzen(text, opts) {
    const warZusch = !!(im.rennen && im.rennen.zuschauer);
    const warAktivRennen = !!(im.rennen || (typeof raceState !== 'undefined' && (raceState === 'racing' || raceState === 'countdown' || raceState === 'finishing')));
    if (!(opts && opts.keepRejoin)) imRejoinLoeschen();
    im.an = false; im.raum = null; im.rennenNr = 0; im.rennen = null; im.geister = {}; im.posPuffer = [];
    im.meisterStand = null; im.meisterStandId = 0; im.planGesendet = '';
    im.druck = null; im.foto = imFotoNeu();   // v1.9.31: Name und Foto gehoeren zum Raum
    im.stUebernommen = ''; im.stHinweisCode = ''; im.stPopupGefragt = ''; im.stAbgelehnt = ''; im.ortVor = null; im.ortVorMap = {};
    if (typeof imMpRegeln !== 'undefined') imMpRegeln = null;
    // v1.8.276 GEMELDET: Nach dem Verlassen eines Mehrspieler-Raums hing raceState weiter auf 'racing',
    // sodass "Zurueck ins Rennen" stehen blieb und keine andere Strecke gefahren werden konnte.
    if (typeof vfAktiv === 'function' && vfAktiv() && typeof virtuellBeenden === 'function') {
      try { virtuellBeenden(); } catch (e) { /* egal */ }
    }
    if (warAktivRennen && !warZusch && typeof raceState !== 'undefined' && (raceState === 'racing' || raceState === 'countdown' || raceState === 'finishing') && typeof requestRaceStop === 'function') {
      try { requestRaceStop(); } catch (e) { /* egal */ }
    }
    try { if (typeof kErgebnisWartet !== 'undefined') kErgebnisWartet = false; const kb = $('k-ergebnis'); if (kb) kb.hidden = true; } catch (e) { /* egal */ }
    imEigenZurueck();
    imStartLaedt(false);
    imP2pAufraeumen();
    imCfAufraeumen();
    imP2p.serverIce = [];
    imP2p.hostPid = '';
    if (im.timer) { clearTimeout(im.timer); im.timer = null; }
    imPosTakt();
    if (typeof eoAutoZuruecksetzen === 'function') eoAutoZuruecksetzen();
    if (typeof autoGelb !== 'undefined' && autoGelb) autoGelb.fremd = '';
    imSpeichern();
    imZeichnen();
    if (typeof konsoleMpStatus === 'function') { try { konsoleMpStatus(); } catch (e) { /* egal */ } }
    if (typeof konsoleFahrenZeichnen === 'function') { try { konsoleFahrenZeichnen(); } catch (e) { /* egal */ } }
    imBrowserTakt();
    if (text) imStatus(text);
  }
  async function imVerlassen() {
    if (!im.an) return;
    // v1.8.175/v1.8.183 BESTELLT: Host verlaesst den Raum -> Raum sofort schliessen und aus Raumliste entfernen.
    const warHost = imIstHost();
    const keepRejoin = !warHost && !!im.rennen && !(im.rennen.zuschauer);
    if (keepRejoin) imRejoinSpeichern(true);
    if (imCf.aktiv) {
      const cfUrl = imCf.url, code = im.code, pid = im.pid, tok = im.tok;
      if (warHost) imCfStandbySchliessen();
      const gesendet = imCfSenden({ t: 'weg' });
      imCf.geschlossen = true;
      imZuruecksetzen(warHost ? t('Raum geschlossen.') : t('Raum verlassen.'), { keepRejoin });
      if (!gesendet && cfUrl && code && pid && tok) {
        try {
          await fetch(cfUrl + '/rooms/' + encodeURIComponent(code) + '/leave', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pid, tok }),
            cache: 'no-store'
          });
        } catch (e) { /* Server raeumt nach 15 s / 1 h auf */ }
      }
      return;
    }
    if (warHost) imP2pEvtAlle({ t: 'raum_zu' });
    else imP2pByeSenden();
    const d = { a: 'weg', code: im.code, pid: im.pid, tok: im.tok };
    imZuruecksetzen(warHost ? t('Raum geschlossen.') : t('Raum verlassen.'), { keepRejoin });
    try { await imPost(d); } catch (e) { /* der Server raeumt nach 3 min selbst auf */ }
  }
  // v1.8.267 BESTELLT: Optionen vor dem Raumerstellen, was der Host erzwingt (Strecke ist immer identisch).
  // Die Felder vor dem Erstellen (#im-zw-*) und im Raum (#im-force-preset, #im-in-zw-*) bleiben immer synchron.
  const IM_ZWANG_PAARE = [
    ['im-zw-fg', 'im-force-preset', 'fg', true],
    ['im-zw-spr', 'im-in-zw-spr', 'spr', false],
    ['im-zw-rei', 'im-in-zw-rei', 'rei', false],
    ['im-zw-sch', 'im-in-zw-sch', 'sch', false],
    ['im-zw-umg', 'im-in-zw-umg', 'umg', true],
    ['im-zw-auto', 'im-in-zw-auto', 'auto', false],
    ['im-zw-bop', 'im-in-zw-bop', 'bop', false]
  ];
  function imZwangLesen() {
    const o = { fg: true, spr: false, rei: false, sch: false, umg: true, auto: false, bop: false };
    IM_ZWANG_PAARE.forEach(([vorId, inId, key, def]) => {
      const el = (im.an && $(inId)) || $(vorId) || $(inId);
      o[key] = el ? !!el.checked : def;
    });
    return o;
  }
  function imZwangSyncVon(quellId) {
    for (const [vorId, inId] of IM_ZWANG_PAARE) {
      if (quellId === vorId && $(vorId) && $(inId)) $(inId).checked = $(vorId).checked;
      else if (quellId === inId && $(vorId) && $(inId)) $(vorId).checked = $(inId).checked;
    }
  }
  // v1.8.162/v1.8.267 BESTELLT: "Track, Fahrzeugeinstellungen, und Rennueberblick (Art, zB Anzahl Runden oder Minuten) sollte
  // auch im Raum angezeigt werden." Kompakte Fahrzeugeinstellungen + Zwang-Optionen des Hosts fuer plan.x.fz.
  function imFahrzeugInfos() {
    const virt = imVirtuell();
    let fg = '', auto = '', sprS = '', reiS = '', sch = false, spr = false, rei = false;
    try {
      if (virt) {
        fg = typeof vfHandling === 'function' ? vfHandling() : 'gt3';
        auto = typeof vfAutoWahl === 'function' ? vfAutoWahl() : '';
        sprS = typeof vfSpritStufe === 'function' ? vfSpritStufe().id : 'eins';
        reiS = typeof vfReifenStufe === 'function' ? vfReifenStufe().id : 'eins';
        spr = sprS !== 'aus';
        rei = reiS !== 'aus';
      } else {
        fg = (typeof window.__presetActive === 'function' && window.__presetActive()) || 'eigen';
        auto = (typeof playerCar !== 'undefined' && playerCar && typeof carModellWert === 'function')
          ? String(carModellWert(playerCar.modellId) || '').slice(0, 24) : '';
        sch = !!($('setting-crash-damage') && $('setting-crash-damage').checked && $('setting-crash-schaden') && $('setting-crash-schaden').checked);
        spr = !!($('setting-fuel-drain') && Number($('setting-fuel-drain').value) > 0);
        rei = !!($('setting-tyres') && Number($('setting-tyres').value) > 0);
      }
    } catch (e) { /* Standardwerte */ }
    const z = imZwangLesen();
    // Wird Spritverbrauch oder Reifenverschleiss ausdruecklich erzwungen, mindestens 1x ('eins') aktivieren.
    const sprZwangStufe = virt ? (z.spr ? (sprS && sprS !== 'aus' ? sprS : 'eins') : sprS) : '';
    const reiZwangStufe = virt ? (z.rei ? (reiS && reiS !== 'aus' ? reiS : 'eins') : reiS) : '';
    return {
      m: virt ? 'v' : 'r',
      fg,
      auto: String(auto || '').slice(0, 24),
      sprS: sprZwangStufe,
      reiS: reiZwangStufe,
      zw: z.fg ? 1 : 0,
      zwFg: z.fg ? 1 : 0,
      zwSpr: z.spr ? 1 : 0,
      zwRei: z.rei ? 1 : 0,
      zwSch: z.sch ? 1 : 0,
      zwUmg: z.umg ? 1 : 0,
      zwAuto: z.auto ? 1 : 0,
      zwBop: z.bop ? 1 : 0,
      sch: sch ? 1 : 0,
      spr: (spr || z.spr) ? 1 : 0,
      rei: (rei || z.rei) ? 1 : 0
    };
  }
  function imRegelnLesen() {
    const fl = typeof raceFehllesUngueltigAn === 'function' ? raceFehllesUngueltigAn() : !!($('race-fehlles-ungueltig') && $('race-fehlles-ungueltig').checked);
    const ra = typeof rammAb === 'function' ? rammAb() : (parseInt(($('race-ramm-ab') || {}).value, 10) || 0);
    const rs = typeof rammStrafeS === 'function' ? rammStrafeS() : (parseFloat(($('race-ramm-strafe') || {}).value) || 5);
    const ps = typeof racePitPenaltyS === 'number' ? racePitPenaltyS : (parseInt(($('race-pit-penalty') || {}).value, 10) || 10);
    return { fl: fl ? 1 : 0, bt: boxTempoStrafeS(), ra: Math.max(0, Math.min(5, ra | 0)), rs: Math.max(0, Math.min(60, Math.round(rs))), ps: Math.max(0, Math.min(300, ps | 0)) };
  }
  // Laufzeit-Zwang aus dem Plan fuer virtuellStarten({ zwang }) (ueberschreibt nie Solo-localStorage).
  // v1.9.28 BESTELLT: "virtuelle Gaeste in einem echten Rennen fahren automatisch Pacejka (wie echte CH Autos)", damit der
  // Lokale Zwilling des Hosts (er faehrt echte Autos) mithalten kann. Gilt nur fuer Auto-Gaeste: Hubschrauber/Flugzeug
  // folgt der Zwilling ohnehin nicht, sie bleiben wie gewaehlt. Reine Laufzeit-Regel, die Solo-Wahl bleibt unberuehrt.
  function imEchtHostPacejka(plan) {
    const p = imPlanDaten(plan);
    const fz = p && p.fz && typeof p.fz === 'object' ? p.fz : null;
    if (!fz || fz.m !== 'r') return false;
    try {
      const a = typeof vfAutoWahl === 'function' ? vfAutoWahl() : '';
      if (typeof vfIstLuftId === 'function' && vfIstLuftId(a)) return false;
      if (typeof VF_HELIKOPTER !== 'undefined' && a === VF_HELIKOPTER) return false;
      if (typeof VF_FLUGZEUG !== 'undefined' && a === VF_FLUGZEUG) return false;
    } catch (e) { /* Auto unbekannt: als Auto behandeln */ }
    return true;
  }
  // Garage: im Raum eines echt fahrenden Hosts zeigt der virtuelle Gast Pacejka als erzwungen ('schnell') oder null.
  function imGastHandlingZwang() {
    if (!im.an || !im.raum || imIstHost()) return null;
    return imEchtHostPacejka(im.raum.plan) ? 'schnell' : null;
  }
  function imPlanZwang(plan) {
    const p = imPlanDaten(plan);
    const fz = p && p.fz && typeof p.fz === 'object' ? p.fz : null;
    if (fz && fz.m === 'r') return imEchtHostPacejka(plan) ? { fg: 'schnell' } : null;
    if (!fz || fz.m !== 'v') return null;
    const o = {};
    const zwFg = fz.zwFg !== undefined ? !!fz.zwFg : !!fz.zw;
    if (zwFg && fz.fg) o.fg = fz.fg;
    if (fz.zwSpr) o.spr = (fz.sprS && fz.sprS !== 'aus') ? fz.sprS : 'eins';
    if (fz.zwRei) o.rei = (fz.reiS && fz.reiS !== 'aus') ? fz.reiS : 'eins';
    if (fz.zwAuto && fz.auto) o.auto = fz.auto;
    if (fz.zwBop && fz.auto && !(typeof vfIstLuftId === 'function' && vfIstLuftId(fz.auto))) {
      o.bopAuto = fz.auto;
      if (fz.fg) o.fg = fz.fg;
    }
    return Object.keys(o).length ? o : null;
  }
  // v1.9.52: Virtueller Host fuehrt die gemeinsamen NPCs fuer alle Gaeste (keine doppelten/abweichenden lokalen NPCs).
  function imHostNpcSynchron(plan) {
    if (!im.an || !im.raum || im.raum.tag) return false;
    const d = imPlanDaten(plan || im.raum.plan);
    if (d && d.fz && d.fz.m === 'r') return false;
    if (d && d.fz && d.fz.m === 'v') return true;
    const host = (im.raum.spieler || []).find((p) => p && String(p.pid) === String(im.raum.host));
    return !!(host && host.info && host.info.m === 'v');
  }
  // Kompakter Fingerabdruck der Host-Einstellungen, damit Aenderungen im Menue den Raumueberblick live aktualisieren.
  function imPlanFingerabdruck() {
    try {
      const fz = imFahrzeugInfos();
      const st = imMenueStrecke();
      const umg = fz.zwUmg && typeof vfMpUmgAktuell === 'function' ? vfMpUmgAktuell(!!(st && st.f)) : null;
      const rg = imRegelnLesen();
      return JSON.stringify([
        st && st.m, st && st.f, st && st.g, st && st.c ? st.c.slice(0, 80) : '',
        typeof raceMode !== 'undefined' ? raceMode : '', typeof raceLimit !== 'undefined' ? raceLimit : 0,
        typeof raceWxStart !== 'undefined' ? raceWxStart : '', typeof raceWxChange !== 'undefined' ? !!raceWxChange : false,
        typeof raceFlying !== 'undefined' ? !!raceFlying : false, typeof racePitRequired !== 'undefined' ? racePitRequired : 0,
        typeof raceFuelStartL !== 'undefined' ? raceFuelStartL : 0,
        typeof autoGelbModus === 'function' ? autoGelbModus() : 'aus',
        fz.m, fz.fg, fz.auto, fz.sprS, fz.reiS, fz.zwFg, fz.zwSpr, fz.zwRei, fz.zwSch, fz.zwUmg, fz.zwAuto, fz.zwBop, fz.sch, fz.spr, fz.rei, rg, umg
      ]);
    } catch (e) { return ''; }
  }
  // Kompakte Meisterschafts-Angaben fuer plan.x.meister (ohne doppelten Streckencode, passt in 1500 Zeichen).
  function imMeisterPlanKurz(m) {
    if (!m || typeof m !== 'object') return undefined;
    const o = { id: m.id, nr: m.nr, von: m.von, titel: String(m.titel || '').slice(0, 80) };
    if (m.fertig) o.fertig = 1;
    if (m.strecke && m.strecke.bahn === false) o.bahn = 0;
    if (Array.isArray(m.stand) && m.stand.length) {
      o.stand = m.stand.slice(0, 8).map((s) => (s.k > 0 ? { n: String(s.n || '').slice(0, 16), p: s.p | 0, k: s.k | 0 } : { n: String(s.n || '').slice(0, 16), p: s.p | 0 }));
    }
    if (m.ballast && typeof m.ballast === 'object' && Object.keys(m.ballast).length) o.ballast = m.ballast;
    return o;
  }
  // Rennplan: derselbe wie "Rennen fuer alle" im WLAN (mpPlanBauen: Modus, Laenge, Wetter, Wind, Zufallsevents,
  // automatische Gelbe Flagge, Preset). Wetterplan, Wind und Zufallsevents gehen als ein Textfeld x mit (hoechstens
  // 1500 Zeichen; zu gross: erst ohne Zufallsevents, dann ohne Wetterplan).
  // v1.8.155: in x ausserdem die Strecke des Hosts (st, imMenueStrecke) und die Startreihenfolge (ord, Host zuerst).
  // v1.8.162: dazu Fahrzeugeinstellungen (fz) fuer den Raumueberblick und Meisterschaft (meister).
  function imPlanBauen(extraMeister) {
    let p;
    try { p = mpPlanBauen(); } catch (e) { p = { modus: typeof raceMode !== 'undefined' ? raceMode : 'laps', limit: typeof raceLimit !== 'undefined' ? raceLimit : 5 }; }
    const fz = imFahrzeugInfos();
    // Erzwungenes Preset im Internet Multiplayer: eigener Schalter #im-force-preset (echt: Preset, virtuell: fz.fg).
    if (!extraMeister && !p.meister) {
      if (fz.zw && fz.m === 'r' && fz.fg && fz.fg !== 'eigen') p.preset = fz.fg;
      else if (!fz.zw) p.preset = '';
    }
    let st = null;
    try {
      if (p.meister && p.meister.strecke && p.meister.strecke.st) st = p.meister.strecke.st;
      else st = imMenueStrecke();
    } catch (e) { st = null; }
    if (st && !st.f && !st.c && !st.d) st = null;
    const mRoh = extraMeister || p.meister || null;
    const umg = fz.zwUmg && typeof vfMpUmgAktuell === 'function' ? vfMpUmgAktuell(!!(st && st.f)) : undefined;
    const rg = imRegelnLesen();
    const x = { st: st || undefined, ord: imReihenfolge(), fz, rg, umg, meister: imMeisterPlanKurz(mRoh), wetterPlan: p.wetterPlan, wind: p.wind, zev: p.zev };
    let xs = JSON.stringify(x);
    if (xs.length > 1500) { delete x.zev; xs = JSON.stringify(x); }
    if (xs.length > 1500) { delete x.wetterPlan; xs = JSON.stringify(x); }
    if (xs.length > 1500) { delete x.wind; xs = JSON.stringify(x); }
    if (xs.length > 1500 && x.meister && x.meister.stand) { x.meister.stand = x.meister.stand.slice(0, 4); xs = JSON.stringify(x); }
    if (xs.length > 1500) { delete x.rg; xs = JSON.stringify(x); }
    if (st) im.stGesendet = JSON.stringify(st);
    im.planGesendet = imPlanFingerabdruck();
    const istFlug = !!(st && (st.f === 'flugplatz' || st.f === 'autobahn'));
    return { modus: istFlug ? 'practice' : p.modus, limit: (istFlug || p.modus === 'practice') ? 0 : p.limit, wx: p.wx, wxChange: !!p.wxChange, fliegend: !!p.fliegend, pit: p.pit || 0,
             tank: p.tank || 0, autoGelb: p.autoGelb || 'aus', preset: p.preset || '', ampelVerzog: p.ampelVerzog || 0, x: xs };
  }
  function imPlanAuspacken(plan) {
    const p = Object.assign({}, plan || {});
    try { if (p.x) Object.assign(p, JSON.parse(p.x)); } catch (e) { /* ohne Wetterplan */ }
    delete p.x;
    // v1.8.175: Client-Schutz vor altem Apps Script (das 0 auf 5 klemmt): Training immer ohne Limit.
    if (p.modus === 'practice') p.limit = 0;
    return p;
  }
  function imIstHost() { return im.an && im.raum && im.raum.host === im.pid; }
  // v1.8.155 BESTELLT: "Wenn ich 'Rennen für alle starten' drücke, soll ein Ladesymbol angezeigt werden (sofern dann etwas
  // passiert)." Vom Druck bis zur Ampel (oder einer Fehlermeldung) drehen sich ein Symbol am Knopf der Lobby und an der
  // Kachel auf FAHREN; ein zweiter Druck tut in der Zeit nichts. Hoechstens IM_START_MAX_MS, dann von selbst aus.
  function imStartLaedt(an) {
    im.startLaeuft = !!an;
    clearTimeout(im.startUhr);
    im.startUhr = an ? setTimeout(() => imStartLaedt(false), IM_START_MAX_MS) : null;
    const b = $('im-start');
    if (b) { b.disabled = !!an; b.classList.toggle('im-laedt', !!an); b.setAttribute('aria-busy', an ? 'true' : 'false'); }
    imFahrenKachel();
  }
  async function imStartFuerAlle() {
    if (im.startLaeuft) return;   // kein Doppeldruck
    if (!imIstHost()) { imStatus(t('Nur der Host startet das Rennen.'), true); return; }
    imStartLaedt(true);
    imStatus(t('Start für alle wird vorbereitet …'));
    const nrVor = im.rennenNr;
    try {
      if (imCf.aktiv) {
        if (!imCfSenden({ t: 'start', plan: imPlanBauen() })) {
          throw new Error(t('Keine Verbindung zum EU-Server'));
        }
        imCfStandbySchliessen();
        return;
      }
      if (im.planTimer) { clearTimeout(im.planTimer); im.planTimer = null; }
      const j = await imPost({ a: 'start', code: im.code, pid: im.pid, tok: im.tok, plan: imPlanBauen() });
      if (!j || !j.ok) throw new Error(t((j && j.fehler) || 'abgelehnt'));
      // v1.8.171: Zielzeit in der Host-Uhr (hat) plus Restzeit (inMs) ueber P2P mitschicken, damit Gaeste mit eigenem
      // P2P-Uhrabgleich auf die Millisekunde gleichzeitig starten und nie durch verrauschten Server-Offset scheitern.
      const hostLokal = j.raum && j.raum.start ? Math.round(imStartLokal(j.raum.start)) : 0;
      if (j.raum && j.raum.start) {
        imP2pEvtAlle({ t: 'start', start: j.raum.start, plan: j.raum.plan, phase: j.raum.phase,
                       hat: hostLokal, hts: Date.now(), inMs: Math.max(0, hostLokal - Date.now()) });
      }
      imRaumAufnehmen(j.raum, hostLokal ? { hat: hostLokal, inMs: Math.max(0, hostLokal - Date.now()) } : null);
      // Nichts uebernommen (Start zu knapp, Uhr daneben): kein Ladesymbol stehen lassen. Sonst endet es mit der Ampel
      // (imRennenUebernehmen), auch wenn die Strecke erst noch geladen wird.
      if (im.rennenNr === nrVor || !im.rennen) imStartLaedt(false);
      imTaktPlanen(500);
    } catch (e) {
      imStartLaedt(false);
      const txt = t('Start für alle fehlgeschlagen') + ': ' + (e.message || e);
      imStatus(txt, true);
      if (typeof showHudToast === 'function') showHudToast(txt);
    }
  }
  async function imEndeFuerAlle() {
    if (!imIstHost()) { imStatus(t('Nur der Host beendet das Rennen.'), true); return; }
    try {
      if (imCf.aktiv) {
        if (!imCfSenden({ t: 'ende' })) throw new Error(t('Keine Verbindung zum EU-Server'));
        if (typeof kRennenLaeuft === 'function' && kRennenLaeuft()) requestRaceStop();
        showHudToast(t('Rennen für alle beendet'));
        return;
      }
      const j = await imPost({ a: 'ende', code: im.code, pid: im.pid, tok: im.tok });
      if (!j || !j.ok) throw new Error(t((j && j.fehler) || 'abgelehnt'));
      if (j.raum) {
        im.endeNr = j.raum.endeNr;
        imP2pEvtAlle({ t: 'ende', endeNr: j.raum.endeNr });
        imRaumAufnehmen(j.raum);
      }
      if (typeof kRennenLaeuft === 'function' && kRennenLaeuft()) requestRaceStop();
      showHudToast(t('Rennen für alle beendet'));
    } catch (e) { imStatus(t('Fehler') + ': ' + (e.message || e), true); }
  }
  // Der Host aendert Modus, Laenge, Strecke oder Fahrzeugeinstellungen: der Plan in der Lobby zieht nach (gebuendelt, 800 ms).
  function imPlanGeaendert() {
    if (!imIstHost() || (im.raum && im.raum.phase === 'rennen' && im.rennen)) return;
    clearTimeout(im.planTimer);
    im.planTimer = setTimeout(() => {
      const plan = imPlanBauen();
      if (imCf.aktiv) {
        imCfSenden({ t: 'plan', plan });
        if (imCf.standby) imCf.standby.pendingPlan = plan;
        return;
      }
      imP2pEvtAlle({ t: 'plan', plan });
      imPost({ a: 'plan', code: im.code, pid: im.pid, tok: im.tok, plan })
        .then((j) => { if (j && j.ok && j.raum) imRaumAufnehmen(j.raum); }).catch(() => { /* naechster Abruf */ });
    }, 800);
  }
  // v1.8.162: Meisterschafts-Stand (Zwischen- oder Endstand) im Internet-Raum an alle Gaeste senden (Server + P2P).
  async function imMeisterStandSenden(m) {
    if (!imIstHost() || !m) return;
    im.meisterStand = imMeisterPlanKurz(m);
    const plan = imPlanBauen(m);
    if (imCf.aktiv) {
      imCfSenden({ t: 'meister', meister: im.meisterStand });
      imCfSenden({ t: 'plan', plan });
      return;
    }
    imP2pEvtAlle({ t: 'meister', meister: im.meisterStand });
    try {
      const j = await imPost({ a: 'plan', code: im.code, pid: im.pid, tok: im.tok, plan });
      if (j && j.ok && j.raum) imRaumAufnehmen(j.raum);
    } catch (e) { /* naechster Abruf */ }
  }

  // ---- Takt --------------------------------------------------------------------------------------------------------
  function imImRennen() { return typeof raceState !== 'undefined' && ['countdown', 'racing', 'finishing'].indexOf(raceState) >= 0; }
  function imIstZuschauer() { return !!(im.an && im.rennen && im.rennen.zuschauer); }
  function imSendetPos() { return imImRennen() || !!(im.rennen && im.rennen.drohne); }
  function imIstNichtAuto() {
    if (im.rennen && (im.rennen.zuschauer || im.rennen.drohne || im.rennen.ohneWertung)) return true;
    if (typeof VF !== 'undefined' && VF && VF.aktiv && (VF.zuschauer || VF.hubschrauber || VF.ohneWertung || VF.drohneZuschauer)) return true;
    if (imVirtuell() && typeof vfAutoWahl === 'function' && typeof vfIstLuftId === 'function' && vfIstLuftId(vfAutoWahl())) return true;
    return false;
  }
  function imTaktPlanen(ms) {
    if (im.timer) clearTimeout(im.timer);
    if (imCf.aktiv) { im.timer = null; return; }
    im.timer = im.an ? setTimeout(imTakt, Math.max(0, ms)) : null;
  }
  function imTaktMs() {
    if (im.fehler) return Math.min(IM_POLL_FEHLER_MAX_MS, IM_POLL_RENNEN_MS * Math.pow(2, Math.min(4, im.fehler)));
    if (imImRennen() || imIstZuschauer() || (im.rennen && Date.now() < im.rennen.lokal + 2000)) return IM_POLL_RENNEN_MS;
    if (document.hidden) return IM_POLL_VERSTECKT_MS;
    // v1.8.179: Host in der Lobby holt Gast-Offers doppelt so schnell ab (1500 statt 3000 ms).
    if (imIstHost() && im.raum && im.raum.phase === 'lobby') return IM_POLL_LOBBY_HOST_MS;
    return IM_POLL_LOBBY_MS;
  }
  // Der eigene Stand fuer das laufende Rennen (dieselben Zahlen wie im WLAN, mpEigenerStand).
  function imStandJetzt() {
    if (!im.rennen) return null;
    const nichtAuto = imIstNichtAuto();
    let e = null;
    if (!nichtAuto) { try { e = mpEigenerStand(); } catch (x) { e = null; } }
    imPosProbe();   // v1.8.155: die neueste Probe frisch mitschicken (nicht bis zu 333 ms alt)
    const p = im.posPuffer.splice(0, im.posPuffer.length).slice(-4);
    const besteMs = !nichtAuto && e && e.beste ? Math.round(e.beste * 1000) : null;
    const normalEnde = typeof raceBeendetNormal === 'undefined' || raceBeendetNormal;
    const bs = !nichtAuto && typeof bahnStatP1Stand === 'function' ? bahnStatP1Stand() : { fl: null, ab: null };
    const out = { r: String(im.rennen.nr), n: nichtAuto ? 0 : (e ? e.laps : 0), z: !nichtAuto && e && Number.isFinite(e.summe) ? Math.round(e.summe) : null,
             l: !nichtAuto && e && e.letzte ? Math.round(e.letzte * 1000) : null, b: besteMs,
             f: !nichtAuto && raceState === 'finished' && normalEnde && im.rennen.gestartet ? 1 : 0, g: nichtAuto ? '' : imGelbFeld(),
             pt: im.rennen.pt || 'v', a: imStandAutoAktualisieren(besteMs),
             p: (typeof eoAutoInProben === 'function' ? eoAutoInProben(eoNpcInProben(p)) : eoNpcInProben(p)) };
    if (bs.fl !== null) out.fl = bs.fl;
    if (bs.ab !== null) out.ab = Math.round(bs.ab * 10);
    return out;
  }
  async function imTakt() {
    im.timer = null;
    if (imCf.aktiv) return;
    if (!im.an || im.laeuft) { imTaktPlanen(imTaktMs()); return; }
    im.laeuft = true;
    const t0 = Date.now();
    try {
      // v1.8.155/v1.8.162: der Host zieht den Plan nach, wenn er im Menue Strecke, Renn- oder Fahrzeugeinstellungen aendert (Lobby).
      if (imIstHost() && !(im.raum && im.raum.phase === 'rennen' && im.rennen)) {
        let stJ = '';
        try { stJ = JSON.stringify(imMenueStrecke()); } catch (x) { stJ = ''; }
        const fp = imPlanFingerabdruck();
        if ((stJ && stJ !== im.stGesendet) || (fp && fp !== im.planGesendet)) {
          if (stJ) im.stGesendet = stJ;
          if (fp) im.planGesendet = fp;
          imPlanGeaendert();
        }
      }
      if (im.rennen && imP2pHatOffene() && typeof eoAutoSendenP2p === 'function') eoAutoSendenP2p(false);
      const s = imStandJetzt();
      if (s && imP2pHatOffene()) {
        // v1.8.162: Runden/Zeiten/Gelb/Ziel sofort ueber den zuverlaessigen P2P-Kanal schicken (Host verteilt weiter).
        imP2pStandSenden(s);
      }
      const d = { a: 'zug', code: im.code, pid: im.pid, tok: im.tok, s: s || undefined };
      if (imP2p.aktiv) d.sig = 1;
      // v1.8.155: Strecke, Auto und Fahrart gingen nur beim Beitreten mit; wer danach die Strecke wechselte, stand bei den
      // anderen weiter mit der alten ("andere Strecke", Auto unsichtbar). Jetzt bei jeder Aenderung (das Skript traegt
      // sie dann unter der Sperre nach, sonst ohne Sperre).
      let info = null, infoJ = '';
      try { info = imInfo(); infoJ = JSON.stringify(info); } catch (x) { info = null; }
      if (info && infoJ !== im.infoGesendet) d.info = info;
      const j = await imPost(d);
      if (j && j.ok) {
        im.fehler = 0; im.zuletztOk = Date.now();
        if (d.info) im.infoGesendet = infoJ;
        imRaumAufnehmen(j.raum);
        if (Array.isArray(j.sig) && j.sig.length) imP2pSignaleVerarbeiten(j.sig);
      }
      else if (j && j.weg) { imZuruecksetzen(t('Der Raum ist geschlossen oder abgelaufen.')); return; }
      else if (j && j.fehler === 'zu schnell') { /* einfach naechster Takt */ }
      else throw new Error(t((j && j.fehler) || 'abgelehnt'));
    } catch (e) {
      im.fehler++;
      imStatus(t('Keine Verbindung zum Server, versuche weiter …') + (e && e.endgueltig ? ' (' + e.message + ')' : ''), true);
    } finally {
      im.laeuft = false;
      // v1.8.155: im Rennen zaehlt der Takt ab dem Beginn des Aufrufs (vorher 1 s NACH der Antwort, mit 0,5 bis 2 s je Aufruf
      // also nur alle 1,5 bis 3 s ein neuer Stand). Weiter hoechstens ein Aufruf zur Zeit, also unter der Drossel des Skripts.
      const dauer = Date.now() - t0;
      // v1.8.245: Nach schnellem Aufruf mind. 390 ms Pause (390 + 620 = 1010 ms > 1000 ms), damit die 2/s-Drossel des Skripts nie greift.
      if (im.an) imTaktPlanen(!im.fehler && imImRennen() ? Math.max(390, imTaktMs() - dauer) : imTaktMs());
    }
  }
  // Positionsproben im Rennen: alle 250 ms, bis zum naechsten Aufruf hoechstens 4 im Puffer.
  // v1.8.155: als [t, v, q, k] mit Tempo, Lenkung, Bremslicht, Licht und Lichthupe (imSampleEncode).
  function imPosProbe() {
    if (!im.an || !im.rennen || !imSendetPos()) return;
    const virt = typeof vfAktiv === 'function' && vfAktiv();
    const o = virt ? imVfOrt() : imEchtOrt();
    if (!o) return;
    im.rennen.pt = virt ? 'v' : 'r';
    const tz = Math.round(imRennenServerJetzt()), l = im.posPuffer[im.posPuffer.length - 1];
    if (l && tz <= l[0]) return;
    im.posPuffer.push(imSampleEncode(imEigeneProbe(tz, virt, o, virt ? 1 : Math.max(1, imStrecke().n), 'srv')));
    if (im.posPuffer.length > 4) im.posPuffer.shift();
  }
  function imPosTakt() {
    const soll = im.an && !!im.rennen && !imCf.aktiv;
    if (soll && !im.posTimer) im.posTimer = setInterval(imPosProbe, IM_PROBE_MS);
    if (!soll && im.posTimer) { clearInterval(im.posTimer); im.posTimer = null; }
    if (imCf.aktiv) imCfTakte();
    else imP2pTakte();
  }

  // ---- Strecke des Hosts uebernehmen (v1.8.171) --------------------------------------------------------------------
  // BESTELLT: "Ausserdem sollten nicht nur Fahrzeugeinstellungen sondern auch die Strecke erzwungen werden. Ich habe
  // gerade gemacht, dass am PC ein Rennen gestartet wurde vom Host, aber auf dem Handy ist nichts passiert."
  // Uebernimmt die Strecke des Hosts (freie Strecke + Gegenrichtung oder gebaute Bahn per Code) fuer Gaeste schon in der
  // Lobby und erneut beim Rennstart. Ist der Host virtuell, wird auf dem Gastgeraet auch der virtuelle Modus erzwungen,
  // damit der Start nicht in einem leeren Echt-Cockpit endet. Aktualisiert danach sofort info (auch ueber P2P).
  function imInfoLokalNachziehen() {
    imStreckeMerk = null;
    im.infoGesendet = '';
    if (!im.an || !im.raum) return;
    let info = null;
    try { info = imInfo(); } catch (e) { info = null; }
    if (!info) return;
    const ich = (im.raum.spieler || []).find((x) => x && x.pid === im.pid);
    if (ich) ich.info = Object.assign({}, ich.info || {}, info);
    if (imCf.aktiv) {
      if (imCfSenden({ t: 'info', info })) imCf.lastInfoKey = JSON.stringify(info);
      else imCf.lastInfoKey = '';
    } else if (imP2pHatOffene()) {
      imP2pEvtAlle({ t: 'info', pid: im.pid, info });
    }
  }
  // v1.8.269 BESTELLT: "Meine eigene strecke im editor soll trotzdem noch die fallback strecke bleiben bitte".
  // Merkt sich die eigene Editor-Strecke (und Solo-Streckenwahl/Modus) VOR jeder Raum-Uebernahme, schreibt die
  // fremde Raum-Strecke NIE in EDITOR_STRECKE_STORE und stellt beim Verlassen des Raums alles sauber wieder her.
  function imEigenMerken() {
    if (im.eigenVorher) return;
    let editorJson = undefined, frei = null, gegen = null, modus = null;
    try { editorJson = localStorage.getItem(EDITOR_STRECKE_STORE); } catch (e) { editorJson = undefined; }
    try { frei = localStorage.getItem(VF_STRECKE_STORE); } catch (e) { frei = null; }
    try { gegen = localStorage.getItem(VF_RICHTUNG_STORE); } catch (e) { gegen = null; }
    try { modus = localStorage.getItem(FAHR_MODUS_STORE); } catch (e) { modus = null; }
    im.eigenVorher = {
      tiles: (typeof currentTrackTiles !== 'undefined' && Array.isArray(currentTrackTiles))
        ? currentTrackTiles.map((x) => Object.assign({}, x)) : [],
      rot: typeof trackRotationDeg !== 'undefined' ? trackRotationDeg : 0,
      editorJson, frei, gegen, modus
    };
  }
  function imEigenZurueck() {
    const v = im.eigenVorher;
    if (!v) return false;
    im.eigenVorher = null;
    if (typeof editorStreckeMerkenAbbrechen === 'function') editorStreckeMerkenAbbrechen();
    try {
      if (typeof currentTrackTiles !== 'undefined') currentTrackTiles = v.tiles.map((x) => Object.assign({}, x));
      if (typeof trackRotationDeg !== 'undefined' && Number.isFinite(v.rot)) trackRotationDeg = v.rot;
      if (v.editorJson === null) localStorage.removeItem(EDITOR_STRECKE_STORE);
      else if (v.editorJson !== undefined) localStorage.setItem(EDITOR_STRECKE_STORE, v.editorJson);
      if (v.frei === null) localStorage.removeItem(VF_STRECKE_STORE);
      else localStorage.setItem(VF_STRECKE_STORE, v.frei);
      if (v.gegen === null) localStorage.removeItem(VF_RICHTUNG_STORE);
      else localStorage.setItem(VF_RICHTUNG_STORE, v.gegen);
      if (v.modus === null) {
        localStorage.removeItem(FAHR_MODUS_STORE);
        if (typeof fahrModusSetzen === 'function') fahrModusSetzen('echt');
      } else if (typeof fahrModusSetzen === 'function') {
        fahrModusSetzen(v.modus === 'virtuell' ? 'virtuell' : 'echt');
      } else {
        localStorage.setItem(FAHR_MODUS_STORE, v.modus);
      }
    } catch (e) { /* privat */ }
    imStreckeMerk = null;
    if (typeof refreshTrackPreview === 'function') { try { refreshTrackPreview({ ohneSpeichern: true }); } catch (e) { /* egal */ } }
    if (typeof konsoleFahrenZeichnen === 'function') { try { konsoleFahrenZeichnen(); } catch (e) { /* egal */ } }
    return true;
  }
  function imStreckeAbweichung(raum) {
    if (!im.an || !raum || imIstHost() || !raum.plan) return null;
    const st = imPlanSt(raum.plan);
    if (!st || (!st.f && !st.c && !st.d)) return null;
    const hostSk = imStSk(st);
    const hostName = imStName(st);
    const meins = imStrecke();
    const gastVirt = imVirtuell();
    const gastAusdruck = typeof imIstEchtAusdruck === 'function' && imIstEchtAusdruck();
    const sig = JSON.stringify([st.m || '', st.d ? 1 : 0, st.f || '', st.g ? 1 : 0, st.c || '', st.n || '']);
    const hatEigeneStrecke = !!(meins.sk || meins.c || gastAusdruck);
    let weichtAb = false;
    const aktWahl = typeof vfStreckeWahl === 'function' ? vfStreckeWahl() : '';
    const aktFreiEff = aktWahl === 'autobahn' ? 'autobahn' : (typeof vfFreiWahl === 'function' ? vfFreiWahl() : '');
    if (st.d) {
      weichtAb = !gastAusdruck || meins.sk !== hostSk;
    } else if (st.f) {
      const aktGegen = typeof vfGegenAn === 'function' && vfGegenAn();
      weichtAb = !gastVirt || aktFreiEff !== st.f || (st.f !== 'autobahn' && !!aktGegen !== !!st.g);
    } else if (st.c) {
      const cHost = String(st.c).replace(/\|g$/, '');
      const cMein = String(meins.c || '').replace(/\|g$/, '');
      const aktGegen = typeof vfGegenAn === 'function' && vfGegenAn();
      const onTrackOk = !!($('setting-ontrack') && $('setting-ontrack').checked);
      weichtAb = (st.m === 'v' && !gastVirt)
        || (st.m === 'r' && !gastVirt && !onTrackOk)
        || (hostSk && meins.sk !== hostSk)
        || (cHost && cMein !== cHost)
        || (gastVirt && (!!aktFreiEff || !!aktGegen !== !!st.g));
    }
    if (!weichtAb) return null;
    const meinName = gastAusdruck
      ? (imDruckRaumName() || t('Ausdruck'))
      : (gastVirt && aktWahl === 'autobahn'
          ? t('Infinite Autobahn')
          : (gastVirt && typeof vfFreiWahl === 'function' && vfFreiWahl() && typeof VF_FREIE !== 'undefined' && VF_FREIE[vfFreiWahl()]
              ? t(VF_FREIE[vfFreiWahl()].name)
              : (meins.c ? ((typeof skStreckenName === 'function' && meins.sk && skStreckenName(meins.sk)) || t('Eigene Strecke')) : '–')));
    return { st, hostSk, hostName, meinName, sig, hatEigeneStrecke };
  }
  function imStreckeBildHtmlFuerPopup(st, raum) {
    if (!st) return '';
    if (st.d) {
      const foto = (imIstHost() && im.druck && im.druck.foto) || (im.foto && im.foto.daten) || '';
      if (foto) return '<img class="im-popup-layout" alt="' + imEsc(t('Foto der Strecke')) + '" src="' + imEsc(foto) + '">';
      return '';
    }
    const svg = imStreckeVorschauHtml(st);
    if (!svg) return '';
    return '<div class="im-popup-svg-wrap" title="' + imEsc(t('Streckenlayout vergrößern')) + '">' + svg + '</div>';
  }
  function imStreckeWechselPopup(raum, abw) {
    if (!abw || !raum || im.stPopupGefragt === abw.sig || typeof konsoleFrage !== 'function') return false;
    im.stPopupGefragt = abw.sig;
    const modus = abw.st.d ? t('Echt') + ' · ' + t('Ausdruck') : (abw.st.m === 'v' ? t('Virtuell') : t('Echt') + ' · ' + t('Bahn'));
    const text = t('Der Host fährt auf einer anderen Strecke:') + ' ' + abw.hostName + ' (' + modus + ').\n'
      + t('Aktuell gewählt:') + ' ' + abw.meinName + '.';
    const bild = imStreckeBildHtmlFuerPopup(abw.st, raum);
    konsoleFrage(t('Andere Strecke im Raum'), text, [
      [t('Zur Strecke wechseln'), () => {
        im.stAbgelehnt = '';
        imStreckeUebernehmen(raum.plan, true, { mitAusdruck: true });
        imInfoLokalNachziehen();
        imZeichnen();
        showHudToast(t('Strecke des Hosts übernommen'));
      }],
      [t('Eigene behalten'), () => {
        im.stAbgelehnt = abw.sig;
        imZeichnen();
      }]
    ], false, bild);
    if (bild && !abw.st.d) {
      const w = document.querySelector('#k-frage-bild .im-popup-svg-wrap');
      if (w) {
        w.style.cursor = 'zoom-in';
        w.onclick = () => { if (typeof imLayoutGross === 'function') imLayoutGross(abw.st); };
      }
    }
    return true;
  }
  function imStreckeUebernehmen(plan, fuerStart, opts) {
    if (!plan || imIstHost()) return false;
    const mitAusdruck = !!(opts && opts.mitAusdruck);
    const p = imPlanDaten(plan);
    const st = imPlanSt(plan);
    const fz = p.fz && typeof p.fz === 'object' ? p.fz : null;
    const hostVirt = !!(st && st.m === 'v') || !!(fz && fz.m === 'v');
    if (!st && !hostVirt) return false;
    const sig = JSON.stringify([hostVirt ? 'v' : 'r', st ? (st.d ? 1 : 0) : 0, st ? st.f || '' : '', st && st.g ? 1 : 0, st ? st.c || '' : '']);
    const virtJetzt = typeof fahrModusVirtuell === 'function' && fahrModusVirtuell();
    const sollModus = hostVirt && !virtJetzt;
    const sollDruck = !!(mitAusdruck && st && st.d && typeof imIstEchtAusdruck === 'function' && !imIstEchtAusdruck());
    const sollStrecke = !!(st && (st.f || st.c || (mitAusdruck && st.d)) && (fuerStart || im.stUebernommen !== sig));
    if (!sollModus && !sollDruck && !sollStrecke) return false;
    let geaendert = false;
    if (st && st.d) {
      if (!mitAusdruck || typeof imAufAusdruckStellen !== 'function') return false;
      imEigenMerken();
      if (imAufAusdruckStellen()) geaendert = true;
      im.stUebernommen = sig;
      if (geaendert) {
        imInfoLokalNachziehen();
        if (typeof konsoleFahrenZeichnen === 'function') { try { konsoleFahrenZeichnen(); } catch (e) {} }
      }
      return geaendert;
    }
    if (hostVirt && !virtJetzt) {
      imEigenMerken();
      if (typeof fahrModusSetzen === 'function') { try { fahrModusSetzen('virtuell'); } catch (e) { try { localStorage.setItem(FAHR_MODUS_STORE, 'virtuell'); } catch (x) {} } }
      else { try { localStorage.setItem(FAHR_MODUS_STORE, 'virtuell'); } catch (e) {} }
      geaendert = true;
    }
    const gastVirt = typeof fahrModusVirtuell === 'function' ? fahrModusVirtuell() : hostVirt;
    if (st && (st.f || st.c)) {
      if (gastVirt) {
        if (st.f) {
          if (st.f === 'autobahn' || (typeof VF_FREIE !== 'undefined' && VF_FREIE[st.f])) {
            const aktWahlU = typeof vfStreckeWahl === 'function' ? vfStreckeWahl() : '';
            const aktFrei = aktWahlU === 'autobahn' ? 'autobahn' : (typeof vfFreiWahl === 'function' ? vfFreiWahl() : '');
            if (aktFrei !== st.f) {
              imEigenMerken();
              if (typeof vfStreckeSetzen === 'function') vfStreckeSetzen(st.f);
              else { try { localStorage.setItem(VF_STRECKE_STORE, st.f); } catch (e) {} }
              geaendert = true;
            } else if (st.f !== 'autobahn' && typeof vfFreiLaden === 'function' && typeof vfFreiCache !== 'undefined' && !vfFreiCache[st.f]) {
              vfFreiLaden(st.f).catch(() => {});
            }
            if (st.f !== 'autobahn') {
              const aktGegen = typeof vfGegenAn === 'function' ? vfGegenAn() : false;
              if (aktGegen !== !!st.g) {
                imEigenMerken();
                try { localStorage.setItem(VF_RICHTUNG_STORE, st.g ? 'gegen' : 'normal'); } catch (e) {}
                geaendert = true;
              }
            }
          }
        } else if (st.c) {
          let parsed = null;
          try { parsed = codeToTrack(st.c); } catch (e) { parsed = null; }
          if (parsed && parsed.tiles && parsed.tiles.length >= 3) {
            const aktCode = imStrecke().c.replace(/\|g$/, '');
            const zielCode = trackToCode(parsed.tiles);
            const warSpezial = (typeof vfFreiWahl === 'function' && vfFreiWahl()) || (typeof vfStreckeWahl === 'function' && vfStreckeWahl() === 'autobahn');
            if (aktCode !== zielCode || warSpezial) {
              imEigenMerken();
              if (typeof editorStreckeMerkenAbbrechen === 'function') editorStreckeMerkenAbbrechen();
              currentTrackTiles = parsed.tiles;
              if (Number.isFinite(parsed.rotation) && typeof trackRotationDeg !== 'undefined') trackRotationDeg = parsed.rotation;
              if (typeof vfStreckeSetzen === 'function') vfStreckeSetzen('');
              else { try { localStorage.setItem(VF_STRECKE_STORE, ''); } catch (e) {} }
              if (typeof refreshTrackPreview === 'function') { try { refreshTrackPreview({ ohneSpeichern: true }); } catch (e) {} }
              geaendert = true;
            }
            const aktGegen = typeof vfGegenAn === 'function' ? vfGegenAn() : false;
            if (aktGegen !== !!st.g) {
              imEigenMerken();
              try { localStorage.setItem(VF_RICHTUNG_STORE, st.g ? 'gegen' : 'normal'); } catch (e) {}
              geaendert = true;
            }
          }
        }
      } else if (st.c) {
        // Echter Gast bei echtem Host: auf Bahn umschalten, falls Ausdruck aktiv war, und gebaute Bahn laden.
        const onEl = $('setting-ontrack');
        if (onEl && !onEl.checked) {
          imEigenMerken();
          onEl.checked = true;
          onEl.dispatchEvent(new Event('change', { bubbles: true }));
          geaendert = true;
        }
        const skHost = imStSk(st), skMein = imStrecke().sk;
        const cHost = String(st.c || '').replace(/\|g$/, ''), cMein = imStrecke().c.replace(/\|g$/, '');
        if (!skMein || (skHost && skMein !== skHost) || (cHost && cMein !== cHost)) {
          let parsed = null;
          try { parsed = codeToTrack(st.c); } catch (e) { parsed = null; }
          if (parsed && parsed.tiles && parsed.tiles.length >= 3) {
            imEigenMerken();
            if (typeof editorStreckeMerkenAbbrechen === 'function') editorStreckeMerkenAbbrechen();
            currentTrackTiles = parsed.tiles;
            if (Number.isFinite(parsed.rotation) && typeof trackRotationDeg !== 'undefined') trackRotationDeg = parsed.rotation;
            if (typeof refreshTrackPreview === 'function') { try { refreshTrackPreview({ ohneSpeichern: true }); } catch (e) {} }
            if (im.stHinweisCode !== st.c) {
              im.stHinweisCode = st.c;
              showHudToast(t('Strecke des Hosts übernommen (für echte Autos muss die aufgebaute Bahn passen).'));
            }
            geaendert = true;
          }
        }
      }
    }
    im.stUebernommen = sig;
    if (geaendert) {
      if (typeof renntypenFiltern === 'function') { try { renntypenFiltern(); } catch (e) {} }
      imInfoLokalNachziehen();
      if (typeof konsoleFahrenZeichnen === 'function') { try { konsoleFahrenZeichnen(); } catch (e) {} }
    }
    return geaendert;
  }

  function imStreckeAbgleichen(raum) {
    if (!raum || imIstHost() || !raum.plan) return;
    const abw = imStreckeAbweichung(raum);
    if (!abw) {
      im.stAbgelehnt = '';
    } else if (!abw.hatEigeneStrecke) {
      imStreckeUebernehmen(raum.plan, false);
    } else if (!im.rennen) {
      imStreckeWechselPopup(raum, abw);
    }
  }

  // ---- Raumstand verarbeiten ---------------------------------------------------------------------------------------
  function imRaumAufnehmen(raum, p2pStart) {
    if (!raum) return;
    const vorher = im.raum;
    // Frischeren P2P-/WS-Stand im Apps-Script-Fallback nicht durch aelteren Poll ueberschreiben.
    if (vorher && Array.isArray(vorher.spieler) && Array.isArray(raum.spieler) && !imCf.aktiv) {
      const altByPid = {};
      vorher.spieler.forEach((p) => { if (p && p.pid) altByPid[String(p.pid)] = p; });
      raum.spieler.forEach((p) => {
        if (!p || !p.pid || String(p.pid) === String(im.pid)) return;
        const alt = altByPid[String(p.pid)];
        if (alt && alt.s && p.s && String(alt.s.r) === String(p.s.r)) {
          if ((alt.s.f && !p.s.f) || ((alt.s.n || 0) > (p.s.n || 0))) p.s = alt.s;
        } else if (alt && alt.s && !p.s && raum.start && String(alt.s.r) === String(raum.start.nr)) {
          p.s = alt.s;
        }
      });
    }
    im.raum = raum;
    if (im.endeNr < 0) im.endeNr = raum.endeNr || 0;
    // Hostwechsel melden.
    if (im.host && raum.host !== im.host && raum.host === im.pid) showHudToast(t('Du bist jetzt Host des Raums.'));
    im.host = raum.host;
    // Altes Rejoin-Snapshot loeschen, wenn ein neues Rennen laeuft oder das Rennen beendet wurde.
    const rjCheck = imRejoinLesen(im.code);
    if (rjCheck && ((raum.start && Number(raum.start.nr) > Number(rjCheck.raceNr)) || (raum.phase === 'lobby' && !raum.start))) {
      imRejoinLoeschen();
    }
    imFotoPruefen(raum);
    if (vorher && vorher.spieler) {
      const neu = (raum.spieler || []).filter((p) => !vorher.spieler.some((q) => q.pid === p.pid));
      neu.forEach((p) => { if (p.pid !== im.pid) showHudToast(t('Neu im Raum') + ': ' + p.name); });
      if (neu.some((p) => p && p.pid !== im.pid) && im.rennen) {
        if (typeof eoAuto !== 'undefined' && eoAuto) { eoAuto.gesendet = {}; eoAuto.bahnSig = ''; }
        if (imCf.aktiv && imCfIstOffen()) imCfStandSendenJetzt(true);
        else if (imP2pHatOffene()) {
          const s = imStandJetzt();
          if (s) imP2pStandSenden(s);
          if (typeof eoAutoSendenP2p === 'function') eoAutoSendenP2p(true);
        }
      }
    }
    imStreckeAbgleichen(raum);
    if (typeof imIstEchtAusdruck === 'function' && imIstEchtAusdruck() && typeof imDruckRaumName === 'function' && imDruckRaumName()) {
      const ich = (raum.spieler || []).find((x) => x && x.pid === im.pid);
      const zielSk = imDruckSk(imDruckRaumName());
      if (ich && (!ich.info || ich.info.sk !== zielSk || ich.info.c)) imInfoLokalNachziehen();
    }
    imStartPruefen(raum, p2pStart);
    imEndePruefen(raum);
    imZielPruefen(raum);
    imGelbPruefen(raum);
    imMeisterAusRaum(raum);
    imGeisterAktualisieren(raum);
    if (im.rennen) {
      for (const p of (raum.spieler || [])) imStandCacheMerken(p);
    }
    imP2pSync(raum);
    imZeichnen();
  }
  // v1.8.171: Lokale Zielzeit (Date.now()-Basis) fuer den Rennstart berechnen. Nutzt bei direktem P2P zuerst die
  // Host-Uhr (hat - imP2p.clockOff, +-5 ms), sonst die relative Restzeit (inMs), sonst st.at - im.offset mit Schutz
  // gegen veralteten Server-Offset (anhand der frischen Serverzeit aus demselben Abruf).
  function imStartLokal(st, p2pStart) {
    const jetzt = Date.now();
    if (imCf.aktiv) {
      if (imCf.clockReady) return st.at - imCf.clockOff;
      if (p2pStart && Number.isFinite(p2pStart.inMs) && p2pStart.inMs > 0) return jetzt + p2pStart.inMs;
      return st.at;
    }
    if (p2pStart) {
      if (Number.isFinite(p2pStart.hat) && p2pStart.hat > 0 && (imIstHost() || imP2p.clockReady)) {
        return imIstHost() ? p2pStart.hat : (p2pStart.hat - imP2p.clockOff);
      }
      if (Number.isFinite(p2pStart.inMs) && p2pStart.inMs > 0) {
        const halbRtt = Number.isFinite(p2pStart.rtt) ? Math.min(250, p2pStart.rtt / 2) : 0;
        return jetzt + p2pStart.inMs - halbRtt;
      }
    }
    let lokal = st.at - im.offset;
    if (lokal < jetzt + 1500 && im.letzteServerZeit && im.letzteServerLokal
        && Math.abs(jetzt - im.letzteServerLokal) < 3000 && (st.at - im.letzteServerZeit) > 1500) {
      lokal = im.letzteServerLokal + (st.at - im.letzteServerZeit);
    }
    return lokal;
  }
  // v1.8.257: Prueft, ob im Raum aktuell noch ein Rennen laeuft (nicht bereits von allen aktiven Fahrern beendet).
  function imRennenLaeuftImRaum(raum) {
    if (!raum || raum.phase !== 'rennen' || !raum.start || !(raum.start.nr > 0)) return false;
    const nr = String(raum.start.nr);
    const spieler = raum.spieler || [];
    let aktivN = 0, fertigN = 0, hatStand = false;
    for (const p of spieler) {
      if (!p || !p.pid) continue;
      const akt = imAktiv(p);
      if (akt) aktivN++;
      const s = p.s && String(p.s.r) === nr ? p.s : null;
      if (s) {
        hatStand = true;
        if (akt && s.f) fertigN++;
      }
    }
    if (hatStand && aktivN > 0 && fertigN >= aktivN) return false;
    const plan = raum.plan || {};
    if (plan.modus === 'time' && Number(plan.limit) > 0) {
      const lokal = imStartLokal(raum.start);
      if (Date.now() >= lokal + Number(plan.limit) * 60000) return false;
    }
    return true;
  }
  // v1.8.257 BESTELLT: "when i join and a race is running, dont call the button 'start for everyone' but 'join race'".
  // Gilt fuer Gaeste und Hosts, die einem Raum mit bereits laufendem Rennen beitreten (noch nicht selbst im Rennen).
  function imKannLaufendemBeitreten(raum) {
    raum = raum || im.raum;
    if (!im.an || !imRennenLaeuftImRaum(raum)) return false;
    if (im.rennen && im.rennen.nr === raum.start.nr && im.rennen.gestartet && imImRennen()) return false;
    const ich = (raum.spieler || []).find((p) => p && p.pid === im.pid);
    const sIch = ich ? imStandVon(ich, raum.start.nr) : null;
    const hatRj = !!imRejoinLesen(im.code, raum.start.nr);
    if (sIch && sIch.f && !hatRj) return false;
    return imStartLokal(raum.start) < Date.now() + 1500;
  }
  function imLaufendemRennenBeitreten() {
    if (!imKannLaufendemBeitreten(im.raum)) return false;
    const raum = im.raum, st = raum.start;
    const rejoinSnap = imRejoinLesen(im.code, st.nr);
    im.rennenNr = st.nr;
    const lokal = Date.now() + 50;
    im.rennen = { nr: st.nr, at: st.at, lokal, hat: null, p2pStart: false,
                  pt: (typeof fahrModusVirtuell === 'function' && fahrModusVirtuell()) ? 'v' : 'r',
                  gestartet: false, nachstieg: true,
                  besteMs: (rejoinSnap && rejoinSnap.besteMs) || 0,
                  besteAuto: (rejoinSnap && rejoinSnap.besteAuto) || '' };
    im.posPuffer = [];
    if (typeof imCf !== 'undefined' && imCf) imCf.lastStandKey = '';
    if (typeof eoAutoZuruecksetzen === 'function') eoAutoZuruecksetzen();
    const ok = (im.uebernehmen || imRennenUebernehmen)(imPlanAuspacken(raum.plan), lokal, { nachstieg: true, rejoinSnap });
    if (ok === false) { im.rennen = null; return false; }
    im.rennen.gestartet = true;
    imPosTakt();
    imZeichnen();
    return true;
  }
  function imStartPruefen(raum, p2pStart) {
    const st = raum.start;
    if (!st || raum.phase !== 'rennen' || !(st.nr > im.rennenNr)) return false;
    const lokal = imStartLokal(st, p2pStart);
    im.rennenNr = st.nr;
    if (lokal < Date.now() + 1500) {
      showHudToast(t('Das Rennen im Raum läuft schon, du steigst beim nächsten ein.'));
      return false;
    }
    const hatP2p = !!(p2pStart && Number.isFinite(p2pStart.hat) && (imIstHost() || imP2p.clockReady));
    im.rennen = { nr: st.nr, at: st.at, lokal, hat: (p2pStart && Number.isFinite(p2pStart.hat)) ? p2pStart.hat : null,
                  p2pStart: hatP2p, pt: (typeof fahrModusVirtuell === 'function' && fahrModusVirtuell()) ? 'v' : 'r', gestartet: false };
    im.posPuffer = [];
    if (typeof imCf !== 'undefined' && imCf) imCf.lastStandKey = '';
    if (typeof eoAutoZuruecksetzen === 'function') eoAutoZuruecksetzen();
    const ok = (im.uebernehmen || imRennenUebernehmen)(imPlanAuspacken(raum.plan), lokal);
    if (ok === false) { im.rennen = null; return false; }
    im.rennen.gestartet = true;
    imPosTakt();
    return true;
  }
  // Wie mpRennenUebernehmen (97-sessions.js), aber auch fuer die virtuelle Fahrt: die startet hier (wie konsoleLosfahren,
  // extern 'rennen'), und die Rennseite wird dann nicht gezeigt.
  // v1.8.155 BESTELLT: "Die Strecke soll vom Host bestimmt sein und wenn ich starte, will ich auf dem startenden PC auch ins
  // Rennen starten." Bis 1.8.154 startete die virtuelle Fahrt hier immer auf currentTrackTiles (gebaute Bahn oder
  // Ersatzstrecke) statt auf der freien Strecke aus dem Menue, und ohne gebaute Bahn gar nicht ("Diese Runde braucht eine
  // Strecke", also auch nicht auf dem startenden Geraet). Jetzt laedt JEDES virtuelle Geraet die Strecke aus dem Plan
  // (st, die Strecke im Menue des Hosts, imPlanStreckeAufloesen), eine freie Strecke notfalls erst nach (vfFreiLaden),
  // auf dem Startplatz aus ord (imGitterPlatz, v1.8.155 Startaufstellung). Eine laufende virtuelle Fahrt endet vorher
  // (sonst stuende man auf der alten Strecke bzw. am alten Platz).
  function imRennenUebernehmen(plan, lokal, opts) {
    const nachstieg = !!(opts && opts.nachstieg);
    const rejoinSnap = opts && opts.rejoinSnap ? opts.rejoinSnap : null;
    // v1.8.171: Offene Dialoge/Auswahlfenster auf dem Gastgeraet schliessen, damit der Start ohne Tipp sofort sichtbar ist.
    if (typeof konsoleFrageOffen === 'function' && konsoleFrageOffen() && typeof konsoleFrageZu === 'function') {
      try { konsoleFrageZu(); } catch (e) { /* egal */ }
    }
    try { document.querySelectorAll('.vf-wahl-popup, .renntyp-popup, #im-quick-popup').forEach((el) => { if (el.id === 'im-quick-popup') el.hidden = true; else el.remove(); }); } catch (e) { /* egal */ }
    if (typeof challengeLaeuft === 'function' && challengeLaeuft()) challengeAbbrechen();
    if (raceState === 'racing' || raceState === 'countdown' || raceState === 'finishing') requestRaceStop();
    // v1.8.171: Strecke und (bei virtuellem Host) virtuellen Modus VOR dem Modus-Check und den Renneinstellungen erzwingen.
    if (!imIstHost()) {
      const abw = im.raum ? imStreckeAbweichung(im.raum) : null;
      const stP = imPlanSt(plan);
      const virtZiel = !!(stP && stP.m === 'v') || !!(plan.fz && plan.fz.m === 'v');
      if (virtZiel || !abw || im.stAbgelehnt !== abw.sig) imStreckeUebernehmen(plan, true);
    }
    chSetzen('race-mode', plan.modus);
    // v1.8.175: Training laeuft immer ohne Limit (0), auch vor einem Apps-Script-Redeploy.
    chSetzen('race-limit', plan.modus === 'practice' ? 0 : plan.limit);
    if (plan.wx) chSetzen('race-wx-start', plan.wx);
    chSetzen('race-wx-change', !!plan.wxChange);
    chSetzen('race-flying', !!plan.fliegend);
    chSetzen('race-pit-required', String(plan.pit || 0));
    if (plan.tank) chSetzen('race-fuel-start', plan.tank);
    if (plan.autoGelb) chSetzen('race-auto-gelb', plan.autoGelb);
    if (plan.meister) {
      im.meisterStand = plan.meister;
      // v1.8.162: Echte Meisterschaftsstrecke fuer Gaeste uebernehmen (wie im WLAN-Mehrspieler).
      const st = imPlanSt(plan);
      const mPlan = { meister: Object.assign({}, plan.meister, { strecke: { code: st && !st.f ? st.c : '', bahn: plan.meister.bahn !== 0 } }) };
      if (!imVirtuell() && typeof meisterMpUebernehmen === 'function') meisterMpUebernehmen(mPlan);
    }
    if (plan.preset && typeof applyPreset === 'function') { try { applyPreset(plan.preset); } catch (e) { /* eigene Abstimmung */ } }
    if (plan.rg && typeof plan.rg === 'object') {
      if (typeof imMpRegeln !== 'undefined') imMpRegeln = { fl: !!plan.rg.fl };
      if ($('race-fehlles-ungueltig')) chSetzen('race-fehlles-ungueltig', !!plan.rg.fl);
      if (plan.rg.ra !== undefined) chSetzen('race-ramm-ab', String(plan.rg.ra));
      if (plan.rg.rs !== undefined) chSetzen('race-ramm-strafe', String(plan.rg.rs));
      if (plan.rg.bt !== undefined && ['0', '5', '10'].includes(String(plan.rg.bt))) chSetzen('race-pit-tempo', String(plan.rg.bt));
      if (plan.rg.ps !== undefined) {
        chSetzen('race-pit-penalty', String(plan.rg.ps));
        if (typeof racePitPenaltyS !== 'undefined') racePitPenaltyS = Number(plan.rg.ps) || 0;
      }
    } else if (typeof imMpRegeln !== 'undefined') {
      imMpRegeln = null;
    }
    const zwang = imPlanZwang(plan);
    const umgPlan = (plan.fz && plan.fz.zwUmg === 0) ? null : (plan.umg || null);
    const virt = typeof fahrModusVirtuell === 'function' && fahrModusVirtuell();
    // Echtes Fahren: wenn der Host Spritverbrauch, Reifenverschleiss oder Schaden erzwingt, anwenden.
    if (!virt && plan.fz) {
      if (plan.fz.zwSpr && typeof fuelDrainPerSec === 'number' && !(fuelDrainPerSec > 0)) {
        const fd = $('setting-fuel-drain');
        if (fd) { fd.value = '1'; fd.dispatchEvent(new Event('input', { bubbles: true })); }
        else fuelDrainPerSec = 1;
      }
      if (plan.fz.zwRei && typeof physEngine !== 'undefined' && physEngine && physEngine.config && !(physEngine.config.tyreEffect > 0)) {
        const ty = $('setting-tyres');
        if (ty) { ty.value = '1'; ty.dispatchEvent(new Event('input', { bubbles: true })); }
        else physEngine.config.tyreEffect = 1;
      }
      if (plan.fz.zwSch) {
        const an = !!plan.fz.sch;
        chSetzen('setting-crash-damage', an);
        chSetzen('setting-crash-schaden', an);
      }
    }
    if (im.rennen) im.rennen.pt = virt ? 'v' : 'r';
    const ampel = () => {
      startRaceCountdown(nachstieg ? Date.now() : lokal, plan, nachstieg ? { nachstieg: true, rejoinSnap } : undefined);
      // v1.8.245: Nach dem 3D-Streckenaufbau sofort Uhrabgleich auffrischen, damit WebGL-Ladezeiten den Taktversatz nicht verzerren.
      if (imCfIstOffen()) imCfPingBurst();
      else if (imP2pHatOffene() && !imIstHost()) {
        const hp = imP2p.peers[imP2p.hostPid];
        if (hp) imP2pPingBurst(hp);
      }
      const mInfo = plan.meister && !plan.meister.fertig ? ' · ' + t('Meisterschaft') + ' ' + plan.meister.nr + '/' + plan.meister.von : '';
      showHudToast((nachstieg ? t('Laufendem Rennen beigetreten') : t('Rennen für alle: Ampel kommt gleich')) + mInfo);
      log('Internet Multiplayer: ' + (nachstieg ? 'laufendem Rennen beigetreten.' : ('gemeinsamer Start in ' + Math.round((lokal - Date.now()) / 100) / 10 + ' s.')), 'info');
      imStartLaedt(false);
      return true;
    };
    if (!virt || typeof virtuellStarten !== 'function') {
      // Echt: die eigene Bahn (oder vom Host geladen). Faehrt der Host eine andere, ein klarer Hinweis.
      const st = imPlanSt(plan), sk = imStSk(st), meins = imStrecke().sk;
      const echtAutoDa = typeof playerCar !== 'undefined' && playerCar && (playerCar.device || playerCar.rx);
      if (!echtAutoDa) showHudToast(t('Kein Auto verbunden: Zeiten werden nicht gezählt.'));
      if (st && st.d && sk !== meins) showHudToast(t('Der Host fährt auf der ausgedruckten Strecke') + ' ' + imStName(st) + '. ' + t('Deine App steht auf Bahn, gewertet wird getrennt.'));
      else if (sk && meins && sk !== meins) showHudToast(t('Der Host fährt eine andere Strecke. Du fährst auf deiner Bahn, gewertet wird getrennt.'));
      showTab('race');
      return ampel();
    }
    // v1.8.171: Im RC-Modus (physicsEnabled === false) wuerde virtuellStarten abbrechen; fuer erzwungenes
    // virtuelles Rennen Physik aktivieren, damit der Gast ohne vorherigen Umbau losfaehrt.
    if (typeof physicsEnabled !== 'undefined' && !physicsEnabled) {
      const pm = $('phys-mode');
      if (pm && pm.value === 'rc') { pm.value = 'physik'; if (typeof physModusAnwenden === 'function') physModusAnwenden(false); }
      else physicsEnabled = true;
    }
    const ziel = imPlanStreckeAufloesen(imPlanSt(plan));
    const fehlschlag = (text) => {
      if (text) { showHudToast(text); imStatus(text, true); }
      imStartLaedt(false);
      return false;
    };
    if (ziel.fehler) return fehlschlag(ziel.fehler);
    const nr = im.rennen ? im.rennen.nr : null;
    const platz = imGitterPlatz(plan.ord);
    const los = () => {
      if (nr !== null && (!im.rennen || im.rennen.nr !== nr)) return fehlschlag('');   // inzwischen anders
      if (!nachstieg && lokal < Date.now() + 300) return fehlschlag(t('Das Rennen im Raum läuft schon, du steigst beim nächsten ein.'));
      if (document.body.classList.contains('k-titel-an')) { try { showTab('fahren'); } catch (e) { /* egal */ } }
      if (typeof vfAktiv === 'function' && vfAktiv() && typeof virtuellBeenden === 'function') virtuellBeenden();
      const hostNpc = !imIstHost() && imHostNpcSynchron(plan);
      const mpOpt = platz ? Object.assign({}, platz, { hostNpc }) : { platz: 0, menschen: 1, hostNpc };
      const meinAuto = typeof vfAutoWahl === 'function' ? vfAutoWahl() : '';
      const hatAutoZwang = !!(zwang && zwang.auto && !(typeof vfIstLuftId === 'function' && vfIstLuftId(zwang.auto)));
      const istNichtAuto = !hatAutoZwang && typeof vfIstLuftId === 'function' && vfIstLuftId(meinAuto);
      if (im.rennen) im.rennen.ohneWertung = istNichtAuto;
      const opts = { extern: 'rennen', gegen: !!ziel.gegen, mp: mpOpt, umg: umgPlan, zwang, mpZeiten: !istNichtAuto, ohneWertung: istNichtAuto };
      if (ziel.autobahn) { opts.autobahn = true; opts.seed = ziel.seed; } else if (ziel.frei) opts.frei = ziel.frei; else opts.tiles = ziel.tiles;
      if (!virtuellStarten(opts)) return fehlschlag(t('Die virtuelle Fahrt startet nicht.'));
      imInfoLokalNachziehen();
      const okAmpel = ampel();
      if (istNichtAuto) showHudToast(t('Kein Auto gewählt: Zeiten werden nicht gezählt.'));
      return okAmpel;
    };
    if (ziel.frei && typeof vfFreiCache !== 'undefined' && !vfFreiCache[ziel.frei]) {
      vfFreiLaden(ziel.frei).then(() => {
        if (!los() && im.rennen && im.rennen.nr === nr) im.rennen = null;
      }, () => {
        fehlschlag(t('Strecke konnte nicht geladen werden'));
        if (im.rennen && im.rennen.nr === nr) im.rennen = null;
      });
      return true;   // die Ampel kommt, sobald die Strecke da ist
    }
    return los();
  }
  // v1.8.155: zurueck in die virtuelle Fahrt waehrend eines gemeinsamen Rennens (konsoleInsCockpit): auf der Strecke des
  // Plans statt auf der eigenen gebauten Bahn. false = nicht zustaendig.
  // v1.8.276 BESTELLT: Zuschauer-Modus im Multiplayer-Raum (ohne eigenes Auto, ohne Positions-/Rundensenden,
  // Autos der Mitspieler live verfolgen & durchschalten, jederzeit zurueck zum Raum).
  function imZuschauenStarten() {
    if (!im.an || !im.raum) { showHudToast(t('Kein aktiver Raum.')); return false; }
    if (typeof virtuellStarten !== 'function') { showHudToast(t('Zuschauen ist hier nicht verfügbar.')); return false; }
    const raum = im.raum;
    const plan = imPlanAuspacken(raum.plan || {});
    let st = imPlanSt(raum.plan);
    if (!st || (!st.f && !st.c && !st.d)) {
      const sp = (raum.spieler || []).find((p) => p && p.pid === raum.host && p.info && (p.info.c || p.info.f))
        || (raum.spieler || []).find((p) => p && p.info && (p.info.c || p.info.f));
      if (sp && sp.info) st = { c: sp.info.c || '', f: sp.info.f || '', g: sp.info.g ? 1 : 0, n: sp.info.n || '' };
    }
    const ziel = imPlanStreckeAufloesen(st);
    if (ziel.fehler) { showHudToast(ziel.fehler); return false; }
    if (typeof raceState !== 'undefined' && (raceState === 'racing' || raceState === 'countdown' || raceState === 'finishing') && typeof requestRaceStop === 'function') {
      try { requestRaceStop(); } catch (e) { /* egal */ }
    }
    const umgPlan = (plan && plan.fz && plan.fz.zwUmg === 0) ? null : ((plan && plan.umg) || null);
    const nr = (raum.start && raum.start.nr) || raum.nr || (im.rennen && im.rennen.nr) || 1;
    const los = () => {
      if (!im.an || !im.raum) return false;
      imEigenMerken();
      if (st && (st.f || st.c)) imStreckeUebernehmen(raum.plan || { x: JSON.stringify({ st }) }, false);
      im.rennen = { nr, lokal: Date.now(), gestartet: true, pt: 'v', zuschauer: true };
      im.rennenNr = nr;
      if (typeof vfAktiv === 'function' && vfAktiv() && typeof virtuellBeenden === 'function') virtuellBeenden();
      const opts = { extern: 'zuschauer', zuschauer: true, gegen: !!ziel.gegen, umg: umgPlan };
      if (ziel.autobahn) { opts.autobahn = true; opts.seed = ziel.seed; } else if (ziel.frei) opts.frei = ziel.frei; else opts.tiles = ziel.tiles;
      if (!virtuellStarten(opts)) { im.rennen = null; showHudToast(t('Zuschauen konnte nicht gestartet werden.')); return false; }
      if (imCfIstOffen()) imCfPingBurst();
      else if (imP2pHatOffene() && !imIstHost()) {
        const hp = imP2p.peers[imP2p.hostPid];
        if (hp) imP2pPingBurst(hp);
      }
      imTaktPlanen(200);
      imZeichnen();
      showHudToast(t('Kein Auto gewählt: Zeiten werden nicht gezählt.'));
      return true;
    };
    if (ziel.frei && typeof vfFreiCache !== 'undefined' && !vfFreiCache[ziel.frei]) {
      showHudToast(t('Strecke wird geladen …'));
      vfFreiLaden(ziel.frei).then(() => los(), () => showHudToast(t('Strecke konnte nicht geladen werden')));
      return true;
    }
    return los();
  }
  // v2.1.42 BESTELLT: Im Multiplayer mit einer Drohne ueber die Rennstrecke fliegen und den anderen Spielern zusehen
  // (ohne Wertung und mit klarem Hinweis, dass Zeiten nicht gezaehlt werden).
  function imDrohneZuschauenStarten(drohneOpt) {
    if (!im.an || !im.raum) { showHudToast(t('Kein aktiver Raum.')); return false; }
    if (typeof virtuellStarten !== 'function') { showHudToast(t('Zuschauen ist hier nicht verfügbar.')); return false; }
    const raum = im.raum;
    const plan = imPlanAuspacken(raum.plan || {});
    let st = imPlanSt(raum.plan);
    if (!st || (!st.f && !st.c && !st.d)) {
      const sp = (raum.spieler || []).find((p) => p && p.pid === raum.host && p.info && (p.info.c || p.info.f))
        || (raum.spieler || []).find((p) => p && p.info && (p.info.c || p.info.f));
      if (sp && sp.info) st = { c: sp.info.c || '', f: sp.info.f || '', g: sp.info.g ? 1 : 0, n: sp.info.n || '' };
    }
    const ziel = imPlanStreckeAufloesen(st);
    if (ziel.fehler) { showHudToast(ziel.fehler); return false; }
    if (typeof raceState !== 'undefined' && (raceState === 'racing' || raceState === 'countdown' || raceState === 'finishing') && typeof requestRaceStop === 'function') {
      try { requestRaceStop(); } catch (e) { /* egal */ }
    }
    const umgPlan = (plan && plan.fz && plan.fz.zwUmg === 0) ? null : ((plan && plan.umg) || null);
    const nr = (raum.start && raum.start.nr) || raum.nr || (im.rennen && im.rennen.nr) || 1;
    const wahl = typeof vfAutoWahl === 'function' ? vfAutoWahl() : '';
    const stdDrohne = typeof VF_DROHNE_SIGMA !== 'undefined' ? VF_DROHNE_SIGMA : 'rcdrohne_sigma';
    const drohneId = (drohneOpt && typeof vfIstLuftId === 'function' && vfIstLuftId(drohneOpt))
      ? drohneOpt
      : ((typeof vfIstDrohne === 'function' && vfIstDrohne(wahl)) ? wahl : stdDrohne);
    const los = () => {
      if (!im.an || !im.raum) return false;
      imEigenMerken();
      if (st && (st.f || st.c)) imStreckeUebernehmen(raum.plan || { x: JSON.stringify({ st }) }, false);
      im.rennen = { nr, lokal: Date.now(), gestartet: true, pt: 'v', zuschauer: true, drohne: true, ohneWertung: true };
      im.rennenNr = nr;
      if (typeof vfAktiv === 'function' && vfAktiv() && typeof virtuellBeenden === 'function') virtuellBeenden();
      const opts = { extern: 'zuschauer', zuschauer: false, drohneZuschauer: true, ohneWertung: true, gegen: !!ziel.gegen, umg: umgPlan, zwang: { auto: drohneId }, mpZeiten: false };
      if (ziel.autobahn) { opts.autobahn = true; opts.seed = ziel.seed; } else if (ziel.frei) opts.frei = ziel.frei; else opts.tiles = ziel.tiles;
      if (!virtuellStarten(opts)) { im.rennen = null; showHudToast(t('Zuschauen konnte nicht gestartet werden.')); return false; }
      imInfoLokalNachziehen();
      imPosTakt();
      if (imCfIstOffen()) imCfPingBurst();
      else if (imP2pHatOffene() && !imIstHost()) {
        const hp = imP2p.peers[imP2p.hostPid];
        if (hp) imP2pPingBurst(hp);
      }
      imTaktPlanen(200);
      imZeichnen();
      showHudToast(t('Kein Auto gewählt: Zeiten werden nicht gezählt.'));
      return true;
    };
    if (ziel.frei && typeof vfFreiCache !== 'undefined' && !vfFreiCache[ziel.frei]) {
      showHudToast(t('Strecke wird geladen …'));
      vfFreiLaden(ziel.frei).then(() => los(), () => showHudToast(t('Strecke konnte nicht geladen werden')));
      return true;
    }
    return los();
  }
  function imZuschauenBeenden() {
    if (im.rennen && im.rennen.zuschauer) im.rennen = null;
    imZeichnen();
    if (im.an && typeof konsoleZeige === 'function') konsoleZeige('mp', 'mp-inet');
    else if (typeof showTab === 'function') showTab('fahren');
  }
  function imZuschauerListe() {
    const aus = [];
    if (!im.an || !im.rennen || !VF.pts) return aus;
    const gl = VF.gl;
    if (gl) imGeisterLagen(gl, im.geister, imRennenServerJetzt(), imMalUhr, imP2pJetzt());
    const spieler = (im.raum && im.raum.spieler) || [];
    const nr = im.rennen.nr;
    const seen = {};
    const dazu = (pid, g, p) => {
      if (!pid || seen[pid] || !g || !g.o) return;
      seen[pid] = true;
      const s = p ? imStandVon(p, nr) : null;
      const autoId = (g.auto || (p && p.info && p.info.a) || '');
      const autoName = autoId && typeof vfAutoName === 'function' ? vfAutoName(autoId) : (autoId || '');
      const rate = Number.isFinite(g.rate) ? Math.abs(g.rate) : 0;
      const len = (typeof VF !== 'undefined' && VF.autobahn)
        ? IM_AB_SPAN_M * (typeof VF_AB_MASSSTAB === 'number' ? VF_AB_MASSSTAB : 1.845)
        : ((typeof VF !== 'undefined' && VF.bahnLaenge > 0) ? VF.bahnLaenge : 1000);
      const kmh = Number.isFinite(rate) && !g.echt ? Math.round(rate * len * 3.6 / (typeof VF_EINHEITEN_JE_M === 'number' ? VF_EINHEITEN_JE_M : 1.845)) : 0;
      aus.push({
        pid, name: g.name || (p && p.name) || pid.slice(0, 6),
        auto: autoId, autoName, flug: imGeistIstFlug(g),
        x: g.o.x, y: g.o.y, z: g.o.z || 0, h: g.o.h,
        s: g.o.s || 0, runde: s && Number.isFinite(s.r) ? s.r : null,
        kmh: kmh > 0 && kmh < 500 ? kmh : 0
      });
    };
    spieler.forEach((p) => { if (p && p.pid !== im.pid && im.geister[p.pid]) dazu(p.pid, im.geister[p.pid], p); });
    Object.keys(im.geister || {}).forEach((pid) => { if (pid !== im.pid) dazu(pid, im.geister[pid], null); });
    return aus;
  }
  function imVirtuellWieder() {
    if (!im.an || !im.rennen || !im.raum || !imImRennen() || typeof virtuellStarten !== 'function') return false;
    const plan = imPlanAuspacken(im.raum.plan), ziel = imPlanStreckeAufloesen(imPlanSt(im.raum.plan));
    if (ziel.fehler || (ziel.frei && typeof vfFreiCache !== 'undefined' && !vfFreiCache[ziel.frei])) return false;
    const umgPlan = (plan.fz && plan.fz.zwUmg === 0) ? null : (plan.umg || null);
    const hostNpc = !imIstHost() && imHostNpcSynchron(plan);
    const gp = imGitterPlatz(plan.ord);
    const mpOpt = gp ? Object.assign({}, gp, { hostNpc }) : { platz: 0, menschen: 1, hostNpc };
    const opts = { extern: 'rennen', gegen: !!ziel.gegen, mp: mpOpt, umg: umgPlan, zwang: imPlanZwang(plan), mpZeiten: true };
    if (ziel.autobahn) { opts.autobahn = true; opts.seed = ziel.seed; } else if (ziel.frei) opts.frei = ziel.frei; else opts.tiles = ziel.tiles;
    return !!virtuellStarten(opts);
  }
  // Feinabgleich im Vorlauf: jede Antwort schaerft den Uhrversatz; die Ampel rueckt nach, solange keine Lampe brennt.
  // v1.8.171: bei P2P-Start richtet sich der Gast nach der eigenen P2P-Uhr (hat - imP2p.clockOff), nicht nach verrauschten
  // Apps-Script-Antworten; der Host haelt seine ueber P2P verteilte Zielzeit fest, solange P2P-Peers offen sind.
  function imFeinabgleich() {
    const r = im.rennen;
    if (!r || typeof raceState === 'undefined' || raceState !== 'countdown') return;
    if (imCf.aktiv) {
      if (!imCf.clockReady) return;
      const neuCf = r.at - imCf.clockOff;
      const deltaCf = neuCf - r.lokal;
      if (Math.abs(deltaCf) >= 25 && typeof ampelVerschieben === 'function' && ampelVerschieben(deltaCf)) {
        log('Internet Multiplayer (EU-Server): Ampel um ' + Math.round(deltaCf) + ' ms nachgestellt (Uhrabgleich).', 'info');
        r.lokal = neuCf;
      }
      return;
    }
    if (imIstHost() && Number.isFinite(r.hat) && imP2pHatOffene()) return;
    const neu = (!imIstHost() && r.p2pStart && Number.isFinite(r.hat) && imP2p.clockReady)
      ? (r.hat - imP2p.clockOff)
      : (r.at - im.offset);
    const delta = neu - r.lokal;
    if (Math.abs(delta) >= 25 && typeof ampelVerschieben === 'function' && ampelVerschieben(delta)) {
      log('Internet Multiplayer: Ampel um ' + Math.round(delta) + ' ms nachgestellt (Uhrabgleich).', 'info');
      r.lokal = neu;
    }
  }
  function imEndePruefen(raum) {
    imFeinabgleich();
    const n = raum.endeNr || 0;
    if (n <= im.endeNr) return;
    im.endeNr = n;
    if (raum.host === im.pid) return;
    if (typeof kRennenLaeuft === 'function' && kRennenLaeuft()) { requestRaceStop(); showHudToast(t('Rennen für alle beendet')); }
  }
  // Rennende fuer alle (wie mpZielPruefen): im Rundenrennen hat ein anderer das Ziel -> hier letzte Runde.
  function imZielPruefen(raum) {
    if (!im.rennen || im.rennen.zuschauer || im.rennen.ohneWertung || typeof raceState === 'undefined' || raceState !== 'racing' || raceMode !== 'laps') return;
    let fertig = (raum.spieler || []).find((p) => {
      if (p.pid === im.pid || !imAktiv(p)) return false;
      const st = imStandVon(p, im.rennen.nr) || {};
      const autoId = st.a || (p.info && p.info.a) || '';
      if (p.info && p.info.m === 'v' && imGeistIstFlug({ auto: autoId })) return false;
      return st.n >= raceLimit;
    });
    if (!fertig && typeof eoAutoStandListe === 'function') {
      const meins = imStrecke();
      const autoZiel = eoAutoStandListe().find((a) => {
        if (!a || String(a.pid) === String(im.pid) || !(a.runden >= raceLimit)) return false;
        const p = (raum.spieler || []).find((x) => x && String(x.pid) === String(a.pid));
        if (!p || !imAktiv(p)) return false;
        return typeof eoStreckePasst === 'function' ? eoStreckePasst(meins, p.info || {}) : (!!meins.c && (p.info || {}).c === meins.c);
      });
      if (autoZiel) {
        const p = (raum.spieler || []).find((x) => x && String(x.pid) === String(autoZiel.pid));
        fertig = { name: (p && p.name) || autoZiel.name || '' };
      }
    }
    if (!fertig) return;
    raceState = 'finishing';
    if ($('race-status')) $('race-status').textContent = t('Ein Mitspieler ist im Ziel, laufende Runde zählt noch');
    showHudToast(t('Letzte Runde') + ' · ' + (fertig.name || ''));
  }
  // Fremdes Gelb: auf der echten Bahn ueber denselben Weg wie im WLAN (autoGelb.fremd -> autoGelbTick setzt Gelb und
  // spaeter die Anfahrt-Ampel). In der virtuellen Fahrt nur anzeigen.
  function imGelbPruefen(raum) {
    if (!im.rennen) return;
    const g = imGelbAusRaum(raum, im.pid, im.rennen.nr);
    const virt = typeof vfAktiv === 'function' && vfAktiv();
    if (!virt && typeof autoGelb !== 'undefined' && autoGelb) {
      autoGelb.fremd = g ? g.feld : '';
      autoGelb.fremdName = g ? (g.feld.split('|')[3] || g.name) + (g.name && g.feld.split('|')[3] !== g.name ? ' (' + g.name + ')' : '') : '';
    }
    const schl = g ? g.feld + '|' + g.name : '';
    if (schl && schl !== im.gelbToast && virt) showHudToast(t('GELBE FLAGGE') + ': ' + (g.feld.split('|')[3] || g.name));
    im.gelbToast = schl;
  }
  // Geister: andere Spieler auf GENAU derselben Strecke (Code), mit Proben aus dem laufenden Rennen (Server oder direkt P2P).
  function imGeisterAktualisieren(raum) {
    const meins = imStrecke();
    const da = {};
    const jetzt = imRennenServerJetzt(), mono = performance.now();
    for (const p of (raum.spieler || [])) {
      if (!im.rennen || p.pid === im.pid) continue;
      const s = imStandVon(p, im.rennen.nr), info = p.info || {};
      const vorhanden = im.geister[p.pid];
      const p2pFrisch = vorhanden && vorhanden.p2pAt && (mono - vorhanden.p2pAt) < 2500;
      const hatServerProben = !!(s && s.p && s.p.length);
      const streckePasst = typeof eoStreckePasst === 'function' ? eoStreckePasst(meins, info) : (!!meins.c && info.c === meins.c);
      const zuschauerPasst = imIstZuschauer() && (streckePasst || !info.c || info.m === 'v');
      if (hatServerProben && (streckePasst || zuschauerPasst) && typeof eoAutoIstPaket === 'function' && typeof eoAutoEmpfang === 'function') {
        s.p.filter(eoAutoIstPaket).forEach((q) => eoAutoEmpfang(p, q, jetzt));
      }
      const nurBahnProben = !meins.c || !hatServerProben ? [] : s.p.filter((q) => typeof eoAutoIstPaket !== 'function' || !eoAutoIstPaket(q));
      const hatBahnProben = nurBahnProben.length > 0;
      const bahnStreckePasst = !!meins.c && info.c === meins.c;
      const bahnZuschauerPasst = imIstZuschauer() && (bahnStreckePasst || !info.c || info.m === 'v');
      if ((!hatBahnProben && !p2pFrisch) || (!bahnStreckePasst && !bahnZuschauerPasst)) continue;
      const g = vorhanden || (im.geister[p.pid] = imGeistNeu(p.pid));
      da[p.pid] = true;
      g.echt = (s && s.pt) ? (s.pt === 'r') : (info.m === 'r');
      g.name = imSchildName(p.name);   // v1.8.136: fuer das Namensschild aufgeraeumt
      imGeistInfoSetzen(g, info);
      const periode = g.echt ? Math.max(1, meins.n) : 1;
      // v1.8.171: Solange direkte P2P-Proben frisch eintreffen, langsame Server-Relais-Proben ignorieren (eigene Uhr,
      // wuerde den P2P-Puffer sonst vergiften). Bei P2P-Ausfall sauber auf Server-Uhr umschalten (anz bleibt glatt).
      if (!p2pFrisch && hatBahnProben) {
        if (g.p2pClock) { g.p2pClock = false; g.proben.length = 0; g.lags.length = 0; }
        // v1.9.32: NPC-Pakete des Mitspielers (negative Zeit) liegen in derselben Liste (97f-online-npcs.js).
        nurBahnProben.filter(eoNpcIstPaket).forEach((q) => eoNpcEmpfang(p, q, jetzt, false));
        imGeistFuettern(g, nurBahnProben.filter((q) => !eoNpcIstPaket(q)).map(imSampleDecode), periode, jetzt);
      }
    }
    Object.keys(im.geister).forEach((pid) => { if (!da[pid]) delete im.geister[pid]; });
  }

  // Modell, Lack und Lackierung eines Geists aus der Info des Spielers (m 'v'/'r', a Auto, l Lack, lv Lackierung).
  // Echte Fahrer und unbekannte Modelle: v5r ohne Lack. v1.8.130: auch fuer die WLAN-Geister (97d-wlan-geister.js).
  function imGeistInfoSetzen(g, info) {
    info = info || {};
    const istHeli = info.m === 'v' && ((typeof vfIstHeliId === 'function' && vfIstHeliId(info.a))
      || (typeof VF_HELIKOPTER !== 'undefined' && info.a === VF_HELIKOPTER));
    const istFlug = info.m === 'v' && ((typeof vfIstFlugzeugId === 'function' && vfIstFlugzeugId(info.a))
      || (typeof VF_FLUGZEUG !== 'undefined' && info.a === VF_FLUGZEUG));
    g.auto = (istHeli || istFlug) ? info.a
      : (info.m === 'v' && ((typeof VF_MODELL_PFADE !== 'undefined' && VF_MODELL_PFADE[info.a]) || (typeof VF_RALLYE_MODELL_PFADE !== 'undefined' && VF_RALLYE_MODELL_PFADE[info.a])) ? info.a : 'v5r');
    g.lack = info.m === 'v' ? (info.l || '') : '';
    g.livree = info.m === 'v' && !istHeli && !istFlug && typeof VF_LIVREES !== 'undefined'
      && (VF_LIVREES[g.auto] || []).some(([x]) => x === info.lv) ? info.lv : '';
  }

  // ---- Geister zeichnen (aus vfModellMalen, 60d-virtuell.js) --------------------------------------------------------
  const imModelle = {};
  function imModell(gl, auto) {
    if (typeof VF_HELIKOPTER !== 'undefined' && auto === VF_HELIKOPTER) return null;
    const istFlugPfad = (typeof VF_FLUG_PFADE !== 'undefined' && Object.prototype.hasOwnProperty.call(VF_FLUG_PFADE, auto))
      || (typeof VF_FLUGZEUG !== 'undefined' && auto === VF_FLUGZEUG);
    const pfad = istFlugPfad
      ? (typeof vfModellPfad === 'function' ? vfModellPfad(auto) : (VF_FLUG_PFADE[auto] || 'img/autos/rcflug/'))
      : (VF_MODELL_PFADE[auto] || (typeof VF_RALLYE_MODELL_PFADE !== 'undefined' && VF_RALLYE_MODELL_PFADE[auto]) || VF_MODELL_PFADE.v5r);
    let e = imModelle[auto];
    if (e && e.gl !== gl) { delete imModelle[auto]; e = null; }
    if (!e) {
      e = imModelle[auto] = { gl, M: null };
      vfModellDaten(pfad).then((d) => { if (VF.gl === gl && imModelle[auto] === e) e.M = vfModellBauen(gl, d, pfad); })
        .catch(() => { e.fehl = true; });
    }
    return e.M;
  }
  const imMalUhr = { zuletzt: 0 };
  function imGeisterMalen(gl, pv, blick, auge) {
    if (!im.an || !im.rennen || !(VF.tprog || VF.prog) || !VF.pts) return;
    imGeisterZeichnen(gl, pv, blick, auge, im.geister, imRennenServerJetzt(), imMalUhr, imP2pJetzt());
  }
  // v1.8.130: der gemeinsame Teil fuer beide Quellen (Internet: im.geister mit Server- oder P2P-Uhr; WLAN: mg.geister mit Host-Uhr,
  // 97d-wlan-geister.js). uhr merkt je Quelle das letzte Bild (Bildschritt fuer Verzug und Glaetten).
  // v1.8.136 BESTELLT: "When driving virtually, the other players appear as see-through cars that you can't collide with.
  // They are not NPCs and don't count in your results. --> they should appear as solid cars with a transparent nametag above
  // them." Die Mitspieler sind jetzt UNDURCHSICHTIG wie ein NPC (ein Durchgang, Tiefe schreiben, Licht, Bodenschatten bzw.
  // Schattenkarte ueber imGeisterSchatten), weiter ohne Kollision, nicht in VF.npcs, keine Physik, keine Wertung. Darueber
  // ein Namensschild (imSchildMalen). vfGeistA bleibt fuer den eigenen Bestzeit-Geist (vfGeistMalen) unveraendert.
  // Ein Bildschritt aller Geister einer Quelle: Anzeige nachfuehren, Lage (g.o), Modell (g.M), Raddrehung. Wird aus der
  // Schattenkarte UND aus dem Zeichnen gerufen; der zweite Aufruf im selben Bild hat dt fast 0 (gleiche Lage).
  function imGeisterLagen(gl, geister, tS, uhr, tP2p) {
    const pids = Object.keys(geister || {});
    if (!pids.length) return pids;
    const jetzt = performance.now(), dt = uhr.zuletzt ? (jetzt - uhr.zuletzt) / 1000 : 0;
    uhr.zuletzt = jetzt;
    for (const pid of pids) {
      const g = geister[pid];
      const tUhr = (g.p2pClock && Number.isFinite(tP2p)) ? tP2p : tS;
      const anz = imGeistSchritt(g, tUhr, dt, jetzt);
      const o = imGeistLage(g, anz);
      g.o = o;
      g.M = o ? imModell(gl, g.auto) : null;
      if (!o) continue;
      if (imGeistIstFlug(g)) {
        const dFlug = Math.max(0, Math.min(0.25, dt));
        const inLuft = ((typeof VF !== 'undefined' && VF && VF.autobahn && anz) ? (anz.z || 0) : (o.z || 0)) > 0.35;
        let speed = 0, vz = 0, dhRate = 0;
        if (dFlug > 0.0005 && Number.isFinite(g.xAlt) && Number.isFinite(g.yAlt)) {
          const dx = o.x - g.xAlt, dy = o.y - g.yAlt;
          speed = Math.hypot(dx, dy) / dFlug;
          vz = ((o.z || 0) - (g.zAlt || 0)) / dFlug;
          const dH = ((((o.h - (g.hAlt || 0)) % 360) + 540) % 360 - 180);
          dhRate = dH / dFlug;
        }
        g.xAlt = o.x; g.yAlt = o.y; g.zAlt = o.z || 0; g.hAlt = o.h;
        g.rotor = ((g.rotor || 0) + dFlug * (inLuft ? 28 : 10)) % (Math.PI * 2);
        g.heckRotor = ((g.heckRotor || 0) + dFlug * (inLuft ? 68 : 22)) % (Math.PI * 2);
        g.prop = ((g.prop || 0) + dFlug * (inLuft || speed > 2 ? 48 : 14)) % (Math.PI * 2);
        const zPitch = ((typeof vfIstFlugzeugId === 'function' && vfIstFlugzeugId(g.auto))
          || (typeof VF_FLUGZEUG !== 'undefined' && g.auto === VF_FLUGZEUG))
          ? (inLuft ? Math.max(-0.45, Math.min(0.45, -Math.atan2(vz, Math.max(6, speed)))) : -0.14)
          : (inLuft ? Math.max(-0.28, Math.min(0.32, speed * 0.012)) : 0);
        const zRoll = inLuft ? Math.max(-0.55, Math.min(0.55, dhRate * Math.PI / 180 * 0.32)) : 0;
        const aL = 1 - Math.exp(-dFlug / 0.12);
        g.pitch = (g.pitch || 0) + (zPitch - (g.pitch || 0)) * aL;
        g.roll = (g.roll || 0) + (zRoll - (g.roll || 0)) * aL;
      } else {
        g.raddreh = ((g.raddreh || 0) + Math.abs(o.s - (g.sAlt === undefined ? o.s : g.sAlt)) / (0.335 * VF_EINHEITEN_JE_M)) % (Math.PI * 2);
      }
      g.sAlt = o.s;
    }
    return pids;
  }
  function imFlugGeistSetzen(M, o, g) {
    const s = VF_EINHEITEN_JE_M;
    M.wrackW = null; M.stellW = null; M.radW = null; M.animW = null; M.diskW = null; M.diskAlpha = null; M.blattAlpha = 1; M.flugLichtZustand = null;
    const zW = (typeof VF !== 'undefined' && VF && VF.autobahn) ? (o.z || 0) : Math.max(0, o.z || 0);
    M.flugW = vfMal(vfHubLage(o.x, o.y, o.h, zW, g.roll || 0, g.pitch || 0), vfS(s, s, s));
    const zt = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const luft = ((typeof VF !== 'undefined' && VF && VF.autobahn && g && g.anz) ? (g.anz.z || 0) : (o.z || 0)) > 4.5;
    if (M.meta && M.meta.helikopter) {
      const rN = M.meta.rotorNabe || [0, 1.32, 0.06], hN = M.meta.heckNabe || [0, 0.72, -2.12];
      M.stellW = new Map();
      M.animW = new Map();
      for (const t of M.aufbauTeile) {
        if (t.hauptrotor) M.stellW.set(t, vfKette(M.flugW, vfT(rN[0], rN[1], rN[2]), vfRy(g.rotor || 0), vfT(-rN[0], -rN[1], -rN[2])));
        else if (t.heckrotor) M.stellW.set(t, vfKette(M.flugW, vfT(hN[0], hN[1], hN[2]), vfRx(g.heckRotor || 0), vfT(-hN[0], -hN[1], -hN[2])));
        else if (t.flirTurm && t.pivot) M.animW.set(t, vfKette(M.flugW, vfT(t.pivot[0], t.pivot[1], t.pivot[2]), vfRy(Math.sin(zt * 0.5) * 0.55), vfRx(-0.16), vfT(-t.pivot[0], -t.pivot[1], -t.pivot[2])));
      }
      M.blattAlpha = luft ? 0.34 : 0.75;
      M.diskW = new Map(); M.diskAlpha = new Map();
      for (const t of M.diskTeile || []) {
        if (t.rotorDisk) {
          M.diskW.set(t, vfKette(M.flugW, vfT(rN[0], rN[1], rN[2]), vfRy((g.rotor || 0) * 0.29), vfT(-rN[0], -rN[1], -rN[2])));
          M.diskAlpha.set(t, luft ? 0.76 : 0.35);
        } else if (t.heckDisk) {
          M.diskW.set(t, vfKette(M.flugW, vfT(hN[0], hN[1], hN[2]), vfRx((g.heckRotor || 0) * 0.31), vfT(-hN[0], -hN[1], -hN[2])));
          M.diskAlpha.set(t, luft ? 0.80 : 0.38);
        }
      }
      M.flugLichtZustand = { zeit: zt, gearDown: 1, rpm: luft ? 0.9 : 0.5, an: true };
      M.propW = null;
    } else {
      const n = (M.meta && M.meta.prop) || [0, 0, 0];
      M.propW = vfKette(M.flugW, vfT(n[0], n[1], n[2]), vfRz(g.prop || 0), vfT(-n[0], -n[1], -n[2]));
      const gs = luft ? 1 : 0;
      const gMat = (t) => {
        const p0 = t.fwPivot, ax = t.fwAxis || [0, 0, 1], p1 = [p0[0] + ax[0], p0[1] + ax[1], p0[2] + ax[2]];
        return vfKette(M.flugW, vfT(0, (t.fwTuck || 0) * gs, 0), vfAchsDrehung(p0, p1, gs * (t.fwMax || 0)));
      };
      M.animW = new Map();
      M.radW = new Map();
      for (const t of M.aufbauTeile) {
        if (t.fahrwerk && !t.nabe && t.fwPivot) M.animW.set(t, gMat(t));
        else if (t.nabe && t.fahrwerk && t.fwPivot) M.radW.set(t, gMat(t));
      }
      M.blattAlpha = luft ? 0.32 : 0.82;
      M.diskW = new Map(); M.diskAlpha = new Map();
      for (const t of M.diskTeile || []) {
        if (t.propDisk) {
          M.diskW.set(t, vfKette(M.flugW, vfT(n[0], n[1], n[2]), vfRz((g.prop || 0) * 0.37), vfT(-n[0], -n[1], -n[2])));
          M.diskAlpha.set(t, luft ? 0.80 : 0.28);
        }
      }
      M.flugLichtZustand = { zeit: zt, gearDown: 1 - gs, rpm: luft ? 0.85 : 0.4, an: true };
    }
  }
  function imGeisterZeichnen(gl, pv, blick, auge, geister, tS, uhr, tP2p) {
    const pids = imGeisterLagen(gl, geister, tS, uhr, tP2p);
    if (!pids.length) return;
    for (const pid of pids) {
      const g = geister[pid], o = g.o, M = g.M;
      if (!o) continue;
      if (typeof VF_HELIKOPTER !== 'undefined' && g.auto === VF_HELIKOPTER) {
        if (typeof vfHubGeistMalen === 'function') {
          vfHubGeistMalen(gl, pv, blick, o.x, o.y, o.h, o.z || 0, g.roll || 0, g.pitch || 0, g.rotor || 0, g.heckRotor || 0, g.lack || '');
        }
        continue;
      }
      if (!M || !VF.tprog) continue;
      if ((typeof VF_FLUGZEUG !== 'undefined' && g.auto === VF_FLUGZEUG) || (typeof vfIstLuftId === 'function' && vfIstLuftId(g.auto) && g.auto !== VF_HELIKOPTER)) {
        imFlugGeistSetzen(M, o, g);
        try {
          vfModellZeichnen(gl, pv, blick, M, VF.tprog, o.x, o.y, o.h, null, 0, 0, null, false, false, 1, 0, auge);
        } finally { M.flugW = null; M.propW = null; M.stellW = null; M.radW = null; M.animW = null; M.diskW = null; M.diskAlpha = null; M.blattAlpha = 1; M.flugLichtZustand = null; }
        continue;
      }
      M.livreeFest = g.livree;
      try {
        // Wie ein NPC (Neigung wie die NPCs). v1.8.155: Lenkung, Licht (mit Lichthupe) und Bremslicht aus den Proben des
        // Mitspielers (imSampleDecode); alte Fassungen ohne diese Angaben wie bisher: Licht an, keine Bremse, geradeaus.
        vfModellZeichnen(gl, pv, blick, M, VF.tprog, o.x, o.y, o.h, null, g.mehr ? (g.lenk || 0) : 0, g.raddreh, VF.radModell,
          imGeistLicht(g), !!(g.mehr && g.br), VF_NPC_NEIGUNG, 0, auge, g.lack || undefined);
      } finally { delete M.livreeFest; }
    }
    // Schilder nach allen Autos (durchscheinend, schreiben keine Tiefe).
    for (const pid of pids) imSchildMalen(gl, pv, auge, geister[pid]);
  }
  // Schattenkarte (aus vfSchattenPass, 60d-virtuell.js): die Mitspieler werfen Schatten wie die NPCs.
  function imGeisterSchattenQuelle(gl, SP, geister, tS, uhr, tP2p) {
    const pids = imGeisterLagen(gl, geister, tS, uhr, tP2p);
    for (const pid of pids) {
      const g = geister[pid];
      if (!g.o) continue;
      if (typeof VF_HELIKOPTER !== 'undefined' && g.auto === VF_HELIKOPTER) {
        if (typeof vfHubGeistSchatten === 'function') {
          vfHubGeistSchatten(gl, SP, g.o.x, g.o.y, g.o.h, g.o.z || 0, g.roll || 0, g.pitch || 0, g.rotor || 0, VF.schM);
        }
        continue;
      }
      if (!g.M) continue;
      if ((typeof VF_FLUGZEUG !== 'undefined' && g.auto === VF_FLUGZEUG) || (typeof vfIstLuftId === 'function' && vfIstLuftId(g.auto) && g.auto !== VF_HELIKOPTER)) {
        imFlugGeistSetzen(g.M, g.o, g);
        try { vfModellSchatten(gl, SP, g.M, g.o.x, g.o.y, g.o.h, null, 0, 0, null, 1, 0, VF.schM); }
        finally { g.M.flugW = null; g.M.propW = null; g.M.stellW = null; g.M.radW = null; g.M.animW = null; g.M.diskW = null; g.M.diskAlpha = null; g.M.blattAlpha = 1; g.M.flugLichtZustand = null; }
        continue;
      }
      vfModellSchatten(gl, SP, g.M, g.o.x, g.o.y, g.o.h, null, g.mehr ? (g.lenk || 0) : 0, g.raddreh, VF.radModell, VF_NPC_NEIGUNG, 0, VF.schM);
    }
  }
  function imGeisterSchatten(gl, SP) {
    if (!im.an || !im.rennen || !(VF.tprog || VF.prog) || !VF.pts) return;
    imGeisterSchattenQuelle(gl, SP, im.geister, imRennenServerJetzt(), imMalUhr, imP2pJetzt());
  }

  // ---- Namensschild ueber jedem Mitspieler (v1.8.136) ---------------------------------------------------------------
  // Weisser Name auf dunkler, abgerundeter, durchscheinender Platte, immer zur Kamera gedreht (Rechteck im Bildraum um den
  // projizierten Punkt ueber dem Dach), Groesse mit der Entfernung, aber auf IM_SCHILD.minPx..maxPx (CSS-Pixel) begrenzt;
  // weit weg ausgeblendet (ab fernL Wagenlaengen weich, ab ausL weg), hinter der Kamera nie. Tiefe des Ankerpunkts, also
  // von Gebaeuden davor verdeckt. Leicht fuers Handy: je Name EINE kleine Canvas-Textur, gemerkt (imSchilder), nur bei
  // einem neuen Namen neu gerastert; je Bild keine Canvas-Arbeit und keine neuen Objekte (feste Puffer imSchildOrt).
  // Nicht in den Rueckspiegeln (vfSpiegelMalen zeichnet die Mitspieler gar nicht).
  const IM_SCHILD = { minPx: 13, maxPx: 28, weltH: 0.7, ueberDach: 0.45, fernL: 28, ausL: 40, alpha: 0.92, platteH: 48, schrift: 26, max: 12 };
  // Name fuer das Schild und die Anzeige: ohne Steuer- und Richtungszeichen, hoechstens 16 Zeichen (Codepunkte).
  function imSchildName(n) {
    const s = String(n === undefined || n === null ? '' : n).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
      .replace(/[\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim();
    return Array.from(s).slice(0, 16).join('').trim();
  }
  // Wo das Schild steht (rein, fuer den Selbsttest): pv = Projektion mal Blick, (ax, ay, az) Ankerpunkt ueber dem Dach,
  // weltH Hoehe des Schilds in Welteinheiten, W/H Bildausschnitt in Pixeln, dpr Pixel je CSS-Pixel, entf Abstand Auge-Anker.
  // Fuellt out = { an, x, y, z, h (NDC, halbe Hoehe), alf } und gibt es zurueck.
  const imSchildOrt = { an: false, x: 0, y: 0, z: 0, h: 0, alf: 0 };
  function imSchildLage(pv, ax, ay, az, weltH, W, H, dpr, entf, out) {
    out = out || imSchildOrt;
    out.an = false;
    const L = VF_AUTO.L;
    if (!(entf < IM_SCHILD.ausL * L) || !(W > 0) || !(H > 0)) return out;
    const cw = pv[3] * ax + pv[7] * ay + pv[11] * az + pv[15];
    if (!(cw > 0.05)) return out;   // hinter der Kamera (oder darin)
    const cx = pv[0] * ax + pv[4] * ay + pv[8] * az + pv[12];
    const cy = pv[1] * ax + pv[5] * ay + pv[9] * az + pv[13];
    const cz = pv[2] * ax + pv[6] * ay + pv[10] * az + pv[14];
    const ay2 = ay + weltH;
    const cw2 = pv[3] * ax + pv[7] * ay2 + pv[11] * az + pv[15];
    const cy2 = pv[1] * ax + pv[5] * ay2 + pv[9] * az + pv[13];
    const x = cx / cw, y = cy / cw, z = cz / cw;
    if (z > 1 || z < -1 || Math.abs(x) > 1.3 || Math.abs(y) > 1.3) return out;
    let px = cw2 > 0.05 ? Math.abs(cy2 / cw2 - y) * H / 2 : IM_SCHILD.maxPx * dpr;
    px = Math.max(IM_SCHILD.minPx * dpr, Math.min(IM_SCHILD.maxPx * dpr, px));
    out.an = true; out.x = x; out.y = y; out.z = z;
    out.h = px / H;                          // halbe Hoehe in NDC (Hoehe px = 2 * h * H / 2)
    const fern = IM_SCHILD.fernL * L, aus = IM_SCHILD.ausL * L;
    out.alf = IM_SCHILD.alpha * Math.max(0, Math.min(1, (aus - entf) / (aus - fern)));
    if (out.alf <= 0.01) out.an = false;
    return out;
  }
  // Textur je Name (gemerkt; hoechstens IM_SCHILD.max, die am laengsten unbenutzte faellt raus). Gibt den Eintrag
  // { name, gl, tex, asp } zurueck oder null (kein Name). g.schild zeigt auf den zuletzt benutzten Eintrag.
  const imSchilder = new Map();
  let imSchildCanvas = null, imSchildUhr = 0;
  function imSchildTextur(gl, g) {
    const name = g.name || '';
    if (!name) return null;
    let e = g.schild;
    if (!e || e.name !== name || e.gl !== gl || !imSchilder.has(name) || imSchilder.get(name) !== e) {
      e = imSchilder.get(name);
      if (e && e.gl !== gl) { imSchilder.delete(name); e = null; }
      if (!e) {
        e = imSchildRastern(gl, name);
        imSchilder.set(name, e);
        while (imSchilder.size > IM_SCHILD.max) {
          let altK = null, altT = Infinity;
          imSchilder.forEach((v, k) => { if (v !== e && v.t < altT) { altT = v.t; altK = k; } });
          if (altK === null) break;
          const weg = imSchilder.get(altK);
          imSchilder.delete(altK);
          try { if (weg.gl && weg.tex) weg.gl.deleteTexture(weg.tex); } catch (x) { /* Kontext weg */ }
        }
      }
      g.schild = e;
    }
    e.t = ++imSchildUhr;
    return e;
  }
  function imSchildRastern(gl, name) {
    const c = imSchildCanvas || (imSchildCanvas = document.createElement('canvas'));
    const H = IM_SCHILD.platteH, fs = IM_SCHILD.schrift;
    const font = '600 ' + fs + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    let ctx = c.getContext('2d');
    ctx.font = font;
    const tw = Math.ceil(ctx.measureText(name).width);
    const W = Math.min(512, Math.max(H, tw + Math.round(H * 0.7)));
    c.width = W; c.height = H;               // setzt den Zustand zurueck
    ctx = c.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    const r = H * 0.3, i = 2;
    ctx.beginPath();
    ctx.moveTo(i + r, i); ctx.lineTo(W - i - r, i); ctx.quadraticCurveTo(W - i, i, W - i, i + r);
    ctx.lineTo(W - i, H - i - r); ctx.quadraticCurveTo(W - i, H - i, W - i - r, H - i);
    ctx.lineTo(i + r, H - i); ctx.quadraticCurveTo(i, H - i, i, H - i - r);
    ctx.lineTo(i, i + r); ctx.quadraticCurveTo(i, i, i + r, i); ctx.closePath();
    ctx.fillStyle = 'rgba(12, 14, 20, 0.62)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(name, W / 2, H / 2 + 1, W - H * 0.5);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { name, gl, tex, asp: W / H, t: 0 };
  }
  // Kleines eigenes Programm: ein Rechteck im Bildraum (Mitte, halbe Breite/Hoehe in NDC) auf fester Tiefe.
  let imSchildP = null;
  function imSchildProgramm(gl) {
    if (imSchildP && imSchildP.gl === gl && !imSchildP.kaputt) {
      if (gl.__mvPass && !imSchildP.istMv) {
        if (!imSchildP.mv) {
          const mv = vfVrMvProgLink(gl,
            'attribute vec2 a; uniform vec4 r; uniform float z; varying vec2 uv;'
            + 'void main(){ uv = vec2(a.x * 0.5 + 0.5, 0.5 - a.y * 0.5); gl_Position = vec4(r.xy + a * r.zw, z, 1.0); }',
            'precision mediump float; varying vec2 uv; uniform sampler2D tx; uniform float alf;'
            + 'void main(){ vec4 c = texture2D(tx, uv); gl_FragColor = vec4(c.rgb, c.a * alf); }',
            ['r', 'z', 'tx', 'alf'], ['a']);
          imSchildP.mv = { gl, p: mv.p, b: imSchildP.b, a: mv.a.a, r: mv.u.r, z: mv.u.z, tx: mv.u.tx, alf: mv.u.alf, istMv: true };
        }
        return imSchildP.mv;
      }
      return imSchildP;
    }
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
      'attribute vec2 a; uniform vec4 r; uniform float z; varying vec2 uv;'
      + 'void main(){ uv = vec2(a.x * 0.5 + 0.5, 0.5 - a.y * 0.5); gl_Position = vec4(r.xy + a * r.zw, z, 1.0); }'));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
      'precision mediump float; varying vec2 uv; uniform sampler2D tx; uniform float alf;'
      + 'void main(){ vec4 c = texture2D(tx, uv); gl_FragColor = vec4(c.rgb, c.a * alf); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    imSchildP = { gl, p, b, a: gl.getAttribLocation(p, 'a'), r: gl.getUniformLocation(p, 'r'), z: gl.getUniformLocation(p, 'z'),
      tx: gl.getUniformLocation(p, 'tx'), alf: gl.getUniformLocation(p, 'alf') };
    if (gl.__mvPass) return imSchildProgramm(gl);
    return imSchildP;
  }
  function imSchildMvSwap(gl, an, saved) {
    if (!an) { if (saved && imSchildP === saved.mv) imSchildP = saved.alt; return null; }
    if (!imSchildP || imSchildP.gl !== gl || imSchildP.kaputt) return null;
    const alt = imSchildP;
    if (!alt.mv) {
      const mv = vfVrMvProgLink(gl,
        'attribute vec2 a; uniform vec4 r; uniform float z; varying vec2 uv;'
        + 'void main(){ uv = vec2(a.x * 0.5 + 0.5, 0.5 - a.y * 0.5); gl_Position = vec4(r.xy + a * r.zw, z, 1.0); }',
        'precision mediump float; varying vec2 uv; uniform sampler2D tx; uniform float alf;'
        + 'void main(){ vec4 c = texture2D(tx, uv); gl_FragColor = vec4(c.rgb, c.a * alf); }',
        ['r', 'z', 'tx', 'alf'], ['a']);
      alt.mv = { gl, p: mv.p, b: alt.b, a: mv.a.a, r: mv.u.r, z: mv.u.z, tx: mv.u.tx, alf: mv.u.alf, istMv: true };
    }
    imSchildP = alt.mv;
    return { alt, mv: alt.mv };
  }
  function imSchildMalen(gl, pv, auge, g) {
    if (!g || !g.o || !g.name || !auge || (imSchildP && imSchildP.gl === gl && imSchildP.kaputt)) return;
    const o = g.o, s = VF_EINHEITEN_JE_M;
    const istFlug = imGeistIstFlug(g);
    const dach = istFlug ? (((typeof vfIstHeliId === 'function' && vfIstHeliId(g.auto)) || (typeof VF_HELIKOPTER !== 'undefined' && g.auto === VF_HELIKOPTER)) ? 2.4 : 1.8)
      : (g.M && g.M.d && g.M.d.hoehe > 0 ? g.M.d.hoehe * s : VF_AUTO.H);
    const boden = istFlug
      ? (VF.autobahn ? (o.z || 0) : Math.max(0, o.z || 0))
      : ((VF.hoehe || VF.autobahn) ? vfHz(o.x, o.y, o.h).z : 0);
    const ay = boden + dach + IM_SCHILD.ueberDach * VF_AUTO.H;
    const entf = Math.hypot(auge[0] - o.x, auge[1] - ay, auge[2] - o.y);
    const W = VF.malW || gl.drawingBufferWidth, H = VF.malH || gl.drawingBufferHeight;
    const dpr = VF.cv && VF.cv.clientWidth ? VF.cv.width / VF.cv.clientWidth : 1;
    const L = imSchildLage(pv, o.x, ay, o.y, IM_SCHILD.weltH * VF_AUTO.H, W, H, dpr, entf, imSchildOrt);
    if (!L.an) return;
    let P, e;
    try { P = imSchildProgramm(gl); e = imSchildTextur(gl, g); }
    catch (x) { imSchildP = { gl, kaputt: true }; return; }   // ohne Schilder weiterfahren (je Kontext)
    if (!e) return;
    const hy = L.h, hx = hy * e.asp * H / W;
    gl.useProgram(P.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, P.b);
    gl.enableVertexAttribArray(P.a);
    gl.vertexAttribPointer(P.a, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, e.tex);
    gl.uniform1i(P.tx, 0);
    gl.uniform4f(P.r, L.x, L.y + hy, hx, hy);   // Unterkante am Ankerpunkt
    gl.uniform1f(P.z, L.z);
    gl.uniform1f(P.alf, L.alf);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    try { gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    finally { gl.depthMask(true); gl.disable(gl.BLEND); gl.disableVertexAttribArray(P.a); }
  }

  // ---- Rennen-Taste im Raum ---------------------------------------------------------------------------------------
  // Aus toggleRace (70-race.js): im Raum mit anderen fragen. Der Host startet fuer alle oder nur fuer sich, die anderen
  // nur fuer sich (das gemeinsame Rennen startet der Host).
  function imRennenFrage() {
    if (!im.an || im.frageUmgehen || !im.raum) return false;
    const andere = (im.raum.spieler || []).filter((p) => p.pid !== im.pid && imAktiv(p));
    if (!andere.length) return false;
    const nurIch = [t('Nur ich'), () => { im.frageUmgehen = true; try { toggleRace(); } finally { im.frageUmgehen = false; } }];
    if (imKannLaufendemBeitreten(im.raum)) {
      konsoleFrage(t('Internet Multiplayer'), t('Im Raum läuft bereits ein Rennen. Dem laufenden Rennen beitreten oder nur für dich fahren?'),
        [[t('Rennen beitreten'), () => imLaufendemRennenBeitreten()], nurIch, [t('Abbrechen'), null]], true);
    } else if (imIstHost()) {
      konsoleFrage(t('Internet Multiplayer'), t('Für alle im Raum starten (gemeinsame Ampel) oder nur für dich?'),
        [[t('Für alle'), () => imStartFuerAlle()], nurIch, [t('Abbrechen'), null]], true);
    } else {
      konsoleFrage(t('Internet Multiplayer'), t('Das gemeinsame Rennen startet der Host des Raums.'), [nurIch, [t('Abbrechen'), null]], true);
    }
    return true;
  }

  // ---- WebRTC-Stern (Host = Hub), Signalisierung und Server-Rueckfall (v1.8.162) -----------------------------------
  // BESTELLT: "I want multiplayer over internet. So one player hosts a game and every other player can join it.
  // [...] A 'server browser' would also be really cool with a status if a race is ongoing and if so, what its progress is."
  // Topologie: Stern. Der Host haelt zu jedem Gast eine RTCPeerConnection mit zwei RTCDataChannels:
  //   'pos' (ordered: false, maxRetransmits: 0) fuer Positions-/Licht-/Lenkproben (~20 Hz),
  //   'evt' (ordered: true) fuer Start, Ende, Plan, Staende, Meisterschaft und Ping/Pong.
  // Der Host leitet jede eingehende Probe eines Gasts sofort an alle ANDEREN Gaeste weiter (nie zurueck an den Sender).
  // Signalisierung (Offer/Answer/ICE) ueber den bestehenden Raumcode am Apps Script (Aktionen sig_send/sig_poll, CacheService).
  // Klappt die direkte Verbindung nicht binnen IM_RTC_TIMEOUT_MS (8 s, z. B. symmetrisches NAT / Mobilfunk), faellt dieser
  // Spieler automatisch auf das bisherige Server-Relay zurueck; bei Hostwechsel verbinden sich alle neu zum neuen Host.
  function imSigEncode(art, gen, daten) {
    if (['offer', 'answer', 'ice', 'bye'].indexOf(art) < 0) return null;
    const g = Number.isFinite(Number(gen)) ? Math.max(0, Math.round(Number(gen))) : 0;
    const o = { t: art, gen: g };
    if (art === 'offer' || art === 'answer') {
      const sdp = String((daten && (daten.sdp !== undefined ? daten.sdp : daten)) || '');
      if (!sdp || sdp.length > 2600) return null;
      o.sdp = sdp;
    } else if (art === 'ice') {
      if (Array.isArray(daten)) {
        const cs = daten.slice(0, 16).map((c) => c && c.candidate ? { candidate: String(c.candidate).slice(0, 360), sdpMid: c.sdpMid != null ? String(c.sdpMid).slice(0, 32) : undefined, sdpMLineIndex: Number.isFinite(Number(c.sdpMLineIndex)) ? Number(c.sdpMLineIndex) : undefined } : null).filter(Boolean);
        if (!cs.length) return null;
        o.cs = cs;
      } else if (daten && daten.candidate) {
        o.c = { candidate: String(daten.candidate).slice(0, 360), sdpMid: daten.sdpMid != null ? String(daten.sdpMid).slice(0, 32) : undefined, sdpMLineIndex: Number.isFinite(Number(daten.sdpMLineIndex)) ? Number(daten.sdpMLineIndex) : undefined };
      } else return null;
    }
    if (JSON.stringify(o).length > 2800) return null;
    return o;
  }
  function imSigDecode(roh) {
    if (!roh) return null;
    let o = roh;
    if (typeof o === 'string') { try { o = JSON.parse(o); } catch (e) { return null; } }
    if (!o || typeof o !== 'object') return null;
    if (['offer', 'answer', 'ice', 'bye'].indexOf(o.t) < 0) return null;
    const gen = Number.isFinite(Number(o.gen)) ? Math.max(0, Math.round(Number(o.gen))) : 0;
    if (o.t === 'offer' || o.t === 'answer') return typeof o.sdp === 'string' && o.sdp.length ? { t: o.t, gen, sdp: o.sdp } : null;
    if (o.t === 'ice') {
      if (Array.isArray(o.cs) && o.cs.length) return { t: 'ice', gen, cs: o.cs.filter((c) => c && typeof c.candidate === 'string' && c.candidate) };
      if (o.c && typeof o.c.candidate === 'string' && o.c.candidate) return { t: 'ice', gen, cs: [o.c] };
      return null;
    }
    return { t: 'bye', gen };
  }
  // Stern-Weiterleitung (rein, fuer Selbsttests): Host schickt eine Probe von senderPid an alle ANDEREN offenen Peers.
  function imP2pRelaySample(senderPid, sampleArr, peers, sendFn) {
    if (!senderPid || !Array.isArray(sampleArr) || !peers) return 0;
    const payload = JSON.stringify([senderPid, sampleArr]);
    let n = 0;
    Object.keys(peers).forEach((pid) => {
      if (pid === senderPid) return;
      const peer = peers[pid];
      if (!peer || !peer.pos || peer.pos.readyState !== 'open') return;
      if (typeof peer.pos.bufferedAmount === 'number' && peer.pos.bufferedAmount > 4096) return;
      try {
        if (sendFn) sendFn(peer.pos, payload, pid);
        else peer.pos.send(payload);
        n++;
      } catch (e) { /* Kanal gerade zu */ }
    });
    return n;
  }
  // v1.8.179: Optionaler eigener TURN-Server aus localStorage (nie an Server oder Mitspieler gesendet) + Server-TURN.
  function imTurnLaden() {
    try {
      const o = JSON.parse(localStorage.getItem(IM_TURN_STORE) || 'null');
      if (!o || typeof o !== 'object') return { url: '', user: '', pass: '' };
      return { url: String(o.url || '').trim(), user: String(o.user || '').trim(), pass: String(o.pass || '').trim() };
    } catch (e) { return { url: '', user: '', pass: '' }; }
  }
  function imTurnSpeichern(cfg) {
    const o = { url: String((cfg && cfg.url) || '').trim(), user: String((cfg && cfg.user) || '').trim(), pass: String((cfg && cfg.pass) || '').trim() };
    try {
      if (!o.url && !o.user && !o.pass) localStorage.removeItem(IM_TURN_STORE);
      else localStorage.setItem(IM_TURN_STORE, JSON.stringify(o));
    } catch (e) { /* privat */ }
    return o;
  }
  function imIceServerListe() {
    const liste = IM_RTC_STUN.map((s) => Object.assign({}, s, { urls: Array.isArray(s.urls) ? s.urls.slice() : s.urls }));
    if (Array.isArray(imP2p.serverIce)) {
      imP2p.serverIce.forEach((s) => {
        if (s && s.urls) liste.push(Object.assign({}, s));
      });
    }
    const lokal = imTurnLaden();
    if (lokal.url) {
      const urls = lokal.url.split(',').map((x) => x.trim()).filter(Boolean);
      if (urls.length) {
        const eintrag = { urls: urls.length === 1 ? urls[0] : urls };
        if (lokal.user) eintrag.username = lokal.user;
        if (lokal.pass) eintrag.credential = lokal.pass;
        liste.push(eintrag);
      }
    }
    return liste;
  }
  function imHatTurnServer() {
    return imIceServerListe().some((s) => {
      const u = s && s.urls;
      const arr = Array.isArray(u) ? u : (u ? [u] : []);
      return arr.some((x) => /^turns?:/i.test(String(x || '').trim()));
    });
  }
  // Rueckfall-Entscheidung (rein, fuer Selbsttests): nach timeoutMs ohne offenen Kanal auf Server-Relay wechseln.
  // v1.8.179: Zweiphasiges Zeitlimit: nutzt phaseSeit/timeoutMs (Signalisierung 20 s, ICE nach setRemoteDescription 15 s).
  function imP2pFallbackFaellig(peer, jetzt, timeoutMs) {
    if (!peer || peer.state === 'open' || peer.state === 'fallback' || peer.state === 'closed') return false;
    if (peer.pos && peer.pos.readyState === 'open') return false;
    const basis = Number.isFinite(peer.phaseSeit) ? peer.phaseSeit : (peer.seit || 0);
    const grenze = Number.isFinite(timeoutMs) ? timeoutMs : (Number.isFinite(peer.timeoutMs) ? peer.timeoutMs : IM_RTC_TIMEOUT_MS);
    return (jetzt - basis) >= grenze;
  }
  function imP2pTimeoutSetzen(peer, ms, phase) {
    if (!peer || peer.state === 'open' || peer.state === 'fallback' || peer.state === 'closed') return;
    if (peer.fallbackTimer) { clearTimeout(peer.fallbackTimer); peer.fallbackTimer = null; }
    peer.phase = phase || 'sig';
    peer.phaseSeit = Date.now();
    peer.timeoutMs = ms;
    peer.fallbackTimer = setTimeout(() => {
      if (imP2p.peers[peer.pid] === peer && imP2pFallbackFaellig(peer, Date.now())) imP2pFallbackSetzen(peer);
    }, ms);
  }
  function imP2pPhaseIce(peer) {
    // v1.8.179/v1.8.240: Mit TURN 15 s Budget; ohne TURN 5,5 s, damit VPN/CGNAT ohne TURN zuegig in den ruhigen Server-Modus wechselt.
    const hatTurn = imHatTurnServer() || !!(peer && peer.iceRelay > 0);
    imP2pTimeoutSetzen(peer, hatTurn ? IM_RTC_ICE_TIMEOUT_MS : IM_RTC_ICE_NO_TURN_MS, 'ice');
  }
  function imSdpKandAnzahl(sdp) {
    if (!sdp) return 0;
    const m = String(sdp).match(/^a=candidate:/gm);
    return m ? m.length : 0;
  }
  function imRtcPeerCtor() {
    if (!imP2p.aktiv) return null;
    return imP2p.rtcCtor || (typeof RTCPeerConnection === 'function' ? RTCPeerConnection : null);
  }
  function imP2pHatOffene() {
    return Object.keys(imP2p.peers).some((pid) => {
      const p = imP2p.peers[pid];
      return p && ((p.pos && p.pos.readyState === 'open') || (p.evt && p.evt.readyState === 'open'));
    });
  }
  function imP2pBrauchtSig() {
    if (!im.an || !imP2p.aktiv || !imRtcPeerCtor() || imImRennen()) return false;
    if (imIstHost()) {
      // Host wartet auf Angebote von Gaesten, die noch nicht direkt offen sind (solange andere Spieler im Raum sind).
      const andere = ((im.raum && im.raum.spieler) || []).filter((p) => p && p.pid !== im.pid && imAktiv(p));
      return andere.some((p) => { const pr = imP2p.peers[p.pid]; return !pr || (pr.state !== 'open' && pr.state !== 'fallback'); });
    }
    const h = imP2p.hostPid && imP2p.peers[imP2p.hostPid];
    return !!(h && (h.state === 'init' || h.state === 'connecting'));
  }
  function imP2pPeerSchliessen(peer) {
    if (!peer) return;
    if (peer.fallbackTimer) { clearTimeout(peer.fallbackTimer); peer.fallbackTimer = null; }
    if (peer.iceTimer) { clearTimeout(peer.iceTimer); peer.iceTimer = null; }
    if (peer.statsTimer) { clearTimeout(peer.statsTimer); peer.statsTimer = null; }
    peer.onGatherExt = null;
    peer.onGatherDone = null;
    try { if (peer.pos) { peer.pos.onopen = peer.pos.onclose = peer.pos.onmessage = peer.pos.onerror = null; peer.pos.close(); } } catch (e) { /* egal */ }
    try { if (peer.evt) { peer.evt.onopen = peer.evt.onclose = peer.evt.onmessage = peer.evt.onerror = null; peer.evt.close(); } } catch (e) { /* egal */ }
    try { if (peer.pc) { peer.pc.onicecandidate = peer.pc.ondatachannel = peer.pc.oniceconnectionstatechange = peer.pc.onconnectionstatechange = null; peer.pc.close(); } } catch (e) { /* egal */ }
    peer.pos = null; peer.evt = null; peer.pc = null;
  }
  function imP2pAufraeumen() {
    Object.keys(imP2p.peers).forEach((pid) => imP2pPeerSchliessen(imP2p.peers[pid]));
    imP2p.peers = {};
    imP2p.pendingIce = {};
    imP2p.grund = '';
    imP2p.hostP2pSet = {};
    if (imP2p.posTimer) { clearInterval(imP2p.posTimer); imP2p.posTimer = null; }
    if (imP2p.sigTimer) { clearInterval(imP2p.sigTimer); imP2p.sigTimer = null; }
    if (imP2p.pingTimer) { clearInterval(imP2p.pingTimer); imP2p.pingTimer = null; }
    if (imP2p.autoRetryTimer) { clearTimeout(imP2p.autoRetryTimer); imP2p.autoRetryTimer = null; }
    imP2p.retryDone = false;
    (imP2p.burstTimers || []).forEach((id) => clearTimeout(id));
    imP2p.burstTimers = [];
    imP2p.clockProben = [];
    imP2p.clockOff = 0;
    imP2p.clockReady = false;
    imP2p.clockRtt = null;
    imP2p.lastPosSendAt = 0;
    imP2p.lastVfOrtAt = 0;
    imP2p.lastEchtSendAt = 0;
    imP2p.lastEchtV = null;
    imP2p.lastEchtAbseits = false;
    imP2p.lastEchtLicht = null;
  }
  // v1.8.175/v1.8.179: konkreten Rueckfallgrund ermitteln und fuer Lobby + HUD lesbar benennen.
  function imP2pGrundErmitteln(peer, vorgabe) {
    if (imP2p.grund === 'skript' || vorgabe === 'skript') return 'skript';
    if (vorgabe) return vorgabe;
    if (peer && peer.sigErr === 'zu-gross') return 'zu-gross';
    if (peer && (peer.sigErr === 'sdp-err' || peer.sdpErr)) return 'sdp-err';
    if (peer && (peer.iceState === 'failed' || peer.connState === 'failed'
        || (peer.pc && (peer.pc.iceConnectionState === 'failed' || peer.pc.connectionState === 'failed')))) return 'ice-fail';
    if (peer && !peer.sigRx) return 'kein-signal';
    return 'timeout';
  }
  function imP2pGrundText(grund, fuerHost) {
    if (grund === 'skript') return t('Apps Script veraltet');
    if (grund === 'zu-gross') return t('Signal zu groß');
    if (grund === 'sdp-err') return t('SDP-Fehler');
    if (grund === 'ice-fail') return t('NAT/Firewall (ICE failed)');
    if (grund === 'kein-signal') return fuerHost ? t('kein Signal vom Gast') : t('kein Signal vom Host');
    if (grund === 'kein-rtc') return t('kein WebRTC');
    if (grund === 'geschlossen') return t('Verbindung getrennt');
    if (grund === 'timeout') return t('Zeitüberschreitung');
    return '';
  }
  function imP2pDiagText(pr) {
    if (!pr || !Number.isFinite(pr.iceHost)) return '';
    const g = pr.grund || '';
    if (g === 'skript' || g === 'kein-rtc' || g === 'geschlossen') return '';
    const st = (pr.iceState && pr.iceState !== 'new') ? pr.iceState : (pr.connState || pr.iceState || 'new');
    return '(h:' + (pr.iceHost || 0) + ' s:' + (pr.iceSrflx || 0) + ' r:' + (pr.iceRelay || 0) + ' · ' + st + ')';
  }
  function imP2pFallbackSetzen(peer, grundVorgabe) {
    if (!peer || peer.state === 'open' || peer.state === 'fallback') return;
    peer.grund = imP2pGrundErmitteln(peer, grundVorgabe);
    peer.state = 'fallback';
    imP2pPeerSchliessen(peer);
    if (imIstHost()) imP2pListeSenden();
    // v1.8.175/v1.8.236: 1 automatischer Neuversuch nach 3 s NUR wenn noch gar kein Signal ankam ('kein-signal');
    // bei ICE-Timeout/ICE-Fail trotz erfolgter Signalisierung (NAT/Firewall ohne TURN) nicht erneut auf "verbindet ..." wechseln.
    if (!imIstHost() && !imP2p.retryDone && peer.grund === 'kein-signal' && im.an && !imP2p.autoRetryTimer) {
      imP2p.retryDone = true;
      imP2p.autoRetryTimer = setTimeout(() => {
        imP2p.autoRetryTimer = null;
        if (im.an && !imIstHost() && imP2p.peers[imP2p.hostPid] && imP2p.peers[imP2p.hostPid].state === 'fallback') {
          imP2pNeuVerbinden(true);
        }
      }, 3000);
    }
    imP2pTakte();
    imZeichnen();
  }
  function imP2pNeuVerbinden(auto) {
    if (!im.an || !im.raum || !imP2p.aktiv || !imRtcPeerCtor()) return false;
    if (imP2p.autoRetryTimer) { clearTimeout(imP2p.autoRetryTimer); imP2p.autoRetryTimer = null; }
    if (!auto) imP2p.retryDone = false;
    imP2p.grund = '';
    if (imIstHost()) {
      Object.keys(imP2p.peers).forEach((pid) => {
        if (imP2p.peers[pid] && imP2p.peers[pid].state === 'fallback') {
          imP2pPeerSchliessen(imP2p.peers[pid]);
          delete imP2p.peers[pid];
        }
      });
    } else if (imP2p.hostPid) {
      if (imP2p.peers[imP2p.hostPid]) { imP2pPeerSchliessen(imP2p.peers[imP2p.hostPid]); delete imP2p.peers[imP2p.hostPid]; }
      imP2p.gen++;
      imP2pGastVerbinden(imP2p.hostPid, imP2p.gen);
    }
    imP2pTakte();
    imZeichnen();
    return true;
  }
  function imP2pSigSenden(toPid, msg, versuch) {
    if (!im.an || !toPid || !msg) return;
    const nr = versuch || 0;
    const genVor = imP2p.gen, codeVor = im.code;
    const wiederholen = (fehler) => {
      if (nr < IM_RTC_SIG_RETRY_MS.length && im.an && im.code === codeVor && imP2p.gen === genVor) {
        setTimeout(() => { if (im.an && im.code === codeVor && imP2p.gen === genVor) imP2pSigSenden(toPid, msg, nr + 1); }, IM_RTC_SIG_RETRY_MS[nr]);
        return;
      }
      const pr = imP2p.peers[toPid];
      if (pr) { pr.sigErr = fehler || 'netz'; imZeichnen(); }
    };
    imPost({ a: 'sig_send', code: im.code, pid: im.pid, tok: im.tok, to: toPid, msg }).then((j) => {
      if (!im.an || im.code !== codeVor) return;
      const pr = imP2p.peers[toPid];
      if (j && j.ok) {
        if (pr) pr.sigTx = (pr.sigTx || 0) + 1;
        // v1.8.179: Huckepack-Signale aus sig_send sofort verarbeiten (spart 1-2 Apps-Script-Runden).
        if (Array.isArray(j.sig) && j.sig.length) imP2pSignaleVerarbeiten(j.sig);
        return;
      }
      const f = String((j && j.fehler) || '');
      if (f === 'unbekannte Aktion') {
        imP2p.grund = 'skript';
        if (pr) { pr.sigErr = 'skript'; pr.grund = 'skript'; }
        imZeichnen();
        return;
      }
      if (f === 'zu gross') {
        if (pr) { pr.sigErr = 'zu-gross'; pr.grund = 'zu-gross'; }
        imZeichnen();
        return;
      }
      if (f === 'zu schnell' || f === 'Server beschaeftigt') { wiederholen(f); return; }
      if (pr && f) { pr.sigErr = f; imZeichnen(); }
    }).catch(() => { wiederholen('netz'); });
  }
  function imP2pByeSenden() {
    if (!im.an) return;
    const msg = imSigEncode('bye', imP2p.gen);
    if (!msg) return;
    Object.keys(imP2p.peers).forEach((pid) => {
      const p = imP2p.peers[pid];
      if (p && p.evt && p.evt.readyState === 'open') { try { p.evt.send(JSON.stringify({ t: 'bye' })); } catch (e) { /* egal */ } }
    });
  }
  // v1.8.175: hoechstens IM_RTC_ICE_BATCH (6) Kandidaten je Paket und Groesse sicher unter 2400 Byte (altes Apps Script 4000),
  // damit kein ICE-Paket still verworfen wird; restliche Kandidaten laufen im naechsten Paket nach.
  function imP2pIceSpuelen(peer) {
    if (!peer || !peer.iceOut.length) return;
    let anz = Math.min(IM_RTC_ICE_BATCH, peer.iceOut.length);
    let msg = null;
    while (anz > 0) {
      const probe = peer.iceOut.slice(0, anz);
      const enc = imSigEncode('ice', peer.gen, probe);
      if (enc && JSON.stringify(enc).length <= 2400) { msg = enc; break; }
      anz--;
    }
    if (msg && anz > 0) {
      peer.iceOut.splice(0, anz);
      imP2pSigSenden(peer.pid, msg);
    } else {
      // Einzelner extrem langer Kandidat: ueberspringen, damit die Warteschlange nicht haengt.
      peer.iceOut.shift();
    }
    if (peer.iceOut.length && !peer.iceTimer) {
      peer.iceTimer = setTimeout(() => { peer.iceTimer = null; imP2pIceSpuelen(peer); }, 220);
    }
  }
  function imP2pRemoteIceSpuelen(peer) {
    if (!peer || !peer.pc || !peer.pc.remoteDescription || !peer.iceIn.length) return;
    const liste = peer.iceIn.splice(0, peer.iceIn.length);
    liste.forEach((c) => { try { peer.pc.addIceCandidate(c).catch(() => {}); } catch (e) { /* egal */ } });
  }
  // v1.8.179: Smartes ICE-Sammeln: bis IM_RTC_GATHER_MS (1200 ms), loest aber frueh auf (~150 ms nach erstem
  // srflx/relay-Kandidaten) oder sofort bei iceGatheringState === 'complete' / candidate === null.
  function imP2pSammeln(pc, maxMs, peer) {
    return new Promise((resolve) => {
      if (!pc || pc.iceGatheringState === 'complete') { resolve(); return; }
      let fertig = false, fruehTm = null;
      const done = () => {
        if (fertig) return;
        fertig = true;
        clearTimeout(tm);
        if (fruehTm) { clearTimeout(fruehTm); fruehTm = null; }
        if (peer && peer.onGatherExt === onExt) peer.onGatherExt = null;
        if (peer && peer.onGatherDone === done) peer.onGatherDone = null;
        try { pc.removeEventListener('icegatheringstatechange', onSt); } catch (e) { /* egal */ }
        try { pc.removeEventListener('icecandidate', onCand); } catch (e) { /* egal */ }
        resolve();
      };
      const onExt = () => {
        if (fertig || fruehTm) return;
        fruehTm = setTimeout(done, IM_RTC_GATHER_NACH_MS);
      };
      const onSt = () => { if (pc.iceGatheringState === 'complete') done(); };
      const onCand = (ev) => {
        if (!ev || !ev.candidate || !ev.candidate.candidate) { done(); return; }
        const cs = String(ev.candidate.candidate);
        if (cs.indexOf(' typ srflx') >= 0 || cs.indexOf(' typ relay') >= 0) onExt();
      };
      const tm = setTimeout(done, maxMs || IM_RTC_GATHER_MS);
      if (peer) {
        peer.onGatherExt = onExt;
        peer.onGatherDone = done;
        if (peer.iceSrflx > 0 || peer.iceRelay > 0) onExt();
      }
      try { pc.addEventListener('icegatheringstatechange', onSt); } catch (e) { /* egal */ }
      try { pc.addEventListener('icecandidate', onCand); } catch (e) { /* egal */ }
    });
  }
  // v1.8.179: Ermittelt per pc.getStats(), ob der offene WebRTC-Kanal direkt oder ueber ein TURN-Relay laeuft.
  function imP2pKandidatPruefen(peer) {
    if (!peer || !peer.pc || typeof peer.pc.getStats !== 'function') return;
    const pid = peer.pid;
    try {
      peer.pc.getStats().then((stats) => {
        if (!stats || imP2p.peers[pid] !== peer || peer.state !== 'open') return;
        const byId = {};
        let pair = null, selId = '';
        stats.forEach((r) => {
          if (!r) return;
          if (r.id) byId[r.id] = r;
          if (r.type === 'transport' && r.selectedCandidatePairId) selId = r.selectedCandidatePairId;
          if (r.type === 'candidate-pair' && (r.nominated || r.selected || r.state === 'succeeded')) {
            if (!pair || r.nominated || r.selected) pair = r;
          }
        });
        if (selId && byId[selId]) pair = byId[selId];
        if (!pair) return;
        const loc = byId[pair.localCandidateId];
        const rem = byId[pair.remoteCandidateId];
        const neu = (loc && loc.candidateType === 'relay') || (rem && rem.candidateType === 'relay') ? 'relay' : 'direct';
        if (peer.candType !== neu) {
          peer.candType = neu;
          imZeichnen();
        }
      }).catch(() => {});
    } catch (e) { /* getStats nicht unterstuetzt */ }
  }
  function imP2pKanalAnbinden(peer, ch) {
    if (!peer || !ch) return;
    if (ch.label === 'pos') {
      peer.pos = ch;
      ch.onopen = () => {
        peer.state = 'open';
        peer.grund = '';
        if (peer.fallbackTimer) { clearTimeout(peer.fallbackTimer); peer.fallbackTimer = null; }
        imP2pKandidatPruefen(peer);
        if (peer.statsTimer) clearTimeout(peer.statsTimer);
        peer.statsTimer = setTimeout(() => { peer.statsTimer = null; imP2pKandidatPruefen(peer); }, 1500);
        if (imIstHost()) imP2pListeSenden();
        // v1.8.175: Falls pos vor evt oeffnet, sofort Uhrabgleich auch ueber pos anstoessen, damit clockReady nicht blockiert.
        if (!imIstHost() && !imP2p.clockReady) imP2pPingBurst(peer);
        imP2pTakte();
        imZeichnen();
      };
      ch.onmessage = (ev) => { imP2pPosEmpfang(peer.pid, ev.data); };
      ch.onclose = () => {
        if (peer.state === 'open') { peer.state = 'fallback'; peer.grund = 'geschlossen'; if (imIstHost()) imP2pListeSenden(); imP2pTakte(); imZeichnen(); }
      };
    } else if (ch.label === 'evt') {
      peer.evt = ch;
      ch.onopen = () => {
        if (imIstHost()) {
          imP2pListeSenden();
          if (im.raum && im.raum.plan) { try { ch.send(JSON.stringify({ t: 'plan', plan: im.raum.plan })); } catch (e) { /* egal */ } }
          if (im.meisterStand) { try { ch.send(JSON.stringify({ t: 'meister', meister: im.meisterStand })); } catch (e) { /* egal */ } }
        } else {
          // v1.8.171: 3 schnelle Pings in 250 ms beim Verbinden fuer sofortigen P2P-Uhrabgleich (+-2..10 ms).
          imP2pPingBurst(peer);
        }
        try { ch.send(JSON.stringify({ t: 'info', pid: im.pid, info: imInfo() })); } catch (e) { /* egal */ }
        imP2pTakte();
      };
      ch.onmessage = (ev) => { imP2pEvtEmpfang(peer, ev.data); };
      ch.onclose = () => { imP2pTakte(); };
    }
  }
  // v1.8.171: Zu langes SDP (> 2400 Zeichen bei vielen Netzwerkschnittstellen am Handy/PC) von a=candidate:-Zeilen
  // befreien, damit imSigEncode/Apps Script (Grenze 2600) es nie verwirft; die Kandidaten troepfeln per ice-Paket nach.
  function imSigSdpOhneKand(sdp) {
    return String(sdp || '').split(/\r?\n/).filter((z) => z.indexOf('a=candidate:') !== 0 && z.indexOf('a=end-of-candidates') !== 0).join('\r\n');
  }
  function imP2pPeerAnlegen(pid, gen) {
    const Ctor = imRtcPeerCtor();
    if (!Ctor) return null;
    if (imP2p.peers[pid]) imP2pPeerSchliessen(imP2p.peers[pid]);
    let pc;
    try { pc = new Ctor({ iceServers: imIceServerListe() }); } catch (e) { return null; }
    const jetzt = Date.now();
    const peer = { pid, gen, pc, pos: null, evt: null, state: 'connecting', seit: jetzt, phase: 'sig', phaseSeit: jetzt,
                   timeoutMs: IM_RTC_SIG_TIMEOUT_MS, sdpGesendet: false,
                   iceGesammelt: [], iceOut: [], iceIn: [], iceTimer: null, fallbackTimer: null, statsTimer: null,
                   onGatherExt: null, onGatherDone: null, rtt: null, lastRx: 0,
                   iceHost: 0, iceSrflx: 0, iceRelay: 0, remoteIce: 0, iceState: 'new', connState: 'new',
                   sigRx: 0, sigTx: 0, sigErr: '', sdpErr: '', candType: '', grund: '' };
    // v1.8.175: Frueh eingetroffene ICE-Kandidaten (vor dem Offer) uebernehmen.
    if (imP2p.pendingIce[pid] && imP2p.pendingIce[pid].length) {
      const frueh = imP2p.pendingIce[pid].splice(0, imP2p.pendingIce[pid].length);
      peer.remoteIce += frueh.length;
      peer.iceIn.push.apply(peer.iceIn, frueh);
      delete imP2p.pendingIce[pid];
    }
    imP2p.peers[pid] = peer;
    pc.onicecandidate = (ev) => {
      if (!ev || !ev.candidate || !ev.candidate.candidate) {
        if (peer.onGatherDone) peer.onGatherDone();
        return;
      }
      const cs = String(ev.candidate.candidate);
      if (cs.indexOf(' typ host') >= 0) peer.iceHost++;
      else if (cs.indexOf(' typ srflx') >= 0) { peer.iceSrflx++; if (peer.onGatherExt) peer.onGatherExt(); }
      else if (cs.indexOf(' typ relay') >= 0) { peer.iceRelay++; if (peer.onGatherExt) peer.onGatherExt(); }
      const cand = { candidate: cs, sdpMid: ev.candidate.sdpMid, sdpMLineIndex: ev.candidate.sdpMLineIndex };
      if (!peer.sdpGesendet) { peer.iceGesammelt.push(cand); return; }
      peer.iceOut.push(cand);
      if (!peer.iceTimer) peer.iceTimer = setTimeout(() => { peer.iceTimer = null; imP2pIceSpuelen(peer); }, 180);
    };
    pc.oniceconnectionstatechange = () => {
      const st = pc.iceConnectionState;
      peer.iceState = st || peer.iceState;
      if ((st === 'failed' || st === 'closed') && peer.state !== 'open') imP2pFallbackSetzen(peer, st === 'failed' ? 'ice-fail' : 'geschlossen');
      else if (st === 'failed' || st === 'disconnected') {
        setTimeout(() => {
          if (imP2p.peers[pid] === peer && peer.pc && (peer.pc.iceConnectionState === 'failed' || peer.pc.iceConnectionState === 'disconnected')) {
            imP2pFallbackSetzen(peer, peer.pc.iceConnectionState === 'failed' ? 'ice-fail' : 'geschlossen');
          }
        }, 3000);
      }
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      peer.connState = st || peer.connState;
      if (st === 'failed' && peer.state !== 'open') imP2pFallbackSetzen(peer, 'ice-fail');
      else if (st === 'closed' && peer.state === 'open') {
        peer.state = 'fallback'; peer.grund = 'geschlossen';
        if (imIstHost()) imP2pListeSenden();
        imP2pTakte(); imZeichnen();
      }
    };
    imP2pTimeoutSetzen(peer, IM_RTC_SIG_TIMEOUT_MS, 'sig');
    return peer;
  }
  function imP2pSdpSenden(peer, art, gen, rawSdp) {
    let msg = imSigEncode(art, gen, rawSdp);
    let getrennt = false;
    if (!msg) {
      msg = imSigEncode(art, gen, imSigSdpOhneKand(rawSdp));
      getrennt = true;
    }
    peer.sdpGesendet = true;
    if (msg) {
      imP2pSigSenden(peer.pid, msg);
    } else {
      peer.sigErr = 'zu-gross';
      imP2pFallbackSetzen(peer, 'zu-gross');
      return;
    }
    // v1.8.179: Keinen gesammelten Kandidaten verlieren - auch bei getrennt === false pruefen,
    // ob jeder Kandidat aus iceGesammelt wirklich im rawSdp steht; fehlende sofort nachtroepfeln.
    const ges = peer.iceGesammelt.splice(0, peer.iceGesammelt.length);
    let nach = [];
    if (getrennt) {
      nach = ges;
    } else if (ges.length) {
      const sdpStr = String(rawSdp || '');
      nach = ges.filter((c) => {
        const kern = String((c && c.candidate) || '').replace(/^a=/, '').trim();
        return kern && sdpStr.indexOf(kern) < 0;
      });
    }
    if (nach.length) {
      peer.iceOut.push.apply(peer.iceOut, nach);
      if (!peer.iceTimer) peer.iceTimer = setTimeout(() => { peer.iceTimer = null; imP2pIceSpuelen(peer); }, 150);
    }
  }
  async function imP2pGastVerbinden(hostPid, gen) {
    const peer = imP2pPeerAnlegen(hostPid, gen);
    if (!peer) return;
    try {
      imP2pKanalAnbinden(peer, peer.pc.createDataChannel('pos', { ordered: false, maxRetransmits: 0 }));
      imP2pKanalAnbinden(peer, peer.pc.createDataChannel('evt', { ordered: true }));
      const offer = await peer.pc.createOffer();
      if (imP2p.peers[hostPid] !== peer || imP2p.gen !== gen) return;
      await peer.pc.setLocalDescription(offer);
      await imP2pSammeln(peer.pc, IM_RTC_GATHER_MS, peer);
      if (imP2p.peers[hostPid] !== peer || imP2p.gen !== gen || !peer.pc || !peer.pc.localDescription) return;
      imP2pSdpSenden(peer, 'offer', gen, peer.pc.localDescription.sdp);
      imP2pTakte();
    } catch (e) {
      peer.sdpErr = String((e && e.message) || e || 'sdp').slice(0, 120);
      peer.sigErr = 'sdp-err';
      imP2pFallbackSetzen(peer, 'sdp-err');
    }
  }
  async function imP2pHostAngebot(fromPid, msg) {
    // v1.8.175: Offer NIE verwerfen, nur weil fromPid im Lobby-Poll des Hosts noch nicht in im.raum.spieler steht!
    if (!imIstHost() || !fromPid || fromPid === im.pid) return;
    // v1.8.236: Doppelt zugestelltes Offer derselben Generation ignorieren, damit laufende ICE-Pruefung nicht neu gestartet wird.
    const vor = imP2p.peers[fromPid];
    if (vor && vor.gen === msg.gen && (vor.state === 'connecting' || vor.state === 'open')) return;
    const peer = imP2pPeerAnlegen(fromPid, msg.gen);
    if (!peer) return;
    peer.sigRx++;
    peer.pc.ondatachannel = (ev) => { if (ev && ev.channel) imP2pKanalAnbinden(peer, ev.channel); };
    try {
      await peer.pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
      peer.remoteIce += imSdpKandAnzahl(msg.sdp);
      imP2pPhaseIce(peer);
      imP2pRemoteIceSpuelen(peer);
      const ans = await peer.pc.createAnswer();
      if (imP2p.peers[fromPid] !== peer) return;
      await peer.pc.setLocalDescription(ans);
      await imP2pSammeln(peer.pc, IM_RTC_GATHER_MS, peer);
      if (imP2p.peers[fromPid] !== peer || !peer.pc || !peer.pc.localDescription) return;
      imP2pSdpSenden(peer, 'answer', msg.gen, peer.pc.localDescription.sdp);
    } catch (e) {
      peer.sdpErr = String((e && e.message) || e || 'sdp').slice(0, 120);
      peer.sigErr = 'sdp-err';
      imP2pFallbackSetzen(peer, 'sdp-err');
    }
  }
  async function imP2pSignaleVerarbeiten(liste) {
    for (const e of (liste || [])) {
      if (!e || !e.from || e.from === im.pid) continue;
      const msg = imSigDecode(e.msg);
      if (!msg) continue;
      if (msg.t === 'offer' && imIstHost()) {
        imP2pHostAngebot(e.from, msg);
      } else if (msg.t === 'answer' && !imIstHost() && e.from === imP2p.hostPid) {
        const peer = imP2p.peers[e.from];
        if (!peer || !peer.pc || peer.gen !== msg.gen || peer.pc.signalingState !== 'have-local-offer') continue;
        peer.sigRx++;
        try {
          await peer.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp });
          peer.remoteIce += imSdpKandAnzahl(msg.sdp);
          imP2pPhaseIce(peer);
          imP2pRemoteIceSpuelen(peer);
        } catch (err) {
          peer.sdpErr = String((err && err.message) || err || 'sdp').slice(0, 120);
          peer.sigErr = 'sdp-err';
          imP2pFallbackSetzen(peer, 'sdp-err');
        }
      } else if (msg.t === 'ice') {
        const peer = imP2p.peers[e.from];
        if (!peer || !peer.pc) {
          // v1.8.175: Vor dem Offer eintreffende ICE-Kandidaten zwischenspeichern statt still zu verwerfen.
          const buf = imP2p.pendingIce[e.from] || (imP2p.pendingIce[e.from] = []);
          (msg.cs || []).forEach((c) => { if (buf.length < 32) buf.push(c); });
          continue;
        }
        if (peer.gen !== msg.gen) continue;
        peer.sigRx++;
        (msg.cs || []).forEach((c) => {
          peer.remoteIce++;
          if (peer.pc.remoteDescription) { try { peer.pc.addIceCandidate(c).catch(() => {}); } catch (err) { /* egal */ } }
          else peer.iceIn.push(c);
        });
      } else if (msg.t === 'bye') {
        const peer = imP2p.peers[e.from];
        if (peer) { imP2pPeerSchliessen(peer); delete imP2p.peers[e.from]; if (imIstHost()) imP2pListeSenden(); imZeichnen(); }
      }
    }
  }
  function imP2pSync(raum) {
    if (!im.an || !raum || !imP2p.aktiv || imCf.aktiv) return;
    // Hostwechsel (Host migration): alle alten Verbindungen schliessen, neue Generation, Gaeste verbinden sich zum neuen Host.
    if (raum.host && raum.host !== imP2p.hostPid) {
      const warHost = imP2p.hostPid;
      imP2pAufraeumen();
      imP2p.hostPid = raum.host;
      imP2p.gen++;
      if (warHost) log('Internet Multiplayer: neuer Host, direkte Verbindung wird neu aufgebaut.', 'info');
    }
    const Ctor = imRtcPeerCtor();
    if (!Ctor) {
      if (raum.host && raum.host !== im.pid && !imP2p.peers[raum.host]) {
        imP2p.peers[raum.host] = { pid: raum.host, gen: imP2p.gen, state: 'fallback', grund: 'kein-rtc', seit: Date.now() };
      }
      imP2pTakte();
      return;
    }
    if (imIstHost()) {
      const aktivIds = new Set((raum.spieler || []).map((p) => p.pid));
      const jetzt = Date.now();
      Object.keys(imP2p.peers).forEach((pid) => {
        const pr = imP2p.peers[pid];
        // v1.8.175: frisch ueber Offer angelegten Peer nicht loeschen, bevor der naechste Lobby-Poll ihn zeigt.
        if (!aktivIds.has(pid) && (!pr || (jetzt - (pr.seit || 0)) > 12000)) { imP2pPeerSchliessen(pr); delete imP2p.peers[pid]; }
      });
    } else if (raum.host && raum.host !== im.pid) {
      const pr = imP2p.peers[raum.host];
      if (!pr) imP2pGastVerbinden(raum.host, imP2p.gen);
      else if (imP2pFallbackFaellig(pr, Date.now())) imP2pFallbackSetzen(pr);
    }
    imP2pTakte();
  }
  function imP2pTakte() {
    const sollPos = im.an && !!im.rennen && imP2pHatOffene();
    if (sollPos && !imP2p.posTimer) imP2p.posTimer = setInterval(imP2pPosSenden, Math.max(15, imP2p.posMs || IM_P2P_POS_MS));
    if (!sollPos && imP2p.posTimer) { clearInterval(imP2p.posTimer); imP2p.posTimer = null; }
    const sollSig = imP2pBrauchtSig();
    if (sollSig && !imP2p.sigTimer) {
      imP2p.sigTimer = setInterval(imP2pSigAbrufen, IM_SIG_POLL_MS);
      imP2pSigAbrufen();
    }
    if (!sollSig && imP2p.sigTimer) { clearInterval(imP2p.sigTimer); imP2p.sigTimer = null; }
    const sollPing = im.an && !imIstHost() && imP2pHatOffene();
    if (sollPing && !imP2p.pingTimer) imP2p.pingTimer = setInterval(() => { const p = imP2p.peers[imP2p.hostPid]; if (p) imP2pPing(p); }, IM_P2P_PING_MS);
    if (!sollPing && imP2p.pingTimer) { clearInterval(imP2p.pingTimer); imP2p.pingTimer = null; }
  }
  async function imP2pSigAbrufen() {
    if (!im.an || imP2p.sigLaeuft || !imP2pBrauchtSig()) return;
    imP2p.sigLaeuft = true;
    try {
      const j = await imPost({ a: 'sig_poll', code: im.code, pid: im.pid, tok: im.tok });
      if (j && j.ok && Array.isArray(j.sig) && j.sig.length) imP2pSignaleVerarbeiten(j.sig);
      else if (j && !j.ok && j.fehler === 'unbekannte Aktion') {
        imP2p.grund = 'skript';
        Object.keys(imP2p.peers).forEach((k) => { if (imP2p.peers[k]) imP2p.peers[k].grund = 'skript'; });
        imZeichnen();
      }
    } catch (e) { /* naechster Takt */ }
    finally { imP2p.sigLaeuft = false; }
  }
  function imP2pEvtAlle(obj, ohnePid) {
    if (!imP2p.aktiv) return;
    const txt = JSON.stringify(obj);
    Object.keys(imP2p.peers).forEach((pid) => {
      if (pid === ohnePid) return;
      const p = imP2p.peers[pid];
      if (p && p.evt && p.evt.readyState === 'open') { try { p.evt.send(txt); } catch (e) { /* egal */ } }
    });
  }
  function imP2pListeSenden() {
    if (!imIstHost()) return;
    const pids = Object.keys(imP2p.peers).filter((pid) => imP2p.peers[pid] && imP2p.peers[pid].state === 'open');
    imP2pEvtAlle({ t: 'p2p_list', pids });
  }
  function imP2pPing(peer) {
    if (!peer) return;
    // v1.8.175: Falls evt noch nicht offen ist, ueber pos senden, damit clockReady imP2pPosSenden nie blockiert.
    const ch = (peer.evt && peer.evt.readyState === 'open') ? peer.evt : ((peer.pos && peer.pos.readyState === 'open') ? peer.pos : null);
    if (!ch) return;
    try {
      const msg = { t: 'ping', ts: Date.now() };
      if (Number.isFinite(peer.rtt)) msg.rtt = peer.rtt;
      ch.send(JSON.stringify(msg));
    } catch (e) { /* egal */ }
  }
  function imP2pPingBurst(peer) {
    (imP2p.burstTimers || []).forEach((id) => clearTimeout(id));
    imP2p.burstTimers = [];
    imP2pPing(peer);
    [100, 250].forEach((ms) => {
      const id = setTimeout(() => { if (im.an && imP2p.peers[peer.pid] === peer) imP2pPing(peer); }, ms);
      imP2p.burstTimers.push(id);
    });
  }
  function imP2pStandSenden(s) {
    if (!s || !im.pid) return;
    const kurz = { r: s.r, n: s.n, z: s.z, l: s.l, b: s.b, f: s.f, g: s.g, pt: s.pt, a: s.a };
    imP2pEvtAlle({ t: 'stand', pid: im.pid, s: kurz });
  }
  // v1.8.171/v1.8.183: direkt nach vfSpielerSchritt gerufen -> sendet ohne Timer-Wartezeit (CF EU-WS 33 ms / WebRTC 20 ms).
  function imP2pNachPhysik() {
    if (imCf.aktiv) { imCfNachPhysik(); return; }
    if (!im.an || !im.rennen || !imSendetPos() || !imP2pHatOffene()) return;
    const now = performance.now();
    const intervall = Math.max(15, imP2p.posMs || IM_P2P_POS_MS);
    if (imP2p.lastPosSendAt && (now - imP2p.lastPosSendAt) < intervall - 2) return;
    imP2pPosSenden();
  }
  function imP2pPosSenden() {
    if (!im.an || !im.rennen || !imSendetPos() || !imP2pHatOffene()) return;
    if (!imIstHost() && !imP2p.clockReady) {
      const h = imP2p.peers[imP2p.hostPid];
      if (h) imP2pPing(h);
      return;
    }
    const virt = typeof vfAktiv === 'function' && vfAktiv();
    const nowMono = performance.now();
    // v1.8.171: Keine doppelten Proben mit unveraenderter Physik-Lage senden, und den exakten Physik-Zeitpunkt
    // (VF.ortAt) stempeln statt bis zu einem ganzen Bild spaeter (vermeidet 16-66 ms Phantom-Lag bei 30/60 FPS).
    const ortAt = virt && typeof VF !== 'undefined' && VF.ortAt ? VF.ortAt : 0;
    if (virt && ortAt && ortAt === imP2p.lastVfOrtAt) return;
    const o = virt ? imVfOrt() : imEchtOrt();
    if (!o) return;
    if (!virt) {
      // v1.8.179: Im echten Fahren folgt WebRTC dem ~45-ms-BLE-Takt; bei Kachelwechsel sofort senden,
      // im Stillstand auf 250 ms drosseln (kein Duplikat-Sturm, null Einfluss auf controlHeartbeat).
      const seitEcht = imP2p.lastEchtSendAt ? (nowMono - imP2p.lastEchtSendAt) : Infinity;
      const lichtJetzt = imEchtLichtMaske();
      const lichtFlanke = imP2p.lastEchtLicht !== null && lichtJetzt !== imP2p.lastEchtLicht;
      const abFlanke = (!!o.abseits !== !!imP2p.lastEchtAbseits) || lichtFlanke;
      const gleichKachel = !abFlanke && imP2p.lastEchtV !== null && Math.floor(o.v) === Math.floor(imP2p.lastEchtV);
      const gleichOrt = !abFlanke && imP2p.lastEchtV !== null && Math.abs(o.v - imP2p.lastEchtV) < 1e-4;
      if (gleichOrt && seitEcht < IM_P2P_ECHT_STILL_MS) return;
      if (gleichKachel && seitEcht < IM_P2P_ECHT_POS_MS) return;
      imP2p.lastEchtSendAt = nowMono;
      imP2p.lastEchtV = o.v;
      imP2p.lastEchtAbseits = !!o.abseits;
      imP2p.lastEchtLicht = lichtJetzt;
    }
    im.rennen.pt = virt ? 'v' : 'r';
    const alterMs = ortAt ? Math.max(0, Math.min(250, Date.now() - ortAt)) : 0;
    const tz = Math.round(imP2pJetzt() - alterMs);
    const nTeile = virt ? 1 : Math.max(1, imStrecke().n || (typeof currentTrackTiles !== 'undefined' && currentTrackTiles ? currentTrackTiles.length : 0));
    const sample = imSampleEncode(imEigeneProbe(tz, virt, o, nTeile, 'p2p'));
    imP2p.lastPosSendAt = nowMono;
    if (ortAt) imP2p.lastVfOrtAt = ortAt;
    if (imIstHost()) {
      imP2pRelaySample(im.pid, sample, imP2p.peers);
    } else {
      const h = imP2p.peers[imP2p.hostPid];
      if (h && h.pos && h.pos.readyState === 'open' && !(typeof h.pos.bufferedAmount === 'number' && h.pos.bufferedAmount > 4096)) {
        try { h.pos.send(JSON.stringify([im.pid, sample])); } catch (e) { /* egal */ }
      }
    }
  }
  function imP2pGeistFuettern(senderPid, sampleArr) {
    if (!im.an || !im.raum || senderPid === im.pid) return false;
    const p = (im.raum.spieler || []).find((x) => x && x.pid === senderPid);
    if (!p) return false;
    const meins = imStrecke(), info = p.info || {};
    if (typeof eoAutoIstPaket === 'function' && eoAutoIstPaket(sampleArr)) {
      if (!im.rennen && !(im.raum.phase === 'rennen' && im.raum.start)) return false;
      const passt = typeof eoStreckePasst === 'function' ? eoStreckePasst(meins, info) : (!!meins.c && info.c === meins.c);
      if (!imIstZuschauer() && !passt) return false;
      return typeof eoAutoEmpfang === 'function' ? eoAutoEmpfang(p, sampleArr, imP2pJetzt()) : false;
    }
    if (!im.rennen) return false;
    if (!imIstZuschauer() && (!meins.c || info.c !== meins.c)) return false;
    if (eoNpcIstPaket(sampleArr)) return eoNpcEmpfang(p, sampleArr, imP2pJetzt(), true);   // v1.9.32: NPC des Mitspielers (97f)
    const dec = imSampleDecode(sampleArr);
    if (!dec) return false;
    const g = im.geister[senderPid] || (im.geister[senderPid] = imGeistNeu(senderPid));
    g.echt = info.m === 'r';
    g.name = imSchildName(p.name);
    imGeistInfoSetzen(g, info);
    if (!g.p2pClock) {
      // Wechsel von Server-Relais-Uhr auf P2P-Host-Uhr: alten Puffer leeren, anz behalten (kein Sprung).
      g.p2pClock = true;
      g.proben.length = 0;
      g.lags.length = 0;
    }
    g.p2pAt = performance.now();
    const peer = imIstHost() ? imP2p.peers[senderPid] : imP2p.peers[imP2p.hostPid];
    const rtt = !imIstHost() && Number.isFinite(imP2p.clockRtt) ? imP2p.clockRtt
      : (peer && Number.isFinite(peer.rtt) ? peer.rtt : 40);
    g.p2pRtt = rtt;
    const nTeile = meins.n || (typeof currentTrackTiles !== 'undefined' && currentTrackTiles ? currentTrackTiles.length : 0);
    const periode = g.echt ? Math.max(1, nTeile) : 1;
    const ok = imGeistFuettern(g, [dec], periode, imP2pJetzt());
    if (ok) {
      // v1.8.171: 50 Hz Direktkanal -> enger Horizont (80..250 ms) gegen Ueberschwingen.
      g.horizont = Math.max(80, Math.min(250, Math.round(rtt + 80)));
    }
    return ok;
  }
  function imP2pPosEmpfang(fromPeerPid, raw) {
    let arr;
    try { arr = JSON.parse(raw); } catch (e) { return; }
    // v1.8.175: Uhr-Ping/Pong ueber pos-Kanal annehmen, wenn evt spaeter oeffnet.
    if (arr && !Array.isArray(arr) && typeof arr === 'object' && (arr.t === 'ping' || arr.t === 'pong')) {
      const peer = imP2p.peers[fromPeerPid];
      if (!peer) return;
      if (arr.t === 'ping') {
        if (Number.isFinite(arr.rtt) && arr.rtt >= 0 && arr.rtt < 5000) peer.rtt = Math.round(arr.rtt);
        const ch = (peer.pos && peer.pos.readyState === 'open') ? peer.pos : (peer.evt && peer.evt.readyState === 'open' ? peer.evt : null);
        if (ch) { try { ch.send(JSON.stringify({ t: 'pong', ts: arr.ts, hts: Date.now(), srv: Math.round(imServerJetzt()) })); } catch (e) { /* egal */ } }
      } else if (arr.t === 'pong') {
        const jetzt = Date.now(), rtt = jetzt - Number(arr.ts || 0);
        if (rtt >= 0 && rtt < 5000) {
          peer.rtt = Math.round(rtt);
          if (Number.isFinite(arr.hts)) { imP2pClockProbe(Number(arr.ts), jetzt, Number(arr.hts)); imFeinabgleich(); }
          imZeichnen();
        }
      }
      return;
    }
    if (!Array.isArray(arr) || arr.length < 2 || !Array.isArray(arr[1])) return;
    const senderPid = String(arr[0] || ''), sampleArr = arr[1];
    if (!senderPid || senderPid === im.pid) return;
    if (imIstHost()) {
      // Ein Gast darf nur seine eigene Kennung senden; Host leitet sofort an alle anderen Gaeste weiter.
      if (senderPid !== fromPeerPid) return;
      imP2pRelaySample(senderPid, sampleArr, imP2p.peers);
    }
    imP2pGeistFuettern(senderPid, sampleArr);
  }
  function imP2pEvtEmpfang(peer, raw) {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    peer.lastRx = Date.now();
    if (m.t === 'ping') {
      if (Number.isFinite(m.rtt) && m.rtt >= 0 && m.rtt < 5000) peer.rtt = Math.round(m.rtt);
      if (peer.evt && peer.evt.readyState === 'open') {
        try { peer.evt.send(JSON.stringify({ t: 'pong', ts: m.ts, hts: Date.now(), srv: Math.round(imServerJetzt()) })); } catch (e) { /* egal */ }
      }
      return;
    }
    if (m.t === 'pong') {
      const jetzt = Date.now(), rtt = jetzt - Number(m.ts || 0);
      if (rtt >= 0 && rtt < 5000) {
        peer.rtt = Math.round(rtt);
        // v1.8.171: Eigener P2P-Uhrabgleich ueber hts (Host-Uhr), nie in imUhrProbe mischen.
        if (Number.isFinite(m.hts)) {
          imP2pClockProbe(Number(m.ts), jetzt, Number(m.hts));
          imFeinabgleich();
        }
        imZeichnen();
      }
      return;
    }
    if (m.t === 'p2p_list' && Array.isArray(m.pids)) {
      const set = {};
      m.pids.forEach((id) => { set[String(id)] = true; });
      imP2p.hostP2pSet = set;
      imZeichnen();
      return;
    }
    if (m.t === 'info' && m.pid && m.info && typeof m.info === 'object' && im.raum) {
      const sender = String(m.pid);
      if (imIstHost()) {
        if (sender !== peer.pid) return;
        imP2pEvtAlle(m, peer.pid);
      }
      const sp = (im.raum.spieler || []).find((x) => x && x.pid === sender);
      if (sp) {
        sp.info = Object.assign({}, sp.info || {}, m.info);
        imZeichnen();
      }
      return;
    }
    if (m.t === 'plan' && m.plan && !imIstHost() && im.raum) {
      im.raum.plan = m.plan;
      imStreckeAbgleichen(im.raum);
      imMeisterAusRaum(im.raum);
      imZeichnen();
      return;
    }
    if (m.t === 'start' && m.start && !imIstHost() && im.raum) {
      if (m.plan) im.raum.plan = m.plan;
      im.raum.phase = m.phase || 'rennen';
      im.raum.start = m.start;
      imStartPruefen(im.raum, { hat: Number(m.hat), hts: Number(m.hts), inMs: Number(m.inMs), rtt: peer.rtt });
      imZeichnen();
      return;
    }
    if (m.t === 'ende' && !imIstHost() && im.raum) {
      im.raum.phase = 'lobby';
      if (Number.isFinite(m.endeNr)) im.raum.endeNr = m.endeNr;
      imEndePruefen(im.raum);
      imZeichnen();
      return;
    }
    if (m.t === 'meister' && m.meister && !imIstHost()) {
      im.meisterStand = m.meister;
      if (m.meister.fertig && m.meister.id && m.meister.id !== im.meisterStandId) {
        im.meisterStandId = m.meister.id;
        const top = Array.isArray(m.meister.stand) && m.meister.stand[0];
        showHudToast(t('Meisterschaft beendet') + (top ? ': ' + top.n + ' (' + top.p + ' ' + t('Pkt.') + ')' : ''));
      }
      imZeichnen();
      return;
    }
    if (m.t === 'stand' && m.pid && m.s && im.raum) {
      const sender = String(m.pid);
      if (imIstHost()) {
        if (sender !== peer.pid) return;
        imP2pEvtAlle(m, peer.pid);
      }
      const sp = (im.raum.spieler || []).find((x) => x.pid === sender);
      if (sp) {
        sp.s = Object.assign(sp.s || {}, m.s);
        sp.alter = 0;
        imStandCacheMerken(sp);
        imStandNachEmpfang();
      }
      return;
    }
    if (m.t === 'umzug_as' && m.code && !imIstHost()) {
      const zielCode = imCodeNorm(m.code);
      if (zielCode) {
        imCf.geschlossen = true;
        imZuruecksetzen('');
        imBeitreten(zielCode, 'umzug_as');
      }
      return;
    }
    if (m.t === 'raum_zu') {
      if (!imIstHost()) {
        const msg = t('Der Host hat den Raum geschlossen.');
        imZuruecksetzen(msg);
        showHudToast(msg);
      }
      return;
    }
    if (m.t === 'bye') {
      imP2pPeerSchliessen(peer);
      delete imP2p.peers[peer.pid];
      if (imIstHost()) imP2pListeSenden();
      imZeichnen();
    }
  }
  function imP2pFallbackText(pr, fuerHost, mitDiag) {
    const g = (pr && pr.grund) || (imP2p.grund === 'skript' ? 'skript' : '');
    const zus = imP2pGrundText(g, fuerHost);
    const diag = mitDiag ? imP2pDiagText(pr) : '';
    return t('über Server') + (zus ? ' · ' + zus : '') + (diag ? ' ' + diag : '');
  }
  // v1.8.240: Ruhige Lobby-Anzeige im Server-Modus: "über Server" ("via server") ohne alarmierendes "timeout (h:... checking)";
  // technische ICE-Diagnose steht im Tooltip (titel), echte Protokoll-/Skriptfehler bleiben sichtbar.
  function imP2pLobbyRelayStatus(pr, fuerHost) {
    const g = (pr && pr.grund) || (imP2p.grund === 'skript' ? 'skript' : '');
    const echtFehler = g === 'skript' || g === 'sdp-err' || g === 'zu-gross';
    const text = echtFehler ? imP2pFallbackText(pr, fuerHost, true) : t('über Server');
    return { code: 'relay', text, titel: imP2pFallbackText(pr, fuerHost, true), rtt: null };
  }
  function imP2pPeerStatus(pid, raum) {
    if (!raum) return { code: 'relay', text: t('über Server'), rtt: null };
    if (imCf.aktiv) {
      if (imCf.state === 'open') {
        const ms = Number.isFinite(imCf.rtt) ? Math.round(imCf.rtt) : null;
        return { code: 'direct', text: t('EU-Server') + (ms !== null ? ' · ' + ms + ' ms' : ''), rtt: ms };
      }
      const zus = imCf.lastCloseCode ? ' (WS ' + imCf.lastCloseCode + ')' : '';
      return { code: 'connecting', text: t('EU-Server') + ' · ' + t('verbindet …') + zus, rtt: null };
    }
    if (pid === raum.host) {
      if (im.pid === raum.host) {
        const n = Object.keys(imP2p.peers).filter((k) => imP2p.peers[k] && imP2p.peers[k].state === 'open').length;
        return { code: 'host', text: t('Host') + (n ? ' · ' + n + ' ' + t('direkt') : ''), rtt: null };
      }
      const pr = imP2p.peers[raum.host];
      if (pr && pr.state === 'open') {
        const istRelay = pr.candType === 'relay';
        return { code: istRelay ? 'turn' : 'direct', text: (istRelay ? t('Relay') : t('direkt')) + (pr.rtt !== null ? ' · ' + pr.rtt + ' ms' : ''), rtt: pr.rtt };
      }
      if (pr && pr.state === 'connecting') return { code: 'connecting', text: t('verbindet …'), rtt: null };
      return imP2pLobbyRelayStatus(pr, false);
    }
    if (im.pid === raum.host) {
      const pr = imP2p.peers[pid];
      if (pr && pr.state === 'open') {
        const istRelay = pr.candType === 'relay';
        return { code: istRelay ? 'turn' : 'direct', text: istRelay ? (t('Relay') + (pr.rtt !== null ? ' · ' + pr.rtt + ' ms' : '')) : t('direkt'), rtt: pr.rtt };
      }
      if (pr && pr.state === 'connecting') return { code: 'connecting', text: t('verbindet …'), rtt: null };
      return imP2pLobbyRelayStatus(pr, true);
    }
    if (pid === im.pid) {
      const pr = imP2p.peers[raum.host];
      if (pr && pr.state === 'open') {
        const istRelay = pr.candType === 'relay';
        return { code: istRelay ? 'turn' : 'direct', text: (istRelay ? t('Relay') : t('direkt')) + (pr.rtt !== null ? ' · ' + pr.rtt + ' ms' : ''), rtt: pr.rtt };
      }
      if (pr && pr.state === 'connecting') return { code: 'connecting', text: t('verbindet …'), rtt: null };
      return imP2pLobbyRelayStatus(pr, false);
    }
    if (imP2p.hostP2pSet[pid]) return { code: 'direct', text: t('direkt'), rtt: null };
    return { code: 'relay', text: t('über Server'), rtt: null };
  }
  // v1.8.175/v1.8.179: Kompakte Live-Verbindungsanzeige fuer das virtuelle HUD (.vf-mp-srv) UND das
  // echte Fahr-Cockpit (#race-mp-badge), max. 1 Hz, kein Layout, null Einfluss auf BLE.
  // v1.9.5: #race-mp-badge steht in der Kopfzeile von #im-stand im Zeitenfeld, #vf-mp-badge gibt es nicht mehr.
  function imHudBadgeDaten() {
    if (im.an && im.raum) {
      if (imCf.aktiv) {
        if (imCf.state === 'open') {
          const ms = Number.isFinite(imCf.rtt) ? Math.round(imCf.rtt) : null;
          return {
            kl: 'direct',
            text: t('EU-Server') + (ms !== null ? ' · ' + ms + ' ms' : ''),
            titel: t('Cloudflare EU-Mehrspieler-Server (DSGVO, nur RAM)')
          };
        }
        return {
          kl: 'connecting',
          text: t('EU-Server') + ' · ' + t('verbindet …'),
          titel: t('Verbindung zum EU-Server wird aufgebaut')
        };
      }
      const peers = Object.keys(imP2p.peers).map((k) => imP2p.peers[k]).filter(Boolean);
      const offen = peers.filter((p) => p.state === 'open');
      if (offen.length) {
        const hatRelay = offen.some((p) => p.candType === 'relay');
        const rtt = !imIstHost() && Number.isFinite(imP2p.clockRtt) ? imP2p.clockRtt : (offen[0].rtt !== null ? offen[0].rtt : null);
        return {
          kl: hatRelay ? 'turn' : 'direct',
          text: (hatRelay ? t('Relay') : t('direkt')) + (rtt !== null ? ' · ' + Math.round(rtt) + ' ms' : ''),
          titel: hatRelay ? t('WebRTC-Verbindung über TURN-Relay') : t('Direkte WebRTC-Verbindung')
        };
      }
      if (peers.some((p) => p.state === 'connecting') && !imImRennen()) {
        return { kl: 'connecting', text: 'P2P · ' + t('verbindet …'), titel: t('Direkte Verbindung wird aufgebaut') };
      }
      const fb = imIstHost() ? peers.find((p) => p.state === 'fallback') : imP2p.peers[imP2p.hostPid];
      const g = (fb && fb.grund) || (imP2p.grund === 'skript' ? 'skript' : '');
      if (imIstHost() && !peers.length) return { kl: 'host', text: t('Host') + ' · ' + im.code, titel: t('Warte auf Mitspieler') };
      const warn = g === 'skript' ? imP2pGrundText(g, imIstHost()) : '';
      return { kl: 'relay', text: warn ? (t('Server') + ' · ' + warn) : t('über Server'), titel: imP2pFallbackText(fb, imIstHost(), true) };
    }
    if (typeof mp !== 'undefined' && mp && mp.an) {
      const rtt = (mp.proben && mp.proben.length) ? Math.round(mp.proben.reduce((a, x) => (x.weg < a.weg ? x : a)).weg) : null;
      return { kl: 'wlan', text: t('WLAN') + (rtt !== null ? ' · ' + rtt + ' ms' : ''), titel: t('WLAN-Mehrspieler') };
    }
    return null;
  }
  function imVfHudSync() {
    if (typeof VF === 'undefined' || !VF.hud) return;
    const block = VF.hud.querySelector('.vf-mp-block');
    if (!block) return;
    const srv = block.querySelector('.vf-mp-srv');
    const liste = block.querySelector('.vf-mp-liste');
    const an = !!((srv && !srv.hidden) || (liste && !liste.hidden));
    block.hidden = !an;
    VF.hud.classList.toggle('vf-mit-mp', an);
  }
  function imHudBadgeUpdate(sofort) {
    const rEl = $('race-mp-badge');
    const virt = typeof vfAktiv === 'function' && vfAktiv();
    const hud = virt && typeof VF !== 'undefined' ? VF.hud : null;
    if (!rEl && !hud) return;
    const now = performance.now();
    if (!sofort && imP2p.hudBadgeAt && (now - imP2p.hudBadgeAt) < 1000) return;
    imP2p.hudBadgeAt = now;
    const d = imHudBadgeDaten();
    // v1.8.266: Im virtuellen Fahren sitzt der Server-Status direkt im Info-Kasten (.vf-hud) statt als eigene Pille.
    if (hud) {
      const srvRow = hud.querySelector('.vf-mp-srv');
      const stEl = hud.querySelector('.vf-mp-status');
      if (srvRow && stEl) {
        if (!d) {
          if (!srvRow.hidden) srvRow.hidden = true;
        } else {
          if (srvRow.hidden) srvRow.hidden = false;
          if (stEl.textContent !== d.text) stEl.textContent = d.text;
          const kl = 'vf-mp-status vf-mp-' + d.kl;
          if (stEl.className !== kl) stEl.className = kl;
          if (d.titel && stEl.title !== d.titel) stEl.title = d.titel;
        }
      }
      imVfHudSync();
    }
    if (rEl) {
      if (virt || !d) {
        if (!rEl.hidden) rEl.hidden = true;
      } else {
        if (rEl.hidden) rEl.hidden = false;
        if (imP2p.raceBadgeTxt !== d.text) { imP2p.raceBadgeTxt = d.text; rEl.textContent = d.text; }
        if (imP2p.raceBadgeKl !== d.kl) { imP2p.raceBadgeKl = d.kl; rEl.className = 'race-mp-badge vf-mp-' + d.kl; }
        if (d.titel && rEl.title !== d.titel) rEl.title = d.titel;
      }
    }
  }

  // ---- Server-Browser (offene oeffentliche Raeume, v1.8.162) -------------------------------------------------------
  function imMmSs(s) {
    const g = Math.max(0, Math.round(s || 0));
    const m = Math.floor(g / 60), r = g % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }
  function imBrowserStatusText(r, jetzt) {
    if (!r) return '';
    if (r.fest) return t('Training') + ' · ' + t('täglich');
    if (r.phase === 'fertig') return t('Beendet');
    if (r.phase === 'rennen') {
      if (r.modus === 'laps' || r.modus === 'knockout') {
        const rd = Math.min(r.limit || 1, (r.lap || 0) + (r.lap >= (r.limit || 1) ? 0 : 1));
        return t('Rennen') + ' · ' + t('Runde') + ' ' + rd + '/' + (r.limit || 1);
      }
      if (r.modus === 'practice') return t('Training') + ' · ' + t('läuft');
      if (r.startAt > 0 && r.limit > 0) {
        const now = Number.isFinite(jetzt) ? jetzt : imServerJetzt();
        if (now < r.startAt) return t('Startet gleich');
        const restS = Math.max(0, Math.round(r.limit * 60 - (now - r.startAt) / 1000));
        return t('Rennen') + ' · ' + t('noch') + ' ' + imMmSs(restS);
      }
      return t('Rennen') + ' · ' + t('läuft');
    }
    return t('Lobby');
  }
  function imBrowserAlterText(alterS) {
    const s = Math.max(0, Math.round(alterS || 0));
    if (s < 60) return t('gerade eben');
    if (s < 3600) return Math.floor(s / 60) + ' ' + t('Min.');
    return Math.floor(s / 3600) + ' ' + t('Std.');
  }
  // v1.8.267 BESTELLT: "Zeige bei Strecke im Multiplayer menü das Layout als Vorschau".
  // Rendert eine kompakte SVG-Vorschau aus einem gebauten Streckencode (commMiniHtml) oder einer freien Strecke (vfLadeKarteSvg).
  const imFreiVorschauLaden = new Set();
  function imStreckeVorschauHtml(st) {
    if (!st) return '';
    try {
      const code = typeof st === 'string' ? st : (st.c || '');
      const frei = typeof st === 'object' ? (st.f || '') : '';
      if (frei) {
        if (frei === 'costa_corsa' && typeof vfOwVorschauSvg === 'function') return vfOwVorschauSvg() || '';
        if (frei === 'flugplatz' && typeof vfFlugplatzVorschauSvg === 'function') return vfFlugplatzVorschauSvg() || '';
        if (frei === 'autobahn' && typeof vfAutobahnVorschauSvg === 'function') return vfAutobahnVorschauSvg() || '';
        if (typeof vfFreiCache !== 'undefined' && vfFreiCache[frei] && vfFreiCache[frei].pts && typeof vfLadeKarteSvg === 'function') {
          return vfLadeKarteSvg(null, vfFreiCache[frei].pts) || '';
        }
        if (typeof vfFreiLaden === 'function' && typeof VF_FREIE !== 'undefined' && VF_FREIE[frei] && !imFreiVorschauLaden.has(frei)) {
          imFreiVorschauLaden.add(frei);
          vfFreiLaden(frei).then(() => { imZeichnen(); imBrowserZeichnen(imBrowser.raeume); }).catch(() => {});
        }
        return '';
      }
      if (code) {
        if (typeof commMiniHtml === 'function') return commMiniHtml(code) || '';
        const p = typeof codeToTrack === 'function' ? codeToTrack(code) : null;
        if (p && p.tiles && typeof renderTrackPreview === 'function') {
          const merk = trackRotationDeg; trackRotationDeg = 0;
          try { return renderTrackPreview(p.tiles, null, {}).html || ''; } finally { trackRotationDeg = merk; }
        }
      }
    } catch (e) { /* ohne Vorschau */ }
    return '';
  }
  // v2.1.31: Feste Trainingsraeume einheitlich benennen (auch gegen noch nicht neu bereitgestellte Worker).
  function imFestRaumName(r) {
    const raw = (r && typeof r === 'object') ? (r.rname || '') : String(r || '');
    const code = (r && typeof r === 'object') ? String(r.code || '').toUpperCase() : '';
    if (code === 'DAY24' || raw === 'Tägliches Training (Pacejka)') return t('Tägliches Training (Hybrid-Echt)');
    if (code === 'DAYGT' || raw === 'Tägliches Training (GT3)') return t('Tägliches Training (Simulation)');
    return t(raw || 'Tägliches Training');
  }
  function imBrowserZeichnen(raeume, jetzt) {
    const tb = $('im-liste');
    if (!tb) return;
    const liste = Array.isArray(raeume) ? raeume : imBrowser.raeume;
    const info = $('im-liste-info');
    if (info) {
      if (imBrowser.fehler) info.textContent = imBrowser.fehler;
      else if (liste.length) info.textContent = liste.length + ' ' + (liste.length === 1 ? t('offener Raum') : t('offene Räume'));
      else info.textContent = '';
    }
    if (!liste.length) {
      const restLadeMs = (imBrowser.ladeBis || 0) - Date.now();
      if (!imBrowser.fehler && (imBrowser.laeuft || restLadeMs > 0)) {
        if (restLadeMs > 0 && !imBrowser.ladeTimer) {
          imBrowser.ladeTimer = setTimeout(() => {
            imBrowser.ladeTimer = null;
            if (imBrowserOffen()) imBrowserZeichnen(imBrowser.raeume);
          }, restLadeMs + 20);
        }
        tb.innerHTML = '<tr><td colspan="7" class="muted">' + imEsc(t('Lädt …')) + '</td></tr>';
        return;
      }
      tb.innerHTML = '<tr><td colspan="7" class="muted">' + imEsc(t('Keine offenen Räume.')) + '</td></tr>';
      return;
    }
    const now = Number.isFinite(jetzt) ? jetzt : imServerJetzt();
    tb.innerHTML = liste.map((r) => {
      const fest = !!r.fest;
      const titel = fest ? imFestRaumName(r) : (r.rname ? (r.rname + (r.host ? ' (' + r.host + ')' : '')) : (r.host || r.code));
      const voll = (r.n || 0) >= (r.max || 8);
      const st = imBrowserStatusText(r, now);
      const alt = fest ? t('täglich') : imBrowserAlterText(r.alterS);
      // v1.9.31: Raum auf Ausdruck: der Name ist Text des Hosts (nie uebersetzen), dazu Kennzeichen und Kamera.
      const druck = imListeIstDruck(r);
      const trName = r.track ? (druck ? imDruckNameNorm(r.track) : t(r.track)) : '–';
      const mini = (r.tc || r.tf) ? imStreckeVorschauHtml({ c: r.tc || '', f: r.tf || '' }) : '';
      return '<tr' + (fest ? ' class="im-fest-zeile"' : '') + '><td><b>' + imEsc(titel) + '</b>'
        + (fest ? ' <span class="im-badge">24/7</span>' : '') + '</td>'
        + '<td><div class="im-browser-strecke">' + (mini ? '<button type="button" class="im-browser-mini im-layout-btn" data-im-layout-code="' + imEsc(r.tc || '') + '" data-im-layout-frei="' + imEsc(r.tf || '') + '" data-im-layout-name="' + imEsc(trName) + '" aria-label="' + imEsc(t('Streckenlayout vergrößern')) + '">' + mini + '</button>' : '')
        + '<span class="im-strecke-name">' + imEsc(trName) + '</span>'
        + (druck ? ' <span class="im-badge">' + imEsc(t('Ausdruck')) + '</span>' : '')
        + (druck && r.ft ? ' <span class="im-foto-zeichen" role="img" title="' + imEsc(t('Foto der Strecke')) + '" aria-label="' + imEsc(t('Foto der Strecke')) + '">📷</span>' : '')
        + '</div></td>'
        + '<td>' + (r.n || 0) + '/' + (r.max || 8) + '</td>'
        + '<td title="' + imEsc(r.m === 'v' ? t('virtuell') : t('echt')) + '">' + IM_SYMBOL[r.m === 'v' ? 'v' : 'r'] + '</td>'
        + '<td><span class="im-phase im-phase-' + imEsc(r.phase || 'lobby') + '">' + imEsc(st) + '</span></td>'
        + '<td>' + imEsc(alt) + '</td>'
        + '<td><button type="button" class="im-join-btn" data-im-code="' + imEsc(r.code) + '"'
        + (r.quelle ? ' data-im-quelle="' + imEsc(r.quelle) + '"' : '')
        + (voll ? ' disabled' : '') + '>' + imEsc(voll ? t('Voll') : t('Beitreten')) + '</button></td></tr>';
    }).join('');
  }
  // v1.8.232: Raumlisten beider Backends (Cloudflare EU + Apps Script) zusammenfuehren, damit sich Geraete auch ueber
  // unterschiedliche Netze/Firewalls hinweg (z. B. Uni-PC auf Apps Script + Handy im anderen WLAN auf EU-Server) immer finden.
  function imBrowserMischen(cfListe, asListe) {
    const map = new Map();
    if (Array.isArray(cfListe)) {
      cfListe.forEach((r) => {
        if (r && r.code) map.set(r.code, Object.assign({}, r, { quelle: 'cf' }));
      });
    }
    if (Array.isArray(asListe)) {
      asListe.forEach((r) => {
        if (!r || !r.code) return;
        const vor = map.get(r.code);
        if (!vor) {
          map.set(r.code, Object.assign({}, r, { quelle: 'as' }));
        } else if ((r.n || 0) > 1 && (vor.n || 0) <= 1) {
          // Ein Mitspieler hinter einer Firewall ist bereits dem Apps-Script-Begleitraum beigetreten.
          map.set(r.code, Object.assign({}, r, { quelle: 'as' }));
        }
      });
    }
    const out = Array.from(map.values());
    out.sort((a, b) => ((b.fest ? 1 : 0) - (a.fest ? 1 : 0)) || ((b.n || 0) - (a.n || 0)) || ((a.alterS || 0) - (b.alterS || 0)));
    return out;
  }
  async function imBrowserLaden() {
    if (imBrowser.laeuft || im.an) return;
    imBrowser.laeuft = true;
    try {
      const cfUrl = imCfUrlAktiv();
      let cfListe = null, asListe = null, cfOk = false, asOk = false, asFehl = '';
      const holeCf = async () => {
        if (!cfUrl) return;
        const wsOk = await imCfWsVorpruefen(cfUrl);
        if (!wsOk) return;
        try {
          const j = await imCfFetch(cfUrl, '/rooms', { method: 'GET', timeoutMs: 4000 });
          if (j && j.ok && Array.isArray(j.raeume)) { cfListe = j.raeume; cfOk = true; }
        } catch (cfErr) {
          if (cfErr && cfErr.fallback) imCfFallbackToast();
        }
      };
      const holeAs = async () => {
        const j = await imPost({ a: 'liste', k: 'l' + Math.random().toString(36).slice(2, 12) }, 7000);
        if (j && j.ok && Array.isArray(j.raeume)) { asListe = j.raeume; asOk = true; }
        else if (j && !j.ok && j.fehler !== 'zu schnell') asFehl = t(j.fehler || 'Raumliste nicht verfügbar');
      };
      await Promise.allSettled([holeCf(), holeAs()]);
      if (cfOk || asOk) {
        imBrowser.raeume = imBrowserMischen(cfListe, asListe);
        imBrowser.zuletzt = Date.now();
        imBrowser.fehler = '';
      } else {
        imBrowser.fehler = asFehl || t('Raumliste nicht erreichbar');
      }
    } catch (e) {
      imBrowser.fehler = t('Raumliste nicht erreichbar');
    } finally {
      imBrowser.laeuft = false;
      imBrowserZeichnen(imBrowser.raeume);
    }
  }
  function imBrowserOffen() {
    if (im.an || document.hidden) return false;
    const tp = $('tab-mp'), sub = $('sub-mp-inet');
    return !!(tp && tp.classList.contains('active') && sub && sub.classList.contains('on'));
  }
  function imBrowserLadeFensterStarten() {
    if (imBrowser.raeume.length) return;
    imBrowser.ladeBis = Date.now() + IM_BROWSER_LADE_MS;
    if (imBrowser.ladeTimer) { clearTimeout(imBrowser.ladeTimer); imBrowser.ladeTimer = null; }
    imBrowser.ladeTimer = setTimeout(() => {
      imBrowser.ladeTimer = null;
      if (imBrowserOffen()) imBrowserZeichnen(imBrowser.raeume);
    }, IM_BROWSER_LADE_MS + 20);
  }
  function imBrowserTakt() {
    const offen = imBrowserOffen();
    if (offen && !imBrowser.timer) {
      imBrowserLadeFensterStarten();
      imZeichnen();
      imBrowserZeichnen(imBrowser.raeume);
      imBrowserLaden();
      imBrowser.timer = setInterval(() => { if (imBrowserOffen()) imBrowserLaden(); else imBrowserTakt(); }, IM_BROWSER_MS);
    } else if (!offen && imBrowser.timer) {
      clearInterval(imBrowser.timer);
      imBrowser.timer = null;
      if (imBrowser.ladeTimer) { clearTimeout(imBrowser.ladeTimer); imBrowser.ladeTimer = null; }
    }
  }

  // ---- Raumueberblick und Meisterschaft im Raum (v1.8.162) ---------------------------------------------------------
  function imPlanDaten(plan) {
    if (!plan) return {};
    const o = Object.assign({}, plan);
    if (typeof o.x === 'string' && o.x) {
      try { Object.assign(o, JSON.parse(o.x)); } catch (e) { /* egal */ }
    }
    if (o.modus === 'practice') o.limit = 0;
    return o;
  }
  function imMeisterAusRaum(raum) {
    if (!raum || !raum.plan) return;
    const p = imPlanDaten(raum.plan);
    if (p.meister && typeof p.meister === 'object') {
      im.meisterStand = p.meister;
      if (p.meister.fertig && !imIstHost() && p.meister.id && p.meister.id !== im.meisterStandId) {
        im.meisterStandId = p.meister.id;
        const top = Array.isArray(p.meister.stand) && p.meister.stand[0];
        showHudToast(t('Meisterschaft beendet') + (top ? ': ' + top.n + ' (' + top.p + ' ' + t('Pkt.') + ')' : ''));
      }
    }
  }
  function imModusName(modus) {
    const sel = $('race-mode');
    const opt = sel ? [...sel.options].find((o) => o.value === modus) : null;
    return opt ? opt.textContent.trim() : String(modus || 'laps');
  }
  function imFahrgefuehlName(fz, preset) {
    if (fz && fz.m === 'v' && fz.fg) {
      return typeof vfHandlingName === 'function' ? vfHandlingName(fz.fg) : fz.fg;
    }
    const p = preset || (fz && fz.fg) || '';
    if (!p || p === 'eigen') return t('Eigene Abstimmung');
    return typeof window.__presetLabel === 'function' ? t(window.__presetLabel(p)) : p;
  }
  function imWetterName(wx) {
    if (wx === 'rain') return t('Regen');
    if (wx === 'wechsel') return t('Wechselhaft');
    return t('Trocken');
  }
  // Reine Aufbereitung fuer den Raumueberblick (Strecke, Fahrzeugeinstellungen, Rennueberblick).
  function imUeberblickDaten(plan, raum) {
    const p = imPlanDaten(plan);
    const st = imPlanSt(plan);
    const fz = p.fz && typeof p.fz === 'object' ? p.fz : null;
    const host = raum && (raum.spieler || []).find((x) => x.pid === raum.host);
    const modusArt = (st && st.m) || (fz && fz.m) || (host && host.info && host.info.m) || 'v';
    // 1. Strecke (v1.8.171: Strecke des Hosts wird fuer alle erzwungen; v1.8.265: Umgebung ebenso)
    const stName = st ? imStName(st) : ((host && host.info && host.info.sn) ? t(host.info.sn) : '–');
    let umgTxt = '';
    if (modusArt === 'v' && p.umg && typeof p.umg === 'object') {
      const uTeile = [];
      if (p.umg.bo && typeof VF_BOEDEN !== 'undefined') {
        const b = VF_BOEDEN.find((x) => x.id === p.umg.bo);
        if (b) uTeile.push(t(b.name));
      }
      if (p.umg.tz && p.umg.tz !== 'mittag' && typeof VF_TAGESZEITEN !== 'undefined') {
        const tz = VF_TAGESZEITEN.find((x) => x.id === p.umg.tz);
        if (tz) uTeile.push(t(tz.name));
      }
      if (p.umg.sn) uTeile.push(t('Schnee'));
      if (uTeile.length) umgTxt = ' · ' + uTeile.join(' · ');
    }
    const strecke = st && st.d ? stName + ' · ' + t('Echt') + ' · ' + t('Ausdruck') : stName + ' · ' + (modusArt === 'v' ? t('Virtuell') : t('Echt')) + umgTxt + (st ? ' (' + t('erzwungen') + ')' : '');
    // 2. Fahrzeugeinstellungen
    const autoTeile = [];
    const zwFg = !!(p.preset || (fz && (fz.zwFg !== undefined ? fz.zwFg : fz.zw)));
    autoTeile.push(imFahrgefuehlName(fz, p.preset) + (zwFg ? ' (' + t('erzwungen') + ')' : ''));
    // v1.9.28/v2.1.31: Echter Host, virtuelle Gaeste fahren automatisch Hybrid-Echt (der Lokale Zwilling soll mithalten koennen).
    if (fz && fz.m === 'r' && !(st && st.d)) autoTeile.push(t('Virtuelle Gäste fahren Hybrid-Echt (wie echte CH Autos), weil der Host echte Autos fährt'));
    if (fz && fz.zwAuto && fz.auto) {
      autoTeile.push(t('Fahrzeug') + ': ' + imAutoKurzName(fz.auto, fz.m === 'v') + ' (' + t('erzwungen') + ')');
    }
    if (fz && fz.zwBop && fz.auto && !(typeof vfIstLuftId === 'function' && vfIstLuftId(fz.auto))) {
      autoTeile.push(t('BoP') + ': ' + imAutoKurzName(fz.auto, fz.m === 'v'));
    }
    if (p.pit > 0) autoTeile.push(t('Boxenstopps') + ': ' + p.pit);
    if (p.tank > 0) autoTeile.push(t('Tank') + ': ' + p.tank + ' L');
    if (fz && fz.zwSpr) autoTeile.push(t('Spritverbrauch') + ' (' + t('erzwungen') + ')');
    else if (!(p.tank > 0) && fz && fz.spr) autoTeile.push(t('Spritverbrauch'));
    if (fz && fz.zwRei) autoTeile.push(t('Reifenverschleiß') + ' (' + t('erzwungen') + ')');
    else if (fz && fz.rei) autoTeile.push(t('Reifenverschleiß'));
    if (p.wx && p.wx !== 'dry') autoTeile.push(imWetterName(p.wx) + (p.wxChange ? ' (' + t('wechselnd') + ')' : ''));
    else if (p.wxChange) autoTeile.push(t('Wetter wechselnd'));
    if (fz && fz.sch) autoTeile.push(t('Schaden') + (fz.zwSch ? ' (' + t('erzwungen') + ')' : ''));
    if (p.rg && p.rg.fl) autoTeile.push(t('>10% Fehlles. ungültig'));
    if (p.rg && p.rg.ra > 0) autoTeile.push(t('Rammer') + ': ' + p.rg.ra + '× / ' + (p.rg.rs || 5) + ' s');
    if (p.autoGelb && p.autoGelb !== 'aus') autoTeile.push(t('Auto-Gelb') + ': ' + (p.autoGelb === 'alle' ? t('alle') : t('NPCs')));
    // 3. Rennueberblick
    const rennTeile = [];
    const mName = imModusName(p.modus);
    const lim = Number(p.limit);
    if (p.modus === 'laps' || p.modus === 'knockout') rennTeile.push(mName + ' · ' + (lim || 5) + ' ' + t('Runden'));
    else if (p.modus === 'practice') rennTeile.push(mName + ' · ' + t('ohne Limit'));
    else rennTeile.push(mName + ' · ' + (lim || 5) + ' ' + t('Min.'));
    if (p.modus === 'laps' || p.modus === 'endurance' || p.modus === 'time') {
      rennTeile.push(p.fliegend ? t('Fliegender Start') : t('Stehender Start'));
    }
    if (p.fest || (raum && raum.fest)) rennTeile.push(t('Täglicher Streckenwechsel'));
    else if (raum && raum.phase === 'rennen') rennTeile.push(t('läuft'));
    return { strecke, st, auto: autoTeile.join(' · '), rennen: rennTeile.join(' · ') };
  }
  function imUeberblickZeichnen(raum) {
    if (!raum) return;
    const d = imUeberblickDaten(raum.plan, raum);
    if ($('im-ov-k-strecke')) $('im-ov-k-strecke').textContent = t('Strecke');
    if ($('im-ov-k-auto')) $('im-ov-k-auto').textContent = t('Fahrzeugeinstellungen');
    if ($('im-ov-k-rennen')) $('im-ov-k-rennen').textContent = t('Rennüberblick');
    if ($('im-ov-strecke')) $('im-ov-strecke').textContent = d.strecke;
    const miniEl = $('im-ov-strecke-mini');
    if (miniEl) {
      const svg = imStreckeVorschauHtml(d.st);
      miniEl.hidden = !svg;
      if (miniEl._svg !== svg) { miniEl._svg = svg; miniEl.innerHTML = svg; }
    }
    imDruckRaumZeichnen(raum);
    if ($('im-ov-auto')) $('im-ov-auto').textContent = d.auto;
    if ($('im-ov-rennen')) $('im-ov-rennen').textContent = d.rennen;
  }
  function imMeisterZeichnen() {
    const el = $('im-meister');
    if (!el) return;
    const m = im.meisterStand;
    if (!m) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    let h = '<div class="im-ms-kopf"><b>' + imEsc(t('Meisterschaft')) + '</b> · '
      + imEsc(m.fertig ? t('Endstand') : (t('Event') + ' ' + m.nr + '/' + m.von))
      + (m.titel && !m.fertig ? ' · ' + imEsc(m.titel) : '') + '</div>';
    if (Array.isArray(m.stand) && m.stand.length) {
      h += '<table class="cm-tab im-ms-tab">' + m.stand.map((s, i) => '<tr><td>' + (i + 1) + '.</td><td>' + imEsc(s.n)
        + (s.k > 0 ? ' <span class="im-badge">+' + (s.k | 0) + ' kg</span>' : '')
        + '</td><td><b>' + (s.p | 0) + '</b> ' + imEsc(t('Pkt.')) + '</td></tr>').join('') + '</table>';
    }
    el.innerHTML = h;
  }

  // ---- Anzeige: Lobby (Unterseite) und Rangliste im Rennen ---------------------------------------------------------
  const IM_SYMBOL = { v: '🖥', r: '🏎' };
  function imPlanText(plan) {
    if (!plan) return '';
    const sel = $('race-mode');
    const opt = sel ? [...sel.options].find((o) => o.value === plan.modus) : null;
    const st = imPlanSt(plan);   // v1.8.155: dazu die Strecke des Hosts
    // v1.8.175: Training zeigt immer "ohne Limit", nie eine geerbte oder vom Server geklemmte Zahl.
    const limTxt = plan.modus === 'practice' ? t('ohne Limit') : plan.limit;
    return (opt ? opt.textContent.trim() : plan.modus) + ' · ' + limTxt + (st ? ' · ' + imStName(st) : '');
  }
  // v1.8.155: Spalte Strecke der Lobby. Mit Strecke im Plan laden virtuelle Fahrer beim Start genau diese (also kein
  // "andere Strecke" nur weil im eigenen Menue noch eine andere steht); echte Fahrer werden mit ihr verglichen.
  // Ohne Strecke im Plan (Host mit alter Fassung) wie bisher mit der eigenen Strecke.
  function imLobbyStrecke(p, raum, meins) {
    const info = p.info || {}, st = imPlanSt(raum.plan);
    if (st) {
      if (raum && raum.fest) return imStName(st);
      if (p.pid === raum.host) return imStName(st);
      if (st.d) return info.m === 'v' ? t('virtuell nicht möglich') : info.sk && info.sk === imStSk(st) ? t('gleicher Ausdruck') : t('steht auf Bahn');
      if (info.m === 'v') return t('Strecke des Hosts');
      const sk = imStSk(st);
      return !info.sk ? '–' : (sk && info.sk === sk ? t('gleiche Strecke') : t('andere Strecke'));
    }
    return !info.sk ? '–' : (meins.sk && info.sk === meins.sk ? t('gleiche Strecke') : t('andere Strecke'));
  }
  // v1.8.155 BESTELLT: "Rennen für alle starten-Kachel soll auch dann im FAHREN Menü stehen." Im Raum (als Host) wird die
  // Startkachel auf FAHREN zu "Rennen für alle starten" (echt und virtuell), mit Raumcode und Zahl der Fahrer darunter und
  // dem Ladesymbol nach dem Druck. Gaeste behalten die normale Kachel (das gemeinsame Rennen startet der Host).
  function imFahrenKachelAn() {
    return im.an && !!im.raum && (imIstHost() || imKannLaufendemBeitreten(im.raum))
      && !(typeof kRennenLaeuft === 'function' && kRennenLaeuft());
  }
  function imFahrenKachel() {
    const el = $('fa-start'), ti = $('fa-start-titel'), un = $('fa-start-unter');
    if (!el || !ti || !un) return;
    const an = imFahrenKachelAn(), war = el.classList.contains('im-start-kachel');
    const beitreten = an && imKannLaufendemBeitreten(im.raum);
    const hatRj = beitreten && !!imRejoinLesen(im.code, im.raum.start && im.raum.start.nr);
    el.classList.toggle('im-start-kachel', an);
    el.classList.toggle('im-laedt', an && im.startLaeuft);
    el.setAttribute('aria-busy', an && im.startLaeuft ? 'true' : 'false');
    if (an) {
      const fest = !!(im.raum && im.raum.fest);
      ti.textContent = beitreten ? (fest ? t('Training starten') : (hatRj ? t('Rennen wieder beitreten') : t('Rennen beitreten'))) : t('Rennen für alle starten');
      const n = ((im.raum && im.raum.spieler) || []).filter((p) => imAktiv(p)).length;
      un.textContent = (im.startLaeuft ? t('Start für alle wird vorbereitet …')
        : (fest ? imFestRaumName(im.raum) : (t('Internet Multiplayer') + ' · ' + im.code + (beitreten ? ' · ' + t('läuft') : ''))))
        + ' · ' + n + (fest ? '/' + (im.raum.max || 8) : '') + ' ' + t('Fahrer');
    } else if (war && typeof konsoleFahrenZeichnen === 'function') konsoleFahrenZeichnen();   // normale Beschriftung zurueck
  }
  // Aus dem Klick auf die Startkachel (51-konsole.js): true = hier erledigt.
  function imFahrenStart() {
    if (!imFahrenKachelAn()) return false;
    if (imKannLaufendemBeitreten(im.raum)) imLaufendemRennenBeitreten();
    else imStartFuerAlle();
    return true;
  }
  function imZeichnen() {
    const aussen = $('im-aussen'), innen = $('im-innen');
    if (aussen) aussen.hidden = im.an;
    if (innen) innen.hidden = !im.an;
    const raum = im.raum;
    if (im.an && raum) {
      const fest = !!raum.fest;
      if ($('im-code')) $('im-code').textContent = im.code;
      if ($('im-vis')) $('im-vis').textContent = fest ? (imFestRaumName(raum) + ' · 24/7') : (raum.pub === false ? t('Privat') : t('Öffentlich'));
      if ($('im-plan')) $('im-plan').textContent = (fest ? imFestRaumName(raum) : t('Rennen')) + ': ' + imPlanText(raum.plan) + (!fest && raum.phase === 'rennen' ? ' · ' + t('läuft') : '');
      imUeberblickZeichnen(raum);
      imMeisterZeichnen();
      const meins = imStrecke();
      const rows = (raum.spieler || []).map((p) => {
        const info = p.info || {};
        const strecke = imLobbyStrecke(p, raum, meins);
        const auto = info.m === 'v' && typeof vfAutoName === 'function' && info.a ? vfAutoName(info.a) : (info.a || '–');
        const verb = imP2pPeerStatus(p.pid, raum);
        return '<tr class="' + (imAktiv(p) ? '' : 'im-blass') + (p.pid === im.pid ? ' im-ich' : '') + '"><td>' + (p.pid === raum.host ? '★' : '') + '</td>'
          + '<td>' + imEsc(p.name) + '</td><td title="' + imEsc(info.m === 'v' ? t('virtuell') : t('echt')) + '">' + IM_SYMBOL[info.m === 'v' ? 'v' : 'r'] + '</td>'
          + '<td>' + imEsc(auto) + '</td><td>' + imEsc(strecke) + '</td>'
          + '<td><span class="im-conn im-conn-' + imEsc(verb.code) + '"'
          + (verb.titel ? ' title="' + imEsc(verb.titel) + '"' : '') + '>' + imEsc(verb.text) + '</span></td></tr>';
      });
      if ($('im-lobby')) $('im-lobby').innerHTML = rows.join('') || '<tr><td colspan="6" class="muted">–</td></tr>';
      const host = imIstHost();
      const beitreten = imKannLaufendemBeitreten(raum);
      const startBtn = $('im-start');
      if ($('im-start')) {
        startBtn.hidden = !(host || beitreten);
        const hatRj = beitreten && !!imRejoinLesen(im.code, raum.start && raum.start.nr);
        const startTxt = beitreten ? (fest ? t('Training starten') : (hatRj ? t('Rennen wieder beitreten') : t('Rennen beitreten'))) : t('Rennen für alle starten');
        if (startBtn.textContent !== startTxt) startBtn.textContent = startTxt;
      }
      const stPlan = imPlanSt(raum.plan);
      const keine3dBahn = !!(stPlan && stPlan.d);
      if ($('im-zuschauen')) $('im-zuschauen').hidden = keine3dBahn;   // v1.9.31: ohne virtuelles Modell nichts zu sehen
      if ($('im-drohne-zuschauen')) $('im-drohne-zuschauen').hidden = keine3dBahn;
      const keinAutoEl = $('im-kein-auto-hinweis');
      if (keinAutoEl) {
        const virtJetzt = imVirtuell();
        const istLuft = virtJetzt && typeof vfAutoWahl === 'function' && typeof vfIstLuftId === 'function' && vfIstLuftId(vfAutoWahl());
        const keinEchtAuto = !virtJetzt && !(typeof playerCar !== 'undefined' && playerCar && (playerCar.device || playerCar.rx));
        const hinweisTxt = istLuft
          ? t('Hinweis: Du trittst nicht mit einem Auto bei, Zeiten werden nicht gezählt.')
          : (keinEchtAuto ? t('Hinweis: Kein Auto verbunden, Zeiten werden nicht gezählt.') : '');
        keinAutoEl.hidden = !hinweisTxt;
        if (hinweisTxt && keinAutoEl.textContent !== hinweisTxt) keinAutoEl.textContent = hinweisTxt;
      }
      if ($('im-meister-knopf')) $('im-meister-knopf').hidden = !host;
      if ($('im-in-quick')) $('im-in-quick').hidden = !host || raum.phase === 'rennen';
      if ($('im-ende')) $('im-ende').hidden = !host;
      if ($('im-force-zeile')) $('im-force-zeile').hidden = !host;
      const wZeile = $('im-st-wechsel-zeile');
      if (wZeile) {
        const abw = !host ? imStreckeAbweichung(raum) : null;
        const zeigenW = !!(abw && !(stPlan && stPlan.d));
        wZeile.hidden = !zeigenW;
        if (zeigenW) {
          const wt = t('Deine Strecke weicht von der des Hosts ab:') + ' ' + abw.hostName;
          if ($('im-st-wechsel-text') && $('im-st-wechsel-text').textContent !== wt) $('im-st-wechsel-text').textContent = wt;
          if ($('im-st-wechsel-btn')) $('im-st-wechsel-btn').textContent = t('Zur Strecke wechseln');
        }
      }
      const hatFallback = !imCf.aktiv && Object.keys(imP2p.peers).some((k) => imP2p.peers[k] && imP2p.peers[k].state === 'fallback');
      if ($('im-p2p-neu')) $('im-p2p-neu').hidden = !hatFallback;
      if (im.zuletztOk && !im.fehler && !im.startLaeuft) {
        imStatus(fest
          ? (imFestRaumName(raum) + ' · ' + (raum.spieler || []).length + '/' + (raum.max || 8) + ' ' + t('Fahrer'))
          : (t('Verbunden') + ' · ' + (raum.spieler || []).length + ' ' + t('Fahrer') + (host ? ' · ' + t('du bist Host') : '')));
      }
    } else {
      const vorSt = $('im-vorher-strecke');
      const druckAn = imDruckVorZeichnen();
      if (vorSt) {
        let st = null;
        try { st = druckAn ? null : imMenueStrecke(); } catch (e) { st = null; }
        if (st && (st.f || st.c)) {
          const mini = imStreckeVorschauHtml(st);
          const html = (mini ? '<button type="button" class="im-browser-mini im-layout-btn" data-im-layout-vorher="1" aria-label="' + imEsc(t('Streckenlayout vergrößern')) + '">' + mini + '</button>' : '')
            + '<span>' + imEsc(imStName(st)) + '</span>';
          if (vorSt._html !== html) { vorSt._html = html; vorSt.innerHTML = html; }
        } else {
          if (vorSt._html !== '') { vorSt._html = ''; vorSt.innerHTML = ''; }
        }
      }
      if ($('im-start')) {
        const startTxt = t('Rennen für alle starten');
        if ($('im-start').textContent !== startTxt) $('im-start').textContent = startTxt;
      }
      if ($('im-zuschauen')) $('im-zuschauen').hidden = true;
      if ($('im-drohne-zuschauen')) $('im-drohne-zuschauen').hidden = true;
      if ($('im-kein-auto-hinweis')) $('im-kein-auto-hinweis').hidden = true;
    }
    imStandZeichnen();
    imFahrenKachel();
    if (typeof konsoleMpStatus === 'function') { try { konsoleMpStatus(); } catch (e) { /* egal */ } }
    imHudBadgeUpdate(true);
  }
  const imEchtHud = { timer: null, tabEl: null, zwEl: null };
  function imZeit(ms) { return Number.isFinite(ms) && ms > 0 ? (ms / 1000).toFixed(3) : '–'; }
  function imStandKnoten(el) {
    if (imEchtHud.tabEl && el.contains(imEchtHud.tabEl)) return;
    // v1.9.5: Die Kopfzeile (.gt3-mp-kopf mit Titel und #race-mp-badge) steht im Markup und bleibt erhalten.
    Array.from(el.children).forEach((k) => { if (!k.classList.contains('gt3-mp-kopf')) k.remove(); });
    const tab = document.createElement('div');
    const zw = document.createElement('div');
    zw.className = 'im-stand-zw';
    zw.hidden = true;
    el.appendChild(tab);
    el.appendChild(zw);
    imEchtHud.tabEl = tab;
    imEchtHud.zwEl = zw;
  }
  function imEchtHudAktualisieren() {
    const el = $('im-stand');
    if (!el || el.hidden || !imEchtHud.zwEl) return;
    const virt = typeof vfAktiv === 'function' && vfAktiv();
    if (virt) {
      imEchtHud.zwEl.hidden = true;
      return;
    }
    // Live-Diskrepanz des optionalen Lokalen Zwillings (Ort/Zeit + Rundenzeit-Delta + Randhalt);
    // die virtuelle Streckenkarte bleibt ausschliesslich im 3. Cockpit-Screen ("Rennen" / #ov-karte).
    const disk = typeof eoDiskrepanzListe === 'function' ? eoDiskrepanzListe() : [];
    if (disk.length) {
      const zHtml = disk.map((d) => '<div class="im-zw-z' + (d.amRand || d.abseits || d.wartet ? ' im-zw-rand' : (d.gut ? ' im-zw-ok' : '')) + '">'
        + '<b>' + imEsc(t('Zwilling')) + ' &rarr; ' + imEsc(d.name) + ':</b> ' + imEsc(d.text) + '</div>').join('');
      imEchtHud.zwEl.hidden = false;
      if (imEchtHud.zwEl._html !== zHtml) { imEchtHud.zwEl._html = zHtml; imEchtHud.zwEl.innerHTML = zHtml; }
    } else {
      imEchtHud.zwEl.hidden = true;
    }
  }
  function imEchtHudTaktPruefen() {
    const el = $('im-stand');
    const virt = typeof vfAktiv === 'function' && vfAktiv();
    const braucht = !!(el && !el.hidden && !virt);
    if (braucht && !imEchtHud.timer) {
      imEchtHud.timer = setInterval(() => {
        const e = $('im-stand');
        if (!e || e.hidden || (typeof vfAktiv === 'function' && vfAktiv())) { imEchtHudTaktPruefen(); return; }
        imEchtHudAktualisieren();
      }, 200);
    } else if (!braucht && imEchtHud.timer) {
      clearInterval(imEchtHud.timer);
      imEchtHud.timer = null;
    }
  }
  function imVfStandZeichnen(imAktivRennen) {
    if (typeof VF === 'undefined' || !VF.hud) return;
    const listeEl = VF.hud.querySelector('.vf-mp-liste');
    if (!listeEl) return;
    let html = '';
    if (imAktivRennen && im.raum) {
      const plan = im.raum.plan || {};
      const extra = typeof eoAutoStandListe === 'function' ? eoAutoStandListe() : [];
      const z = imStandZeilen(im.raum.spieler, imStrecke().sk, plan.modus, im.rennen.nr, im.pid, extra);
      const zeigAuto = imAutosUnterscheiden(z);
      const maxSp = Number(im.raum.max) || 8;
      const kopfRechts = im.code + ' · ' + z.length + '/' + maxSp;
      html = '<div class="vf-z vf-mp-kopf"><span class="vf-lbl">' + imEsc(t('Fahrer')) + '</span><span>' + imEsc(kopfRechts) + '</span></div>'
        + z.map((r) => {
          const istTrain = plan.modus === 'practice';
          const wert = istTrain
            ? (r.b ? imZeit(r.b) : (r.n > 0 ? r.n + ' ' + t('Rd.') : '–'))
            : ((r.f ? '🏁 ' : (r.g ? '⚑ ' : '')) + (r.abstand || (r.b ? imZeit(r.b) : (r.n > 0 ? r.n + ' ' + t('Rd.') : '–'))));
          const links = (r.rang ? r.rang + '. ' : '') + r.name;
          const autoHtml = (zeigAuto || r.zusatzAuto) && r.auto ? '<span class="vf-mp-auto">' + imEsc(r.auto) + '</span>' : '';
          return '<div class="vf-z vf-mp-spieler' + (r.ich ? ' vf-mp-ich' : '') + (r.aktiv ? '' : ' vf-mp-blass') + '">'
            + '<span>' + imEsc(links) + autoHtml + '</span><span>' + imEsc(wert) + '</span></div>';
        }).join('');
    } else if (typeof mp !== 'undefined' && mp && mp.an && typeof mg !== 'undefined' && mg && mg.geister) {
      const pids = Object.keys(mg.geister);
      if (pids.length) {
        html = '<div class="vf-z vf-mp-kopf"><span class="vf-lbl">' + imEsc(t('Fahrer')) + '</span><span>' + imEsc(t('WLAN')) + ' · ' + (pids.length + 1) + '</span></div>'
          + pids.map((id) => '<div class="vf-z vf-mp-spieler"><span>' + imEsc((mg.geister[id] && mg.geister[id].name) || '?') + '</span><span></span></div>').join('');
      }
    }
    listeEl.hidden = !html;
    if (listeEl._html !== html) {
      listeEl._html = html;
      listeEl.innerHTML = html;
    }
    imVfHudSync();
  }
  function imStandCacheMerken(p) {
    if (!im.rennen || !p || !p.pid || String(p.pid) === String(im.pid)) return;
    if (typeof eoRundenMitCache !== 'function' || typeof eoRennenCacheKey !== 'function' || typeof eoStreckePasst !== 'function') return;
    const meins = imStrecke(), info = p.info || {};
    if (!eoStreckePasst(meins, info)) return;
    const s = imStandVon(p, im.rennen.nr);
    if (!s) return;
    const tmp = { laps: [], vorlauf: 0, rundenN: 0, letzteMs: 0, besteMs: 0 };
    eoRundenMitCache(tmp, eoRennenCacheKey('im', 'im:' + p.pid), s.n, s.z, s.l, s.b);
  }
  function imStandNachEmpfang() {
    if (!im.raum) return;
    imZielPruefen(im.raum);
    imGelbPruefen(im.raum);
    imStandZeichnen();
    if ((typeof vfAktiv !== 'function' || !vfAktiv()) && typeof raceState !== 'undefined' && raceState === 'finished') {
      if (typeof ovScreenRender === 'function') ovScreenRender();
      if (typeof renderRaceResults === 'function') renderRaceResults();
      if (typeof renderPositionPlot === 'function') renderPositionPlot();
    }
  }
  function imRundeGefahren() {
    if (!im.an || !im.rennen) return;
    if (!imIstHost() && !im.rennen.zuschauer && raceState !== 'idle') imRejoinSpeichern(false);
    if (imCf.aktiv && imCfIstOffen()) {
      imCfStandSendenJetzt(true);
      return;
    }
    if (imP2pHatOffene()) {
      const s = imStandJetzt();
      if (s) {
        const ich = im.raum && (im.raum.spieler || []).find((x) => x && x.pid === im.pid);
        if (ich) { ich.s = Object.assign(ich.s || {}, s); ich.alter = 0; }
        imP2pStandSenden(s);
        imStandZeichnen();
      }
      if (typeof eoAutoSendenP2p === 'function') eoAutoSendenP2p(true);
    }
  }
  function imStandZeichnen() {
    const el = $('im-stand');
    const virt = typeof vfAktiv === 'function' && vfAktiv();
    const imAktivRennen = im.an && !!im.rennen && !!im.raum && (imImRennen() || imIstZuschauer() || raceState === 'finished');
    if (virt) {
      // v1.8.266: Im virtuellen Fahren erscheinen Mitspieler direkt im Info-Kasten (.vf-hud), nicht als eigene Pille.
      if (el) el.hidden = true;
      imVfStandZeichnen(imAktivRennen);
      imEchtHudTaktPruefen();
      return;
    }
    if (!el) return;
    const wlanEchtAktiv = !imAktivRennen && !virt && typeof mp !== 'undefined' && mp && mp.an
      && typeof eoQuellenSync === 'function' && eoQuellenSync(false).length > 0
      && !!(($('tab-race') || {}).classList && $('tab-race').classList.contains('active'));
    const zeigen = imAktivRennen || wlanEchtAktiv;
    el.hidden = !zeigen;
    // v1.9.5: Im Zeitenfeld weicht die eigene Rundenliste, solange der Stand sichtbar ist.
    if (el.parentElement) el.parentElement.classList.toggle('gt3-mit-mp', zeigen);
    if (!zeigen) { imEchtHudTaktPruefen(); return; }
    imStandKnoten(el);
    const titelEl = el.querySelector('.im-stand-titel');
    const titel = imAktivRennen ? t('Raumcode') + ' ' + im.code : t('WLAN-Mehrspieler');
    if (titelEl && titelEl.textContent !== titel) titelEl.textContent = titel;
    let tabHtml = '';
    if (imAktivRennen) {
      const plan = im.raum.plan || {};
      const extra = typeof eoAutoStandListe === 'function' ? eoAutoStandListe() : [];
      const z = imStandZeilen(im.raum.spieler, imStrecke().sk, plan.modus, im.rennen.nr, im.pid, extra);
      const zeigAuto = imAutosUnterscheiden(z);
      tabHtml = '<table>'
        + z.map((r) => {
          const g = !r.ich && !r.zusatzAuto && im.geister ? im.geister[r.pid] : null;
          const abseits = !!(g && g.echt && g.mehr && g.abseits && !r.f);
          return '<tr class="' + (r.ich ? 'im-ich' : '') + (r.aktiv ? '' : ' im-blass') + '"><td>' + (r.rang || '') + '</td><td>' + IM_SYMBOL[r.m] + '</td>'
            + '<td class="im-n">' + imEsc(r.name)
            + ((zeigAuto || r.zusatzAuto) && r.auto ? ' <span class="im-stand-auto">' + imEsc(r.auto) + '</span>' : '')
            + (r.anders ? ' <i>' + imEsc(t('andere Strecke')) + '</i>' : (abseits ? ' <i>' + imEsc(t('Neben der Bahn')) + '</i>' : ''))
            + '</td><td>' + r.n + '</td><td>' + imEsc(r.abstand) + '</td>'
            + '<td>' + imZeit(r.l) + '</td><td>' + imZeit(r.b) + '</td><td>' + (r.f ? '🏁' : (r.g ? '<b class="im-gelb">⚑</b>' : '')) + '</td></tr>';
        }).join('')
        + '</table>';
    } else if (wlanEchtAktiv) {
      const fremde = eoQuellenSync(false);
      tabHtml = '<table>'
        + fremde.map((e) => '<tr><td></td><td>' + IM_SYMBOL.r + '</td><td class="im-n">' + imEsc(e.name)
          + (e.abseits ? ' <i>' + imEsc(t('Neben der Bahn')) + '</i>' : '') + '</td><td>' + (e.rundenN || 0) + '</td><td></td>'
          + '<td>' + imZeit(e.letzteMs) + '</td><td>' + imZeit(e.besteMs) + '</td><td></td></tr>').join('')
        + '</table>';
    }
    if (imEchtHud.tabEl._html !== tabHtml) {
      imEchtHud.tabEl._html = tabHtml;
      imEchtHud.tabEl.innerHTML = tabHtml;
    }
    imEchtHudAktualisieren();
    imEchtHudTaktPruefen();
  }

  // ---- Cloudflare EU WebSocket-Client (v1.8.183, DSGVO, RAM-only, echte & virtuelle Autos) -------------------------
  // BESTELLT: "Can you now do a free GDPR compliant online multiplayer server for OmegaSim that works for real car
  // synchronization and virtual cars?" ("This must be free")
  function imCfUrlNorm(roh) {
    const s = String(roh || '').trim().replace(/\/+$/, '');
    if (!s) return '';
    try {
      const u = new URL(s);
      const h = (u.hostname || '').toLowerCase();
      const lokal = h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1';
      if (u.protocol === 'https:' && h) return u.origin + (u.pathname === '/' ? '' : u.pathname.replace(/\/+$/, ''));
      if (u.protocol === 'http:' && lokal) return u.origin + (u.pathname === '/' ? '' : u.pathname.replace(/\/+$/, ''));
      return '';
    } catch (e) { return ''; }
  }
  function imCfUrl() {
    let gespeichert = null;
    try { gespeichert = localStorage.getItem(IM_CF_STORE); } catch (e) { gespeichert = null; }
    if (gespeichert === 'aus') return '';
    const norm = imCfUrlNorm(gespeichert);
    if (norm) return norm;
    return imCfUrlNorm(IM_CF_STANDARD_URL);
  }
  function imCfUrlAktiv() {
    if (imCf.wsBlockiertBis && Date.now() < imCf.wsBlockiertBis) return '';
    return imCfUrl();
  }
  function imCfUrlSetzen(roh) {
    imCf.wsBlockiertBis = 0;
    imCf.wsOkBis = 0;
    imCf.wsProbeLaeuft = null;
    if (roh === null) {
      try { localStorage.removeItem(IM_CF_STORE); } catch (e) { /* privat */ }
      const std = imCfUrlNorm(IM_CF_STANDARD_URL);
      const el = $('on-cf-url');
      if (el && el.value !== std) el.value = std;
      if (imBrowserOffen()) imBrowserLaden();
      return std;
    }
    const text = String(roh || '').trim();
    if (!text) {
      try {
        if (imCfUrlNorm(IM_CF_STANDARD_URL)) localStorage.setItem(IM_CF_STORE, 'aus');
        else localStorage.removeItem(IM_CF_STORE);
      } catch (e) { /* privat */ }
      const el = $('on-cf-url');
      if (el && el.value !== '') el.value = '';
      if (imBrowserOffen()) imBrowserLaden();
      return '';
    }
    const norm = imCfUrlNorm(text);
    if (!norm) return '';
    try { localStorage.setItem(IM_CF_STORE, norm); } catch (e) { /* privat */ }
    const el = $('on-cf-url');
    if (el && el.value !== norm) el.value = norm;
    if (imBrowserOffen()) imBrowserLaden();
    return norm;
  }
  function imCfWsUrl(baseUrl, code, pid, tok) {
    const wsBase = String(baseUrl || '').replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return wsBase + '/ws?code=' + encodeURIComponent(code) + '&pid=' + encodeURIComponent(pid) + '&tok=' + encodeURIComponent(tok);
  }
  function imCfIstOffen() {
    return !!(imCf.aktiv && imCf.ws && imCf.ws.readyState === 1);
  }
  function imCfFallbackToast(wsBlocked) {
    const now = Date.now();
    if (imCf.fallbackToastAt && (now - imCf.fallbackToastAt) < 30000) return;
    imCf.fallbackToastAt = now;
    const msg = wsBlocked
      ? t('EU-Server WebSocket blockiert (Netz/Firewall), nutze Apps Script')
      : t('EU-Server nicht erreichbar oder ausgelastet, nutze Apps Script');
    if (typeof showHudToast === 'function') showHudToast(msg);
    imStatus(msg);
  }
  async function imCfFetch(baseUrl, pfad, opts) {
    const o = Object.assign({}, opts || {});
    const timeoutMs = o.timeoutMs > 0 ? o.timeoutMs : IM_CF_HTTP_TIMEOUT_MS;
    delete o.timeoutMs;
    const init = Object.assign({ method: 'GET', cache: 'no-store' }, o);
    if (init.body && (!init.headers || !init.headers['Content-Type'])) {
      init.headers = Object.assign({ 'Content-Type': 'application/json' }, init.headers || {});
    }
    let tm = null;
    if (timeoutMs > 0 && typeof AbortController === 'function' && !init.signal) {
      const ctrl = new AbortController();
      init.signal = ctrl.signal;
      tm = setTimeout(() => { try { ctrl.abort(); } catch (e) { /* egal */ } }, timeoutMs);
    }
    let r;
    try {
      r = await fetch(baseUrl + pfad, init);
    } catch (e) {
      throw Object.assign(new Error('EU-Server nicht erreichbar'), { fallback: true });
    } finally {
      if (tm) clearTimeout(tm);
    }
    if (r.status === 429 || r.status === 503 || r.status >= 500) {
      throw Object.assign(new Error('EU-Server ' + r.status), { fallback: true, status: r.status });
    }
    let j = null;
    try { j = await r.json(); } catch (e) { throw Object.assign(new Error('Antwort ungueltig'), { fallback: true }); }
    return j;
  }
  // v1.8.194: Kanten-Pruefung /ws-ping (0 DO-Aufrufe) erkennt Firewalls, die HTTP/3 durchlassen aber TCP-WebSocket resetten.
  function imCfWsProbe(baseUrl, timeoutMs) {
    const WsCtor = imCf.wsCtor || (typeof WebSocket === 'function' ? WebSocket : null);
    if (!WsCtor || !baseUrl) return Promise.resolve({ ok: true, skipped: true });
    const wsBase = String(baseUrl).replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return new Promise((resolve) => {
      let done = false;
      const t0 = Date.now();
      let ws = null;
      const fertig = (res) => {
        if (done) return;
        done = true;
        clearTimeout(tm);
        if (ws) { try { ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null; ws.close(1000, 'probe'); } catch (e) { /* egal */ } }
        resolve(res);
      };
      const tm = setTimeout(() => fertig({ ok: false, code: 0, timeout: true }), timeoutMs || IM_CF_WS_PROBE_MS);
      try {
        ws = new WsCtor(wsBase + '/ws-ping');
      } catch (e) {
        fertig({ ok: false, code: 0 });
        return;
      }
      ws.onopen = () => fertig({ ok: true, rtt: Math.max(0, Date.now() - t0) });
      ws.onerror = () => { /* onclose folgt */ };
      ws.onclose = (ev) => fertig({ ok: false, code: (ev && ev.code) || 1006 });
    });
  }
  async function imCfWsVorpruefen(cfUrl) {
    const now = Date.now();
    if (imCf.wsBlockiertBis && now < imCf.wsBlockiertBis) return false;
    if (imCf.wsOkBis && now < imCf.wsOkBis) return true;
    // In automatisierten Browsertests ohne Mock-WebSocket keine fremde Netz-Probe starten.
    let istTest = false;
    try { istTest = !!navigator.webdriver; } catch (e) { istTest = false; }
    if (istTest && !imCf.wsCtor) return true;
    if (!imCf.wsProbeLaeuft) {
      imCf.wsProbeLaeuft = imCfWsProbe(cfUrl, IM_CF_WS_PROBE_MS).then((res) => {
        imCf.wsProbeLaeuft = null;
        const tNow = Date.now();
        if (res && res.ok) {
          imCf.wsOkBis = tNow + IM_CF_OK_MS;
          imCf.wsBlockiertBis = 0;
          return true;
        }
        imCf.wsBlockiertBis = tNow + IM_CF_BLOCK_MS;
        imCf.wsOkBis = 0;
        imCfFallbackToast(true);
        return false;
      });
    }
    return imCf.wsProbeLaeuft;
  }
  async function imCfHealthPruefen(rohUrl) {
    const u = imCfUrlNorm(rohUrl !== undefined ? rohUrl : imCfUrl());
    if (!u) return { ok: false, fehler: t('Ungültige URL (https://… oder http://localhost:…)') };
    imCf.wsBlockiertBis = 0;
    imCf.wsOkBis = 0;
    const t0 = Date.now();
    try {
      const r = await fetch(u + '/health', { cache: 'no-store' });
      const rtt = Math.max(0, Date.now() - t0);
      if (!r.ok) return { ok: false, fehler: 'HTTP ' + r.status, rtt };
      const j = await r.json();
      if (!(j && j.ok)) return { ok: false, fehler: t('Antwort ungültig'), rtt };
      let istTest = false;
      try { istTest = !!navigator.webdriver; } catch (e) { istTest = false; }
      if (!istTest || imCf.wsCtor) {
        const wsRes = await imCfWsProbe(u, IM_CF_WS_PROBE_MS);
        if (!wsRes.ok) {
          imCf.wsBlockiertBis = Date.now() + IM_CF_BLOCK_MS;
          return { ok: false, wsBlocked: true, fehler: t('WebSocket blockiert (Firewall/Netz)'), rtt };
        }
        imCf.wsOkBis = Date.now() + IM_CF_OK_MS;
      }
      return { ok: true, region: j.region || 'eu', rtt };
    } catch (e) {
      return { ok: false, fehler: t('Nicht erreichbar') };
    }
  }
  // Eigener Uhrabgleich gegen die EU-Worker-Uhr (voellig getrennt von Apps Script im.offset und WebRTC imP2p.clockOff).
  function imCfClockProbe(t0, t1, srv) {
    if (!Number.isFinite(srv)) return false;
    const rtt = t1 - t0;
    if (!(rtt >= 0) || rtt > 2000) return false;
    imCf.clockProben.push({ rtt, off: srv - (t0 + t1) / 2 });
    if (imCf.clockProben.length > IM_CF_CLOCK_WIN) imCf.clockProben.shift();
    let best = imCf.clockProben[0];
    for (let i = 1; i < imCf.clockProben.length; i++) if (imCf.clockProben[i].rtt < best.rtt) best = imCf.clockProben[i];
    let sum = 0, cnt = 0;
    for (let i = 0; i < imCf.clockProben.length; i++) {
      if (imCf.clockProben[i].rtt <= best.rtt + 6) { sum += imCf.clockProben[i].off; cnt++; }
    }
    imCf.clockOff = cnt ? sum / cnt : best.off;
    imCf.clockReady = true;
    imCf.rtt = Math.round(best.rtt);
    return true;
  }
  function imCfJetzt() {
    return imCf.clockReady ? (Date.now() + imCf.clockOff) : Date.now();
  }
  function imCfSenden(obj) {
    if (!imCfIstOffen()) return false;
    try {
      imCf.ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
      return true;
    } catch (e) { return false; }
  }
  function imCfPing() {
    imCfSenden({ t: 'ping', ts: Date.now() });
  }
  function imCfPingBurst() {
    (imCf.burstTimers || []).forEach((id) => clearTimeout(id));
    imCf.burstTimers = [];
    imCfPing();
    [100, 250].forEach((ms) => {
      const id = setTimeout(() => { if (imCfIstOffen()) imCfPing(); }, ms);
      imCf.burstTimers.push(id);
    });
  }
  // v1.8.232: Apps-Script-Begleitraum fuer CF-Hosts: haelt den Raum in der Apps-Script-Raumliste wach und wechselt den Host
  // automatisch auf Apps Script, sobald ein Mitspieler beitritt, dessen Netz *.workers.dev blockiert.
  function imCfStandbyStoppen() {
    const sb = imCf.standby;
    imCf.standby = null;
    if (sb && sb.timer) { clearInterval(sb.timer); sb.timer = null; }
  }
  function imCfStandbySchliessen(keepalive) {
    const sb = imCf.standby;
    imCfStandbyStoppen();
    if (!sb || !sb.code || !sb.pid || !sb.tok) return;
    const body = JSON.stringify({ art: 'raum', a: 'weg', code: sb.code, pid: sb.pid, tok: sb.tok });
    try {
      fetch(imUrl(), { method: 'POST', body, keepalive: !!keepalive, cache: 'no-store' }).catch(() => {});
    } catch (e) {
      if (keepalive) { try { if (navigator.sendBeacon) navigator.sendBeacon(imUrl(), body); } catch (x) { /* egal */ } }
    }
  }
  function imCfZuAppsScriptWechseln(sb, asRaum) {
    if (!im.an || !imCf.aktiv || !sb || !asRaum) return;
    const cfUrl = imCf.url, cfCode = im.code, cfPid = im.pid, cfTok = im.tok;
    const hatCfGaeste = !!(((im.raum && im.raum.spieler) || []).some((p) => p && p.pid && p.pid !== cfPid));
    imCfStandbyStoppen();
    if (hatCfGaeste && imCfIstOffen()) {
      imCfSenden({ t: 'umzug_as', code: sb.code });
    }
    imCfSenden({ t: 'weg' });
    if (cfUrl && cfCode && cfPid && cfTok) {
      try {
        fetch(cfUrl + '/rooms/' + encodeURIComponent(cfCode) + '/leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pid: cfPid, tok: cfTok }),
          keepalive: true,
          cache: 'no-store'
        }).catch(() => {});
      } catch (e) { /* egal */ }
    }
    imCfAufraeumen();
    im.an = true;
    im.code = sb.code;
    im.pid = sb.pid;
    im.tok = sb.tok;
    im.host = asRaum.host || sb.pid;
    im.fehler = 0;
    im.zuletztOk = Date.now();
    im.infoGesendet = '';
    im.stGesendet = '';
    im.planGesendet = '';
    imP2pAufraeumen();
    imP2p.serverIce = Array.isArray(sb.iceServers) ? sb.iceServers.filter((x) => x && x.urls) : [];
    imP2p.hostPid = '';
    imP2p.gen++;
    imSpeichern();
    imRaumAufnehmen(asRaum);
    imTaktPlanen(250);
    if (typeof showHudToast === 'function') showHudToast(t('Mitspieler über Kompatibilitäts-Server verbunden'));
  }
  async function imCfStandbyTakt() {
    const sb = imCf.standby;
    if (!sb || sb.laeuft) return;
    if (!im.an || !imCf.aktiv || !imIstHost()) { imCfStandbyStoppen(); return; }
    if (im.rennen || (im.raum && im.raum.phase === 'rennen')) { imCfStandbySchliessen(false); return; }
    sb.laeuft = true;
    try {
      if (sb.pendingPlan) {
        const pl = sb.pendingPlan;
        sb.pendingPlan = null;
        await imPost({ a: 'plan', code: sb.code, pid: sb.pid, tok: sb.tok, plan: pl }, 4000).catch(() => {});
      }
      const d = { a: 'zug', code: sb.code, pid: sb.pid, tok: sb.tok };
      let info = null, infoJ = '';
      try { info = imInfo(); infoJ = JSON.stringify(info); } catch (e) { info = null; }
      if (info && infoJ !== sb.infoKey) d.info = info;
      const j = await imPost(d, 5000);
      if (!im.an || !imCf.aktiv || imCf.standby !== sb) return;
      if (j && j.ok && j.raum) {
        if (d.info) sb.infoKey = infoJ;
        const gaeste = (j.raum.spieler || []).filter((p) => p && p.pid && p.pid !== sb.pid && imAktiv(p));
        if (gaeste.length > 0) {
          imCfZuAppsScriptWechseln(sb, j.raum);
        }
      } else if (j && j.weg) {
        imCfStandbyStoppen();
      }
    } catch (e) { /* naechster Takt */ }
    finally { sb.laeuft = false; }
  }
  function imCfStandbyStarten(asJ) {
    imCfStandbyStoppen();
    if (!asJ || !asJ.code || !asJ.pid || !asJ.tok) return;
    const sb = {
      code: asJ.code,
      pid: asJ.pid,
      tok: asJ.tok,
      iceServers: Array.isArray(asJ.iceServers) ? asJ.iceServers : [],
      laeuft: false,
      timer: null,
      infoKey: '',
      pendingPlan: null
    };
    sb.timer = setInterval(imCfStandbyTakt, IM_CF_STANDBY_MS);
    imCf.standby = sb;
  }
  function imCfAufraeumen() {
    imCf.geschlossen = true;
    imCfStandbyStoppen();
    if (imCf.posTimer) { clearInterval(imCf.posTimer); imCf.posTimer = null; }
    if (imCf.pingTimer) { clearInterval(imCf.pingTimer); imCf.pingTimer = null; }
    if (imCf.standTimer) { clearInterval(imCf.standTimer); imCf.standTimer = null; }
    if (imCf.reconnTimer) { clearTimeout(imCf.reconnTimer); imCf.reconnTimer = null; }
    if (imCf.initTimer) { clearTimeout(imCf.initTimer); imCf.initTimer = null; }
    imCf.initFallback = null;
    imCf.hatteOpen = false;
    imCf.lastCloseCode = 0;
    (imCf.burstTimers || []).forEach((id) => clearTimeout(id));
    imCf.burstTimers = [];
    if (imCf.ws) {
      const old = imCf.ws;
      imCf.ws = null;
      try { old.onopen = old.onmessage = old.onclose = old.onerror = null; old.close(1000, 'cleanup'); } catch (e) { /* egal */ }
    }
    imCf.aktiv = false;
    imCf.url = '';
    imCf.state = 'off';
    imCf.reconnTry = 0;
    imCf.clockProben = [];
    imCf.clockOff = 0;
    imCf.clockReady = false;
    imCf.rtt = null;
    imCf.lastPosSendAt = 0;
    imCf.lastVfOrtAt = 0;
    imCf.lastEchtSendAt = 0;
    imCf.lastEchtV = null;
    imCf.lastEchtAbseits = false;
    imCf.lastEchtLicht = null;
    imCf.lastStandKey = '';
    imCf.lastInfoKey = '';
  }
  function imCfTakte() {
    const offen = im.an && imCfIstOffen();
    const sollPos = offen && !!im.rennen;
    if (sollPos && !imCf.posTimer) imCf.posTimer = setInterval(imCfPosSenden, IM_CF_POS_MS);
    if (!sollPos && imCf.posTimer) { clearInterval(imCf.posTimer); imCf.posTimer = null; }
    if (offen && !imCf.pingTimer) imCf.pingTimer = setInterval(imCfPing, IM_CF_PING_MS);
    if (!offen && imCf.pingTimer) { clearInterval(imCf.pingTimer); imCf.pingTimer = null; }
    if (offen && !imCf.standTimer) imCf.standTimer = setInterval(imCfStandTakt, IM_CF_STAND_MS);
    if (!offen && imCf.standTimer) { clearInterval(imCf.standTimer); imCf.standTimer = null; }
  }
  function imCfStandSendenJetzt(sofort) {
    if (!im.an || !im.rennen || !imCfIstOffen()) return;
    const nichtAuto = imIstNichtAuto();
    let e = null;
    if (!nichtAuto) { try { e = mpEigenerStand(); } catch (x) { e = null; } }
    const besteMs = !nichtAuto && e && e.beste ? Math.round(e.beste * 1000) : null;
    const normalEnde = typeof raceBeendetNormal === 'undefined' || raceBeendetNormal;
    const bs = !nichtAuto && typeof bahnStatP1Stand === 'function' ? bahnStatP1Stand() : { fl: null, ab: null };
    const s = {
      r: String(im.rennen.nr),
      n: nichtAuto ? 0 : (e ? e.laps : 0),
      z: !nichtAuto && e && Number.isFinite(e.summe) ? Math.round(e.summe) : null,
      l: !nichtAuto && e && e.letzte ? Math.round(e.letzte * 1000) : null,
      b: besteMs,
      f: !nichtAuto && raceState === 'finished' && normalEnde && im.rennen.gestartet ? 1 : 0,
      g: nichtAuto ? '' : imGelbFeld(),
      pt: im.rennen.pt || (imVirtuell() ? 'v' : 'r'),
      a: imStandAutoAktualisieren(besteMs)
    };
    if (bs.fl !== null) s.fl = bs.fl;
    if (bs.ab !== null) s.ab = Math.round(bs.ab * 10);
    // RoomDO verteilt 'stand' mit exceptWs: eigenen Stand im lokalen Raum direkt nachziehen.
    const ich = im.raum && (im.raum.spieler || []).find((x) => x && x.pid === im.pid);
    if (ich) {
      ich.s = Object.assign(ich.s || {}, s);
      ich.alter = 0;
    }
    const key = JSON.stringify(s);
    const geaendert = key !== imCf.lastStandKey;
    if (sofort || geaendert || imImRennen()) {
      imCf.lastStandKey = key;
      imCfSenden({ t: 'stand', s });
    }
    if (sofort || geaendert) imStandZeichnen();
    if (typeof eoAutoSendenCf === 'function') eoAutoSendenCf(!!sofort);
  }
  function imCfStandTakt(sofort) {
    if (!im.an || !imCfIstOffen()) return;
    imFotoPruefen(im.raum);   // v1.9.31
    // Host-Aenderungen im Menue live ueber WebSocket in die Lobby schieben (0 HTTP-Polls).
    if (imIstHost() && !(im.raum && im.raum.phase === 'rennen' && im.rennen)) {
      let stJ = '';
      try { stJ = JSON.stringify(imMenueStrecke()); } catch (e) { stJ = ''; }
      const fp = imPlanFingerabdruck();
      if ((stJ && stJ !== im.stGesendet) || (fp && fp !== im.planGesendet)) {
        if (stJ) im.stGesendet = stJ;
        if (fp) im.planGesendet = fp;
        imPlanGeaendert();
      }
    }
    // Eigene Info (Strecke, Auto, Lack) bei Aenderung senden.
    try {
      const info = imInfo(), infoJ = JSON.stringify(info);
      if (info && infoJ !== imCf.lastInfoKey) {
        if (imCfSenden({ t: 'info', info })) imCf.lastInfoKey = infoJ;
      }
    } catch (e) { /* egal */ }
    // Laufendes Rennen: kompakten Rennstand (Runden, Zeiten, Ziel, Gelb, pt) und Zusatzautos senden.
    if (im.rennen) imCfStandSendenJetzt(!!sofort);
  }
  function imCfReconnectPlanen() {
    if (imCf.geschlossen || !im.an || !imCf.aktiv || imCf.reconnTimer) return;
    const idx = Math.min(imCf.reconnTry, IM_CF_RECONN_MS.length - 1);
    const delay = IM_CF_RECONN_MS[idx];
    imCf.reconnTry++;
    imCf.state = 'reconnecting';
    imStatus(t('Verbindung zum EU-Server unterbrochen, verbinde neu …'), true);
    imZeichnen();
    imCf.reconnTimer = setTimeout(async () => {
      imCf.reconnTimer = null;
      if (imCf.geschlossen || !im.an || !imCf.aktiv) return;
      if (imCf.reconnTry >= 2) {
        try {
          const r = await fetch(imCf.url + '/rooms/' + encodeURIComponent(im.code) + '/join', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: imNameLesen(), pid: im.pid, tok: im.tok, rkey: imRejoinKey(im.code), info: imInfo() }),
            cache: 'no-store'
          });
          if (r.status === 404 || r.status === 403) {
            const msg = t('Der Raum ist geschlossen oder abgelaufen.');
            imZuruecksetzen(msg);
            showHudToast(msg);
            return;
          }
          if (r.ok) {
            let j = null;
            try { j = await r.json(); } catch (e) { j = null; }
            if (j && j.ok && j.pid && j.tok) {
              im.pid = j.pid;
              im.tok = j.tok;
              imCf.lastStandKey = '';
              imCf.lastInfoKey = '';
              if (typeof eoAuto !== 'undefined' && eoAuto) { eoAuto.gesendet = {}; eoAuto.bahnSig = ''; }
              imSpeichern();
              if (j.raum) imRaumAufnehmen(j.raum);
            }
          }
        } catch (e) { /* Netz noch weg -> weiter versuchen */ }
      }
      imCfVerbinden(true);
    }, delay);
  }
  // v1.8.194: Scheitert der ERSTE WebSocket-Aufbau (z. B. Firewall laesst HTTP/3 durch, blockiert aber TCP-WS mit 1006),
  // den halbtoten CF-Raum sauber abmelden und nahtlos auf Apps Script wechseln statt endlos auf "verbindet ..." zu haengen.
  function imCfInitGescheitert(code) {
    if (!im.an || !imCf.aktiv || imCf.hatteOpen || !imCf.initFallback) return false;
    const fb = imCf.initFallback;
    const cfUrl = imCf.url, roomCode = im.code, pid = im.pid, tok = im.tok;
    imCf.initFallback = null;
    if (imCf.initTimer) { clearTimeout(imCf.initTimer); imCf.initTimer = null; }
    if (cfUrl && roomCode && pid && tok) {
      try {
        fetch(cfUrl + '/rooms/' + encodeURIComponent(roomCode) + '/leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pid, tok }),
          keepalive: true
        }).catch(() => {});
      } catch (e) { /* egal */ }
    }
    imCf.wsBlockiertBis = Date.now() + IM_CF_BLOCK_MS;
    imCf.wsOkBis = 0;
    imZuruecksetzen('');
    imCfFallbackToast(true);
    fb();
    return true;
  }
  function imCfVerbinden(istReconnect) {
    if (!im.an || !imCf.aktiv || !imCf.url || !im.code || !im.pid || !im.tok) return false;
    const WsCtor = imCf.wsCtor || (typeof WebSocket === 'function' ? WebSocket : null);
    if (!WsCtor) return false;
    if (imCf.ws) {
      const alt = imCf.ws;
      imCf.ws = null;
      try { alt.onopen = alt.onmessage = alt.onclose = alt.onerror = null; alt.close(1000, 'reconnect'); } catch (e) { /* egal */ }
    }
    if (imCf.initTimer) { clearTimeout(imCf.initTimer); imCf.initTimer = null; }
    imCf.state = istReconnect ? 'reconnecting' : 'connecting';
    imCf.geschlossen = false;
    let ws;
    try {
      ws = new WsCtor(imCfWsUrl(imCf.url, im.code, im.pid, im.tok));
    } catch (e) {
      if (!imCf.hatteOpen && imCf.initFallback) { imCfInitGescheitert(0); return false; }
      imCfReconnectPlanen();
      return false;
    }
    imCf.ws = ws;
    if (!istReconnect && !imCf.hatteOpen && imCf.initFallback) {
      imCf.initTimer = setTimeout(() => {
        imCf.initTimer = null;
        if (imCf.ws === ws && !imCf.hatteOpen && imCf.initFallback) imCfInitGescheitert(0);
      }, IM_CF_INIT_MS);
    }
    ws.onopen = () => {
      if (imCf.ws !== ws || !im.an || !imCf.aktiv) return;
      if (imCf.initTimer) { clearTimeout(imCf.initTimer); imCf.initTimer = null; }
      imCf.hatteOpen = true;
      imCf.initFallback = null;
      imCf.lastCloseCode = 0;
      imCf.wsOkBis = Date.now() + IM_CF_OK_MS;
      imCf.wsBlockiertBis = 0;
      imCf.state = 'open';
      imCf.reconnTry = 0;
      im.fehler = 0;
      im.zuletztOk = Date.now();
      imCfPingBurst();
      imCfTakte();
      imCfStandTakt(true);
      imZeichnen();
    };
    ws.onmessage = (ev) => {
      if (imCf.ws !== ws || !im.an || !imCf.aktiv) return;
      imCfEmpfang(ev && ev.data);
    };
    ws.onclose = (ev) => {
      if (imCf.ws === ws) imCf.ws = null;
      if (imCf.initTimer) { clearTimeout(imCf.initTimer); imCf.initTimer = null; }
      imCf.lastCloseCode = (ev && ev.code) || 0;
      imCfTakte();
      if (imCf.geschlossen || !im.an || !imCf.aktiv) return;
      if (ev && ev.reason === 'room closed') {
        const msg = t('Der Host hat den Raum geschlossen.');
        imZuruecksetzen(msg);
        showHudToast(msg);
        return;
      }
      if (!imCf.hatteOpen && imCf.initFallback) {
        imCfInitGescheitert(imCf.lastCloseCode);
        return;
      }
      imCfReconnectPlanen();
    };
    ws.onerror = () => {
      // onclose folgt und plant den Neuversuch
    };
    imZeichnen();
    return true;
  }
  function imCfPosIntervall() {
    const hatHostNpcs = imIstHost() && typeof VF !== 'undefined' && VF.aktiv && Array.isArray(VF.npcs) && VF.npcs.length > 0;
    return hatHostNpcs ? 32 : IM_CF_POS_MS;
  }
  function imCfNachPhysik() {
    if (!im.an || !im.rennen || !imSendetPos() || !imCfIstOffen()) return;
    const now = performance.now();
    if (imCf.lastPosSendAt && (now - imCf.lastPosSendAt) < imCfPosIntervall() - 1) return;
    imCfPosSenden();
  }
  function imCfPosSenden() {
    if (!im.an || !im.rennen || !imSendetPos() || !imCfIstOffen()) return;
    if (typeof imCf.ws.bufferedAmount === 'number' && imCf.ws.bufferedAmount > 4096) return;
    if (!imCf.clockReady) {
      imCfPing();
      return;
    }
    const virt = typeof vfAktiv === 'function' && vfAktiv();
    const nowMono = performance.now();
    const ortAt = virt && typeof VF !== 'undefined' && VF.ortAt ? VF.ortAt : 0;
    if (virt && ortAt && ortAt === imCf.lastVfOrtAt) return;
    const o = virt ? imVfOrt() : imEchtOrt();
    if (!o) return;
    if (!virt) {
      const seitEcht = imCf.lastEchtSendAt ? (nowMono - imCf.lastEchtSendAt) : Infinity;
      const lichtJetzt = imEchtLichtMaske();
      const lichtFlanke = imCf.lastEchtLicht !== null && lichtJetzt !== imCf.lastEchtLicht;
      const abFlanke = (!!o.abseits !== !!imCf.lastEchtAbseits) || lichtFlanke;
      const gleichKachel = !abFlanke && imCf.lastEchtV !== null && Math.floor(o.v) === Math.floor(imCf.lastEchtV);
      const gleichOrt = !abFlanke && imCf.lastEchtV !== null && Math.abs(o.v - imCf.lastEchtV) < 1e-4;
      if (gleichOrt && seitEcht < IM_CF_ECHT_STILL_MS) return;
      if (gleichKachel && seitEcht < IM_CF_ECHT_POS_MS) return;
      imCf.lastEchtSendAt = nowMono;
      imCf.lastEchtV = o.v;
      imCf.lastEchtAbseits = !!o.abseits;
      imCf.lastEchtLicht = lichtJetzt;
    }
    im.rennen.pt = virt ? 'v' : 'r';
    const alterMs = ortAt ? Math.max(0, Math.min(250, Date.now() - ortAt)) : 0;
    const tz = Math.round(imCfJetzt() - alterMs);
    const nTeile = virt ? 1 : Math.max(1, imStrecke().n || (typeof currentTrackTiles !== 'undefined' && currentTrackTiles ? currentTrackTiles.length : 0));
    const sample = imSampleEncode(imEigeneProbe(tz, virt, o, nTeile, 'cf'));
    imCf.lastPosSendAt = nowMono;
    if (ortAt) imCf.lastVfOrtAt = ortAt;
    imCfSenden(JSON.stringify(['p', sample]));
  }
  function imCfGeistFuettern(senderPid, sampleArr) {
    if (!im.an || !im.raum || !senderPid || senderPid === im.pid) return false;
    const p = (im.raum.spieler || []).find((x) => x && x.pid === senderPid);
    if (!p) return false;
    const meins = imStrecke(), info = p.info || {};
    if (typeof eoAutoIstPaket === 'function' && eoAutoIstPaket(sampleArr)) {
      if (!im.rennen && !(im.raum.phase === 'rennen' && im.raum.start)) return false;
      const passt = typeof eoStreckePasst === 'function' ? eoStreckePasst(meins, info) : (!!meins.c && info.c === meins.c);
      if (!imIstZuschauer() && !passt) return false;
      return typeof eoAutoEmpfang === 'function' ? eoAutoEmpfang(p, sampleArr, imCfJetzt()) : false;
    }
    if (!im.rennen) return false;
    if (!imIstZuschauer() && (!meins.c || info.c !== meins.c)) return false;
    if (eoNpcIstPaket(sampleArr)) return eoNpcEmpfang(p, sampleArr, imCfJetzt(), true);   // v1.9.32: NPC des Mitspielers (97f)
    const dec = imSampleDecode(sampleArr);
    if (!dec) return false;
    const g = im.geister[senderPid] || (im.geister[senderPid] = imGeistNeu(senderPid));
    g.echt = info.m === 'r';
    g.name = imSchildName(p.name);
    imGeistInfoSetzen(g, info);
    if (!g.p2pClock) {
      g.p2pClock = true;
      g.proben.length = 0;
      g.lags.length = 0;
    }
    g.p2pAt = performance.now();
    const rtt = Number.isFinite(imCf.rtt) ? imCf.rtt : 40;
    g.p2pRtt = rtt;
    const nTeile = meins.n || (typeof currentTrackTiles !== 'undefined' && currentTrackTiles ? currentTrackTiles.length : 0);
    const periode = g.echt ? Math.max(1, nTeile) : 1;
    const ok = imGeistFuettern(g, [dec], periode, imCfJetzt());
    if (ok) {
      g.horizont = Math.max(80, Math.min(250, Math.round(rtt + 80)));
    }
    return ok;
  }
  function imCfEmpfang(raw) {
    if (typeof raw !== 'string') return;
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    // Kompakter Positions-Frame: ['p', senderPid, [t, v, q, k]]
    if (Array.isArray(m)) {
      if (m[0] === 'p' && m.length >= 3 && Array.isArray(m[2])) {
        imCfGeistFuettern(String(m[1] || ''), m[2]);
      }
      return;
    }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'pong') {
      if (Number.isFinite(m.ts) && Number.isFinite(m.srv)) {
        imCfClockProbe(Number(m.ts), Date.now(), Number(m.srv));
        imFeinabgleich();
        imZeichnen();
      }
      return;
    }
    if (m.t === 'raum' && m.raum) {
      im.zuletztOk = Date.now();
      im.fehler = 0;
      imRaumAufnehmen(m.raum);
      return;
    }
    if (m.t === 'plan') {
      if (m.raum) imRaumAufnehmen(m.raum);
      else if (m.plan && im.raum) {
        im.raum.plan = m.plan;
        imStreckeAbgleichen(im.raum);
        imMeisterAusRaum(im.raum);
        imZeichnen();
      }
      return;
    }
    if (m.t === 'start' && m.start) {
      imCfStandbySchliessen(false);
      const raum = m.raum ? m.raum : Object.assign({}, im.raum || {}, { phase: m.phase || 'rennen', start: m.start, plan: m.plan || (im.raum && im.raum.plan) });
      const nrVor = im.rennenNr;
      const inMs = Number.isFinite(m.zeit) ? Math.max(0, m.start.at - m.zeit) : undefined;
      imRaumAufnehmen(raum, inMs !== undefined ? { inMs } : null);
      if (im.rennenNr === nrVor || !im.rennen) imStartLaedt(false);
      imCfTakte();
      return;
    }
    if (m.t === 'stand' && m.pid && m.s && im.raum) {
      const sp = (im.raum.spieler || []).find((x) => x && x.pid === String(m.pid));
      if (sp) {
        sp.s = Object.assign(sp.s || {}, m.s);
        sp.alter = 0;
        imStandCacheMerken(sp);
        imStandNachEmpfang();
      }
      return;
    }
    if (m.t === 'ende') {
      const raum = m.raum ? m.raum : Object.assign({}, im.raum || {}, { phase: 'lobby', endeNr: m.endeNr });
      imRaumAufnehmen(raum);
      return;
    }
    if (m.t === 'meister' && m.meister) {
      im.meisterStand = m.meister;
      if (m.meister.fertig && !imIstHost() && m.meister.id && m.meister.id !== im.meisterStandId) {
        im.meisterStandId = m.meister.id;
        const top = Array.isArray(m.meister.stand) && m.meister.stand[0];
        showHudToast(t('Meisterschaft beendet') + (top ? ': ' + top.n + ' (' + top.p + ' ' + t('Pkt.') + ')' : ''));
      }
      imZeichnen();
      return;
    }
    if (m.t === 'umzug_as' && m.code && !imIstHost()) {
      const zielCode = imCodeNorm(m.code);
      if (zielCode) {
        imCf.geschlossen = true;
        imZuruecksetzen('');
        imBeitreten(zielCode, 'umzug_as');
      }
      return;
    }
    if (m.t === 'raum_zu') {
      const msg = t('Der Host hat den Raum geschlossen.');
      imZuruecksetzen(msg);
      showHudToast(msg);
    }
  }

  // ---- Seite und Knoepfe ----------------------------------------------------------------------------------------
  (function imEinrichten() {
    const stil = document.createElement('style');
    stil.textContent = `
    /* v1.9.5: #im-stand ist keine schwebende Tafel mehr, sondern ein Teil des Zeitenfelds im Cockpit
       (.gt3-right > .gt3-box, unter .gt3-times): Haarlinie und Beschriftung wie die Rundenliste. */
    #im-stand[hidden] { display: none !important; }
    #im-stand { margin-top: clamp(3px, .6vw, 6px); padding-top: clamp(3px, .6vw, 6px); border-top: 1px solid var(--gt3-line);
      font-size: clamp(11px, 1.45vw, 15px); line-height: 1.25; min-width: 0; overflow: hidden; max-height: 10.5em; }
    /* Wie die Rundenliste (v0.9.31) begrenzt: ein voller Raum schneidet unten ab, statt das Cockpit zu strecken. */
    #im-stand .gt3-mp-kopf { display: flex; align-items: baseline; gap: .6em; margin-bottom: 2px; }
    #im-stand .im-stand-titel { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .gt3-box.gt3-mit-mp > .gt3-laps { display: none; }
    #im-stand table { border-collapse: collapse; width: 100%; }
    #im-stand td { padding: 0 .3em; white-space: nowrap; font-variant-numeric: tabular-nums; }
    #im-stand td:first-child { padding-left: 0; color: var(--gt3-lbl); }
    #im-stand td.im-n { max-width: 9em; overflow: hidden; text-overflow: ellipsis; }
    #im-stand td.im-n i { color: #ffb02e; font-style: normal; font-size: .8em; }
    #im-stand .im-stand-auto { color: var(--gt3-lbl); font-size: .85em; font-weight: 400; margin-left: 3px; }
    #im-stand .im-ich td { color: #3ddc84; font-weight: 700; }
    #im-stand .im-gelb { color: #ffd400; }
    #im-stand .im-stand-zw { margin-top: 3px; padding-top: 3px; border-top: 1px solid var(--gt3-line); font-size: .9em; font-variant-numeric: tabular-nums; }
    #im-stand .im-zw-z { color: #e2e8f0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #im-stand .im-zw-ok { color: #6ef09a; }
    #im-stand .im-zw-rand { color: #ffc864; }
    .im-blass { opacity: .5; }
    #sub-mp-inet .im-code-zeile { font-size: 15px; margin: 6px 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    #sub-mp-inet #im-code { font: 700 26px/1.2 monospace; letter-spacing: .18em; margin: 0 6px; }
    #sub-mp-inet #im-code-feld { text-transform: uppercase; letter-spacing: .15em; font-family: monospace; width: 8em; }
    #sub-mp-inet #im-raumname { width: 13em; }
    #sub-mp-inet #im-code-feld::placeholder { color: transparent; }
    #sub-mp-inet .im-pub-wahl, #sub-mp-inet .im-force { display: inline-flex; align-items: center; gap: 6px; }
    #sub-mp-inet .im-zwang-box { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.09); }
    #sub-mp-inet .im-zwang-kopf { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; margin-bottom: 6px; color: var(--muted); }
    #sub-mp-inet .im-zwang-liste { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; }
    #sub-mp-inet .im-force-gruppe { padding: 4px 8px; border-radius: 8px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.08); }
    #sub-mp-inet .im-ov-strecke-zeile { display: flex; align-items: center; gap: 10px; }
    #sub-mp-inet .im-ov-mini { flex: 0 0 auto; width: 76px; height: 48px; min-height: 0; display: inline-flex; align-items: center; justify-content: center; border-radius: 6px; background: #2c323d; padding: 3px; overflow: hidden; cursor: zoom-in; border: 1px solid rgba(255,255,255,.14); }
    #sub-mp-inet .im-ov-mini[hidden] { display: none; }
    #sub-mp-inet .im-ov-mini svg { width: 100%; height: 100%; display: block; }
    #sub-mp-inet .im-browser-strecke { display: inline-flex; align-items: center; gap: 8px; }
    #sub-mp-inet .im-vorher-strecke { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; font-weight: 500; color: var(--text); }
    #sub-mp-inet .im-browser-mini { flex: 0 0 auto; width: 42px; height: 28px; min-height: 0; display: inline-flex; align-items: center; justify-content: center; border-radius: 4px; background: #2c323d; padding: 2px; overflow: hidden; border: 1px solid rgba(255,255,255,.14); cursor: zoom-in; }
    #sub-mp-inet .im-browser-mini svg { width: 100%; height: 100%; display: block; }
    .im-popup-layout { max-width: 100%; max-height: 28vh; object-fit: contain; border-radius: 6px; background: #2c323d; }
    .im-popup-svg-wrap { width: min(360px, 80vw); height: min(190px, 26vh); background: #2c323d; border-radius: 8px; padding: 6px; display: flex; align-items: center; justify-content: center; margin: 0 auto; }
    .im-popup-svg-wrap svg { width: 100%; height: 100%; display: block; }
    #im-quick-popup .im-qs-dialog { width: min(640px, 95vw); max-height: 90vh; overflow-y: auto; text-align: left; }
    #im-quick-popup .im-qs-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px 14px; margin: 10px 0; }
    #im-quick-popup .im-qs-gruppe { padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.09); display: flex; flex-direction: column; gap: 6px; }
    #im-quick-popup .im-qs-gruppe h4 { margin: 0 0 2px; font-size: 11.5px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
    #im-quick-popup label.im-qs-zeile { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; }
    #im-quick-popup label.im-qs-chk { display: flex; align-items: center; gap: 7px; font-size: 13px; }
    #im-quick-popup select, #im-quick-popup input[type="number"], #im-quick-popup input[type="text"] { min-height: 36px; max-width: 150px; }
    #im-quick-popup .im-qs-knoepfe { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; margin-top: 12px; }
    #im-quick-popup .im-qs-kopf { display: flex; align-items: center; gap: 10px; justify-content: space-between; flex-wrap: wrap; }
    #sub-mp-inet .im-ich td { font-weight: 700; }
    #sub-mp-inet .im-badge { display: inline-block; font-size: 11px; padding: 2px 7px; border-radius: 10px; background: rgba(255,255,255,.1); color: var(--muted); }
    #sub-mp-inet .im-browser { margin-top: 14px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,.12); }
    #sub-mp-inet .im-browser-kopf { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
    #sub-mp-inet .im-browser-kopf h3 { margin: 0; font-size: 15px; }
    #sub-mp-inet .im-browser-tab td, #sub-mp-inet .im-browser-tab th { font-size: 12.5px; }
    #sub-mp-inet .im-phase { font-size: 11.5px; padding: 2px 6px; border-radius: 6px; background: rgba(255,255,255,.08); white-space: nowrap; }
    #sub-mp-inet .im-phase-rennen { background: rgba(46, 224, 106, .18); color: #6ef09a; }
    #sub-mp-inet .im-phase-fertig { background: rgba(255, 176, 46, .18); color: #ffc864; }
    #sub-mp-inet .im-ueberblick { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px; margin: 10px 0; }
    #sub-mp-inet .im-ov-karte { padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.09); }
    #sub-mp-inet .im-ov-k { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; opacity: .7; margin-bottom: 3px; }
    #sub-mp-inet .im-ov-v { font-size: 13px; font-weight: 600; line-height: 1.35; }
    #sub-mp-inet .im-meister { margin: 8px 0; padding: 8px 10px; border-radius: 8px; background: rgba(255, 176, 46, .1); border: 1px solid rgba(255, 176, 46, .28); }
    #sub-mp-inet .im-ms-kopf { font-size: 13px; margin-bottom: 4px; }
    #sub-mp-inet .im-ms-tab { margin: 0; }
    #sub-mp-inet .im-conn { font-size: 11.5px; padding: 1px 6px; border-radius: 6px; white-space: nowrap; }
    #sub-mp-inet .im-conn-direct { background: rgba(46, 224, 106, .18); color: #6ef09a; }
    #sub-mp-inet .im-conn-turn { background: rgba(56, 189, 248, .18); color: #7dd3fc; }
    #sub-mp-inet .im-conn-host { background: rgba(0, 163, 224, .18); color: #6ad3ff; }
    #sub-mp-inet .im-conn-connecting { background: rgba(255, 176, 46, .18); color: #ffc864; }
    #sub-mp-inet .im-conn-relay { background: rgba(255, 255, 255, .08); color: var(--muted); }
    /* v1.9.31: Raum auf Ausdruck (Name, Foto). */
    #sub-mp-inet .im-druck-kopf { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    #sub-mp-inet .im-druck-felder { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; margin-top: 8px; }
    #sub-mp-inet .im-druck-felder[hidden] { display: none; }
    #sub-mp-inet #im-druck-name { width: min(20em, 60vw); }
    #sub-mp-inet .im-foto-knopf { flex: 0 0 auto; width: 76px; height: 48px; min-height: 0; padding: 0; border-radius: 6px; overflow: hidden; background: rgba(0,0,0,.22); cursor: zoom-in; }
    #sub-mp-inet .im-foto-knopf[hidden] { display: none; }
    #sub-mp-inet .im-foto-knopf img { width: 100%; height: 100%; object-fit: cover; display: block; }
    #sub-mp-inet .im-ov-foto-info { font-size: 12px; font-weight: 400; color: var(--muted); }
    #sub-mp-inet .im-ov-v, #sub-mp-inet .im-strecke-name { overflow-wrap: anywhere; }
    #sub-mp-inet .im-druck-zeile { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 8px 0; font-size: 13px; }
    #sub-mp-inet .im-druck-zeile[hidden] { display: none; }
    #sub-mp-inet #im-opt-knopf { display: none; }
    #sub-mp-inet #im-mp-optionen { margin-left: auto; }
    /* v1.9.31 BESTELLT: "Das Multiplayermenü für Online MP soll so aufgebaut sein, dass es auf dem Handy im Quermodus gut
       navigierbar ist." Wenig Hoehe: alles Wichtige in die erste Zeile (Zurueck, Raum erstellen, Code, Optionen bzw.
       Raumcode und Verlassen), die Einstellungen eingeklappt, die Raumliste als zweizeilige Zeilen statt als Tabelle. */
    @media (orientation: landscape) and (max-height: 500px) {
      #sub-mp-inet { padding: 6px 10px; }
      #sub-mp-inet > h2 { display: none; }
      #sub-mp-inet button, #sub-mp-inet input[type="text"] { min-height: 40px; font-size: 13px; }
      #sub-mp-inet button { padding: 4px 9px; }
      #sub-mp-inet #im-zurueck { position: absolute; left: 10px; top: 6px; width: 44px; padding: 0; margin: 0; overflow: hidden; white-space: nowrap;
        font-size: 0; display: flex; align-items: center; justify-content: center; }
      #sub-mp-inet #im-zurueck::before { content: '←'; font-size: 20px; }
      #im-aussen:not([hidden]), #im-innen:not([hidden]) { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      #im-aussen::before, #im-innen::before { content: ''; order: -1; flex: 0 0 40px; height: 40px; }
      #im-aussen > .row, #im-innen > .row { display: contents; }
      #sub-mp-inet #im-opt-knopf { display: inline-block; }
      #sub-mp-inet #im-opt-knopf::after { content: ' ▾'; }
      #sub-mp-inet #im-opt-knopf[aria-expanded="true"]::after { content: ' ▴'; }
      #sub-mp-inet .im-code-wahl { font-size: 0; }
      #sub-mp-inet #im-code-feld { width: 6.8em; padding-left: 8px; padding-right: 4px; }
      #sub-mp-inet #im-code-feld::placeholder { letter-spacing: 0; text-transform: none; color: var(--muted); }
      #im-aussen .im-vor-opt, #im-aussen .im-zwang-box { order: 1; }
      #im-aussen .im-zwang-box { flex: 1 1 100%; margin: 0; padding: 4px 8px; }
      #im-aussen:not(.im-opt-auf) .im-vor-opt, #im-aussen:not(.im-opt-auf) .im-zwang-box:not(.an) { display: none; }
      #sub-mp-inet .im-force, #sub-mp-inet .im-pub-wahl { min-height: 40px; }
      #sub-mp-inet .im-zwang-liste { gap: 0 14px; }
      #sub-mp-inet .im-zwang-kopf { margin-bottom: 0; }
      #sub-mp-inet .im-druck-box { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
      #sub-mp-inet .im-druck-felder { margin-top: 0; }
      #sub-mp-inet #im-druck-name { width: 13em; }
      #sub-mp-inet .im-foto-knopf { width: 60px; height: 40px; }
      #sub-mp-inet .im-browser-mini.im-layout-btn { width: 44px; height: 40px; min-width: 40px; min-height: 40px; }
      #im-aussen .im-browser { order: 2; flex: 1 1 100%; min-width: 0; margin: 0; padding-top: 4px; }
      #sub-mp-inet .im-browser-kopf { margin: 0; justify-content: flex-start; }
      #sub-mp-inet #im-liste-info { margin-top: -10px; font-size: 11.5px; line-height: 1.2; }
      #sub-mp-inet .im-browser-kopf button { margin-left: auto; order: 2; }
      #sub-mp-inet .im-browser-tab, #sub-mp-inet .im-browser-tab tbody { display: block; margin: 0; }
      #sub-mp-inet .im-browser-tab thead { display: none; }
      #sub-mp-inet .im-browser-tab tr { display: grid; grid-template-columns: minmax(0, 1fr) auto auto auto; align-items: center; column-gap: 10px;
        min-height: 48px; padding: 3px 0; border-bottom: 1px solid var(--border); }
      #sub-mp-inet .im-browser-tab td { border: 0; padding: 0; min-width: 0; }
      #sub-mp-inet .im-browser-tab td[colspan] { grid-column: 1 / -1; }
      #sub-mp-inet .im-browser-tab td:nth-child(1) { grid-area: 1 / 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13.5px; }
      #sub-mp-inet .im-browser-tab td:nth-child(2) { grid-area: 2 / 1; }
      #sub-mp-inet .im-browser-tab td:nth-child(3) { grid-area: 2 / 2; text-align: right; }
      #sub-mp-inet .im-browser-tab td:nth-child(4) { grid-area: 2 / 3; width: 22px; text-align: right; }
      #sub-mp-inet .im-browser-tab td:nth-child(5) { grid-area: 1 / 2 / 2 / 4; text-align: right; }
      #sub-mp-inet .im-browser-tab td:nth-child(6) { display: none; }
      #sub-mp-inet .im-browser-tab td:nth-child(7) { grid-area: 1 / 4 / 3 / 5; }
      #sub-mp-inet .im-browser-tab .im-join-btn { min-width: 92px; }
      #sub-mp-inet .im-browser-strecke { display: flex; gap: 6px; }
      #sub-mp-inet .im-browser-mini { width: 32px; height: 20px; }
      #sub-mp-inet .im-strecke-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      #im-innen > .im-code-zeile { flex: 1 1 auto; margin: 0; }
      #sub-mp-inet #im-code { font-size: 22px; margin: 0 2px; }
      #im-innen > #im-plan { display: none; }
      /* Umbruch nach der ersten Zeile: "Raum verlassen" steht rechts oben, nicht neben dem Startknopf. */
      #im-innen::after { content: ''; order: 0; flex: 0 0 100%; height: 0; margin-top: -6px; }
      #im-innen > .row > button { order: 1; }
      #im-innen > .row > #im-weg { order: 0; }
      #im-innen > .im-ueberblick { order: 2; flex: 1 1 100%; margin: 0; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
      #im-innen > .im-druck-zeile { order: 3; flex: 1 1 100%; margin: 0; }
      #im-innen > .im-meister { order: 4; flex: 1 1 100%; margin: 0; }
      #im-innen > .im-lobby-tab { order: 5; flex: 1 1 100%; margin: 0; }
      #im-innen > .row > .im-force-gruppe { order: 6; flex: 1 1 100%; }
      #sub-mp-inet .im-ov-karte { padding: 5px 8px; }
      #sub-mp-inet .im-ov-v { font-size: 12px; line-height: 1.25; }
      #sub-mp-inet .im-ov-strecke-zeile { flex-wrap: wrap; gap: 4px 8px; }
      #sub-mp-inet .im-ov-strecke-zeile > .im-ov-v { flex: 1 1 7em; min-width: 0; }
      #sub-mp-inet .im-ov-mini { width: 56px; height: 36px; }
      #sub-mp-inet #im-status:not(:empty) { position: sticky; bottom: 0; z-index: 2; margin-top: 4px !important; padding: 3px 8px; background: rgba(14,16,22,.95); font-size: 12px; }
    }
    /* v1.9.5: Server und Latenz als farbiger Wert rechts in der Kopfzeile von #im-stand, keine Pille mehr.
       #vf-mp-badge (seit v1.8.266 ohnehin nie sichtbar) gibt es nicht mehr. */
    .race-mp-badge { margin-left: auto; flex: 0 0 auto; color: #e2e8f0; font-variant-numeric: tabular-nums; white-space: nowrap;
      text-transform: none; letter-spacing: .04em; }
    .race-mp-badge[hidden] { display: none; }
    .race-mp-badge.vf-mp-direct, .race-mp-badge.vf-mp-wlan { color: #6ef09a; }
    .race-mp-badge.vf-mp-turn { color: #7dd3fc; }
    .race-mp-badge.vf-mp-connecting { color: #ffc864; }
    .race-mp-badge.vf-mp-relay { color: #cbd5e1; }
    .race-mp-badge.vf-mp-host { color: #6ad3ff; }
    #on-turn-box { margin-top: 8px; border-top: 1px solid rgba(255,255,255,.08); padding-top: 6px; }
    #on-turn-box > summary { cursor: pointer; font-size: 13px; font-weight: 600; color: var(--muted); padding: 4px 0; user-select: none; }
    #on-turn-box[open] > summary { color: var(--text); margin-bottom: 4px; }
    .on-cf-ctrl { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; justify-content: flex-end; }
    .on-cf-ctrl input { width: min(260px, 52vw); }
    .on-cf-test { padding: 6px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,.18); background: rgba(255,255,255,.08); color: var(--text); font: 600 12px/1.2 system-ui, sans-serif; cursor: pointer; }
    .on-cf-test:hover { background: rgba(255,255,255,.14); }
    #on-cf-status { font-size: 12px; white-space: nowrap; }
    /* v1.8.155: Ladesymbol nach "Rennen fuer alle starten" (Knopf der Lobby und Startkachel auf FAHREN). */
    #im-start.im-laedt::before, #fa-start.im-laedt #fa-start-titel::before { content: ''; display: inline-block; width: .9em; height: .9em;
      margin-right: .45em; vertical-align: -.1em; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%;
      animation: im-dreh .8s linear infinite; }
    #im-start.im-laedt { cursor: progress; opacity: .85; }
    #fa-start.im-laedt { cursor: progress; }
    @keyframes im-dreh { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { #im-start.im-laedt::before, #fa-start.im-laedt #fa-start-titel::before { animation-duration: 2.4s; } }`;
    document.head.appendChild(stil);
    // v1.9.5: #im-stand steht im Markup des Cockpits (Zeitenfeld), #vf-mp-badge entfaellt (kein Overlay mehr).
    const kn = (id, fn) => { const b = $(id); if (b) b.addEventListener('click', fn); };
    imDruckEinrichten();
    // v1.9.31 BESTELLT: "die anderen Menüs sollen nur über das Multiplayer-Optionen-Submenü erreichbar sein."
    kn('im-mp-optionen', () => konsoleZeige('options', 'opt-zwei'));
    kn('im-neu', () => imQuickPopupOeffnen('neu'));
    kn('im-in-quick', () => imQuickPopupOeffnen('raum'));
    kn('im-ov-strecke-mini', () => { const st = im.raum ? imPlanSt(im.raum.plan) : imMenueStrecke(); if (st && typeof imLayoutGross === 'function') imLayoutGross(st); });
    kn('im-st-wechsel-btn', () => {
      if (!im.an || !im.raum || imIstHost()) return;
      im.stAbgelehnt = '';
      imStreckeUebernehmen(im.raum.plan, true, { mitAusdruck: true });
      imInfoLokalNachziehen();
      imZeichnen();
      showHudToast(t('Strecke des Hosts übernommen'));
    });
    const vorStEl = $('im-vorher-strecke');
    if (vorStEl) vorStEl.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-im-layout-vorher]') : null;
      if (btn && typeof imLayoutGross === 'function') imLayoutGross(imMenueStrecke());
    });
    kn('im-bei', () => imBeitreten());
    kn('im-weg', () => imVerlassen());
    kn('im-p2p-neu', () => imP2pNeuVerbinden(false));
    kn('im-start', () => { if (imKannLaufendemBeitreten()) imLaufendemRennenBeitreten(); else imStartFuerAlle(); });
    kn('im-zuschauen', () => imZuschauenStarten());
    kn('im-drohne-zuschauen', () => imDrohneZuschauenStarten());
    kn('im-ende', () => imEndeFuerAlle());
    if (typeof i18nOnLangChange === 'function') i18nOnLangChange(() => imZeichnen());
    kn('im-liste-neu', () => {
      if (imCfUrl()) imCf.wsBlockiertBis = 0;
      imBrowser.fehler = '';
      imBrowserLadeFensterStarten();
      imBrowserZeichnen(imBrowser.raeume);
      imBrowserLaden();
    });
    kn('im-meister-knopf', () => { if (typeof meisterOeffnen === 'function') meisterOeffnen(); });
    kn('im-code-kopieren', () => { try { navigator.clipboard.writeText(im.code); showHudToast(t('Kopiert')); } catch (e) { /* egal */ } });
    kn('im-erkl-knopf', (e) => { e.stopPropagation(); if (typeof optInfoOeffnen === 'function') optInfoOeffnen(t('Internet Multiplayer'), imErklHtml()); });
    const listeEl = $('im-liste');
    if (listeEl) listeEl.addEventListener('click', (e) => {
      const lBtn = e.target && e.target.closest ? e.target.closest('.im-layout-btn') : null;
      if (lBtn && typeof imLayoutGross === 'function') {
        e.stopPropagation();
        imLayoutGross({ c: lBtn.dataset.imLayoutCode || '', f: lBtn.dataset.imLayoutFrei || '', n: lBtn.dataset.imLayoutName || '', m: lBtn.dataset.imLayoutFrei ? 'v' : 'r' });
        return;
      }
      const btn = e.target && e.target.closest ? e.target.closest('.im-join-btn') : null;
      if (btn && btn.dataset.imCode) imBeitreten(btn.dataset.imCode, btn.dataset.imQuelle || '');
    });
    const feld = $('im-code-feld');
    if (feld) feld.addEventListener('keydown', (e) => { if (e.key === 'Enter') imBeitreten(); });
    ['race-mode', 'race-limit', 'race-wx-start', 'race-wx-change', 'race-flying', 'race-pit-required', 'race-pit-penalty',
     'race-ramm-ab', 'race-ramm-strafe', 'race-pit-tempo', 'race-fehlles-ungueltig',
     'race-fuel-start', 'race-auto-gelb', 'setting-crash-damage', 'setting-crash-schaden',
     'setting-fuel-drain', 'setting-tyres'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('change', imPlanGeaendert);
    });
    IM_ZWANG_PAARE.forEach(([vorId, inId]) => {
      [vorId, inId].forEach((id) => {
        const el = $(id);
        if (el) el.addEventListener('change', () => { imZwangSyncVon(id); imPlanGeaendert(); });
      });
    });
    document.addEventListener('visibilitychange', () => imBrowserTakt());
    // v1.8.175/v1.8.183: Wenn der Host den Tab/die App schliesst, Raum per keepalive-POST schliessen, damit er nicht im Browser haengt.
    const hostWegBeimSchliessen = () => {
      if (!im.an || !imIstHost() || !im.code || !im.pid || !im.tok) return;
      if (imCf.aktiv && imCf.url) {
        imCfStandbySchliessen(true);
        imCfSenden({ t: 'weg' });
        const cfBody = JSON.stringify({ pid: im.pid, tok: im.tok });
        const cfLeave = imCf.url + '/rooms/' + encodeURIComponent(im.code) + '/leave';
        try {
          fetch(cfLeave, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: cfBody, keepalive: true, cache: 'no-store' }).catch(() => {});
        } catch (e) {
          try { if (navigator.sendBeacon) navigator.sendBeacon(cfLeave, cfBody); } catch (x) { /* egal */ }
        }
        return;
      }
      const body = JSON.stringify({ art: 'raum', a: 'weg', code: im.code, pid: im.pid, tok: im.tok });
      try {
        fetch(imUrl(), { method: 'POST', body, keepalive: true, cache: 'no-store' }).catch(() => {});
      } catch (e) {
        try { if (navigator.sendBeacon) navigator.sendBeacon(imUrl(), body); } catch (x) { /* egal */ }
      }
    };
    window.addEventListener('pagehide', hostWegBeimSchliessen);
    window.addEventListener('beforeunload', hostWegBeimSchliessen);
    // Neu geladen oder kurz weg: mit der gemerkten Kennung weiter (hoechstens 15 min alt, nur mit Zustimmung).
    setTimeout(() => {
      try { if (navigator.webdriver) return; } catch (e) { /* egal */ }
      const alt = imGemerkt();
      if (!alt || !alt.code || !imZugestimmt() || Date.now() - (alt.at || 0) > 15 * 60000) return;
      if (alt.cf && imCfUrlNorm(alt.cf)) {
        const u = imCfUrlNorm(alt.cf);
        imCfFetch(u, '/rooms/' + encodeURIComponent(alt.code) + '/join', {
          method: 'POST',
          body: JSON.stringify({ pid: alt.pid, tok: alt.tok, info: imInfo() })
        }).then((j) => {
          if (j && j.ok) { imBeitretenFertig(j, u); imStatus(t('Wieder im Raum.')); }
          else { try { localStorage.removeItem(IM_RAUM_STORE); } catch (e) { /* egal */ } }
        }).catch(() => {});
        return;
      }
      im.an = true; im.code = alt.code; im.pid = alt.pid; im.tok = alt.tok; im.name = imNameLesen(); im.endeNr = -1;
      imStatus(t('Wieder im Raum.'));
      imTaktPlanen(500);
    }, 4000);
    // v1.8.183: EU-Mehrspieler-Server URL (Cloudflare Workers + EU Durable Objects) unter Optionen > Online.
    const cfUrlEl = $('on-cf-url'), cfTestEl = $('on-cf-test'), cfStEl = $('on-cf-status');
    if (cfUrlEl) {
      cfUrlEl.value = imCfUrl();
      const speichernCf = () => {
        const roh = String(cfUrlEl.value || '').trim();
        const norm = imCfUrlSetzen(roh);
        if (cfStEl) {
          if (roh && !norm) { cfStEl.textContent = t('Ungültige URL'); cfStEl.style.color = 'var(--bad)'; }
          else { cfStEl.textContent = ''; cfStEl.style.color = ''; }
        }
      };
      cfUrlEl.addEventListener('change', speichernCf);
      cfUrlEl.addEventListener('blur', speichernCf);
    }
    if (cfTestEl) {
      cfTestEl.addEventListener('click', async () => {
        const ziel = cfUrlEl ? cfUrlEl.value : imCfUrl();
        if (cfUrlEl) imCfUrlSetzen(ziel);
        if (cfStEl) { cfStEl.textContent = t('Prüfe …'); cfStEl.style.color = ''; }
        const res = await imCfHealthPruefen(ziel);
        if (cfStEl) {
          if (res.ok) {
            cfStEl.textContent = t('EU-Server') + ' · ' + res.rtt + ' ms';
            cfStEl.style.color = '#6ef09a';
          } else {
            cfStEl.textContent = res.fehler || t('Nicht erreichbar');
            cfStEl.style.color = 'var(--bad)';
          }
        }
      });
    }
    // v1.8.179: Optionale lokale TURN-Felder unter Optionen > Online (nie an andere Spieler gesendet).
    const tUrl = $('on-turn-url'), tUser = $('on-turn-user'), tPass = $('on-turn-pass');
    if (tUrl || tUser || tPass) {
      const cfg = imTurnLaden();
      if (tUrl) tUrl.value = cfg.url;
      if (tUser) tUser.value = cfg.user;
      if (tPass) tPass.value = cfg.pass;
      const speichern = () => imTurnSpeichern({
        url: tUrl ? tUrl.value : '',
        user: tUser ? tUser.value : '',
        pass: tPass ? tPass.value : ''
      });
      [tUrl, tUser, tPass].forEach((el) => { if (el) el.addEventListener('change', speichern); });
    }
    imZeichnen();
  })();

  // ---- Schnelleinstellungen beim Raumerstellen & in der Lobby (WIP) -----------------------------------------
  var imQuickZweck = 'neu';
  function imQuickPopupOffen() {
    const f = $('im-quick-popup');
    return !!(f && !f.hidden);
  }
  function imQuickPopupZu() {
    const f = $('im-quick-popup');
    if (!f || f.hidden) return false;
    f.hidden = true;
    if (typeof menuNavEnsureContext === 'function') { menuNavEnsureContext(); menuNavRender(); }
    return true;
  }
  function imQuickLimitAktualisieren(f) {
    if (!f) return;
    const modEl = $('im-qs-modus');
    const limEl = $('im-qs-limit');
    const lblEl = $('im-qs-limit-lbl');
    const m = modEl ? modEl.value : 'laps';
    if (!limEl || !lblEl) return;
    if (m === 'practice') {
      lblEl.textContent = t('Länge (unendlich)');
      limEl.value = '0';
      limEl.disabled = true;
    } else if (m === 'knockout') {
      lblEl.textContent = t('Leben');
      limEl.value = '3';
      limEl.disabled = true;
    } else if (m === 'laps') {
      lblEl.textContent = t('Runden');
      limEl.disabled = false;
      if (!(parseInt(limEl.value, 10) >= 1)) limEl.value = '10';
    } else if (m === 'derby') {
      lblEl.textContent = t('Kills');
      limEl.disabled = false;
      if (!(parseInt(limEl.value, 10) >= 1)) limEl.value = '1';
    } else {
      lblEl.textContent = t('Minuten');
      limEl.disabled = false;
      if (!(parseInt(limEl.value, 10) >= 1)) limEl.value = '5';
    }
  }
  function imQuickFgOptionen(virt) {
    if (virt && typeof VF_HANDLING_MODI !== 'undefined' && Array.isArray(VF_HANDLING_MODI)) {
      return VF_HANDLING_MODI.map((m) => [m.id, t(m.name)]);
    }
    const ids = (typeof PRESETS_REIHENFOLGE !== 'undefined' && Array.isArray(PRESETS_REIHENFOLGE))
      ? PRESETS_REIHENFOLGE.filter((id) => !(typeof PRESETS !== 'undefined' && PRESETS[id] && PRESETS[id].nurOptionen))
      : ['arcade', 'simplus', 'propacejka', 'librecorsa'];
    const out = ids.map((id) => [id, typeof window.__presetLabel === 'function' ? t(window.__presetLabel(id)) : id]);
    out.push(['eigen', t('Eigene Abstimmung')]);
    return out;
  }
  function imQuickStufenOptionen(virt) {
    if (virt && typeof VF_SPRIT_STUFEN !== 'undefined') {
      return VF_SPRIT_STUFEN.map((s) => [s.id, t(s.name)]);
    }
    return [['0', t('Aus')], ['0.5', '0,5x'], ['1', '1x'], ['2', '2x']];
  }
  function imQuickPopupZeichnen(f) {
    const virt = imVirtuell();
    const druck = !virt && (imQuickZweck === 'raum' ? !!(im.druck) : !!(imDruckVorwahl()));
    const st = imQuickZweck === 'raum' && im.raum ? imPlanSt(im.raum.plan) : imMenueStrecke();
    const z = imZwangLesen();
    const aktMode = typeof raceMode !== 'undefined' ? raceMode : 'practice';
    const aktLim = aktMode === 'practice' ? 0 : (typeof raceLimit !== 'undefined' ? raceLimit : 5);
    const aktFg = virt ? (typeof vfHandling === 'function' ? vfHandling() : 'gt3')
      : ((typeof window.__presetActive === 'function' && window.__presetActive()) || 'eigen');
    const aktSpr = virt ? (typeof vfSpritStufe === 'function' ? vfSpritStufe().id : 'eins')
      : (String(($('setting-fuel-drain') && Number($('setting-fuel-drain').value) > 0) ? (Number($('setting-fuel-drain').value) >= 1.5 ? '2' : (Number($('setting-fuel-drain').value) <= 0.7 ? '0.5' : '1')) : '0'));
    const aktRei = virt ? (typeof vfReifenStufe === 'function' ? vfReifenStufe().id : 'eins')
      : (String(($('setting-tyres') && Number($('setting-tyres').value) > 0) ? (Number($('setting-tyres').value) >= 1.5 ? '2' : (Number($('setting-tyres').value) <= 0.7 ? '0.5' : '1')) : '0'));
    const aktSch = !!($('setting-crash-damage') && $('setting-crash-damage').checked && $('setting-crash-schaden') && $('setting-crash-schaden').checked);
    const aktFehlles = !!($('race-fehlles-ungueltig') && $('race-fehlles-ungueltig').checked);
    const aktRammAb = String(typeof rammAb === 'function' ? rammAb() : 2);
    const aktRammS = String(typeof rammStrafeS === 'function' ? rammStrafeS() : 5);
    const aktPit = String(typeof racePitRequired !== 'undefined' ? racePitRequired : 0);
    const aktPitS = String(typeof racePitPenaltyS !== 'undefined' ? racePitPenaltyS : 10);
    const rnameVal = imQuickZweck === 'raum' && im.raum ? (im.raum.rname || '') : (($('im-raumname') && $('im-raumname').value) || '');
    const pubVal = imQuickZweck === 'raum' && im.raum ? (im.raum.pub !== false) : !($('im-pub') && !$('im-pub').checked);

    const istOwMp = !!(st && st.f === 'costa_corsa');
    const istFlug = !!(st && (st.f === 'flugplatz' || st.f === 'autobahn')) || istOwMp;
    const modi = istFlug ? [['practice', t('Training')]] : [
      ['practice', t('Training')],
      ['qualifying', t('Qualifying')],
      ['laps', t('Runden')],
      ['endurance', t('Endurance')],
    ];
    if (!virt && !istFlug) modi.push(['knockout', t('NPC Knockout')]);
    if (druck && !istFlug) modi.push(['derby', t('Demolition Derby')]);
    const optHtml = (arr, sel) => arr.map(([v, l]) => '<option value="' + imEsc(v) + '"' + (String(v) === String(sel) ? ' selected' : '') + '>' + imEsc(l) + '</option>').join('');
    const mini = st && !st.d ? imStreckeVorschauHtml(st) : '';
    const bahnVerfuegbar = !virt && !druck;

    f.innerHTML = '<div class="k-pause-dialog im-qs-dialog">'
      + '<div class="im-qs-kopf"><h3>' + imEsc(t('Schnelleinstellungen')) + ' <span class="wip-tag">WIP</span></h3>'
      + (mini ? '<button type="button" class="im-browser-mini im-layout-btn" id="im-qs-st-btn" aria-label="' + imEsc(t('Streckenlayout vergrößern')) + '">' + mini + '</button>' : '')
      + '</div>'
      + (imQuickZweck === 'neu'
          ? '<div class="im-qs-gruppe" style="margin-top:8px">'
            + '<label class="im-qs-zeile"><span>' + imEsc(t('Raumname')) + '</span><input type="text" id="im-qs-rname" maxlength="24" autocomplete="off" value="' + imEsc(rnameVal) + '"></label>'
            + '<label class="im-qs-chk"><input type="checkbox" id="im-qs-pub"' + (pubVal ? ' checked' : '') + '> ' + imEsc(t('Öffentlich')) + '</label>'
            + '</div>'
          : '')
      + '<div class="im-qs-grid">'
        + '<div class="im-qs-gruppe"><h4>' + imEsc(t('Rennen & Länge')) + '</h4>'
          + '<label class="im-qs-zeile"><span>' + imEsc(t('Renntyp')) + '</span><select id="im-qs-modus">' + optHtml(modi, modi.some((x) => x[0] === aktMode) ? aktMode : 'practice') + '</select></label>'
          + '<label class="im-qs-zeile"><span id="im-qs-limit-lbl">' + imEsc(t('Länge')) + '</span><input type="number" id="im-qs-limit" min="0" max="120" step="1" value="' + imEsc(String(aktLim)) + '"></label>'
          + '<label class="im-qs-zeile"><span>' + imEsc(t('Fahrgefühl')) + '</span><select id="im-qs-fg">' + optHtml(istOwMp ? [['librecorsa', t('Simulation')]] : imQuickFgOptionen(virt), istOwMp ? 'librecorsa' : aktFg) + '</select></label>'
        + '</div>'
        + '<div class="im-qs-gruppe"><h4>' + imEsc(t('Für alle erzwingen')) + '</h4>'
          + '<label class="im-qs-chk"><input type="checkbox" id="im-qs-zw-fg"' + (z.fg ? ' checked' : '') + '> ' + imEsc(t('Fahrgefühl')) + '</label>'
          + (istOwMp ? '' : '<label class="im-qs-chk"><input type="checkbox" id="im-qs-zw-spr"' + (z.spr ? ' checked' : '') + '> ' + imEsc(t('Spritverbrauch')) + '</label>')
          + (istOwMp ? '' : '<label class="im-qs-chk"><input type="checkbox" id="im-qs-zw-rei"' + (z.rei ? ' checked' : '') + '> ' + imEsc(t('Reifenverschleiß')) + '</label>')
          + '<label class="im-qs-chk"><input type="checkbox" id="im-qs-zw-sch"' + (z.sch ? ' checked' : '') + '> ' + imEsc(t('Schaden')) + '</label>'
          + (virt ? '<label class="im-qs-chk"><input type="checkbox" id="im-qs-zw-umg"' + (z.umg ? ' checked' : '') + '> ' + imEsc(t('Streckenumgebung')) + '</label>' : '')
          + '<label class="im-qs-chk"><input type="checkbox" id="im-qs-zw-auto"' + (z.auto ? ' checked' : '') + '> ' + imEsc(t('Fahrzeug')) + '</label>'
        + '</div>'
        + '<div class="im-qs-gruppe"><h4>' + imEsc(t('Verbrauch & Schaden')) + '</h4>'
          + (istOwMp ? '' : '<label class="im-qs-zeile"><span>' + imEsc(t('Spritverbrauch')) + '</span><select id="im-qs-spr">' + optHtml(imQuickStufenOptionen(virt), aktSpr) + '</select></label>')
          + (istOwMp ? '' : '<label class="im-qs-zeile"><span>' + imEsc(t('Reifenverschleiß')) + '</span><select id="im-qs-rei">' + optHtml(imQuickStufenOptionen(virt), aktRei) + '</select></label>')
          + '<label class="im-qs-chk"><input type="checkbox" id="im-qs-sch"' + (aktSch ? ' checked' : '') + '> ' + imEsc(t('Schaden')) + '</label>'
        + '</div>'
        + '<div class="im-qs-gruppe"><h4>' + imEsc(t('Strafen')) + '</h4>'
          + (bahnVerfuegbar ? '<label class="im-qs-chk"><input type="checkbox" id="im-qs-fehlles"' + (aktFehlles ? ' checked' : '') + '> ' + imEsc(t('Abseits-Strafen & Rundenprüfung')) + '</label>' : '')
          + '<label class="im-qs-zeile"><span>' + imEsc(t('Rammer-Strafe')) + '</span><select id="im-qs-ramm-ab">'
            + optHtml([['0', t('Aus')], ['1', '1×'], ['2', '2×'], ['3', '3×'], ['4', '4×'], ['5', '5×']], aktRammAb) + '</select></label>'
          + '<label class="im-qs-zeile"><span>' + imEsc(t('Dauer Rammstrafe (s)')) + '</span><select id="im-qs-ramm-s">'
            + optHtml([['3', '3 s'], ['5', '5 s'], ['10', '10 s'], ['15', '15 s'], ['20', '20 s']], aktRammS) + '</select></label>'
          + '<label class="im-qs-zeile"><span>' + imEsc(t('Pflichtboxenstopps')) + '</span><select id="im-qs-pit">'
            + optHtml([['0', t('keine')], ['1', '1'], ['2', '2'], ['3', '3']], aktPit) + '</select></label>'
          + '<label class="im-qs-zeile"><span>' + imEsc(t('Stopp-Strafe (s)')) + '</span><input type="number" id="im-qs-pit-s" min="0" max="300" step="1" value="' + imEsc(aktPitS) + '"></label>'
        + '</div>'
      + '</div>'
      + '<div class="im-qs-knoepfe">'
        + '<button type="button" id="im-qs-abbr">' + imEsc(t('Abbrechen')) + '</button>'
        + '<button type="button" class="primary" id="im-qs-ok">' + imEsc(imQuickZweck === 'raum' ? t('Übernehmen') : t('Raum erstellen')) + '</button>'
      + '</div></div>';

    const modEl = $('im-qs-modus');
    if (modEl) modEl.addEventListener('change', () => imQuickLimitAktualisieren(f));
    imQuickLimitAktualisieren(f);
    const stBtn = $('im-qs-st-btn');
    if (stBtn && st) stBtn.addEventListener('click', () => { if (typeof imLayoutGross === 'function') imLayoutGross(st); });
    const abBtn = $('im-qs-abbr');
    if (abBtn) abBtn.addEventListener('click', () => imQuickPopupZu());
    const okBtn = $('im-qs-ok');
    if (okBtn) okBtn.addEventListener('click', () => imQuickUebernehmen(f));
  }
  function imQuickUebernehmen(f) {
    const virt = imVirtuell();
    // 1. Renntyp & Laenge (Training immer 0 = unendlich)
    const modus = ($('im-qs-modus') && $('im-qs-modus').value) || 'practice';
    const limRoh = parseInt(($('im-qs-limit') && $('im-qs-limit').value) || '0', 10) || 0;
    const limit = modus === 'practice' ? 0 : (modus === 'knockout' ? 3 : Math.max(1, limRoh));
    chSetzen('race-mode', modus);
    chSetzen('race-limit', limit);
    if (typeof raceMode !== 'undefined') raceMode = modus;
    if (typeof raceLimit !== 'undefined') raceLimit = limit;

    // 2. Fahrgefuehl ZUERST anwenden (weil echte Presets Verbrauch/Schaden ueberschreiben wuerden)
    const stQ = imQuickZweck === 'raum' && im.raum ? imPlanSt(im.raum.plan) : imMenueStrecke();
    const istOwQ = !!(stQ && stQ.f === 'costa_corsa');
    const fg = ($('im-qs-fg') && $('im-qs-fg').value) || '';
    if (virt) {
      if (!istOwQ && fg && typeof vfHandlingSetzen === 'function') vfHandlingSetzen(fg);
    } else if (fg && fg !== 'eigen' && typeof applyPreset === 'function') {
      try { applyPreset(fg); } catch (e) { /* eigene Abstimmung */ }
    }

    // 3. Verbrauch & Schaden danach gezielt setzen
    const sprVal = ($('im-qs-spr') && $('im-qs-spr').value) || '0';
    const reiVal = ($('im-qs-rei') && $('im-qs-rei').value) || '0';
    const schAn = !!($('im-qs-sch') && $('im-qs-sch').checked);
    if (virt) {
      if (!istOwQ) {
        try { if (typeof VF_SPRIT_STORE !== 'undefined') localStorage.setItem(VF_SPRIT_STORE, sprVal); } catch (e) { /* privat */ }
        try { if (typeof VF_REIFEN_STORE !== 'undefined') localStorage.setItem(VF_REIFEN_STORE, reiVal); } catch (e) { /* privat */ }
      }
    } else {
      const fd = $('setting-fuel-drain');
      if (fd) { fd.value = sprVal; fd.dispatchEvent(new Event('input', { bubbles: true })); fd.dispatchEvent(new Event('change', { bubbles: true })); }
      const ty = $('setting-tyres');
      if (ty) { ty.value = reiVal; ty.dispatchEvent(new Event('input', { bubbles: true })); ty.dispatchEvent(new Event('change', { bubbles: true })); }
    }
    chSetzen('setting-crash-damage', schAn);
    chSetzen('setting-crash-schaden', schAn);

    // 4. Strafen
    if ($('im-qs-fehlles') && $('race-fehlles-ungueltig')) chSetzen('race-fehlles-ungueltig', !!$('im-qs-fehlles').checked);
    if ($('im-qs-ramm-ab')) chSetzen('race-ramm-ab', $('im-qs-ramm-ab').value);
    if ($('im-qs-ramm-s')) chSetzen('race-ramm-strafe', $('im-qs-ramm-s').value);
    if ($('im-qs-pit')) chSetzen('race-pit-required', $('im-qs-pit').value);
    if ($('im-qs-pit-s')) {
      const ps = Math.max(0, Math.min(300, parseInt($('im-qs-pit-s').value, 10) || 0));
      chSetzen('race-pit-penalty', String(ps));
      if (typeof racePitPenaltyS !== 'undefined') racePitPenaltyS = ps;
    }

    // 5. Einstellungszwaenge synchron auf vor/innen setzen
    const zwMap = {
      fg: 'im-qs-zw-fg', spr: 'im-qs-zw-spr', rei: 'im-qs-zw-rei',
      sch: 'im-qs-zw-sch', umg: 'im-qs-zw-umg', auto: 'im-qs-zw-auto'
    };
    IM_ZWANG_PAARE.forEach(([vorId, inId, key]) => {
      const qEl = $(zwMap[key]);
      if (!qEl) return;
      if ($(vorId)) $(vorId).checked = !!qEl.checked;
      if ($(inId)) $(inId).checked = !!qEl.checked;
    });

    // 6. Raumname & Oeffentlich
    if (imQuickZweck === 'neu') {
      if ($('im-qs-rname') && $('im-raumname')) $('im-raumname').value = $('im-qs-rname').value.trim().slice(0, 24);
      if ($('im-qs-pub') && $('im-pub')) $('im-pub').checked = !!$('im-qs-pub').checked;
      imQuickPopupZu();
      imErstellen();
    } else {
      imQuickPopupZu();
      imPlanGeaendert();
      imZeichnen();
    }
  }
  function imQuickPopupOeffnen(zweck) {
    imQuickZweck = zweck === 'raum' ? 'raum' : 'neu';
    let f = $('im-quick-popup');
    if (!f) {
      f = document.createElement('div');
      f.className = 'k-pause vf-gp';
      f.id = 'im-quick-popup';
      f.hidden = true;
      f.setAttribute('role', 'dialog');
      f.setAttribute('aria-modal', 'true');
      f.setAttribute('data-i18n-skip', '');
      f.addEventListener('click', (e) => { if (e.target === f) imQuickPopupZu(); });
      document.body.appendChild(f);
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && imQuickPopupOffen()) { e.preventDefault(); e.stopImmediatePropagation(); imQuickPopupZu(); }
      }, true);
      if (typeof i18nOnLangChange === 'function') i18nOnLangChange(() => { if (imQuickPopupOffen()) imQuickPopupZeichnen(f); });
    }
    imQuickPopupZeichnen(f);
    f.hidden = false;
    if (typeof menuNavEnsureContext === 'function') { menuNavEnsureContext(); menuNavRender(); }
    return true;
  }
