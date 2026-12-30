/**
 * OmegaSim Zeiten & Telemetrie — Cloudflare Worker + D1 (SQLite)
 *
 * 100 % API-kompatibler Ersatz fuer tools/challenges-apps-script.gs:
 *   - Challenges (GET ?challenge=...&modus=...&preset=...[&fahrt=virtuell], ?alle=1, POST)
 *   - Community-Strecken (GET ?community=1, POST art 'community-strecke' / 'community-zeit')
 *   - Eigene Streckenzeiten echt & virtuell (GET ?strecken=1, ?strecke=..., ?vstrecken=1, ?vstrecke=..., POST art 'strecke-zeit')
 *   - Telemetrie-Spuren & Drivatare (GET ?spurliste=..., ?spur=...[&geraet=...], ?spurstrecke=code1,code2)
 *   - Studie (POST art 'studie', GET ?studie=zusammenfassung / ?studie=daten)
 *   - Diagnose & Faehigkeiten (GET ?faehig=1, ?debug=1)
 *   - Datenschutz (v2.1.39): Alle Zeitstempel werden je Kalendertag anonymisiert (YYYY-MM-DD in UTC, keine Uhrzeit).
 *
 * Keine Google-Echo-404s, volle CORS-Unterstuetzung, Millisekunden-Antwortzeiten,
 * und 5 GB kostenloser D1-SQLite-Speicher fuer tausende Bestzeiten & Drivatar-Spuren.
 */

const CHALLENGES = {
  'wa01-imolina': { runden: 12, min: 1220 }, 'wa02-zandwoorde': { runden: 12, min: 1810 },
  'wa03-hockenhain': { runden: 12, min: 1810 }, 'wa04-brandsby': { runden: 12, min: 1550 },
  'wa05-oultonia': { runden: 12, min: 1380 }, 'wa06-magnycour': { runden: 12, min: 1810 },
  'wa07-estorilla': { runden: 12, min: 1520 }, 'wa08-jerezito': { runden: 12, min: 1680 },
  'wa09-assenburg': { runden: 12, min: 1850 }, 'wa10-mugellino': { runden: 12, min: 1550 },
  'wa11-donningham': { runden: 12, min: 1850 }, 'wa12-knockhilly': { runden: 12, min: 1810 },
  'wa13-zolderen': { runden: 12, min: 1850 }, 'wa14-oscherlingen': { runden: 12, min: 1810 },
  'wa15-sachsenried': { runden: 12, min: 1710 }, 'wa16-anderstrup': { runden: 12, min: 1810 },
  'wa17-hungarella': { runden: 12, min: 1850 }, 'wa18-misanello': { runden: 12, min: 1680 },
  'wa19-kyalamo': { runden: 12, min: 1850 }, 'wa20-salzbergring': { runden: 12, min: 1810 },
  oval: { runden: 10, min: 2010 }, schlange: { runden: 8, min: 2310 },
  'wb03-interlagoa': { runden: 10, min: 2310 }, 'wb04-montrealle': { runden: 10, min: 1980 },
  'wb05-barcelonetta': { runden: 10, min: 2140 }, 'wb06-castelletto': { runden: 10, min: 1980 },
  'wb07-sepangga': { runden: 10, min: 1980 }, 'wb08-fujimoro': { runden: 10, min: 2310 },
  'wb09-laguna-sekka': { runden: 10, min: 2310 }, 'wb10-watkins-dale': { runden: 10, min: 2140 },
  'wb11-road-atlantica': { runden: 10, min: 2310 }, 'wb12-sebringa': { runden: 10, min: 2140 },
  'wb13-daytonella': { runden: 10, min: 2140 }, 'wb14-bathursta': { runden: 10, min: 2140 },
  'wb15-phillip-isle': { runden: 10, min: 1980 }, 'wb16-portimanta': { runden: 10, min: 2140 },
  'wb17-aragonita': { runden: 10, min: 2310 }, 'wb18-shanghaio': { runden: 10, min: 2310 },
  'wb19-istanbella': { runden: 10, min: 2310 }, 'wb20-losaya': { runden: 10, min: 2310 },
  kehre: { runden: 8, min: 2290 }, 'wc02-macaolo': { runden: 8, min: 2760 },
  'wc03-bakuna': { runden: 8, min: 2130 }, 'wc04-singaporta': { runden: 8, min: 2760 },
  'wc05-long-beacho': { runden: 8, min: 2760 }, 'wc06-adelaina': { runden: 8, min: 2430 },
  'wc07-pauvilla': { runden: 8, min: 2590 }, 'wc08-detroita': { runden: 8, min: 2760 },
  'wc09-jeddara': { runden: 8, min: 2130 }, 'wc10-norisburg': { runden: 8, min: 2760 },
  'wc11-villa-reala': { runden: 8, min: 2760 }, 'wc12-surfers-parada': { runden: 8, min: 2260 },
  'wc13-montjuicita': { runden: 8, min: 2760 }, 'wc14-pedralbia': { runden: 8, min: 2590 },
  'wc15-avusa': { runden: 8, min: 2590 }, 'wc16-monsanta': { runden: 8, min: 2430 },
  'wc17-boavistella': { runden: 8, min: 2430 }, 'wc18-miamira': { runden: 8, min: 2760 },
  'wc19-vegasina': { runden: 8, min: 2760 }, 'wc20-marinella-bay': { runden: 8, min: 2760 },
  weitblick: { runden: 8, min: 2120 }, 'wd02-francorella': { runden: 8, min: 2710 },
  'wd03-le-mansard': { runden: 8, min: 2120 }, 'wd04-reimsville': { runden: 8, min: 2420 },
  'wd05-oesterwald': { runden: 8, min: 2250 }, 'wd06-mosporto': { runden: 8, min: 2420 },
  'wd07-road-amerigo': { runden: 8, min: 2710 }, 'wd08-talladina': { runden: 8, min: 2120 },
  'wd09-brookfeld': { runden: 8, min: 2710 }, 'wd10-montlherine': { runden: 8, min: 2420 },
  'wd11-rouenna': { runden: 8, min: 2750 }, 'wd12-nivella': { runden: 8, min: 2120 },
  'wd13-zeltbach': { runden: 8, min: 2450 }, 'wd14-pergusella': { runden: 8, min: 2580 },
  'wd15-charadella': { runden: 8, min: 2550 }, 'wd16-crystal-parc': { runden: 8, min: 2120 },
  'wd17-goodwald': { runden: 8, min: 2280 }, 'wd18-thruxford': { runden: 8, min: 2250 },
  'wd19-jaramilla': { runden: 8, min: 2710 }, 'wd20-nuerbelberg': { runden: 8, min: 2450 },
  'dauer-homington': { runden: 20, min: 2010 },
  'dauer-circuitdusol': { runden: 20, min: 2920 },
  'dauer-balkonia': { runden: 100, min: 4180 },
};

const MODI = ['hotlap', 'rennen'];
const PRESETS = ['pro', 'arcade', 'propacejka', 'librecorsa'];
const C_PRESETS = ['arcade', 'pro', 'gt3', 'f1', 'realgt3', 'propacejka', 'librecorsa'];
const ST_FAHRGEFUEHLE = [
  'arcade', 'simplus', 'propacejka', 'librecorsa', 'gran', 'acc',
  'pro', 'gt3', 'f1', 'realgt3', 'omega', 'rc', 'eigen', 'unbekannt',
];
const ST_LAENGE_M = {
  S: 0.43, G: 0.43, E: 0.43, B: 0.86, R: 0.38746, L: 0.38746,
  K: 0.19373, M: 0.19373, W: 0.58643, Q: 0.58643, H: 0.80034, J: 0.80034,
};
const ST_SPIEGEL = { R: 'L', L: 'R', H: 'J', J: 'H', W: 'Q', Q: 'W', K: 'M', M: 'K' };
const MAX_ZEILEN_ANTWORT = 500;
const SP_MAX_ZEICHEN = 20000;
const SP_STRECKE_MAX = 12;

// Studie-Konstanten (Paritaet zu tools/challenges-apps-script.gs)
const S2_NARQ = 6;
const S2_ADM = [1, 2, 4];
const S2_RIV = [3, 5, 6];
const S2_STIL = ['sekunden', 'vollgas', 'gas', 'bremse', 'bremsungen', 'bremsKurve', 'lenkUnruhe', 'abfluege', 'rundenStreu'];
const S2_VIRTUELL = ['v_fahrt', 'v_fahrt_gueltig', 'v_fahrt_grund', 'v_runden_ms', 'v_beste_ms', 'v_gesamt_ms'].concat(S2_STIL.map((k) => 'v_' + k));
const S2_SPIEGEL = ['fahrt_spiegel', 'v_fahrt_spiegel'];
const S2_OEFFENTLICH = [
  'alter', 'geschlecht', 'narq_1', 'narq_2', 'narq_3', 'narq_4', 'narq_5', 'narq_6', 'bewunderung',
  'rivalitaet', 'selbst', 'rt_median', 'fruehstarts', 'verpasst', 'quelle', 'fahrt', 'fahrt_gueltig', 'preset', 'runden_ms',
  'beste_ms', 'gesamt_ms',
].concat(S2_STIL).concat(S2_VIRTUELL.filter((k) => k !== 'v_fahrt_grund')).concat(S2_SPIEGEL);
const S2_MIN_N = 5;
const S2_HYPOTHESEN = {
  H1a: ['rivalitaet', 'bremsKurve'],
  H1b: ['rivalitaet', 'abfluege'],
  H2: ['bewunderung', 'ueberschaetzung'],
  H3: ['rivalitaet', 'vollgas'],
  H4: ['rt_median', 'beste_ms'],
  H5: ['lenkUnruhe', 'rundenStreu'],
};
const S2_FAHRWERTE = ['beste_ms', 'vollgas', 'bremsKurve', 'abfluege', 'lenkUnruhe', 'rundenStreu', 'ueberschaetzung'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS },
  });
}

function textSicher(s, max = 200) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);
}

// v2.1.39: Zeitstempel je Kalendertag anonymisieren (nur YYYY-MM-DD in UTC, keine Uhrzeit).
export function tagAnonym(wert) {
  if (typeof wert === 'string') {
    const m = wert.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
  }
  const d = wert instanceof Date
    ? wert
    : new Date(wert === undefined || wert === null || wert === '' ? Date.now() : wert);
  if (!Number.isFinite(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

export function tagAnonymMs(wert) {
  const iso = tagAnonym(wert);
  const p = iso.split('-').map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2]);
}

function virtuellAngabe(d) {
  return d && d.fahrt === 'virtuell' ? 'virtuell' : '';
}

export function stTeile(code) {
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

export function stCode(teile) {
  let out = '', i = 0;
  while (i < teile.length) {
    let n = 1;
    while (i + n < teile.length && teile[i + n] === teile[i]) n++;
    out += teile[i] + (n > 1 ? n : '');
    i += n;
  }
  return out;
}

export function stSchluessel(code) {
  const roh = stTeile(code);
  if (!roh) return '';
  const a = [];
  for (const x of roh) {
    if (x === 'B') a.push('G', 'G');
    else a.push(x);
  }
  const b = a.map((x) => ST_SPIEGEL[x] || x);
  const ca = stCode(a), cb = stCode(b);
  return ca < cb ? ca : cb;
}

function stMinRundeMs(teile) {
  const m = teile.reduce((s, x) => s + (ST_LAENGE_M[x] || 0), 0);
  return Math.round((m / 2.5) * 1000 * 0.96);
}

export function svSchluessel(s) {
  const m = String(s || '').match(/^(frei:[A-Za-z0-9_-]{2,30}|[A-Za-z0-9@]{3,200})(\|gegen)?$/);
  if (!m) return '';
  const basis = m[1].startsWith('frei:') ? m[1] : stSchluessel(m[1]);
  return basis ? basis + (m[2] || '') : '';
}

function spurPruefen(spur, rundeMs, minTeilMs) {
  if (!spur || typeof spur !== 'object') return 'keine Spur';
  const n = Number(spur.n), ms = Number(spur.ms), teile = spur.teile;
  if (!(n >= 3 && n <= 200) || !Array.isArray(teile) || teile.length !== n) return 'Teilzahl stimmt nicht';
  if (!/^[A-Z0-9@]{3,200}$/.test(String(spur.code || ''))) return 'Streckencode unplausibel';
  if (Math.abs(ms - rundeMs) > 50) return 'Spur passt nicht zur Runde';
  if (Number(teile[0]) !== 0) return 'Spur beginnt nicht bei 0';
  for (let k = 1; k <= n; k++) {
    const vor = Number(teile[k - 1]), nach = k < n ? Number(teile[k]) : ms;
    if (!Number.isFinite(nach) || nach - vor < minTeilMs) return 'Teil zu schnell';
  }
  if (spur.proben && !Array.isArray(spur.proben)) return 'Proben unplausibel';
  return '';
}

async function drosselPruefen(db, key, sekunden) {
  const now = Date.now();
  const row = await db.prepare('SELECT bis_ms FROM rate_limits WHERE schluessel = ?').bind(key).first();
  if (row && Number(row.bis_ms) > now) return false;
  await db.prepare('INSERT OR REPLACE INTO rate_limits (schluessel, bis_ms) VALUES (?, ?)').bind(key, now + sekunden * 1000).run();
  return true;
}

async function spurSpeichern(db, liste, d, rundeMs, minTeilMs) {
  const spur = d && d.spur;
  if (!spur) return '';
  const f = spurPruefen(spur, rundeMs, minTeilMs);
  if (f) return f;
  const normCode = String(spur.code).split('@')[0];
  const sauber = {
    v: 1,
    code: String(spur.code),
    n: Number(spur.n),
    ms: Math.round(Number(spur.ms)),
    teile: spur.teile.map((x) => Math.round(Number(x))),
    proben: (spur.proben || []).slice(0, 400).map((p) => (
      Array.isArray(p) ? p.slice(0, 6).map((x) => Math.round(Number(x) * 10) / 10) : []
    )),
  };
  const roh = JSON.stringify(sauber);
  if (roh.length > SP_MAX_ZEICHEN) return 'Spur zu gross';
  const geraet = textSicher(d.geraet, 40);
  const ms = Math.round(rundeMs);
  const alt = await db.prepare('SELECT zeit_ms FROM spuren WHERE liste = ? AND geraet = ?').bind(liste, geraet).first();
  if (alt && Number(alt.zeit_ms) <= ms) return '';
  await db.prepare(
    'INSERT OR REPLACE INTO spuren (liste, geraet, zeitpunkt, fahrer, zeit_ms, code, spur_json) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(liste, geraet, tagAnonym(), textSicher(d.fahrer, 16), ms, normCode, roh).run();
  return '';
}

async function handleCommunityPost(db, d) {
  if (!d.geraet) return { ok: false, fehler: 'keine Geräte-Kennung' };
  if (d.art === 'community-strecke') {
    const code = String(d.code || '');
    if (!/^[A-Z0-9@]{3,200}$/.test(code)) return { ok: false, fehler: 'Streckencode unplausibel' };
    const gleich = await db.prepare('SELECT id FROM community_strecken WHERE code = ?').bind(code).first();
    if (gleich) return { ok: true, id: String(gleich.id), schonDa: true };
    const rows = (await db.prepare('SELECT id FROM community_strecken').all()).results || [];
    const max = rows.reduce((m, r) => Math.max(m, parseInt(r.id, 10) || 0), 0);
    const id = String(max + 1).padStart(4, '0');
    const preset = C_PRESETS.includes(String(d.preset || '')) ? String(d.preset) : 'pro';
    await db.prepare(
      'INSERT INTO community_strecken (id, zeitpunkt, code, name, geraet, preset) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(id, tagAnonym(), code, textSicher(d.name || ('Strecke ' + id), 32), textSicher(d.geraet, 40), preset).run();
    return { ok: true, id };
  }
  if (d.art === 'community-zeit') {
    const id = String(d.id || '');
    const ex = await db.prepare('SELECT id FROM community_strecken WHERE id = ?').bind(id).first();
    if (!ex) return { ok: false, fehler: 'unbekannte Strecke' };
    const z = Number(d.zeit_ms);
    if (!Number.isFinite(z) || z < 1000 || z > 3600000) return { ok: false, fehler: 'Zeit unplausibel' };
    const runden = Array.isArray(d.runden_ms) ? d.runden_ms.map(Number).filter(Number.isFinite) : [];
    const v = virtuellAngabe(d);
    await db.prepare(
      'INSERT INTO community_zeiten (zeitpunkt, strecke_id, zeit_ms, fahrer, geraet, runden_ms, fahrt, fahrgefuehl) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(
      tagAnonym(), id, Math.round(z), textSicher(d.fahrer, 16), textSicher(d.geraet, 40),
      runden.length ? JSON.stringify(runden) : '', v, v ? textSicher(d.fahrgefuehl, 20) : ''
    ).run();
    if (d.spur) {
      try {
        const r = runden.filter((x) => x >= 1000);
        await spurSpeichern(db, 'community|' + id + (v ? '|v' : ''), d, r.length ? Math.min(...r) : z, 40);
      } catch (e) { /* Zeit zaehlt auch ohne Spur */ }
    }
    return { ok: true };
  }
  return { ok: false, fehler: 'unbekannte Art' };
}

async function handleCommunityGet(db) {
  const tracks = ((await db.prepare('SELECT zeitpunkt, id, code, name, preset FROM community_strecken ORDER BY CAST(id AS INTEGER) ASC, id ASC').all()).results || [])
    .map((r) => ({
      zeitpunkt: tagAnonym(r.zeitpunkt),
      id: String(r.id),
      code: String(r.code),
      name: String(r.name),
      preset: C_PRESETS.includes(r.preset) ? r.preset : 'pro',
    }));
  const zRows = (await db.prepare('SELECT zeitpunkt, strecke_id, zeit_ms, fahrer, geraet, runden_ms, fahrt FROM community_zeiten ORDER BY zeit_ms ASC').all()).results || [];
  const zeiten = {};
  for (const r of zRows) {
    const id = String(r.strecke_id) + (r.fahrt === 'virtuell' ? '|v' : '');
    let rundenMs = [];
    try { rundenMs = JSON.parse(r.runden_ms || '[]'); } catch (e) { rundenMs = []; }
    const arr = (zeiten[id] = zeiten[id] || []);
    if (arr.length < 100) {
      arr.push({
        zeitpunkt: tagAnonym(r.zeitpunkt),
        zeit_ms: Number(r.zeit_ms),
        fahrer: r.fahrer,
        geraet: r.geraet,
        runden_ms: Array.isArray(rundenMs) ? rundenMs : [],
      });
    }
  }
  return { ok: true, community: true, tracks, zeiten };
}

async function handleStreckenPost(db, d) {
  if (!d.geraet) return { ok: false, fehler: 'keine Geräte-Kennung' };
  const istVirt = d.fahrt === 'virtuell' || /^vf-/.test(String(d.fahrgefuehl || ''));
  if (istVirt) {
    const key = svSchluessel(d.strecke);
    if (!key) return { ok: false, fehler: 'Streckencode unplausibel' };
    const fg = String(d.fahrgefuehl || '');
    if (!/^vf-[a-z0-9]{2,16}$/.test(fg)) return { ok: false, fehler: 'unbekanntes Fahrgefühl' };
    const teile = key.startsWith('frei:') ? null : stTeile(key.split('|')[0]);
    const min = teile ? stMinRundeMs(teile) : 1000;
    const r = Array.isArray(d.runden_ms) ? d.runden_ms.map(Number) : [];
    if (!r.length || r.length > 200 || r.some((x) => !Number.isFinite(x) || x < 0 || x > 600000)) return { ok: false, fehler: 'Rundenzeit unplausibel' };
    const gueltig = r.filter((x) => x > 0);
    if (!gueltig.length) return { ok: false, fehler: 'keine gültige Runde' };
    if (gueltig.some((x) => x < min)) return { ok: false, fehler: 'Runde unter der Mindestzeit' };
    const z = Number(d.zeit_ms);
    if (!Number.isFinite(z) || Math.abs(Math.min(...gueltig) - z) > 50) return { ok: false, fehler: 'beste Runde passt nicht zu den Runden' };
    await db.prepare(
      'INSERT INTO strecken_virtuell (zeitpunkt, fahrer, strecke, zeit_ms, runden_ms, version, geraet, auto, streckenname, fahrgefuehl) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(
      tagAnonym(), textSicher(d.fahrer, 16), key, Math.round(z), JSON.stringify(r.map(Math.round)),
      textSicher(d.version, 20), textSicher(d.geraet, 40), textSicher(d.auto, 40), textSicher(d.streckenname, 32), fg
    ).run();
    if (d.spur && teile) {
      try { await spurSpeichern(db, 'strecke|' + key + '|v', d, Math.min(...gueltig), 40); } catch (e) { /* egal */ }
    }
    return { ok: true };
  }
  const code = String(d.code || d.strecke || '');
  const teile = stTeile(code);
  if (!teile || teile.length < 3) return { ok: false, fehler: 'Streckencode unplausibel' };
  const key = stSchluessel(code);
  if (d.strecke && stSchluessel(d.strecke) !== key) return { ok: false, fehler: 'Strecke passt nicht zum Code' };
  const fg = (d.fahrgefuehl === undefined || d.fahrgefuehl === null || d.fahrgefuehl === '') ? 'unbekannt' : String(d.fahrgefuehl);
  if (!ST_FAHRGEFUEHLE.includes(fg)) return { ok: false, fehler: 'unbekanntes Fahrgefühl' };
  const min = stMinRundeMs(teile);
  const r = Array.isArray(d.runden_ms) ? d.runden_ms.map(Number) : [];
  if (!r.length || r.length > 200 || r.some((x) => !Number.isFinite(x) || x < 0 || x > 600000)) return { ok: false, fehler: 'Rundenzeit unplausibel' };
  const gueltig = r.filter((x) => x > 0);
  if (!gueltig.length) return { ok: false, fehler: 'keine gültige Runde' };
  if (gueltig.some((x) => x < min)) return { ok: false, fehler: 'Runde unter der Mindestzeit' };
  const z = Number(d.zeit_ms);
  if (!Number.isFinite(z) || Math.abs(Math.min(...gueltig) - z) > 50) return { ok: false, fehler: 'beste Runde passt nicht zu den Runden' };
  const quote = Number(d.quote);
  if (!(quote >= 0.9 && quote <= 1)) return { ok: false, fehler: 'zu wenige Teile erkannt' };
  await db.prepare(
    'INSERT INTO strecken_zeiten (zeitpunkt, fahrer, strecke, zeit_ms, runden_ms, teile, version, geraet, auto, quote, streckenname, fahrgefuehl, code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(
    tagAnonym(), textSicher(d.fahrer, 16), key, Math.round(z), JSON.stringify(r.map(Math.round)),
    teile.length, textSicher(d.version, 20), textSicher(d.geraet, 40), textSicher(d.auto, 40),
    Math.round(quote * 100) / 100, textSicher(d.streckenname, 32), fg, stCode(teile)
  ).run();
  if (d.spur) {
    try { await spurSpeichern(db, 'strecke|' + key, d, Math.min(...gueltig), 40); } catch (e) { /* Zeit zaehlt ohne Spur */ }
  }
  return { ok: true };
}

async function handleStreckenListe(db, geraet, virtuell) {
  const tbl = virtuell ? 'strecken_virtuell' : 'strecken_zeiten';
  const rows = (await db.prepare(`SELECT zeitpunkt, fahrer, strecke, zeit_ms, geraet, streckenname, fahrgefuehl FROM ${tbl}`).all()).results || [];
  const ich = String(geraet || '').slice(0, 40);
  const je = {};
  for (const r of rows) {
    const key = virtuell ? svSchluessel(r.strecke) : stSchluessel(r.strecke);
    const ms = Number(r.zeit_ms) || 0;
    if (!key || !(ms > 0)) continue;
    const fg = virtuell ? String(r.fahrgefuehl || 'vf-gt3') : (ST_FAHRGEFUEHLE.includes(r.fahrgefuehl) ? r.fahrgefuehl : 'unbekannt');
    const s = je[key] || (je[key] = { strecke: key, geraete: {}, beste_ms: 0, beste_fahrer: '', laeufe: 0, name: '', nameAt: 0, eigene: false, fg: {}, zuletzt: 0 });
    const wer = r.geraet || ('?' + r.fahrer);
    s.geraete[wer] = true;
    s.laeufe++;
    if (ich && r.geraet === ich) s.eigene = true;
    if (!s.beste_ms || ms < s.beste_ms) { s.beste_ms = ms; s.beste_fahrer = r.fahrer || ''; }
    const f = s.fg[fg] || (s.fg[fg] = { geraete: {}, beste_ms: 0, beste_fahrer: '' });
    f.geraete[wer] = true;
    if (!f.beste_ms || ms < f.beste_ms) { f.beste_ms = ms; f.beste_fahrer = r.fahrer || ''; }
    const at = tagAnonymMs(r.zeitpunkt) || 0;
    if (at > s.zuletzt) s.zuletzt = at;
    if (r.streckenname && at >= s.nameAt) { s.name = r.streckenname; s.nameAt = at; }
  }
  const strecken = Object.values(je).map((s) => {
    const jeFg = {};
    for (const [fg, v] of Object.entries(s.fg)) {
      jeFg[fg] = { fahrer: Object.keys(v.geraete).length, beste_ms: v.beste_ms, beste_fahrer: v.beste_fahrer };
    }
    return {
      strecke: s.strecke, name: s.name, fahrer: Object.keys(s.geraete).length,
      beste_ms: s.beste_ms, beste_fahrer: s.beste_fahrer, laeufe: s.laeufe,
      eigene: s.eigene, je: jeFg, zuletzt: s.zuletzt,
    };
  }).sort((a, b) => (b.fahrer - a.fahrer) || (a.beste_ms - b.beste_ms));
  return { ok: true, strecken: strecken.slice(0, MAX_ZEILEN_ANTWORT) };
}

async function handleStreckeGet(db, code, virtuell) {
  const key = virtuell ? svSchluessel(code) : stSchluessel(code);
  if (!key) return { ok: false, fehler: 'Streckencode unplausibel' };
  const tbl = virtuell ? 'strecken_virtuell' : 'strecken_zeiten';
  const rows = (await db.prepare(
    `SELECT zeitpunkt, zeit_ms, runden_ms, fahrer, geraet, auto, fahrgefuehl FROM ${tbl} WHERE strecke = ? ORDER BY zeit_ms ASC LIMIT ?`
  ).bind(key, MAX_ZEILEN_ANTWORT).all()).results || [];
  const zeiten = rows.map((r) => {
    let runden = [];
    try { runden = JSON.parse(r.runden_ms || '[]'); } catch (e) { runden = []; }
    return {
      zeitpunkt: tagAnonym(r.zeitpunkt), zeit_ms: Number(r.zeit_ms), runden_ms: Array.isArray(runden) ? runden : [],
      fahrer: r.fahrer, geraet: r.geraet, auto: r.auto, fahrgefuehl: r.fahrgefuehl,
    };
  });
  return { ok: true, strecke: key, anzahl: zeiten.length, zeiten };
}

async function handleSpurGet(db, p) {
  if (p.spurliste) {
    const liste = String(p.spurliste);
    const rows = (await db.prepare(
      'SELECT geraet, fahrer, zeit_ms FROM spuren WHERE liste = ? ORDER BY zeit_ms ASC LIMIT ?'
    ).bind(liste, MAX_ZEILEN_ANTWORT).all()).results || [];
    return {
      ok: true,
      spurliste: liste,
      spuren: rows.map((r) => ({ geraet: String(r.geraet), fahrer: String(r.fahrer), zeit_ms: Number(r.zeit_ms) })),
    };
  }
  const liste = String(p.spur || '');
  const row = p.geraet
    ? await db.prepare('SELECT liste, geraet, fahrer, zeit_ms, spur_json FROM spuren WHERE liste = ? AND geraet = ?').bind(liste, String(p.geraet)).first()
    : await db.prepare('SELECT liste, geraet, fahrer, zeit_ms, spur_json FROM spuren WHERE liste = ? ORDER BY zeit_ms ASC LIMIT 1').bind(liste).first();
  if (!row) return { ok: false, fehler: 'keine Spur' };
  let spur = null;
  try { spur = JSON.parse(row.spur_json); } catch (e) { return { ok: false, fehler: 'Spur kaputt' }; }
  return { ok: true, liste, geraet: String(row.geraet), fahrer: String(row.fahrer), zeit_ms: Number(row.zeit_ms), spur };
}

async function handleSpurStrecke(db, p) {
  const codes = String(p.spurstrecke || '').split(',').map((c) => c.trim())
    .filter((c) => /^[A-Z0-9]{3,200}$/.test(c)).slice(0, 4);
  if (!codes.length) return { ok: false, fehler: 'kein Streckencode' };
  const codeSet = new Set(codes);
  // Immer sowohl exakte Codes als auch B<->G2- und Spiegel-aequivalente Schluessel ueber stSchluessel zusammenfuehren.
  const schluessel = new Set(codes.map(stSchluessel).filter(Boolean));
  const alle = (await db.prepare('SELECT liste, geraet, fahrer, zeit_ms, code, spur_json FROM spuren ORDER BY zeit_ms ASC LIMIT 2000').all()).results || [];
  const rows = alle.filter((r) => codeSet.has(r.code) || (schluessel.size > 0 && schluessel.has(stSchluessel(r.code))));
  const je = {};
  for (const r of rows) {
    const g = String(r.geraet || '');
    if (!g) continue;
    if (!je[g] || Number(r.zeit_ms) < Number(je[g].zeit_ms)) je[g] = r;
  }
  const spuren = [];
  for (const r of Object.values(je).sort((a, b) => Number(a.zeit_ms) - Number(b.zeit_ms)).slice(0, SP_STRECKE_MAX)) {
    try {
      const spur = JSON.parse(r.spur_json);
      if (spur) spuren.push({ liste: String(r.liste), geraet: String(r.geraet), fahrer: String(r.fahrer), zeit_ms: Number(r.zeit_ms), spur });
    } catch (e) { /* kaputte Spur ueberspringen */ }
  }
  return { ok: true, spurstrecke: codes.join(','), spuren };
}

// ---- STUDIE (Paritaet zu tools/challenges-apps-script.gs) ----
function zahlIn(x, lo, hi) {
  const n = Number(x);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : '';
}

function rtMedianBerechnen(rt) {
  if (!rt || !rt.length) return '';
  const s = rt.slice().sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function studieZahl(x) {
  return x === '' || x === null || x === undefined || !Number.isFinite(Number(x)) ? null : Number(x);
}

function pearson(paare) {
  const n = paare.length;
  if (n < 3) return { r: null, n };
  const mx = paare.reduce((a, p) => a + p[0], 0) / n;
  const my = paare.reduce((a, p) => a + p[1], 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const p of paare) {
    sxy += (p[0] - mx) * (p[1] - my);
    sxx += (p[0] - mx) * (p[0] - mx);
    syy += (p[1] - my) * (p[1] - my);
  }
  return { r: sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null, n };
}

function studieMitUeberschaetzung(zeilen) {
  const mitZeit = zeilen.filter((o) => Number(o.fahrt_gueltig) === 1 && studieZahl(o.beste_ms));
  const sortiert = mitZeit.map((o) => Number(o.beste_ms)).sort((a, b) => a - b);
  const rangVon = {};
  sortiert.forEach((v, idx) => {
    if (rangVon[v] === undefined) rangVon[v] = { sum: idx + 1, n: 1 };
    else { rangVon[v].sum += idx + 1; rangVon[v].n++; }
  });
  Object.keys(rangVon).forEach((v) => { rangVon[v] = rangVon[v].sum / rangVon[v].n; });
  for (const o of zeilen) {
    o.ueberschaetzung = null;
    if (Number(o.fahrt_gueltig) !== 1 || !studieZahl(o.beste_ms) || sortiert.length < 2) continue;
    const rang = rangVon[Number(o.beste_ms)];
    const leistung = 1 - (rang - 1) / (sortiert.length - 1);
    o.ueberschaetzung = (Number(o.selbst) - 1) / 6 - leistung;
  }
  return zeilen;
}

async function handleStudiePost(db, d) {
  if (!d.geraet) return { ok: false, fehler: 'keine Geräte-Kennung' };
  const alter = Number(d.alter);
  if (!(alter >= 18 && alter <= 99 && Math.round(alter) === alter)) return { ok: false, fehler: 'Alter unplausibel' };
  if (!['w', 'm', 'd', 'k'].includes(d.geschlecht)) return { ok: false, fehler: 'Geschlecht unbekannt' };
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
  const grenzen = {
    sekunden: [0, 7200], vollgas: [0, 1], gas: [0, 1], bremse: [0, 1], bremsungen: [0, 600],
    bremsKurve: [0, 1], lenkUnruhe: [0, 50], abfluege: [0, 60], rundenStreu: [0, 5],
  };
  const v = d.fahrt_virtuell && typeof d.fahrt_virtuell === 'object' ? d.fahrt_virtuell : null;
  const vStil = v && v.stil && typeof v.stil === 'object' ? v.stil : {};
  const vRunden = v && Array.isArray(v.runden_ms) ? v.runden_ms.map(Number).filter((x) => x >= 500 && x <= 600000).slice(0, 12) : [];
  const obj = {
    alter,
    geschlecht: d.geschlecht,
    narq_version: textSicher(d.narqVersion || 'S6', 8),
    narq_1: narq[0], narq_2: narq[1], narq_3: narq[2], narq_4: narq[3], narq_5: narq[4], narq_6: narq[5],
    bewunderung: mw(S2_ADM),
    rivalitaet: mw(S2_RIV),
    selbst,
    rt_ms: JSON.stringify(rt),
    rt_median: rtMedianBerechnen(rt),
    fruehstarts: Math.max(0, Number(d.fruehstarts) || 0),
    verpasst: Math.max(0, Number(d.verpasst) || 0),
    quelle: textSicher(d.quelle, 20),
    controller: textSicher(d.controller, 80),
    version: textSicher(d.version, 20),
    sprache: textSicher(d.sprache, 5),
    fahrt: f ? 1 : 0,
    fahrt_gueltig: f && f.gueltig === true ? 1 : 0,
    fahrt_grund: f ? textSicher(f.grund, 60) : '',
    preset: f ? textSicher(f.preset, 12) : '',
    runden_ms: JSON.stringify(runden),
    beste_ms: f ? (runden.length ? Math.min(...runden) : zahlIn(f.beste_ms, 500, 600000)) : '',
    gesamt_ms: f ? zahlIn(f.gesamt_ms, 500, 3600000) : '',
    v_fahrt: v ? 1 : 0,
    v_fahrt_gueltig: v && v.gueltig === true ? 1 : 0,
    v_fahrt_grund: v ? textSicher(v.grund, 60) : '',
    v_runden_ms: JSON.stringify(vRunden),
    v_beste_ms: v ? (vRunden.length ? Math.min(...vRunden) : zahlIn(v.beste_ms, 500, 600000)) : '',
    v_gesamt_ms: v ? zahlIn(v.gesamt_ms, 500, 3600000) : '',
    fahrt_spiegel: f ? (f.spiegel === true ? 1 : 0) : '',
    v_fahrt_spiegel: v ? (v.spiegel === true ? 1 : 0) : '',
  };
  for (const k of S2_STIL) {
    obj[k] = (f && stil[k] !== null && stil[k] !== undefined) ? zahlIn(stil[k], grenzen[k][0], grenzen[k][1]) : '';
    obj['v_' + k] = (v && vStil[k] !== null && vStil[k] !== undefined) ? zahlIn(vStil[k], grenzen[k][0], grenzen[k][1]) : '';
  }
  await db.prepare('INSERT INTO studie_teilnahmen (zeitpunkt, geraet, daten_json) VALUES (?, ?, ?)')
    .bind(tagAnonym(), textSicher(d.geraet, 40), JSON.stringify(obj)).run();
  return { ok: true };
}

async function studieZeilen(db) {
  const rows = (await db.prepare('SELECT geraet, daten_json FROM studie_teilnahmen ORDER BY id ASC').all()).results || [];
  const gesehen = new Set();
  const out = [];
  for (const r of rows) {
    const g = String(r.geraet || '');
    if (!g || gesehen.has(g)) continue;
    gesehen.add(g);
    try {
      const o = JSON.parse(r.daten_json || '{}');
      if (o && typeof o === 'object') out.push(o);
    } catch (e) { /* kaputten Eintrag ueberspringen */ }
  }
  return out;
}

async function handleStudieZusammenfassung(db) {
  const zeilen = studieMitUeberschaetzung(await studieZeilen(db));
  const n = zeilen.length;
  const wert = (o, k) => (S2_FAHRWERTE.includes(k) && Number(o.fahrt_gueltig) !== 1) ? null : studieZahl(o[k]);
  const kennwerte = {};
  for (const k of ['rivalitaet', 'bewunderung', 'rt_median', 'beste_ms', 'vollgas', 'bremsKurve', 'abfluege', 'lenkUnruhe', 'rundenStreu']) {
    const v = zeilen.map((o) => wert(o, k)).filter((x) => x !== null);
    if (v.length < S2_MIN_N) continue;
    kennwerte[k] = { n: v.length, mittel: v.reduce((a, b) => a + b, 0) / v.length, min: Math.min(...v), max: Math.max(...v) };
  }
  const hypothesen = {};
  for (const [h, [x, y]] of Object.entries(S2_HYPOTHESEN)) {
    const paare = zeilen.map((o) => [wert(o, x), wert(o, y)]).filter((p) => p[0] !== null && p[1] !== null);
    const r = pearson(paare);
    hypothesen[h] = paare.length >= S2_MIN_N ? r : { r: null, n: paare.length };
  }
  return { ok: true, n, kennwerte, hypothesen };
}

async function handleStudieDaten(db) {
  const zeilen = (await studieZeilen(db)).map((o) => {
    const x = {};
    for (const k of S2_OEFFENTLICH) x[k] = o[k] === undefined ? '' : o[k];
    return x;
  });
  for (let i = zeilen.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = zeilen[i]; zeilen[i] = zeilen[j]; zeilen[j] = t;
  }
  return { ok: true, n: zeilen.length, spalten: S2_OEFFENTLICH, daten: zeilen };
}

function pruefenChallenge(d) {
  if (!d || !Object.prototype.hasOwnProperty.call(CHALLENGES, String(d.challenge))) return 'unbekannte Challenge';
  if (!MODI.includes(d.modus)) return 'unbekannter Modus';
  if (!PRESETS.includes(d.preset)) return 'unbekanntes Preset';
  const c = CHALLENGES[d.challenge];
  const z = Number(d.zeit_ms);
  if (!Number.isFinite(z) || z < c.min || z > 3600000) return 'Zeit unplausibel';
  const r = Array.isArray(d.runden_ms) ? d.runden_ms.map(Number) : [];
  if (r.some((x) => !Number.isFinite(x))) return 'Rundenzeit unplausibel';
  if (d.modus === 'rennen') {
    if (r.length < c.runden) return 'Rundenzahl stimmt nicht';
    if (r.slice(0, c.runden).some((x) => x < c.min)) return 'Runde unter der Mindestzeit';
    const summe = r.slice(0, c.runden).reduce((a, b) => a + b, 0);
    if (Math.abs(summe - z) > 50) return 'Gesamtzeit passt nicht zu den Runden';
  } else if (r.length && Math.abs(Math.min(...r) - z) > 50) {
    return 'beste Runde passt nicht zu den Runden';
  }
  if (!d.geraet) return 'keine Geräte-Kennung';
  return '';
}

function rowToChallengeEntry(r) {
  let rundenMs = [];
  try { rundenMs = JSON.parse(r.runden_ms || '[]'); } catch (e) { rundenMs = []; }
  return {
    zeitpunkt: tagAnonym(r.zeitpunkt),
    zeit_ms: Number(r.zeit_ms) || 0,
    auto: r.auto || '',
    fahrer: r.fahrer || '',
    geraet: r.geraet || '',
    runden: Array.isArray(rundenMs) ? rundenMs.length : 0,
    runden_ms: Array.isArray(rundenMs) ? rundenMs : [],
  };
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const db = env && env.DB;
    if (!db) return json({ ok: false, fehler: 'D1-Datenbank (DB) nicht gebunden' }, 500);

    try {
      if (request.method === 'POST') {
        let d;
        try { d = JSON.parse(await request.text()); } catch (e) { return json({ ok: false, fehler: 'kein JSON' }); }
        if (!d || typeof d !== 'object') return json({ ok: false, fehler: 'kein JSON' });

        if (d.art === 'studie') {
          if (!(await drosselPruefen(db, 's_' + textSicher(d.geraet, 40), 60))) {
            return json({ ok: false, fehler: 'zu schnell hintereinander' });
          }
          return json(await handleStudiePost(db, d));
        }
        if (d.art === 'strecke-zeit') {
          if (!(await drosselPruefen(db, 'k_' + textSicher(d.geraet, 40), 15))) {
            return json({ ok: false, fehler: 'zu schnell hintereinander' });
          }
          return json(await handleStreckenPost(db, d));
        }
        if (d.art === 'community-strecke' || d.art === 'community-zeit') {
          if (!(await drosselPruefen(db, 'c_' + textSicher(d.geraet, 40), 10))) {
            return json({ ok: false, fehler: 'zu schnell hintereinander' });
          }
          return json(await handleCommunityPost(db, d));
        }
        const fehler = pruefenChallenge(d);
        if (fehler) return json({ ok: false, fehler });
        if (!(await drosselPruefen(db, 'g_' + textSicher(d.geraet, 40), 15))) {
          return json({ ok: false, fehler: 'zu schnell hintereinander' });
        }
        const v = virtuellAngabe(d);
        await db.prepare(
          'INSERT INTO zeiten (zeitpunkt, challenge, modus, preset, zeit_ms, runden_ms, auto, fahrer, geraet, version, fahrt, fahrgefuehl) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(
          tagAnonym(), textSicher(d.challenge, 40), textSicher(d.modus, 20), textSicher(d.preset, 20),
          Math.round(d.zeit_ms), JSON.stringify(d.runden_ms || []), textSicher(d.auto, 40),
          textSicher(d.fahrer, 16), textSicher(d.geraet, 40), textSicher(d.version, 20),
          v, v ? textSicher(d.fahrgefuehl, 20) : ''
        ).run();
        if (d.spur) {
          try {
            const c = CHALLENGES[d.challenge];
            const r = Array.isArray(d.runden_ms) ? d.runden_ms.map(Number).filter((x) => Number.isFinite(x) && x >= c.min) : [];
            const runde = d.modus === 'hotlap' ? Number(d.zeit_ms) : (r.length ? Math.min(...r) : 0);
            const liste = d.challenge + '|' + d.modus + '|' + d.preset + (v ? '|v' : '');
            await spurSpeichern(db, liste, d, runde, (c.min / Math.max(3, Number(d.spur.n) || 3)) * 0.3);
          } catch (e) { /* Zeit zaehlt auch ohne Spur */ }
        }
        return json({ ok: true });
      }

      if (request.method === 'GET') {
        const url = new URL(request.url);
        const p = Object.fromEntries(url.searchParams.entries());
        if (p.faehig) return json({ ok: true, virtuell: true, vstrecken: true, spurstrecke: true, tagAnonym: true, backend: 'cloudflare-d1' });
        if (p.debug) {
          const cnt = await db.prepare('SELECT COUNT(*) AS n FROM zeiten').first();
          const csCnt = await db.prepare('SELECT COUNT(*) AS n FROM community_strecken').first();
          const czCnt = await db.prepare('SELECT COUNT(*) AS n FROM community_zeiten').first();
          const stCnt = await db.prepare('SELECT COUNT(*) AS n FROM strecken_zeiten').first();
          const svCnt = await db.prepare('SELECT COUNT(*) AS n FROM strecken_virtuell').first();
          const spCnt = await db.prepare('SELECT COUNT(*) AS n FROM spuren').first();
          const suCnt = await db.prepare('SELECT COUNT(*) AS n FROM studie_teilnahmen').first();
          const chRows = (await db.prepare('SELECT challenge AS id, COUNT(*) AS n FROM zeiten GROUP BY challenge ORDER BY challenge ASC').all()).results || [];
          return json({
            ok: true, debug: true, gebunden: true, backend: 'cloudflare-d1',
            zeilen: Number(cnt?.n || 0),
            community_strecken: Number(csCnt?.n || 0),
            community_zeiten: Number(czCnt?.n || 0),
            strecken_zeiten: Number(stCnt?.n || 0),
            strecken_virtuell: Number(svCnt?.n || 0),
            spuren: Number(spCnt?.n || 0),
            studie: Number(suCnt?.n || 0),
            challenges: chRows,
          });
        }
        if (p.community) return json(await handleCommunityGet(db));
        if (p.strecken) return json(await handleStreckenListe(db, p.geraet, false));
        if (p.strecke) return json(await handleStreckeGet(db, String(p.strecke), false));
        if (p.vstrecken) return json(await handleStreckenListe(db, p.geraet, true));
        if (p.vstrecke) return json(await handleStreckeGet(db, String(p.vstrecke), true));
        if (p.studie === 'zusammenfassung') return json(await handleStudieZusammenfassung(db));
        if (p.studie === 'daten') return json(await handleStudieDaten(db));
        if (p.spurstrecke) return json(await handleSpurStrecke(db, p));
        if (p.spurliste || p.spur) return json(await handleSpurGet(db, p));
        if (p.alle) {
          const rows = (await db.prepare('SELECT * FROM zeiten ORDER BY zeit_ms ASC').all()).results || [];
          const listen = {};
          for (const r of rows) {
            const k = r.challenge + '|' + r.modus + '|' + r.preset + (r.fahrt === 'virtuell' ? '|v' : '');
            (listen[k] = listen[k] || []).push(rowToChallengeEntry(r));
          }
          for (const k of Object.keys(listen)) {
            listen[k] = { anzahl: listen[k].length, zeiten: listen[k].slice(0, MAX_ZEILEN_ANTWORT) };
          }
          return json({ ok: true, alle: true, listen });
        }
        const fahrt = p.fahrt === 'virtuell' ? 'virtuell' : '';
        const rows = (await db.prepare(
          'SELECT * FROM zeiten WHERE challenge = ? AND modus = ? AND preset = ? AND fahrt = ? ORDER BY zeit_ms ASC LIMIT ?'
        ).bind(String(p.challenge || ''), String(p.modus || ''), String(p.preset || ''), fahrt, MAX_ZEILEN_ANTWORT).all()).results || [];
        const zeiten = rows.map(rowToChallengeEntry);
        return json({ ok: true, anzahl: zeiten.length, zeiten });
      }

      return json({ ok: false, fehler: 'Methode nicht unterstützt' }, 405);
    } catch (err) {
      return json({ ok: false, fehler: String(err && err.message || err) }, 500);
    }
  },
};
