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
  return { zeitpunkt: zelle(sp, z, 'zeitpunkt'), zeit_ms: zelleZahl(sp, z, 'zeit_ms'),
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
    .map((z) => ({ zeitpunkt: z[0], id: String(z[1]), code: String(z[2]), name: String(z[3]),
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
      sh.appendRow([new Date(), id, code, textSicher(d.name || ('Strecke ' + id), 32),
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
      czb.appendRow([new Date(), id, Math.round(z), textSicher(d.fahrer, 16),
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
    (zeiten[id] = zeiten[id] || []).push({ zeitpunkt: z[0], zeit_ms: Number(z[2]), fahrer: z[3], geraet: z[4],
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
    stBlatt().appendRow([new Date(), textSicher(d.fahrer, 16), stSchluessel(code), Math.round(z),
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
    blattMit(SV_BLATT, SV_KOPF).appendRow([new Date(), textSicher(d.fahrer, 16), key, Math.round(z), JSON.stringify(r.map(Math.round)),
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
    return { zeitpunkt: o.zeitpunkt, fahrer: String(o.fahrer || ''), strecke: svSchluessel(o.strecke),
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
    return { zeitpunkt: o.zeitpunkt, fahrer: String(o.fahrer || ''), strecke: stSchluessel(o.code || o.strecke),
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
    const at = new Date(z.zeitpunkt).getTime() || 0;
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
    .map((z) => ({ zeitpunkt: z.zeitpunkt, zeit_ms: z.zeit_ms, runden_ms: z.runden_ms, fahrer: z.fahrer, geraet: z.geraet,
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
      sh.getRange(i + 1, 1, 1, SP_KOPF.length).setValues([[new Date(), liste, textSicher(geraet, 40),
        textSicher(d.fahrer, 16), Math.round(rundeMs), roh]]);
      return '';
    }
  }
  sh.appendRow([new Date(), liste, textSicher(geraet, 40), textSicher(d.fahrer, 16), Math.round(rundeMs), roh]);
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
function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return antwort({ ok: false, fehler: 'kein JSON' }); }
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
      if (name === 'zeitpunkt') return new Date();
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
