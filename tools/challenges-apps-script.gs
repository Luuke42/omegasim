/**
 * @OnlyCurrentDoc
 *
 * OmegaSim Challenges: Online-Bestenliste als Google Sheet (Apps Script Web-App).
 *
 * BERECHTIGUNG: Die Zeile @OnlyCurrentDoc oben beschränkt das Skript auf DIESES eine Sheet,
 * in dem es steckt. Google fragt dann nur nach "Tabellen ansehen und verwalten, in denen
 * diese App installiert ist", nicht nach allen Tabellen des Kontos.
 *
 * EINRICHTEN (einmal, etwa 5 Minuten):
 *  1. https://sheets.new öffnen (neues Google Sheet). Name z. B. "OmegaSim Challenges".
 *  2. Menü Erweiterungen > Apps Script. Den Inhalt von Code.gs durch diese Datei ersetzen,
 *     speichern (Disketten-Symbol).
 *  3. Oben rechts "Bereitstellen" > "Neue Bereitstellung" > Zahnrad > "Web-App".
 *       Beschreibung:    OmegaSim Challenges
 *       Ausführen als:   Ich
 *       Zugriff:         Jeder
 *     "Bereitstellen" klicken, Google fragt nach Berechtigungen: dein Konto wählen,
 *     "Erweitert" > "Zu OmegaSim Challenges (unsicher) wechseln" > "Zulassen".
 *     (Die Warnung kommt, weil das Skript nicht von Google geprüft ist. Dank @OnlyCurrentDoc
 *     bekommt es nur Zugriff auf dieses eine Sheet. Steht im Dialog "alle deine Tabellen",
 *     fehlt die Zeile @OnlyCurrentDoc ganz oben: dann abbrechen und die Datei neu einfügen.)
 *  4. Die angezeigte Web-App-URL kopieren (endet auf /exec).
 *  5. In OmegaSim: Challenges > Online > "Adresse der Web-App" einfügen, Namen eintragen,
 *     "Verbindung testen". Fertig.
 *
 * Das Blatt "Zeiten" legt das Skript beim ersten Eintrag selbst an. Jede Zeile ist ein Lauf.
 * Ebenso (v1.3.15) das Blatt "Strecken" fuer die Zeiten eigener Strecken.
 * Einträge löschen oder korrigieren geht direkt im Sheet.
 *
 * INTERNET-MEHRSPIELER (v1.8.105): Aktionen mit art 'raum' (Block RAUM). Raeume und Staende liegen nur im
 * CacheService (1 h), nie im Sheet; keine IP, keine Geraetekennung.
 *
 * ÄNDERUNGEN AM SKRIPT: nach dem Speichern "Bereitstellen" > "Bereitstellungen verwalten" >
 * Stift > Version "Neue Version" > "Bereitstellen". Die URL bleibt dieselbe.
 */

const BLATT = 'Zeiten';
// v1.6.56: "fahrt" ('virtuell' oder leer = echt) und "fahrgefuehl" (Handling der virtuellen Fahrt) hinten angehaengt;
// ein vorhandenes Blatt bekommt die Kopfzellen beim ersten Eintrag nachgetragen (kopfErgaenzen).
const KOPF = ['zeitpunkt', 'challenge', 'modus', 'preset', 'zeit_ms', 'runden_ms', 'auto', 'fahrer', 'geraet', 'version', 'fahrt', 'fahrgefuehl'];
function kopfErgaenzen(sh, kopf) {
  const n = sh.getLastColumn();
  const ist = n ? sh.getRange(1, 1, 1, n).getValues()[0].map((x) => String(x)) : [];
  kopf.forEach((name, i) => { if (ist[i] !== name && ist.indexOf(name) < 0) sh.getRange(1, i + 1).setValue(name); });
}
// v2.1.39: Zeitstempel je Tag anonymisieren (nur Kalendertag YYYY-MM-DD in UTC, keine Uhrzeit).
function tagAnonym(wert) {
  if (typeof wert === 'string') {
    const m = wert.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
  }
  const d = wert instanceof Date ? wert : new Date(wert === undefined || wert === null || wert === '' ? Date.now() : wert);
  if (!isFinite(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}
function tagAnonymMs(wert) {
  const iso = tagAnonym(wert);
  const p = iso.split('-').map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2]);
}
function virtuellAngabe(d) { return d && d.fahrt === 'virtuell' ? 'virtuell' : ''; }
// id -> Runden im Rennen und Mindestrundenzeit in ms. Die App rechnet Streckenlaenge geteilt
// durch 2,5 m/s - rund 50 % ueber dem gemessenen Hoechsttempo der Autos (1,64 m/s) - und
// verwirft schnellere Runden selbst (72-challenges.js, chMinRundeMs). Hier stehen die Werte
// um gut 2 % darunter, damit das Sheet nie eine Runde ablehnt, die die App knapp zaehlt.
// v0.8.44: alle 80 Wochenstrecken (72-challenges.js, CH_KATALOG), 4 % unter der App.
const CHALLENGES = {
  'wa01-imolina': { runden: 12, min: 1220 },
  'wa02-zandwoorde': { runden: 12, min: 1810 },
  'wa03-hockenhain': { runden: 12, min: 1810 },
  'wa04-brandsby': { runden: 12, min: 1550 },
  'wa05-oultonia': { runden: 12, min: 1380 },
  'wa06-magnycour': { runden: 12, min: 1810 },
  'wa07-estorilla': { runden: 12, min: 1520 },
  'wa08-jerezito': { runden: 12, min: 1680 },
  'wa09-assenburg': { runden: 12, min: 1850 },
  'wa10-mugellino': { runden: 12, min: 1550 },
  'wa11-donningham': { runden: 12, min: 1850 },
  'wa12-knockhilly': { runden: 12, min: 1810 },
  'wa13-zolderen': { runden: 12, min: 1850 },
  'wa14-oscherlingen': { runden: 12, min: 1810 },
  'wa15-sachsenried': { runden: 12, min: 1710 },
  'wa16-anderstrup': { runden: 12, min: 1810 },
  'wa17-hungarella': { runden: 12, min: 1850 },
  'wa18-misanello': { runden: 12, min: 1680 },
  'wa19-kyalamo': { runden: 12, min: 1850 },
  'wa20-salzbergring': { runden: 12, min: 1810 },
  oval: { runden: 10, min: 2010 },
  schlange: { runden: 8, min: 2310 },
  'wb03-interlagoa': { runden: 10, min: 2310 },
  'wb04-montrealle': { runden: 10, min: 1980 },
  'wb05-barcelonetta': { runden: 10, min: 2140 },
  'wb06-castelletto': { runden: 10, min: 1980 },
  'wb07-sepangga': { runden: 10, min: 1980 },
  'wb08-fujimoro': { runden: 10, min: 2310 },
  'wb09-laguna-sekka': { runden: 10, min: 2310 },
  'wb10-watkins-dale': { runden: 10, min: 2140 },
  'wb11-road-atlantica': { runden: 10, min: 2310 },
  'wb12-sebringa': { runden: 10, min: 2140 },
  'wb13-daytonella': { runden: 10, min: 2140 },
  'wb14-bathursta': { runden: 10, min: 2140 },
  'wb15-phillip-isle': { runden: 10, min: 1980 },
  'wb16-portimanta': { runden: 10, min: 2140 },
  'wb17-aragonita': { runden: 10, min: 2310 },
  'wb18-shanghaio': { runden: 10, min: 2310 },
  'wb19-istanbella': { runden: 10, min: 2310 },
  'wb20-losaya': { runden: 10, min: 2310 },
  kehre: { runden: 8, min: 2290 },
  'wc02-macaolo': { runden: 8, min: 2760 },
  'wc03-bakuna': { runden: 8, min: 2130 },
  'wc04-singaporta': { runden: 8, min: 2760 },
  'wc05-long-beacho': { runden: 8, min: 2760 },
  'wc06-adelaina': { runden: 8, min: 2430 },
  'wc07-pauvilla': { runden: 8, min: 2590 },
  'wc08-detroita': { runden: 8, min: 2760 },
  'wc09-jeddara': { runden: 8, min: 2130 },
  'wc10-norisburg': { runden: 8, min: 2760 },
  'wc11-villa-reala': { runden: 8, min: 2760 },
  'wc12-surfers-parada': { runden: 8, min: 2260 },
  'wc13-montjuicita': { runden: 8, min: 2760 },
  'wc14-pedralbia': { runden: 8, min: 2590 },
  'wc15-avusa': { runden: 8, min: 2590 },
  'wc16-monsanta': { runden: 8, min: 2430 },
  'wc17-boavistella': { runden: 8, min: 2430 },
  'wc18-miamira': { runden: 8, min: 2760 },
  'wc19-vegasina': { runden: 8, min: 2760 },
  'wc20-marinella-bay': { runden: 8, min: 2760 },
  weitblick: { runden: 8, min: 2120 },
  'wd02-francorella': { runden: 8, min: 2710 },
  'wd03-le-mansard': { runden: 8, min: 2120 },
  'wd04-reimsville': { runden: 8, min: 2420 },
  'wd05-oesterwald': { runden: 8, min: 2250 },
  'wd06-mosporto': { runden: 8, min: 2420 },
  'wd07-road-amerigo': { runden: 8, min: 2710 },
  'wd08-talladina': { runden: 8, min: 2120 },
  'wd09-brookfeld': { runden: 8, min: 2710 },
  'wd10-montlherine': { runden: 8, min: 2420 },
  'wd11-rouenna': { runden: 8, min: 2750 },
  'wd12-nivella': { runden: 8, min: 2120 },
  'wd13-zeltbach': { runden: 8, min: 2450 },
  'wd14-pergusella': { runden: 8, min: 2580 },
  'wd15-charadella': { runden: 8, min: 2550 },
  'wd16-crystal-parc': { runden: 8, min: 2120 },
  'wd17-goodwald': { runden: 8, min: 2280 },
  'wd18-thruxford': { runden: 8, min: 2250 },
  'wd19-jaramilla': { runden: 8, min: 2710 },
  'wd20-nuerbelberg': { runden: 8, min: 2450 },
  // Dauerrennen (feste Strecken, 72-challenges.js CH_DAUER). Fehlten bis v0.9.10 - das Sheet
  // lehnte ihre Zeiten als "unbekannte Challenge" ab.
  'dauer-homington': { runden: 20, min: 2010 },
  'dauer-circuitdusol': { runden: 20, min: 2920 },
  'dauer-balkonia': { runden: 100, min: 4180 },
};
const MODI = ['hotlap', 'rennen'];
// v1.7.76: Challenges fahren ab jetzt mit Pacejka ('propacejka'); 'pro' bleibt fuer die alten Zeiten gueltig.
const PRESETS = ['pro', 'arcade', 'propacejka'];
const MAX_ZEILEN_ANTWORT = 500;

function antwort(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function blatt() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(BLATT);
  if (!sh) {
    sh = ss.insertSheet(BLATT);
    sh.appendRow(KOPF);
    sh.setFrozenRows(1);
  }
  return sh;
}

// Einen Lauf eintragen. Die App schickt JSON als text/plain (kein CORS-Vorabruf).
// SPALTEN NACH KOPF statt nach Stelle: die Zeilen im Sheet duerfen in jeder Reihenfolge
// stehen, solange die Kopfzeile die Namen traegt. Das macht das Skript robust gegen
// umgeordnete oder leicht verschobene Spalten.
function spalten() {
  const sh = blatt();
  const kopf = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const m = {};
  kopf.forEach((name, i) => { if (name) m[String(name).toLowerCase()] = i; });
  return m;
}
function zelle(sp, zeile, name) {
  const i = sp[name];
  return i === undefined ? '' : zeile[i];
}
function zelleZahl(sp, zeile, name) {
  return Number(zelle(sp, zeile, name)) || 0;
}
function zeileZuEintrag(sp, z) {
  let runden = 0, rundenMs = [];
  try { rundenMs = JSON.parse(zelle(sp, z, 'runden_ms') || '[]'); runden = Array.isArray(rundenMs) ? rundenMs.length : 0; }
  catch (e) { rundenMs = []; }
  return { zeitpunkt: tagAnonym(zelle(sp, z, 'zeitpunkt')), zeit_ms: zelleZahl(sp, z, 'zeit_ms'),
    auto: zelle(sp, z, 'auto'), fahrer: zelle(sp, z, 'fahrer'), geraet: zelle(sp, z, 'geraet'),
    runden: runden, runden_ms: rundenMs };
}
// ---- COMMUNITY-STRECKEN (v0.9.10) ---------------------------------------------------------
// Eigene Strecken, die alle sehen und fahren koennen. Zwei Blaetter, beide legt das Skript selbst
// an: "Community" (eine Zeile je Strecke) und "CommunityZeiten" (eine Zeile je Lauf). Ob eine
// Strecke schon da ist (auch gespiegelt), prueft die App vor dem Einreichen - dafuer braucht es
// die Streckengeometrie, und die steht in der App.
// v0.9.45: sechste Spalte "preset" (Abstimmung, mit der die Strecke gefahren wird: arcade, pro,
// gt3, f1, realgt3). Alte Zeilen haben sie nicht und gelten als pro. Eine vorhandene Tabelle
// bekommt die Kopfzelle beim ersten Eintrag nachgetragen.
const C_BLATT = 'Community', C_KOPF = ['zeitpunkt', 'id', 'code', 'name', 'geraet', 'preset'];
// v1.2.4: 'propacejka' (Pacejka) dazu - dieselbe Liste wie COMMUNITY_PRESETS in src/72-challenges.js.
const C_PRESETS = ['arcade', 'pro', 'gt3', 'f1', 'realgt3', 'propacejka'];
// v0.9.62: runden_ms (Rundenzeiten je Lauf) mit, damit die 3er-Serie auch fuer Community
// Strecken rechnen kann. Alte Zeilen haben die Spalte nicht und gelten als leer.
const CZ_BLATT = 'CommunityZeiten', CZ_KOPF = ['zeitpunkt', 'id', 'zeit_ms', 'fahrer', 'geraet', 'runden_ms', 'fahrt', 'fahrgefuehl'];
function blattMit(name, kopf) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(kopf); sh.setFrozenRows(1); }
  return sh;
}
function communityStrecken() {
  return blattMit(C_BLATT, C_KOPF).getDataRange().getValues().slice(1)
    .map((z) => ({ zeitpunkt: tagAnonym(z[0]), id: String(z[1]), code: String(z[2]), name: String(z[3]),
                   preset: C_PRESETS.indexOf(String(z[5] || '')) >= 0 ? String(z[5]) : 'pro' }))
    .filter((t) => t.id && t.code);
}
function communityPost(d) {
  if (!d.geraet) return { ok: false, fehler: 'keine Geräte-Kennung' };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (d.art === 'community-strecke') {
      const code = String(d.code || '');
      if (!/^[A-Z0-9@]{3,200}$/.test(code)) return { ok: false, fehler: 'Streckencode unplausibel' };
      const alle = communityStrecken();
      const gleich = alle.find((t) => t.code === code);
      if (gleich) return { ok: true, id: gleich.id, schonDa: true };
      const max = alle.reduce((m, t) => Math.max(m, parseInt(t.id, 10) || 0), 0);
      const id = String(max + 1).padStart(4, '0');
      const sh = blattMit(C_BLATT, C_KOPF);
      if (sh.getRange(1, 6).getValue() !== 'preset') sh.getRange(1, 6).setValue('preset');
      const preset = C_PRESETS.indexOf(String(d.preset || '')) >= 0 ? String(d.preset) : 'pro';
      sh.appendRow([tagAnonym(), id, code, textSicher(d.name || ('Strecke ' + id), 32),
        textSicher(d.geraet, 40), preset]);
      return { ok: true, id: id };
    }
    if (d.art === 'community-zeit') {
      const id = String(d.id || '');
      if (!communityStrecken().some((t) => t.id === id)) return { ok: false, fehler: 'unbekannte Strecke' };
      const z = Number(d.zeit_ms);
      if (!isFinite(z) || z < 1000 || z > 3600000) return { ok: false, fehler: 'Zeit unplausibel' };
      const runden = Array.isArray(d.runden_ms) ? d.runden_ms.map(Number).filter((x) => isFinite(x)) : [];
      const czb = blattMit(CZ_BLATT, CZ_KOPF);
      kopfErgaenzen(czb, CZ_KOPF);
      czb.appendRow([tagAnonym(), id, Math.round(z), textSicher(d.fahrer, 16),
        textSicher(d.geraet, 40), runden.length ? JSON.stringify(runden) : '', virtuellAngabe(d),
        virtuellAngabe(d) ? textSicher(d.fahrgefuehl, 20) : '']);
      // v1.0.21: Spur der schnellsten Runde (die App schickt nur gewertete Runden).
      if (d.spur) {
        try {
          const r = runden.filter((x) => x >= 1000);
          spurSpeichern('community|' + id + (virtuellAngabe(d) ? '|v' : ''), d, r.length ? Math.min.apply(null, r) : z, 40);
        } catch (e) { /* die Zeit zaehlt auch ohne Spur */ }
      }
      return { ok: true };
    }
    return { ok: false, fehler: 'unbekannte Art' };
  } finally { lock.releaseLock(); }
}
function communityGet() {
  const zeiten = {};
  blattMit(CZ_BLATT, CZ_KOPF).getDataRange().getValues().slice(1).forEach((z) => {
    const id = String(z[1]) + (z[6] === 'virtuell' ? '|v' : '');
    let rundenMs = [];
    try { rundenMs = JSON.parse(z[5] || '[]'); } catch (e) { rundenMs = []; }
    (zeiten[id] = zeiten[id] || []).push({ zeitpunkt: tagAnonym(z[0]), zeit_ms: Number(z[2]), fahrer: z[3], geraet: z[4],
      runden_ms: Array.isArray(rundenMs) ? rundenMs : [] });
  });
  Object.keys(zeiten).forEach((id) => { zeiten[id] = zeiten[id].sort((a, b) => a.zeit_ms - b.zeit_ms).slice(0, 100); });
  return { ok: true, community: true, tracks: communityStrecken(), zeiten: zeiten };
}

// ---- STRECKEN (v1.3.15, Nachbesserung nach 1.3.20): Zeiten auf JEDER Strecke ----------------
// BESTELLT: Bestzeit und beste 3 Runden fuer jede Strecke, die jemand im Editor hat; Senden nur,
// wenn in der App unter Optionen > Online "Zeiten online synchronisieren" an ist. Ein Blatt
// "Strecken", eine Zeile je Rennen (beste Runde plus alle Runden; ungueltige Runden stehen als 0
// darin, damit die 3er-Serie nur aufeinanderfolgende gueltige Runden zaehlt).
//   ?strecken=1[&geraet=<g>]  Strecken mit MEHR als 3 verschiedenen Fahrern (Geraeten), meiste
//                             zuerst; mit geraet auch die, zu denen dieses Geraet Zeiten hat
//                             (eigene: true). Je Strecke die Bestzeit je Fahrgefuehl (je).
//   ?strecke=<code>           die Zeiten einer Strecke, schnellste zuerst, mit Fahrgefuehl
//   POST art 'strecke-zeit'   ein Rennen eintragen (Pruefungen in streckenPost)
// NACHBESSERUNG: "Gespiegelt sollte dieselbe sein, rueckwaerts eine andere." Der Schluessel ist
// jetzt min(Code, Spiegelbild); rueckwaerts gefahren ist eine andere Strecke. Spalten
// "fahrgefuehl" und "code" (der gefahrene Code) hinten angehaengt; die Kopfzeile eines schon
// vorhandenen Blatts wird ergaenzt. Beim Lesen wird der Schluessel aus code (sonst strecke) neu
// gerechnet, statt der gespeicherten Spalte zu trauen.
// v1.8.105: Boxengasse = zwei Geraden im Schluessel (ST_BOX_ALS). Weil beim Lesen neu gerechnet wird, landen alte Zeilen
// beider Schreibweisen nach dem Einspielen automatisch unter einem Schluessel; am Blatt muss nichts geaendert werden.
// ?strecken=1 liefert je Strecke zusaetzlich 'zuletzt' (ms der juengsten Zeit).
const ST_BLATT = 'Strecken';
const ST_KOPF = ['zeitpunkt', 'fahrer', 'strecke', 'zeit_ms', 'runden_ms', 'teile', 'version', 'geraet', 'auto', 'quote',
  'streckenname', 'fahrgefuehl', 'code'];
const ST_MIN_FAHRER = 1;   // v1.3.25: alle Strecken (vorher erst ab 4 Geraeten)
// Dieselbe Liste wie SK_FAHRGEFUEHLE in src/72c-strecken-online.js (alle Presets plus eigen/unbekannt).
const ST_FAHRGEFUEHLE = ['arcade', 'simplus', 'propacejka', 'librecorsa', 'gran', 'acc', 'pro', 'gt3', 'f1', 'realgt3', 'omega', 'rc', 'eigen', 'unbekannt'];
// Laenge je Teil in m, wie trackLaengeM in der App (src/60-track.js, tileLength). Dieselben Werte
// stehen im Selbsttest "Online v1.3.15: Schluessel ..." - beide muessen gleich sein.
const ST_LAENGE_M = { S: 0.43, G: 0.43, E: 0.43, B: 0.86, R: 0.38746, L: 0.38746, K: 0.19373, M: 0.19373,
                      W: 0.58643, Q: 0.58643, H: 0.80034, J: 0.80034 };
// Spiegelbild: jedes Teil links/rechts getauscht, Reihenfolge bleibt (wie skSpiegelLR in der App).
const ST_SPIEGEL = { R: 'L', L: 'R', H: 'J', J: 'H', W: 'Q', Q: 'W', K: 'M', M: 'K' };
// v1.8.105 BESTELLT: "Für die Zeiten, führe strecken, die statt einer Geradenfolge eine Boxengasse haben, zusammen, aber
// wenn eine Strecke start/ziel an anderer stelle hat, sollen die streckenzeiten nicht zusammengelegt werden."
// Im Schluessel zaehlt die Boxengasse (B, 0,86 m) wie zwei Geraden (G, je 0,43 m); Start/Ziel bleibt an seiner Stelle.
// Wie skBoxAlsGeraden in der App (src/72c-strecken-online.js); der Selbsttest "Strecken v1.8.105: ... Skript" vergleicht.
const ST_BOX_ALS = ['G', 'G'];
function stTeile(code) {
  const m = String(code || '').toUpperCase().match(/^([SGRLBHJWQKME0-9]+)(?:@[0-9]{1,3})?$/);
  if (!m) return null;
  const teile = [];
  const re = /([SGRLBHJWQKME])([0-9]*)/g;
  let h;
  while ((h = re.exec(m[1])) !== null) {
    const n = h[2] ? parseInt(h[2], 10) : 1;
    if (!(n >= 1 && n <= 99)) return null;
    for (let k = 0; k < n; k++) teile.push(h[1]);
  }
  if (!teile.length || teile.length > 400) return null;
  if (teile[0] !== 'S') teile.unshift('S');
  return teile;
}
function stCode(teile) {
  let out = '', i = 0;
  while (i < teile.length) {
    let n = 1;
    while (i + n < teile.length && teile[i + n] === teile[i]) n++;
    out += teile[i] + (n > 1 ? n : '');
    i += n;
  }
  return out;
}
// Derselbe Schluessel wie skSchluessel in der App: ohne Drehung, von Code und Spiegelbild der kleinere.
function stSchluessel(code) {
  const roh = stTeile(code);
  if (!roh) return '';
  const a = [];
  roh.forEach((x) => { if (x === 'B') ST_BOX_ALS.forEach((y) => a.push(y)); else a.push(x); });
  const b = a.map((x) => ST_SPIEGEL[x] || x);
  const ca = stCode(a), cb = stCode(b);
  return ca < cb ? ca : cb;
}
function stMinRundeMs(teile) {
  const m = teile.reduce((s, x) => s + (ST_LAENGE_M[x] || 0), 0);
  return Math.round(m / 2.5 * 1000 * 0.96);       // 2,5 m/s wie die App, 4 % Luft
}
function stBlatt() {
  const sh = blattMit(ST_BLATT, ST_KOPF);
  if (sh.getLastColumn() < ST_KOPF.length) sh.getRange(1, 1, 1, ST_KOPF.length).setValues([ST_KOPF]);
  return sh;
}
function streckenPost(d) {
  if (!d.geraet) return { ok: false, fehler: 'keine Geräte-Kennung' };
  const code = String(d.code || d.strecke || '');
  const teile = stTeile(code);
  if (!teile || teile.length < 3) return { ok: false, fehler: 'Streckencode unplausibel' };
  if (d.strecke && stSchluessel(d.strecke) !== stSchluessel(code)) return { ok: false, fehler: 'Strecke passt nicht zum Code' };
  // Die Teilezahl zaehlt der Server selbst aus dem Code (teile oben). Die von der App mitgeschickte
  // d.teile wird bewusst NICHT geprueft: Sie stammt aus codeToTrack(key) und kann bei nicht kodierten
  // Kacheln oder einer anderen App-Version vom Serverwert abweichen -> "Teilezahl passt nicht zur Strecke".
  // Aeltere App-Versionen schicken kein Fahrgefuehl: dann 'unbekannt'. Ein unbekannter Wert wird abgelehnt.
  const fg = d.fahrgefuehl === undefined || d.fahrgefuehl === null || d.fahrgefuehl === '' ? 'unbekannt' : String(d.fahrgefuehl);
  if (ST_FAHRGEFUEHLE.indexOf(fg) < 0) return { ok: false, fehler: 'unbekanntes Fahrgefühl' };
  const min = stMinRundeMs(teile);
  const r = Array.isArray(d.runden_ms) ? d.runden_ms.map(Number) : [];
  if (!r.length || r.length > 200 || r.some((x) => !isFinite(x) || x < 0 || x > 600000)) return { ok: false, fehler: 'Rundenzeit unplausibel' };
  const gueltig = r.filter((x) => x > 0);
  if (!gueltig.length) return { ok: false, fehler: 'keine gültige Runde' };
  if (gueltig.some((x) => x < min)) return { ok: false, fehler: 'Runde unter der Mindestzeit' };
  const z = Number(d.zeit_ms);
  if (!isFinite(z) || Math.abs(Math.min.apply(null, gueltig) - z) > 50) return { ok: false, fehler: 'beste Runde passt nicht zu den Runden' };
  const quote = Number(d.quote);
  if (!(quote >= 0.9 && quote <= 1)) return { ok: false, fehler: 'zu wenige Teile erkannt' };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    stBlatt().appendRow([tagAnonym(), textSicher(d.fahrer, 16), stSchluessel(code), Math.round(z),
      JSON.stringify(r.map(Math.round)), teile.length, textSicher(d.version, 20), textSicher(d.geraet, 40),
      textSicher(d.auto, 40), Math.round(quote * 100) / 100, textSicher(d.streckenname, 32), fg, stCode(teile)]);
    // v1.7.78: Spur der schnellsten Runde (Teilzeiten fuer Drivatare), Liste 'strecke|<schluessel>'.
    if (d.spur) { try { spurSpeichern('strecke|' + stSchluessel(code), d, Math.min.apply(null, gueltig), 40); } catch (e) { /* Zeit zaehlt ohne Spur */ } }
  } finally { lock.releaseLock(); }
  return { ok: true };
}
// ---- VIRTUELLE STRECKENZEITEN (v1.6.60) --------------------------------------------------------
// BESTELLT: "Virtual online times for your own tracks and the free virtual tracks (Toernerschleife)."
// Eigenes Blatt "StreckenVirtuell" (eine Zeile je virtueller Fahrt), damit die echten Listen unberuehrt bleiben.
// Schluessel: gebaute Bahn = derselbe wie bei echten Zeiten (stSchluessel), freie Strecke = "frei:<kennung>";
// in Gegenrichtung "|gegen" dahinter. Fahrgefuehl = "vf-<handling>" (vf-gt3, vf-schnell, vf-librecorsa, vf-drift,
// vf-heli). POST art 'strecke-zeit' mit fahrt 'virtuell'; ?vstrecken=1[&geraet=] und ?vstrecke=<schluessel>.
const SV_BLATT = 'StreckenVirtuell';
const SV_KOPF = ['zeitpunkt', 'fahrer', 'strecke', 'zeit_ms', 'runden_ms', 'version', 'geraet', 'auto', 'streckenname', 'fahrgefuehl'];
function svSchluessel(s) {
  const m = String(s || '').match(/^(frei:[A-Za-z0-9_-]{2,30}|[A-Za-z0-9@]{3,200})(\|gegen)?$/);
  if (!m) return '';
  const basis = m[1].indexOf('frei:') === 0 ? m[1] : stSchluessel(m[1]);
  return basis ? basis + (m[2] || '') : '';
}
function svPost(d) {
  if (!d.geraet) return { ok: false, fehler: 'keine Geräte-Kennung' };
  const key = svSchluessel(d.strecke);
  if (!key) return { ok: false, fehler: 'Streckencode unplausibel' };
  const fg = String(d.fahrgefuehl || '');
  if (!/^vf-[a-z0-9]{2,16}$/.test(fg)) return { ok: false, fehler: 'unbekanntes Fahrgefühl' };
  const teile = key.indexOf('frei:') === 0 ? null : stTeile(key.split('|')[0]);
  const min = teile ? stMinRundeMs(teile) : 1000;
  const r = Array.isArray(d.runden_ms) ? d.runden_ms.map(Number) : [];
  if (!r.length || r.length > 200 || r.some((x) => !isFinite(x) || x < 0 || x > 600000)) return { ok: false, fehler: 'Rundenzeit unplausibel' };
  const gueltig = r.filter((x) => x > 0);
  if (!gueltig.length) return { ok: false, fehler: 'keine gültige Runde' };
  if (gueltig.some((x) => x < min)) return { ok: false, fehler: 'Runde unter der Mindestzeit' };
  const z = Number(d.zeit_ms);
  if (!isFinite(z) || Math.abs(Math.min.apply(null, gueltig) - z) > 50) return { ok: false, fehler: 'beste Runde passt nicht zu den Runden' };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    blattMit(SV_BLATT, SV_KOPF).appendRow([tagAnonym(), textSicher(d.fahrer, 16), key, Math.round(z), JSON.stringify(r.map(Math.round)),
      textSicher(d.version, 20), textSicher(d.geraet, 40), textSicher(d.auto, 40), textSicher(d.streckenname, 32), fg]);
  } finally { lock.releaseLock(); }
  return { ok: true };
}
function svZeilen() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss ? ss.getSheetByName(SV_BLATT) : null;
  if (!sh) return [];
  const werte = sh.getDataRange().getValues();
  const kopf = (werte[0] || []).map((x) => String(x));
  return werte.slice(1).map((z) => {
    const o = {};
    kopf.forEach((k, i) => { o[k] = z[i]; });
    let runden = [];
    try { runden = JSON.parse(o.runden_ms || '[]'); } catch (e) { runden = []; }
    return { zeitpunkt: tagAnonym(o.zeitpunkt), fahrer: String(o.fahrer || ''), strecke: svSchluessel(o.strecke),
      zeit_ms: Number(o.zeit_ms) || 0, runden_ms: Array.isArray(runden) ? runden.map(Number) : [], geraet: String(o.geraet || ''),
      auto: String(o.auto || ''), streckenname: String(o.streckenname || ''), fahrgefuehl: String(o.fahrgefuehl || 'vf-gt3') };
  }).filter((x) => x.strecke && x.zeit_ms > 0);
}
function streckenZeilen(virtuell) {
  if (virtuell) return svZeilen();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss ? ss.getSheetByName(ST_BLATT) : null;
  if (!sh) return [];
  const werte = sh.getDataRange().getValues();
  const kopf = (werte[0] || []).map((x) => String(x));
  return werte.slice(1).map((z) => {
    const o = {};
    kopf.forEach((k, i) => { o[k] = z[i]; });
    let runden = [];
    try { runden = JSON.parse(o.runden_ms || '[]'); } catch (e) { runden = []; }
    const fg = String(o.fahrgefuehl || '');
    return { zeitpunkt: tagAnonym(o.zeitpunkt), fahrer: String(o.fahrer || ''), strecke: stSchluessel(o.code || o.strecke),
      zeit_ms: Number(o.zeit_ms) || 0, runden_ms: Array.isArray(runden) ? runden.map(Number) : [], geraet: String(o.geraet || ''),
      auto: String(o.auto || ''), streckenname: String(o.streckenname || ''),
      fahrgefuehl: ST_FAHRGEFUEHLE.indexOf(fg) >= 0 ? fg : 'unbekannt' };
  }).filter((x) => x.strecke && x.zeit_ms > 0);
}
function streckenListe(geraet, virtuell) {
  const je = {};
  const ich = String(geraet || '').slice(0, 40);
  streckenZeilen(virtuell).forEach((z) => {
    const s = je[z.strecke] || (je[z.strecke] = { strecke: z.strecke, geraete: {}, beste_ms: 0, beste_fahrer: '', laeufe: 0,
      name: '', nameAt: 0, eigene: false, fg: {}, zuletzt: 0 });
    const wer = z.geraet || ('?' + z.fahrer);
    s.geraete[wer] = true;
    s.laeufe++;
    if (ich && z.geraet === ich) s.eigene = true;
    if (!s.beste_ms || z.zeit_ms < s.beste_ms) { s.beste_ms = z.zeit_ms; s.beste_fahrer = z.fahrer; }
    const f = s.fg[z.fahrgefuehl] || (s.fg[z.fahrgefuehl] = { geraete: {}, beste_ms: 0, beste_fahrer: '' });
    f.geraete[wer] = true;
    if (!f.beste_ms || z.zeit_ms < f.beste_ms) { f.beste_ms = z.zeit_ms; f.beste_fahrer = z.fahrer; }
    const at = tagAnonymMs(z.zeitpunkt) || 0;
    if (at > s.zuletzt) s.zuletzt = at;
    if (z.streckenname && at >= s.nameAt) { s.name = z.streckenname; s.nameAt = at; }
  });
  const strecken = Object.keys(je).map((k) => {
    const s = je[k];
    const jeFg = {};
    Object.keys(s.fg).forEach((fg) => {
      jeFg[fg] = { fahrer: Object.keys(s.fg[fg].geraete).length, beste_ms: s.fg[fg].beste_ms, beste_fahrer: s.fg[fg].beste_fahrer };
    });
    return { strecke: s.strecke, name: s.name, fahrer: Object.keys(s.geraete).length, beste_ms: s.beste_ms,
             beste_fahrer: s.beste_fahrer, laeufe: s.laeufe, eigene: s.eigene, je: jeFg,
             zuletzt: s.zuletzt };   // v1.8.105: ms der juengsten Zeit (Ersatzstrecke der App, Sortierung "Neueste")
  }).filter((s) => s.fahrer >= ST_MIN_FAHRER || s.eigene)
    .sort((a, b) => (b.fahrer - a.fahrer) || (a.beste_ms - b.beste_ms));
  return { ok: true, strecken: strecken.slice(0, MAX_ZEILEN_ANTWORT) };
}
function streckeGet(code, virtuell) {
  const key = virtuell ? svSchluessel(code) : stSchluessel(code);
  if (!key) return { ok: false, fehler: 'Streckencode unplausibel' };
  const liste = streckenZeilen(virtuell).filter((z) => z.strecke === key).sort((a, b) => a.zeit_ms - b.zeit_ms)
    .map((z) => ({ zeitpunkt: tagAnonym(z.zeitpunkt), zeit_ms: z.zeit_ms, runden_ms: z.runden_ms, fahrer: z.fahrer, geraet: z.geraet,
                   auto: z.auto, fahrgefuehl: z.fahrgefuehl }));
  return { ok: true, strecke: key, anzahl: liste.length, zeiten: liste.slice(0, MAX_ZEILEN_ANTWORT) };
}

// ---- SPUREN (v1.0.21): Telemetrie einer Runde, je Liste und Geraet die beste ----
// BESTELLT: "Upload immer, ohne Wahl". Die App haengt an jede gewertete Zeit die Spur ihrer
// schnellsten Runde (Zwischenzeiten je Streckenteil, ~10 Proben je Sekunde). Gespeichert wird je
// Liste (challenge|modus|preset oder community|id) und Geraet nur die schnellste. Eine kaputte
// oder unplausible Spur kostet die Zeit NICHT - sie wird nur weggelassen.
const SP_BLATT = 'Spuren', SP_KOPF = ['zeitpunkt', 'liste', 'geraet', 'fahrer', 'zeit_ms', 'spur'];
const SP_MAX_ZEICHEN = 20000;
function spurPruefen(spur, rundeMs, minTeilMs) {
  if (!spur || typeof spur !== 'object') return 'keine Spur';
  const n = Number(spur.n), ms = Number(spur.ms), teile = spur.teile;
  if (!(n >= 3 && n <= 200) || !Array.isArray(teile) || teile.length !== n) return 'Teilzahl stimmt nicht';
  if (!/^[A-Z0-9@]{3,200}$/.test(String(spur.code || ''))) return 'Streckencode unplausibel';
  if (Math.abs(ms - rundeMs) > 50) return 'Spur passt nicht zur Runde';
  if (Number(teile[0]) !== 0) return 'Spur beginnt nicht bei 0';
  for (let k = 1; k <= n; k++) {
    const vor = Number(teile[k - 1]), nach = k < n ? Number(teile[k]) : ms;
    if (!isFinite(nach) || nach - vor < minTeilMs) return 'Teil zu schnell';
  }
  if (spur.proben && !Array.isArray(spur.proben)) return 'Proben unplausibel';
  return '';
}
function spurSpeichern(liste, d, rundeMs, minTeilMs) {
  const spur = d.spur;
  if (!spur) return '';
  const f = spurPruefen(spur, rundeMs, minTeilMs);
  if (f) return f;
  const roh = JSON.stringify({ v: 1, code: String(spur.code), n: Number(spur.n), ms: Math.round(Number(spur.ms)),
    teile: spur.teile.map((x) => Math.round(Number(x))),
    proben: (spur.proben || []).slice(0, 400).map((p) => (Array.isArray(p) ? p.slice(0, 6).map((x) => Math.round(Number(x) * 10) / 10) : [])) });
  if (roh.length > SP_MAX_ZEICHEN) return 'Spur zu gross';
  const sh = blattMit(SP_BLATT, SP_KOPF);
  const werte = sh.getDataRange().getValues();
  const geraet = String(d.geraet).slice(0, 40);
  for (let i = 1; i < werte.length; i++) {
    if (String(werte[i][1]) === liste && String(werte[i][2]) === geraet) {
      if (Number(werte[i][4]) <= Math.round(rundeMs)) return '';           // die alte ist schneller
      sh.getRange(i + 1, 1, 1, SP_KOPF.length).setValues([[tagAnonym(), liste, textSicher(geraet, 40),
        textSicher(d.fahrer, 16), Math.round(rundeMs), roh]]);
      return '';
    }
  }
  sh.appendRow([tagAnonym(), liste, textSicher(geraet, 40), textSicher(d.fahrer, 16), Math.round(rundeMs), roh]);
  return '';
}
// ?spurliste=<liste>: welche Geraete haben eine Spur (schnellste zuerst). ?spur=<liste>&geraet=<g>:
// die Spur selbst. Ohne Blatt einfach leer.
function spurGet(p) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss ? ss.getSheetByName(SP_BLATT) : null;
  const werte = sh ? sh.getDataRange().getValues().slice(1) : [];
  const liste = String(p.spurliste || p.spur || '');
  const zeilen = werte.filter((z) => String(z[1]) === liste).sort((a, b) => Number(a[4]) - Number(b[4]));
  if (p.spurliste) {
    return { ok: true, spurliste: liste, spuren: zeilen.slice(0, MAX_ZEILEN_ANTWORT)
      .map((z) => ({ geraet: String(z[2]), fahrer: String(z[3]), zeit_ms: Number(z[4]) })) };
  }
  const z = p.geraet ? zeilen.find((x) => String(x[2]) === String(p.geraet)) : zeilen[0];
  if (!z) return { ok: false, fehler: 'keine Spur' };
  let spur = null;
  try { spur = JSON.parse(z[5]); } catch (e) { return { ok: false, fehler: 'Spur kaputt' }; }
  return { ok: true, liste: liste, geraet: String(z[2]), fahrer: String(z[3]), zeit_ms: Number(z[4]), spur: spur };
}

// v1.9.14 BESTELLT: "Verbessere die Drivatars." ?spurstrecke=<code>[,<code>...]: je Geraet die schnellste Spur einer
// Strecke ueber ALLE Listen (Challenges, Community, Streckenzeiten), hoechstens SP_STRECKE_MAX, schnellste zuerst, mit der
// Spur selbst (spart der App eine Abfrage je Liste und je Geraet). Gleich heisst: der Code in der gespeicherten Spur ist
// einer der gefragten (eine Drehung '@...' dahinter zaehlt mit). Die App schickt den Code und den gespiegelten.
// Rueckwaertsvertraeglich: neue Abfrage, nichts Bestehendes aendert sich; eine alte App fragt sie nie.
const SP_STRECKE_MAX = 12;
function spurStrecke(p) {
  const codes = String(p.spurstrecke || '').split(',').map((c) => c.trim()).filter((c) => /^[A-Z0-9]{3,200}$/.test(c)).slice(0, 4);
  if (!codes.length) return { ok: false, fehler: 'kein Streckencode' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss ? ss.getSheetByName(SP_BLATT) : null;
  const werte = sh ? sh.getDataRange().getValues().slice(1) : [];
  const passt = (roh) => codes.some((c) => roh.indexOf('"code":"' + c + '"') >= 0 || roh.indexOf('"code":"' + c + '@') >= 0);
  const je = {};
  werte.forEach((z) => {
    const roh = String(z[5] || ''), g = String(z[2]);
    if (!g || !passt(roh)) return;
    if (!je[g] || Number(z[4]) < Number(je[g][4])) je[g] = z;
  });
  const zeilen = Object.keys(je).map((g) => je[g]).sort((a, b) => Number(a[4]) - Number(b[4])).slice(0, SP_STRECKE_MAX);
  const spuren = [];
  zeilen.forEach((z) => {
    let spur = null;
    try { spur = JSON.parse(z[5]); } catch (e) { spur = null; }
    if (spur) spuren.push({ liste: String(z[1]), geraet: String(z[2]), fahrer: String(z[3]), zeit_ms: Number(z[4]), spur: spur });
  });
  return { ok: true, spurstrecke: codes.join(','), spuren: spuren };
}

// ---- STUDIE (v1.1.3: NARQ-S und Fahrverhaltens-Challenge) ----
// Eigenes Blatt "Studie2": die Spalten haben sich gegenueber v1.0 (18 NARQ-Items, Blatt "Studie")
// geaendert, und ein Anhaengen nach Position an die alte Kopfzeile wuerde die Spalten verschieben.
// Das alte Blatt bleibt unangetastet (nur Testdaten aus dem Entwicklermodus).
//
// LESEN: doGet gibt dieses Blatt NIE roh heraus. Es gibt genau zwei Wege:
//   ?studie=zusammenfassung   Anzahl, Mittel/Spanne je Kennwert und die Korrelationen der
//                             Hypothesen - Kennwerte erst ab 5 Teilnehmenden.
//   ?studie=daten             die anonymisierten Daten (OHNE Geraetekennung, Zeitpunkt, Controller,
//                             App-Version und Sprache), je Geraet nur die erste Teilnahme, in
//                             zufaelliger Reihenfolge. So steht es im Einwilligungstext der App.
const S2_BLATT = 'Studie2';
const S2_NARQ = 6, S2_ADM = [1, 2, 4], S2_RIV = [3, 5, 6];
const S2_STIL = ['sekunden', 'vollgas', 'gas', 'bremse', 'bremsungen', 'bremsKurve', 'lenkUnruhe', 'abfluege', 'rundenStreu'];
// v1.1.11: die virtuelle Fahrt (dieselbe Strecke in der App) in eigenen Spalten mit v_ davor - am ENDE
// angehaengt, damit schon vorhandene Zeilen nicht verrutschen (die Kopfzeile wird ergaenzt).
const S2_VIRTUELL = ['v_fahrt', 'v_fahrt_gueltig', 'v_fahrt_grund', 'v_runden_ms', 'v_beste_ms', 'v_gesamt_ms'].concat(S2_STIL.map((k) => 'v_' + k));
const S2_SPIEGEL = ['fahrt_spiegel', 'v_fahrt_spiegel'];
const S2_KOPF = ['zeitpunkt', 'geraet', 'alter', 'geschlecht', 'narq_version', 'narq_1', 'narq_2', 'narq_3', 'narq_4', 'narq_5',
  'narq_6', 'bewunderung', 'rivalitaet', 'selbst', 'rt_ms', 'rt_median', 'fruehstarts', 'verpasst', 'quelle', 'controller',
  'version', 'sprache', 'fahrt', 'fahrt_gueltig', 'fahrt_grund', 'preset', 'runden_ms', 'beste_ms', 'gesamt_ms'].concat(S2_STIL).concat(S2_VIRTUELL)
  // Korrektur nach 1.2.66: gespiegeltes Studienlayout (je Fahrt), hinten angehaengt wie S2_VIRTUELL.
  .concat(S2_SPIEGEL);
const S2_OEFFENTLICH = ['alter', 'geschlecht', 'narq_1', 'narq_2', 'narq_3', 'narq_4', 'narq_5', 'narq_6', 'bewunderung',
  'rivalitaet', 'selbst', 'rt_median', 'fruehstarts', 'verpasst', 'quelle', 'fahrt', 'fahrt_gueltig', 'preset', 'runden_ms',
  'beste_ms', 'gesamt_ms'].concat(S2_STIL).concat(S2_VIRTUELL.filter((k) => k !== 'v_fahrt_grund')).concat(S2_SPIEGEL);
const S2_MIN_N = 5;

function zahlIn(x, lo, hi) { const n = Number(x); return isFinite(n) && n >= lo && n <= hi ? n : ''; }
// Formel-Injektion verhindern (1.3.132; vorher wurde nur EIN fuehrendes Zeichen entfernt, "==1+1"
// blieb eine Formel). Steuerzeichen fliegen raus; beginnt der Text mit =, +, -, @ (auch in voller
// Breite) oder mit Leerraum (Leerzeichen, Tab, CR, LF; dahinter koennte wieder = stehen), wird ein
// Apostroph vorangestellt: Sheets speichert die Zelle dann als reinen Text, der Apostroph selbst
// gehoert nicht zum Wert (getValues liefert den Text ohne ihn). Fuer ALLE Textfelder aus der App.
function textSicher(s, max) {
  const t = String(s === undefined || s === null ? '' : s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').slice(0, max || 200);
  return /^[\s=+\-@＝＋－＠]/.test(t) ? "'" + t : t;
}
// AUDIT 1.3.120: Der Median der Reaktionszeiten wird auf dem Server neu gerechnet statt dem
// Telefon geglaubt (dieselbe Politik wie bei den NARQ-Facetten).
function rtMedianBerechnen(rt) {
  if (!rt || !rt.length) return '';
  const s = rt.slice().sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function studiePost(d) {
  if (!d.geraet) return { ok: false, fehler: 'keine Geräte-Kennung' };
  const alter = Number(d.alter);
  if (!(alter >= 18 && alter <= 99 && Math.round(alter) === alter)) return { ok: false, fehler: 'Alter unplausibel' };
  if (['w', 'm', 'd', 'k'].indexOf(d.geschlecht) < 0) return { ok: false, fehler: 'Geschlecht unbekannt' };
  if (d.volljaehrig !== true || d.einwilligung !== true) return { ok: false, fehler: 'ohne Einwilligung' };
  const narq = Array.isArray(d.narq) ? d.narq.map(Number) : [];
  if (narq.length !== S2_NARQ || narq.some((x) => !(x >= 1 && x <= 6 && Math.round(x) === x))) return { ok: false, fehler: 'NARQ-S unvollständig' };
  const selbst = Number(d.selbst);
  if (!(selbst >= 1 && selbst <= 7)) return { ok: false, fehler: 'Selbsteinschätzung fehlt' };
  const rt = Array.isArray(d.rt_ms) ? d.rt_ms.map(Number) : [];
  if (rt.length !== 10 || rt.some((x) => !(x >= 50 && x <= 3000))) return { ok: false, fehler: 'Reaktionszeiten unplausibel' };
  const mw = (nr) => nr.reduce((a, i) => a + narq[i - 1], 0) / nr.length;
  const f = d.fahrt && typeof d.fahrt === 'object' ? d.fahrt : null;
  const stil = f && f.stil && typeof f.stil === 'object' ? f.stil : {};
  const runden = f && Array.isArray(f.runden_ms) ? f.runden_ms.map(Number).filter((x) => x >= 500 && x <= 600000).slice(0, 12) : [];
  const grenzen = { sekunden: [0, 7200], vollgas: [0, 1], gas: [0, 1], bremse: [0, 1], bremsungen: [0, 600], bremsKurve: [0, 1],
                    lenkUnruhe: [0, 50], abfluege: [0, 60], rundenStreu: [0, 5] };
  const v = d.fahrt_virtuell && typeof d.fahrt_virtuell === 'object' ? d.fahrt_virtuell : null;
  const vStil = v && v.stil && typeof v.stil === 'object' ? v.stil : {};
  const vRunden = v && Array.isArray(v.runden_ms) ? v.runden_ms.map(Number).filter((x) => x >= 500 && x <= 600000).slice(0, 12) : [];
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    // Die Facettenwerte rechnet der Server selbst nach, statt sie dem Telefon zu glauben.
    // AUDIT 1.3.120: auch rt_median und beste_ms (aus den gewerteten Runden) neu rechnen.
    const zeile = [new Date(), textSicher(d.geraet, 40), alter, d.geschlecht, textSicher(d.narqVersion || 'S6', 8)]
      .concat(narq)
      .concat([mw(S2_ADM), mw(S2_RIV), selbst, JSON.stringify(rt), rtMedianBerechnen(rt),
        Math.max(0, Number(d.fruehstarts) || 0), Math.max(0, Number(d.verpasst) || 0),
        textSicher(d.quelle, 20), textSicher(d.controller, 80), textSicher(d.version, 20),
        textSicher(d.sprache, 5),
        f ? 1 : 0, f && f.gueltig === true ? 1 : 0, f ? textSicher(f.grund, 60) : '', f ? textSicher(f.preset, 12) : '',
        JSON.stringify(runden), f ? (runden.length ? Math.min.apply(null, runden) : zahlIn(f.beste_ms, 500, 600000)) : '',
        f ? zahlIn(f.gesamt_ms, 500, 3600000) : ''])
      .concat(S2_STIL.map((k) => (f && stil[k] !== null && stil[k] !== undefined) ? zahlIn(stil[k], grenzen[k][0], grenzen[k][1]) : ''))
      .concat([v ? 1 : 0, v && v.gueltig === true ? 1 : 0, v ? textSicher(v.grund, 60) : '', JSON.stringify(vRunden),
        v ? (vRunden.length ? Math.min.apply(null, vRunden) : zahlIn(v.beste_ms, 500, 600000)) : '',
        v ? zahlIn(v.gesamt_ms, 500, 3600000) : ''])
      .concat(S2_STIL.map((k) => (v && vStil[k] !== null && vStil[k] !== undefined) ? zahlIn(vStil[k], grenzen[k][0], grenzen[k][1]) : ''))
      .concat([f ? (f.spiegel === true ? 1 : 0) : '', v ? (v.spiegel === true ? 1 : 0) : '']);
    const blatt = blattMit(S2_BLATT, S2_KOPF);
    // Aeltere Blaetter haben die v_-Spalten noch nicht in der Kopfzeile: ergaenzen.
    if (blatt.getLastColumn() < S2_KOPF.length) blatt.getRange(1, 1, 1, S2_KOPF.length).setValues([S2_KOPF]);
    blatt.appendRow(zeile);
  } finally { lock.releaseLock(); }
  return { ok: true };
}

// Die Zeilen von Studie2 als Objekte, je Geraet nur die erste Teilnahme.
function studieZeilen() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(S2_BLATT);
  if (!sh) return [];
  const werte = sh.getDataRange().getValues();
  const kopf = werte[0].map(String);
  const gesehen = {};
  const out = [];
  werte.slice(1).forEach((z) => {
    const o = {};
    kopf.forEach((k, i) => { o[k] = z[i]; });
    const g = String(o.geraet || '');
    if (!g || gesehen[g]) return;
    gesehen[g] = true;
    out.push(o);
  });
  return out;
}
function studieZahl(x) { return x === '' || x === null || x === undefined || !isFinite(Number(x)) ? null : Number(x); }
function pearson(paare) {
  const n = paare.length;
  if (n < 3) return { r: null, n: n };
  const mx = paare.reduce((a, p) => a + p[0], 0) / n, my = paare.reduce((a, p) => a + p[1], 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  paare.forEach((p) => { sxy += (p[0] - mx) * (p[1] - my); sxx += (p[0] - mx) * (p[0] - mx); syy += (p[1] - my) * (p[1] - my); });
  return { r: sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null, n: n };
}
function studieMitUeberschaetzung(zeilen) {
  // Selbstueberschaetzung: Selbsteinschaetzung (1-7, als Anteil 0-1) minus Leistungsrang unter allen
  // gueltigen Fahrten (schnellste beste Runde = 1, langsamste = 0). AUDIT 1.3.120: bei gleicher
  // Bestzeit der Durchschnittsrang (wie tools/studie_analyse.py), nicht der erste Treffer.
  const mitZeit = zeilen.filter((o) => Number(o.fahrt_gueltig) === 1 && studieZahl(o.beste_ms));
  const sortiert = mitZeit.map((o) => Number(o.beste_ms)).sort((a, b) => a - b);
  const rangVon = {};
  sortiert.forEach((v, idx) => {
    if (rangVon[v] === undefined) rangVon[v] = { sum: idx + 1, n: 1 };
    else { rangVon[v].sum += idx + 1; rangVon[v].n++; }
  });
  Object.keys(rangVon).forEach((v) => { rangVon[v] = rangVon[v].sum / rangVon[v].n; });
  zeilen.forEach((o) => {
    o.ueberschaetzung = null;
    if (Number(o.fahrt_gueltig) !== 1 || !studieZahl(o.beste_ms) || sortiert.length < 2) return;
    const rang = rangVon[Number(o.beste_ms)];
    const leistung = 1 - (rang - 1) / (sortiert.length - 1);
    o.ueberschaetzung = (Number(o.selbst) - 1) / 6 - leistung;
  });
  return zeilen;
}
const S2_HYPOTHESEN = { H1a: ['rivalitaet', 'bremsKurve'], H1b: ['rivalitaet', 'abfluege'], H2: ['bewunderung', 'ueberschaetzung'],
  H3: ['rivalitaet', 'vollgas'], H4: ['rt_median', 'beste_ms'], H5: ['lenkUnruhe', 'rundenStreu'] };
const S2_FAHRWERTE = ['beste_ms', 'vollgas', 'bremsKurve', 'abfluege', 'lenkUnruhe', 'rundenStreu', 'ueberschaetzung'];
function studieZusammenfassung() {
  const zeilen = studieMitUeberschaetzung(studieZeilen());
  const n = zeilen.length;
  // Fahrwerte nur aus gueltigen Fahrten (richtige Strecke, alle Runden gezaehlt).
  const wert = (o, k) => (S2_FAHRWERTE.indexOf(k) >= 0 && Number(o.fahrt_gueltig) !== 1) ? null : studieZahl(o[k]);
  const kennwerte = {};
  ['rivalitaet', 'bewunderung', 'rt_median', 'beste_ms', 'vollgas', 'bremsKurve', 'abfluege', 'lenkUnruhe', 'rundenStreu'].forEach((k) => {
    const v = zeilen.map((o) => wert(o, k)).filter((x) => x !== null);
    if (v.length < S2_MIN_N) return;
    kennwerte[k] = { n: v.length, mittel: v.reduce((a, b) => a + b, 0) / v.length, min: Math.min.apply(null, v), max: Math.max.apply(null, v) };
  });
  const hypothesen = {};
  Object.keys(S2_HYPOTHESEN).forEach((h) => {
    const [x, y] = S2_HYPOTHESEN[h];
    const paare = zeilen.map((o) => [wert(o, x), wert(o, y)]).filter((p) => p[0] !== null && p[1] !== null);
    const r = pearson(paare);
    hypothesen[h] = paare.length >= S2_MIN_N ? r : { r: null, n: paare.length };
  });
  return { ok: true, n: n, kennwerte: kennwerte, hypothesen: hypothesen };
}
function studieDatenOeffentlich() {
  const zeilen = studieZeilen().map((o) => {
    const x = {};
    S2_OEFFENTLICH.forEach((k) => { x[k] = o[k] === undefined ? '' : o[k]; });
    return x;
  });
  // Zufaellige Reihenfolge, damit die Position nichts ueber den Zeitpunkt verraet.
  for (let i = zeilen.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = zeilen[i]; zeilen[i] = zeilen[j]; zeilen[j] = t;
  }
  return { ok: true, n: zeilen.length, spalten: S2_OEFFENTLICH, daten: zeilen };
}
// ==== RAUM: INTERNET-MEHRSPIELER (v1.8.105, WIP) ====================================================
// BESTELLT: "Online racing: I want an online mode where each of the racers drives individually and sees each other's
// times. [...] Players should not have to share their IP addresses [...]." Kein direkter Kontakt zwischen den Geraeten:
// alles laeuft ueber diese Web-App (dieselbe wie die Online-Zeiten), also sieht kein Mitspieler eine IP-Adresse.
// Alles liegt NUR im CacheService (fluechtig, 1 h nach der letzten Aenderung weg), nie im Sheet, ohne IP und ohne
// Geraetekennung. Ein Raum ist ein Eintrag 'im_r_<CODE>' (Spieler, Host, Plan, Start); jeder Spieler schreibt seinen
// Stand in einen eigenen Eintrag 'im_p_<CODE>_<pid>' (ohne Sperre, nur er schreibt ihn). Raumaenderungen (beitreten,
// verlassen, Plan, Start) laufen unter der Skript-Sperre.
// Der Block steht zwischen den Markern RAUM und RAUM ENDE und braucht nur CacheService, LockService und Date.now():
// der Selbsttest der App (95-selftest.js, "Online v1.8.105") laedt genau diesen Teil mit einem Ersatz-Cache.
//
// ---- OPTIONALES TURN-RELAY (v1.8.179, KEINE Schluessel im Repo!) -----------------------------------
// Fuer strenge NATs / Mobilfunk-CGNAT / mDNS-blockierte WLANs (z. B. PC Browser Host <-> Handy APK Gast)
// kann das Skript kurzlebige TURN-Zugangsdaten aus den Skript-Eigenschaften liefern.
// Einrichtung in 4 Schritten (empfohlen: Cloudflare Realtime TURN, 1 TB/Monat kostenlos):
//   1. Cloudflare Dashboard -> Realtime -> TURN -> neuen TURN-Schluessel erstellen (Key ID + API Token).
//   2. Im Apps-Script-Editor links auf "Projekteinstellungen" (Zahnrad) -> "Skripteigenschaften" -> hinzufuegen:
//        CF_TURN_KEY_ID    = <deine Key ID>
//        CF_TURN_API_TOKEN = <dein API Token>
//      (Alternativ statischer TURN, z. B. Metered.ca / coturn:
//        TURN_URL  = turn:host:3478,turns:host:5349?transport=tcp
//        TURN_USER = <Benutzer>
//        TURN_PASS = <Passwort>)
//   3. Apps Script neu bereitstellen: "Bereitstellen" -> "Bereitstellungen verwalten" -> Stift -> "Neue Version" -> "Bereitstellen".
//   4. Einmalige Freigabe fuer UrlFetchApp bestaetigen (falls Cloudflare genutzt wird). Fertig: neu/bei liefern iceServers.
const RAUM_TTL_S = 3600;              // 1 h nach der letzten Aenderung
const RAUM_TURN_CF_TTL_S = 3600;      // v1.8.179: Cloudflare TURN-Credentials 1 h im Cache
const RAUM_TURN_CF_CRED_TTL_S = 7200; // v1.8.179: Lebensdauer der generierten Cloudflare TURN-Credentials (2 h)
const RAUM_ZEICHEN = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // ohne I, L, O, 0, 1 (verwechselbar)
const RAUM_CODE_LAENGE = 5;
const RAUM_MAX_SPIELER = 8;
const RAUM_MAX_JSON = 8000;           // v1.8.175: Zeichen je Anfrage (vorher 4000; Spielraum fuer WebRTC-SDP/ICE)
const RAUM_TAKT_MS = 1000;            // je Spieler hoechstens 2 Anfragen in dieser Zeit
const RAUM_TAKT_N = 2;
const RAUM_SIG_TAKT_N = 6;            // v1.8.162: WebRTC-Signalisierung hat eigenes Drossel-Konto
const RAUM_SIG_TTL_S = 60;            // v1.8.162: Offer/Answer/ICE nur kurz im Cache (60 s)
const RAUM_SIG_MAX = 24;
const RAUM_IDX_MAX = 40;              // v1.8.162: hoechstens so viele oeffentliche Raeume im Verzeichnis
const RAUM_IDX_TAKT_S = 5;            // v1.8.162: Fortschritt im Verzeichnis hoechstens alle 5 s je Raum
const RAUM_NEU_JE_MIN = 30;           // neue Raeume je Minute insgesamt
const RAUM_VORLAUF_MS = 15000;        // Start: so weit in der Zukunft (Server-Uhr)
const RAUM_HOST_WEG_MS = 45000;       // so lange still: der naechste Spieler wird Host
const RAUM_SPIELER_WEG_MS = 180000;   // so lange still: aus dem Raum
const RAUM_MODI = ['laps', 'time', 'practice', 'qualifying', 'endurance', 'knockout', 'derby'];

function raumCache() { return CacheService.getScriptCache(); }
function raumJetzt() { return Date.now(); }
function raumText(x, n) { return String(x === undefined || x === null ? '' : x).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n); }
function raumZahl(x, min, max) { const v = Number(x); return isFinite(v) ? Math.max(min, Math.min(max, v)) : null; }
function raumZufall(alphabet, n) {
  let s = '';
  for (let i = 0; i < n; i++) s += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  return s;
}
function raumCodeGueltig(c) { return typeof c === 'string' && c.length === RAUM_CODE_LAENGE && c.split('').every((z) => RAUM_ZEICHEN.indexOf(z) >= 0); }
function raumLesen(code) {
  const v = raumCache().get('im_r_' + code);
  if (!v) return null;
  try { return JSON.parse(v); } catch (e) { return null; }
}
function raumSchreiben(r) { r.erneuert = raumJetzt(); raumCache().put('im_r_' + r.code, JSON.stringify(r), RAUM_TTL_S); }
function raumLoeschen(r) {
  const c = raumCache();
  c.remove('im_r_' + r.code);
  c.remove('im_ixt_' + r.code);
  Object.keys(r.spieler || {}).forEach((pid) => {
    c.remove('im_p_' + r.code + '_' + pid);
    c.remove('im_sig_' + r.code + '_' + pid);
  });
  raumIndexEntfernen(r.code);
}
// Hoechstens maxN (Vorgabe RAUM_TAKT_N) Anfragen je RAUM_TAKT_MS und Schluessel.
function raumDrossel(schl, maxN) {
  const c = raumCache(), k = 'im_q_' + raumText(schl, 40), jetzt = raumJetzt();
  const grenze = maxN || RAUM_TAKT_N;
  const alt = String(c.get(k) || '').split(',').map(Number).filter((x) => isFinite(x) && jetzt - x < RAUM_TAKT_MS);
  if (alt.length >= grenze) return false;
  alt.push(jetzt);
  c.put(k, alt.join(','), 10);
  return true;
}
// v1.8.162: Oeffentliche Raumliste (Server-Browser) im CacheService (im_idx, TTL 1 h). Nur oeffentliche Raeume,
// keine persoenlichen Daten ausser dem gewaehlten Anzeigenamen, keine Schluessel, keine Adressen.
function raumIndexLesen() {
  const v = raumCache().get('im_idx');
  if (!v) return {};
  try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
}
function raumIndexSchreiben(idx) {
  raumCache().put('im_idx', JSON.stringify(idx), RAUM_TTL_S);
}
function raumIndexStrecke(r) {
  let name = '';
  try {
    const x = r.plan && r.plan.x ? JSON.parse(r.plan.x) : null;
    if (x && x.st) name = raumText(x.st.n || x.st.f || '', 32);
  } catch (e) { name = ''; }
  if (!name) {
    const h = r.spieler && r.spieler[r.host];
    if (h && h.info && h.info.sn) name = raumText(h.info.sn, 32);
  }
  return name;
}
function raumIndexEintrag(r, jetzt, staende) {
  const pids = Object.keys(r.spieler || {});
  const host = r.spieler[r.host] || r.spieler[pids[0]] || {};
  let maxRunde = 0, alleFertig = false, hatStand = false;
  if (r.phase === 'rennen' && r.start) {
    const nr = String(r.start.nr || r.nr || 0);
    let aktive = 0, fertigN = 0;
    pids.forEach((pid) => {
      const k = 'im_p_' + r.code + '_' + pid;
      let st = staende && staende[k] ? staende[k] : null;
      if (typeof st === 'string') { try { st = JSON.parse(st); } catch (e) { st = null; } }
      const s = st && st.s && String(st.s.r) === nr ? st.s : null;
      const x = r.spieler[pid];
      const aktiv = (jetzt - Math.max(x.gesehen || x.seit, st && st.ts ? st.ts : 0)) <= 20000;
      if (aktiv) aktive++;
      if (s) {
        hatStand = true;
        if (s.n > maxRunde) maxRunde = s.n;
        if (aktiv && s.f) fertigN++;
      }
    });
    if (hatStand && aktive > 0 && fertigN >= aktive) alleFertig = true;
  }
  const plan = r.plan || {};
  return {
    code: r.code,
    rname: raumText(r.rname || '', 24),
    host: raumText(host.name || '', 16),
    track: raumIndexStrecke(r),
    n: pids.length,
    max: RAUM_MAX_SPIELER,
    m: host.info && host.info.m === 'v' ? 'v' : 'r',
    phase: alleFertig ? 'fertig' : (r.phase || 'lobby'),
    modus: plan.modus || 'laps',
    limit: plan.modus === 'practice' ? 0 : (plan.limit || 5),
    lap: maxRunde,
    startAt: r.phase === 'rennen' && r.start ? (r.start.at || 0) : 0,
    erstellt: r.erstellt || jetzt,
    erneuert: jetzt
  };
}
function raumIndexAktualisieren(r, jetzt, staende) {
  if (!r || !r.code) return;
  const idx = raumIndexLesen();
  if (r.pub === false || !Object.keys(r.spieler || {}).length) {
    if (idx[r.code]) { delete idx[r.code]; raumIndexSchreiben(idx); }
    return;
  }
  if (!staende && r.phase === 'rennen') {
    const keys = Object.keys(r.spieler).map((pid) => 'im_p_' + r.code + '_' + pid);
    staende = keys.length ? raumCache().getAll(keys) : {};
  }
  idx[r.code] = raumIndexEintrag(r, jetzt, staende);
  // Veraltete Eintraege entfernen und auf RAUM_IDX_MAX begrenzen.
  const codes = Object.keys(idx).filter((c) => idx[c] && (jetzt - (idx[c].erneuert || 0)) < RAUM_TTL_S * 1000);
  codes.sort((a, b) => (idx[b].erneuert || 0) - (idx[a].erneuert || 0));
  const neu = {};
  codes.slice(0, RAUM_IDX_MAX).forEach((c) => { neu[c] = idx[c]; });
  raumIndexSchreiben(neu);
}
function raumIndexEntfernen(code) {
  const idx = raumIndexLesen();
  if (!idx[code]) return;
  delete idx[code];
  raumIndexSchreiben(idx);
}
function raumListe(jetzt) {
  const idx = raumIndexLesen();
  const codes = Object.keys(idx);
  if (!codes.length) return [];
  // Pruefen, welche Raeume noch im Cache leben (ein Sammelaufruf).
  const vorhanden = raumCache().getAll(codes.map((c) => 'im_r_' + c));
  const out = [];
  codes.forEach((c) => {
    const e = idx[c];
    if (!e || !vorhanden['im_r_' + c]) return;
    out.push({
      code: e.code, rname: e.rname || '', host: e.host || '', track: e.track || '',
      n: e.n || 0, max: e.max || RAUM_MAX_SPIELER, m: e.m === 'v' ? 'v' : 'r',
      phase: e.phase || 'lobby', modus: e.modus || 'laps', limit: e.modus === 'practice' ? 0 : (e.limit || 5),
      lap: e.lap || 0, startAt: e.startAt || 0,
      alterS: Math.max(0, Math.round((jetzt - (e.erstellt || jetzt)) / 1000))
    });
  });
  out.sort((a, b) => (b.n - a.n) || (a.alterS - b.alterS));
  return out;
}
// v1.8.162: WebRTC-Signalisierung (Offer, Answer, ICE-Kandidaten). Liegt nur fuer RAUM_SIG_TTL_S im Cache.
function raumSigText(x, n) {
  return String(x === undefined || x === null ? '' : x).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').slice(0, n);
}
function raumSigKandidat(c) {
  if (!c || typeof c !== 'object') return null;
  const cand = raumSigText(c.candidate, 360);
  if (!cand) return null;
  const o = { candidate: cand };
  if (c.sdpMid !== undefined && c.sdpMid !== null) o.sdpMid = raumText(c.sdpMid, 32);
  if (c.sdpMLineIndex !== undefined && c.sdpMLineIndex !== null) {
    const idx = raumZahl(c.sdpMLineIndex, 0, 16);
    if (idx !== null) o.sdpMLineIndex = Math.round(idx);
  }
  return o;
}
function raumSigSauber(m) {
  if (!m || typeof m !== 'object') return null;
  const t = String(m.t || '');
  if (['offer', 'answer', 'ice', 'bye'].indexOf(t) < 0) return null;
  const o = { t: t, gen: Math.round(raumZahl(m.gen, 0, 1e6) || 0) };
  if (t === 'offer' || t === 'answer') {
    const sdp = raumSigText(m.sdp, 2600);
    if (!sdp) return null;
    o.sdp = sdp;
  } else if (t === 'ice') {
    if (Array.isArray(m.cs)) {
      const cs = m.cs.slice(0, 16).map(raumSigKandidat).filter(Boolean);
      if (!cs.length) return null;
      o.cs = cs;
    } else {
      const k = raumSigKandidat(m.c);
      if (!k) return null;
      o.c = k;
    }
  }
  return o;
}
function raumSigAbholenInnen(code, pid, jetzt) {
  const k = 'im_sig_' + code + '_' + pid;
  const roh = raumCache().get(k);
  if (!roh) return [];
  raumCache().remove(k);
  let arr = [];
  try { arr = JSON.parse(roh); } catch (e) { arr = []; }
  if (!Array.isArray(arr)) arr = [];
  return arr.filter((x) => x && (jetzt - (x.at || 0)) <= RAUM_SIG_TTL_S * 1000);
}
function raumSigAbholen(code, pid, jetzt) {
  const k = 'im_sig_' + code + '_' + pid;
  if (!raumCache().get(k)) return [];
  const res = raumMitSperre(() => ({ ok: true, msgs: raumSigAbholenInnen(code, pid, jetzt) }));
  return res && res.ok && Array.isArray(res.msgs) ? res.msgs : [];
}
// v1.8.179: Optionale TURN-Relay-Server aus den Skript-Eigenschaften (PropertiesService), niemals im Repo.
// Bleibt ohne PropertiesService / UrlFetchApp 100 % lauffaehig (Offline-Selbsttest).
function raumIceServers() {
  if (typeof PropertiesService === 'undefined' || !PropertiesService || typeof PropertiesService.getScriptProperties !== 'function') return [];
  let props = null;
  try { props = PropertiesService.getScriptProperties(); } catch (e) { return []; }
  if (!props || typeof props.getProperty !== 'function') return [];
  const out = [];
  const cfId = String(props.getProperty('CF_TURN_KEY_ID') || '').trim();
  const cfTok = String(props.getProperty('CF_TURN_API_TOKEN') || '').trim();
  if (cfId && cfTok) {
    let cfList = null;
    try {
      const cached = raumCache().get('im_turn_cf');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length) cfList = parsed;
      }
    } catch (e) { cfList = null; }
    if (!cfList && typeof UrlFetchApp !== 'undefined' && UrlFetchApp && typeof UrlFetchApp.fetch === 'function') {
      try {
        const url = 'https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(cfId) + '/credentials/generate-ice-servers';
        const resp = UrlFetchApp.fetch(url, {
          method: 'post',
          contentType: 'application/json',
          headers: { Authorization: 'Bearer ' + cfTok },
          payload: JSON.stringify({ ttl: RAUM_TURN_CF_CRED_TTL_S }),
          muteHttpExceptions: true
        });
        const status = resp && typeof resp.getResponseCode === 'function' ? resp.getResponseCode() : 200;
        if (status >= 200 && status < 300) {
          const body = JSON.parse(resp.getContentText());
          const raw = body && body.iceServers;
          const arr = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? [raw] : []);
          const sauber = arr.filter((x) => x && x.urls);
          if (sauber.length) {
            cfList = sauber;
            try { raumCache().put('im_turn_cf', JSON.stringify(sauber), RAUM_TURN_CF_TTL_S); } catch (e) { /* egal */ }
          }
        }
      } catch (e) { /* TURN optional; ohne weiterlaufen */ }
    }
    if (cfList) cfList.forEach((x) => out.push(x));
  }
  const turnUrl = String(props.getProperty('TURN_URL') || '').trim();
  if (turnUrl) {
    const urls = turnUrl.split(',').map((s) => s.trim()).filter(Boolean);
    if (urls.length) {
      const entry = { urls: urls.length === 1 ? urls[0] : urls };
      const user = String(props.getProperty('TURN_USER') || '').trim();
      const pass = String(props.getProperty('TURN_PASS') || '').trim();
      if (user) entry.username = user;
      if (pass) entry.credential = pass;
      out.push(entry);
    }
  }
  return out;
}
// Angaben zum Spieler: Fahrart (r echt, v virtuell), Auto, Lack, Lackierung, Strecke (Schluessel und Code), Name der Strecke.
function raumInfo(i) {
  i = i || {};
  return { m: i.m === 'v' ? 'v' : 'r', a: raumText(i.a, 24), l: /^#[0-9a-fA-F]{6}$/.test(String(i.l || '')) ? String(i.l) : '',
           lv: raumText(i.lv, 16), sk: raumText(i.sk, 120), c: raumText(i.c, 160), sn: raumText(i.sn, 32) };
}
// Der Rennplan des Hosts: nur bekannte Felder, Zahlen begrenzt.
function raumPlan(p) {
  p = p || {};
  const modus = RAUM_MODI.indexOf(p.modus) >= 0 ? p.modus : 'laps';
  // v1.8.175 BESTELLT: "Training should have a duration of infinite like it was before"
  const limit = modus === 'practice' ? 0 : (raumZahl(p.limit, 1, 999) || 5);
  const o = { modus: modus, limit: limit, wx: raumText(p.wx, 16), wxChange: !!p.wxChange,
              fliegend: !!p.fliegend, pit: raumZahl(p.pit, 0, 9) || 0, tank: raumZahl(p.tank, 0, 999) || 0,
              autoGelb: ['aus', 'npc', 'alle'].indexOf(p.autoGelb) >= 0 ? p.autoGelb : 'aus', preset: raumText(p.preset, 24),
              ampelVerzog: raumZahl(p.ampelVerzog, 0, 4000) || 0,
              // Wetterplan, Wind, Zufallsevents des Hosts als Text (die App packt ihn aus), hoechstens 1500 Zeichen.
              x: raumText(p.x, 1500) };
  return o;
}
// Eigener Stand: Runden, Zeiten, fertig, Gelb, und bis zu 4 Positionsproben [Zeit (Server-Uhr), Ort, Quer/Anteil].
function raumStand(s) {
  s = s || {};
  const ms = (x) => { const v = raumZahl(x, 0, 86400000); return v === null ? null : Math.round(v); };
  const pos = Array.isArray(s.p) ? s.p.slice(-4).map((q) => Array.isArray(q) ? q.slice(0, 4).map((x) => { const v = Number(x); return isFinite(v) ? Math.round(v * 1000) / 1000 : 0; }) : null).filter(Boolean) : [];
  return { n: Math.round(raumZahl(s.n, 0, 9999) || 0), z: ms(s.z), l: ms(s.l), b: ms(s.b), f: s.f ? 1 : 0,
           g: raumText(s.g, 60), r: raumText(s.r, 12), p: pos, pt: s.pt === 'r' ? 'r' : 'v' };
}
function raumOeffentlich(r, jetzt) {
  const keys = Object.keys(r.spieler).map((pid) => 'im_p_' + r.code + '_' + pid);
  const staende = keys.length ? raumCache().getAll(keys) : {};
  const spieler = Object.keys(r.spieler).map((pid) => {
    const x = r.spieler[pid];
    let st = null;
    try { st = staende['im_p_' + r.code + '_' + pid] ? JSON.parse(staende['im_p_' + r.code + '_' + pid]) : null; } catch (e) { st = null; }
    return { pid: pid, name: x.name, info: x.info, seit: x.seit, alter: Math.round((jetzt - Math.max(x.gesehen || x.seit, st && st.ts ? st.ts : 0)) / 1000),
             s: st ? st.s : null, ts: st ? st.ts : null };
  }).sort((a, b) => a.seit - b.seit);
  return { code: r.code, host: r.host, phase: r.phase, plan: r.plan, start: r.start || null, nr: r.nr || 0, endeNr: r.endeNr || 0,
           pub: r.pub !== false, rname: r.rname || '', erstellt: r.erstellt || 0, spieler: spieler };
}
// Pflege unter der Sperre: stille Spieler raus, stiller Host -> naechster Spieler, Raum leer -> weg.
function raumPflegen(r, jetzt) {
  let geaendert = false;
  Object.keys(r.spieler).forEach((pid) => {
    const x = r.spieler[pid];
    if (jetzt - (x.gesehen || x.seit) > RAUM_SPIELER_WEG_MS) {
      delete r.spieler[pid];
      raumCache().remove('im_p_' + r.code + '_' + pid);
      raumCache().remove('im_sig_' + r.code + '_' + pid);
      geaendert = true;
    }
  });
  const pids = Object.keys(r.spieler).sort((a, b) => r.spieler[a].seit - r.spieler[b].seit);
  if (!pids.length) return 'leer';
  const host = r.spieler[r.host];
  if (!host || jetzt - (host.gesehen || host.seit) > RAUM_HOST_WEG_MS) {
    const neu = pids.find((p) => p !== r.host && jetzt - (r.spieler[p].gesehen || r.spieler[p].seit) <= RAUM_HOST_WEG_MS);
    if (neu && neu !== r.host) { r.host = neu; geaendert = true; }
    else if (!host) { r.host = pids[0]; geaendert = true; }
  }
  return geaendert ? 'geaendert' : '';
}
function raumMitSperre(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return { ok: false, fehler: 'Server beschaeftigt' };
  try { return fn(); } finally { lock.releaseLock(); }
}
function raumNeuerSpieler(r, name, info, jetzt) {
  let pid;
  do { pid = raumZufall('abcdefghijkmnpqrstuvwxyz23456789', 6); } while (r.spieler[pid]);
  const tok = raumZufall('abcdefghijkmnpqrstuvwxyz23456789ABCDEFGHJKMNPQRSTUVWXYZ', 20);
  r.spieler[pid] = { name: raumText(name, 16) || '?', info: raumInfo(info), seit: jetzt, gesehen: jetzt, tok: tok };
  return { pid: pid, tok: tok };
}
function raumPost(d) {
  const jetzt = raumJetzt();
  let laenge = 0;
  try { laenge = JSON.stringify(d).length; } catch (e) { laenge = RAUM_MAX_JSON + 1; }
  if (laenge > RAUM_MAX_JSON) return { ok: false, fehler: 'zu gross', zeit: jetzt };
  const a = String(d.a || '');
  const istSig = a === 'sig_send' || a === 'sig_poll';
  const drossel = istSig
    ? 's' + raumText(d.pid, 8) + raumText(d.code, 5)
    : (a === 'liste' ? 'l' + raumText(d.k, 24) : (d.pid ? 'p' + raumText(d.pid, 8) + raumText(d.code, 5) : 'n' + raumText(d.k, 24)));
  if (!raumDrossel(drossel, istSig ? RAUM_SIG_TAKT_N : RAUM_TAKT_N)) return { ok: false, fehler: 'zu schnell', zeit: jetzt };
  // v1.8.162: Server-Browser (offene oeffentliche Raeume).
  if (a === 'liste') {
    return { ok: true, zeit: raumJetzt(), raeume: raumListe(jetzt) };
  }
  if (a === 'neu') {
    const c = raumCache(), min = 'im_neu_' + Math.floor(jetzt / 60000);
    const n = Number(c.get(min) || 0);
    if (n >= RAUM_NEU_JE_MIN) return { ok: false, fehler: 'zu viele neue Raeume', zeit: jetzt };
    c.put(min, String(n + 1), 120);
    const resNeu = raumMitSperre(() => {
      let code = '';
      for (let i = 0; i < 20 && !code; i++) { const k = raumZufall(RAUM_ZEICHEN, RAUM_CODE_LAENGE); if (!raumLesen(k)) code = k; }
      if (!code) return { ok: false, fehler: 'kein Code frei', zeit: jetzt };
      const r = { code: code, host: '', phase: 'lobby', plan: raumPlan(d.plan), start: null, nr: 0, endeNr: 0,
                  pub: d.pub === false ? false : true, rname: raumText(d.rname || '', 24), erstellt: jetzt, spieler: {} };
      const ich = raumNeuerSpieler(r, d.name, d.info, jetzt);
      r.host = ich.pid;
      raumSchreiben(r);
      if (r.pub !== false) raumIndexAktualisieren(r, jetzt);
      return { ok: true, code: code, pid: ich.pid, tok: ich.tok, zeit: raumJetzt(), raum: raumOeffentlich(r, jetzt) };
    });
    if (resNeu && resNeu.ok) {
      const ice = raumIceServers();
      if (ice.length) resNeu.iceServers = ice;
    }
    return resNeu;
  }
  const code = String(d.code || '').toUpperCase();
  if (!raumCodeGueltig(code)) return { ok: false, fehler: 'Code ungueltig', zeit: jetzt };
  if (a === 'bei') {
    const resBei = raumMitSperre(() => {
      const r = raumLesen(code);
      if (!r) return { ok: false, fehler: 'Raum nicht gefunden', zeit: jetzt };
      raumPflegen(r, jetzt);
      if (Object.keys(r.spieler).length >= RAUM_MAX_SPIELER) return { ok: false, fehler: 'Raum voll', zeit: jetzt };
      const ich = raumNeuerSpieler(r, d.name, d.info, jetzt);
      if (!r.spieler[r.host]) r.host = ich.pid;
      raumSchreiben(r);
      if (r.pub !== false) raumIndexAktualisieren(r, jetzt);
      return { ok: true, code: code, pid: ich.pid, tok: ich.tok, zeit: raumJetzt(), raum: raumOeffentlich(r, jetzt) };
    });
    if (resBei && resBei.ok) {
      const ice = raumIceServers();
      if (ice.length) resBei.iceServers = ice;
    }
    return resBei;
  }
  // Ab hier nur mit eigener Kennung und Schluessel.
  let r = raumLesen(code);
  if (!r) return { ok: false, fehler: 'Raum nicht gefunden', weg: true, zeit: jetzt };
  const pid = String(d.pid || ''), ich = r.spieler[pid];
  if (!ich || ich.tok !== String(d.tok || '')) return { ok: false, fehler: 'nicht im Raum', weg: true, zeit: jetzt };
  // v1.8.162: WebRTC-Signalisierung (Offer/Answer/ICE ueber den Raumcode, kurzes Postfach je Empfaenger).
  if (a === 'sig_send') {
    const rohListe = Array.isArray(d.msgs) ? d.msgs.slice(0, 8) : [{ to: d.to, msg: d.msg }];
    const pakete = [];
    rohListe.forEach((e) => {
      if (!e || typeof e !== 'object') return;
      const to = String(e.to || '');
      if (!to || to === pid || !r.spieler[to]) return;
      const msg = raumSigSauber(e.msg);
      if (msg) pakete.push({ to: to, msg: msg });
    });
    if (!pakete.length) return { ok: false, fehler: 'ungueltiges Signal', zeit: jetzt };
    return raumMitSperre(() => {
      const r2 = raumLesen(code);
      if (!r2 || !r2.spieler[pid]) return { ok: false, fehler: 'nicht im Raum', weg: true, zeit: jetzt };
      const c = raumCache();
      pakete.forEach((pk) => {
        if (!r2.spieler[pk.to]) return;
        const k = 'im_sig_' + code + '_' + pk.to;
        let arr = [];
        try { const alt = c.get(k); if (alt) arr = JSON.parse(alt); } catch (e) { arr = []; }
        if (!Array.isArray(arr)) arr = [];
        arr = arr.filter((x) => x && (jetzt - (x.at || 0)) <= RAUM_SIG_TTL_S * 1000);
        arr.push({ from: pid, at: jetzt, msg: pk.msg });
        if (arr.length > RAUM_SIG_MAX) arr = arr.slice(-RAUM_SIG_MAX);
        c.put(k, JSON.stringify(arr), RAUM_SIG_TTL_S);
      });
      // v1.8.179: Eingehende Signale im selben Aufruf Huckepack zurueckliefern (spart 1-2 Apps-Script-Runden).
      const sig = raumSigAbholenInnen(code, pid, jetzt);
      const ant = { ok: true, zeit: raumJetzt() };
      if (sig.length) ant.sig = sig;
      return ant;
    });
  }
  if (a === 'sig_poll') {
    return { ok: true, zeit: raumJetzt(), sig: raumSigAbholen(code, pid, jetzt) };
  }
  if (a === 'zug') {
    // Eigener Stand ohne Sperre in den eigenen Eintrag. Das "gesehen" im Raum wird hoechstens alle 20 s unter der
    // Sperre nachgetragen (mit der Pflege), sonst haelt die Uhr im eigenen Eintrag (ts) den Spieler am Leben.
    if (d.s) raumCache().put('im_p_' + code + '_' + pid, JSON.stringify({ s: raumStand(d.s), ts: jetzt }), RAUM_TTL_S);
    if (jetzt - (ich.gesehen || 0) > 20000 || jetzt - (r.erneuert || 0) > 600000 || (d.info && JSON.stringify(raumInfo(d.info)) !== JSON.stringify(ich.info))) {
      const neu = raumMitSperre(() => {
        const r2 = raumLesen(code);
        if (!r2 || !r2.spieler[pid]) return { ok: false, fehler: 'nicht im Raum', weg: true, zeit: jetzt };
        r2.spieler[pid].gesehen = jetzt;
        if (d.info) r2.spieler[pid].info = raumInfo(d.info);
        const pf = raumPflegen(r2, jetzt);
        if (pf === 'leer') { raumLoeschen(r2); return { ok: false, fehler: 'Raum geschlossen', weg: true, zeit: jetzt }; }
        raumSchreiben(r2);
        if (r2.pub !== false && (pf === 'geaendert' || d.info)) raumIndexAktualisieren(r2, jetzt);
        return { ok: true, r: r2 };
      });
      if (!neu.ok) return neu;
      r = neu.r;
    }
    // v1.8.162: Rennfortschritt fuer den Server-Browser hoechstens alle RAUM_IDX_TAKT_S (5 s) je Raum nachfuehren.
    if (d.s && r.pub !== false && r.phase === 'rennen' && !raumCache().get('im_ixt_' + code)) {
      raumCache().put('im_ixt_' + code, '1', RAUM_IDX_TAKT_S);
      raumMitSperre(() => {
        const r2 = raumLesen(code);
        if (r2 && r2.pub !== false) raumIndexAktualisieren(r2, jetzt);
        return { ok: true };
      });
    }
    const antwortObj = { ok: true, zeit: raumJetzt(), raum: raumOeffentlich(r, jetzt) };
    if (d.sig) {
      const sig = raumSigAbholen(code, pid, jetzt);
      if (sig.length) antwortObj.sig = sig;
    }
    return antwortObj;
  }
  return raumMitSperre(() => {
    r = raumLesen(code);
    if (!r || !r.spieler[pid]) return { ok: false, fehler: 'nicht im Raum', weg: true, zeit: jetzt };
    r.spieler[pid].gesehen = jetzt;
    if (a === 'weg') {
      // v1.8.175 BESTELLT: "Also, if the host leaves a room, the room should be closed and not findable anymore."
      if (pid === r.host) {
        raumLoeschen(r);
        return { ok: true, zeit: raumJetzt(), geschlossen: true };
      }
      delete r.spieler[pid];
      raumCache().remove('im_p_' + code + '_' + pid);
      raumCache().remove('im_sig_' + code + '_' + pid);
      if (raumPflegen(r, jetzt) === 'leer') { raumLoeschen(r); return { ok: true, zeit: raumJetzt(), geschlossen: true }; }
      raumSchreiben(r);
      if (r.pub !== false) raumIndexAktualisieren(r, jetzt);
      return { ok: true, zeit: raumJetzt() };
    }
    if (a !== 'plan' && a !== 'start' && a !== 'ende') return { ok: false, fehler: 'unbekannte Aktion', zeit: jetzt };
    if (r.host !== pid) return { ok: false, fehler: 'nur der Host', zeit: jetzt };
    if (a === 'plan') {
      r.plan = raumPlan(d.plan);
      if (d.pub !== undefined) r.pub = d.pub === false ? false : true;
      if (d.rname !== undefined) r.rname = raumText(d.rname || '', 24);
      r.phase = 'lobby';
    }
    if (a === 'start') {
      r.plan = raumPlan(d.plan || r.plan);
      r.nr = (r.nr || 0) + 1;
      r.phase = 'rennen';
      r.start = { nr: r.nr, at: jetzt + RAUM_VORLAUF_MS };
      // Neues Rennen: alte Staende weg (sonst zaehlten die Runden des letzten Rennens fuer das Ziel).
      Object.keys(r.spieler).forEach((p) => raumCache().remove('im_p_' + code + '_' + p));
    }
    if (a === 'ende') { r.phase = 'lobby'; r.endeNr = (r.endeNr || 0) + 1; }
    raumSchreiben(r);
    raumIndexAktualisieren(r, jetzt);
    return { ok: true, zeit: raumJetzt(), raum: raumOeffentlich(r, jetzt) };
  });
}
// ==== RAUM ENDE ======================================================================================

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return antwort({ ok: false, fehler: 'kein JSON' }); }
  // v1.8.105: Internet-Mehrspieler (Raum), nur im Cache, siehe Block RAUM oben.
  if (d && d.art === 'raum') return antwort(raumPost(d));
  // STUDIE (v1.1.3): eigenes Blatt Studie2. doGet gibt es nur zusammengefasst oder anonymisiert
  // heraus (ohne Geraetekennung, Zeitpunkt, Controller) - siehe studieZusammenfassung.
  if (d && d.art === 'studie') {
    const cache = CacheService.getScriptCache();
    const cs = 's_' + String(d.geraet).slice(0, 40);
    if (cache.get(cs)) return antwort({ ok: false, fehler: 'zu schnell hintereinander' });
    cache.put(cs, '1', 60);
    return antwort(studiePost(d));
  }
  // v1.3.15: Zeiten eigener Strecken (Blatt "Strecken"), hoechstens eine je Geraet alle 15 s.
  if (d && d.art === 'strecke-zeit') {
    const cache = CacheService.getScriptCache();
    const cs = 'k_' + String(d.geraet).slice(0, 40);
    if (cache.get(cs)) return antwort({ ok: false, fehler: 'zu schnell hintereinander' });
    cache.put(cs, '1', 15);
    // v1.6.114: auch Eintraege aelterer Apps mit vf-Fahrgefuehl ohne fahrt (lagen im Ausgang) sind virtuelle Zeiten.
    return antwort((d.fahrt === 'virtuell' || /^vf-/.test(String(d.fahrgefuehl || ''))) ? svPost(d) : streckenPost(d));
  }
  if (d && (d.art === 'community-strecke' || d.art === 'community-zeit')) {
    const cache = CacheService.getScriptCache();
    const cs = 'c_' + String(d.geraet).slice(0, 40);
    if (cache.get(cs)) return antwort({ ok: false, fehler: 'zu schnell hintereinander' });
    cache.put(cs, '1', 10);
    return antwort(communityPost(d));
  }
  const fehler = pruefen(d);
  if (fehler) return antwort({ ok: false, fehler: fehler });
  // Drossel: höchstens ein Eintrag je Gerät alle 15 Sekunden.
  const cache = CacheService.getScriptCache();
  const schl = 'g_' + String(d.geraet).slice(0, 40);
  if (cache.get(schl)) return antwort({ ok: false, fehler: 'zu schnell hintereinander' });
  cache.put(schl, '1', 15);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = blatt();
    kopfErgaenzen(sh, KOPF);
    const sp = spalten();
    // Zeile in KOPF-Reihenfolge schreiben, damit umgeordnete Spalten nichts verschieben.
    const zeile = KOPF.map((name) => {
      if (name === 'zeitpunkt') return tagAnonym();
      if (name === 'challenge') return textSicher(d.challenge, 40);   // pruefen() laesst nur bekannte Werte durch
      if (name === 'modus') return textSicher(d.modus, 20);
      if (name === 'preset') return textSicher(d.preset, 20);
      if (name === 'zeit_ms') return Math.round(d.zeit_ms);
      if (name === 'runden_ms') return JSON.stringify(d.runden_ms || []);
      if (name === 'auto') return textSicher(d.auto, 40);
      if (name === 'fahrer') return textSicher(d.fahrer, 16);
      if (name === 'geraet') return textSicher(d.geraet, 40);
      if (name === 'version') return textSicher(d.version, 20);
      if (name === 'fahrt') return virtuellAngabe(d);
      if (name === 'fahrgefuehl') return virtuellAngabe(d) ? textSicher(d.fahrgefuehl, 20) : '';
      return '';
    });
    sh.appendRow(zeile);
    // v1.0.21: die Spur der schnellsten Runde (hotlap: zeit_ms, Rennen: beste Einzelrunde).
    if (d.spur) {
      try {
        const c = CHALLENGES[d.challenge];
        const r = Array.isArray(d.runden_ms) ? d.runden_ms.map(Number).filter((x) => isFinite(x) && x >= c.min) : [];
        const runde = d.modus === 'hotlap' ? Number(d.zeit_ms) : (r.length ? Math.min.apply(null, r) : 0);
        spurSpeichern(d.challenge + '|' + d.modus + '|' + d.preset + (virtuellAngabe(d) ? '|v' : ''), d, runde, c.min / Math.max(3, Number(d.spur.n) || 3) * 0.3);
      } catch (e) { /* die Zeit zaehlt auch ohne Spur */ }
    }
  } finally { lock.releaseLock(); }
  return antwort({ ok: true });
}

// Plausibilität: bekannte Werte, sinnvolle Zeiten, im Rennen die richtige Rundenzahl.
function pruefen(d) {
  if (!d || !Object.prototype.hasOwnProperty.call(CHALLENGES, String(d.challenge))) return 'unbekannte Challenge';
  if (MODI.indexOf(d.modus) < 0) return 'unbekannter Modus';
  if (PRESETS.indexOf(d.preset) < 0) return 'unbekanntes Preset';
  const c = CHALLENGES[d.challenge];
  const z = Number(d.zeit_ms);
  if (!isFinite(z) || z < c.min || z > 3600000) return 'Zeit unplausibel';
  const r = Array.isArray(d.runden_ms) ? d.runden_ms.map(Number) : [];
  if (r.some((x) => !isFinite(x))) return 'Rundenzeit unplausibel';
  if (d.modus === 'rennen') {
    if (r.length < c.runden) return 'Rundenzahl stimmt nicht';
    if (r.slice(0, c.runden).some((x) => x < c.min)) return 'Runde unter der Mindestzeit';
    const summe = r.slice(0, c.runden).reduce((a, b) => a + b, 0);
    if (Math.abs(summe - z) > 50) return 'Gesamtzeit passt nicht zu den Runden';
  } else if (r.length && Math.abs(Math.min.apply(null, r) - z) > 50) {
    return 'beste Runde passt nicht zu den Runden';
  }
  if (!d.geraet) return 'keine Geräte-Kennung';
  return '';
}

// Bestenliste: ?challenge=oval&modus=hotlap&preset=pro -> schnellste Zeiten zuerst.
// ?alle=1 (v0.8.44): alle Listen auf einmal, fuer den stuendlichen Schnappschuss (80 Strecken
// x 2 Modi x 2 Presets waeren sonst 320 Aufrufe).
function doGet(e) {
  const p = (e && e.parameter) || {};
  // DIAGNOSE: ?debug=1 zeigt, ob ein Sheet gebunden ist, die Kopfzeile und wie viele Zeilen je
  // Challenge darin stehen. Seit v0.9.3 OHNE Adresse und Namen des Sheets und ohne die letzte
  // Zeile - die Web-App ist oeffentlich, und die letzte Zeile enthielt Geraete-ID und Namen.
  if (p.debug) {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss ? ss.getSheetByName(BLATT) : null;
    let kopf = [], zeilen = 0, challenges = [];
    if (sh) {
      const werte = sh.getDataRange().getValues();
      zeilen = Math.max(0, werte.length - 1);
      kopf = (werte[0] || []).map((x) => String(x));
      const sp = {};
      kopf.forEach((name, i) => { if (name) sp[String(name).toLowerCase()] = i; });
      const gez = {};
      werte.slice(1).forEach((z) => {
        const c = sp['challenge'] === undefined ? '' : String(z[sp['challenge']] || '');
        if (!c) return;
        gez[c] = (gez[c] || 0) + 1;
      });
      challenges = Object.keys(gez).sort().map((c) => ({ id: c, n: gez[c] }));
    }
    return antwort({ ok: true, debug: true, gebunden: !!ss,
      blatt: sh ? BLATT : null,
      kopf: kopf, zeilen: zeilen, challenges: challenges });
  }
  // v1.6.56: die App fragt, ob dieses Skript virtuelle Zeiten getrennt fuehrt (sonst schickt sie keine).
  if (p.faehig) return antwort({ ok: true, virtuell: true, vstrecken: true });
  if (p.community) return antwort(communityGet());
  if (p.strecken) return antwort(streckenListe(p.geraet));
  if (p.strecke) return antwort(streckeGet(String(p.strecke)));
  if (p.vstrecken) return antwort(streckenListe(p.geraet, true));
  if (p.vstrecke) return antwort(streckeGet(String(p.vstrecke), true));
  // v1.1.3: Studie nur zusammengefasst oder anonymisiert (siehe studieZusammenfassung).
  if (p.studie === 'zusammenfassung') return antwort(studieZusammenfassung());
  if (p.studie === 'daten') return antwort(studieDatenOeffentlich());
  if (p.spurstrecke) return antwort(spurStrecke(p));   // v1.9.14: alle Spuren einer Strecke ueber alle Listen
  if (p.spurliste || p.spur) return antwort(spurGet(p));
  const sp = spalten();
  const werte = blatt().getDataRange().getValues().slice(1);
  if (p.alle) {
    const listen = {};
    werte.forEach((z) => {
      const k = zelle(sp, z, 'challenge') + '|' + zelle(sp, z, 'modus') + '|' + zelle(sp, z, 'preset')
        + (zelle(sp, z, 'fahrt') === 'virtuell' ? '|v' : '');
      if (!zelle(sp, z, 'challenge')) return;
      (listen[k] = listen[k] || []).push(zeileZuEintrag(sp, z));
    });
    Object.keys(listen).forEach((k) => {
      const l = listen[k].sort((a, b) => a.zeit_ms - b.zeit_ms);
      listen[k] = { anzahl: l.length, zeiten: l.slice(0, MAX_ZEILEN_ANTWORT) };
    });
    return antwort({ ok: true, alle: true, listen: listen });
  }
  const liste = werte
    .filter((z) => zelle(sp, z, 'challenge') === p.challenge
      && zelle(sp, z, 'modus') === p.modus && zelle(sp, z, 'preset') === p.preset
      && (zelle(sp, z, 'fahrt') === 'virtuell') === (p.fahrt === 'virtuell'))
    .map((z) => zeileZuEintrag(sp, z))
    .sort((a, b) => a.zeit_ms - b.zeit_ms);
  return antwort({ ok: true, anzahl: liste.length, zeiten: liste.slice(0, MAX_ZEILEN_ANTWORT) });
}
