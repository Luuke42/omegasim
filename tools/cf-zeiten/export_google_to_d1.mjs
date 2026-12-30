#!/usr/bin/env node
/**
 * Verlustfreier Komplett-Export aller OmegaSim-Zeiten & Drivatar-Spuren
 * vom bisherigen Google Apps Script in ein idempotentes Cloudflare-D1-SQL-Skript.
 *
 * Verwendung:
 *   node tools/cf-zeiten/export_google_to_d1.mjs
 *
 * Erzeugt in tools/cf-zeiten/migration/ (gitignored):
 *   - backup_google_export.json       (vollstaendiges JSON-Archiv aller Tabellen & Spuren)
 *   - migration_from_google.sql       (idempotentes SQLite/D1-Importskript, Tages-anonymisiert YYYY-MM-DD)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stSchluessel, stTeile, stCode, svSchluessel, tagAnonym } from './src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..');
const OUT_DIR = path.join(HERE, 'migration');

const GOOGLE_URL = process.env.GOOGLE_ZEITEN_URL || (
  'https://script.google.com/macros/s/'
  + 'AKfycbxCgxLcORkrqnp1QU_9d3r1x6HuBor2ZlB6vFQFf1cT_noiVm_ePWPMWcKfbDsB7G-C/exec'
);

const SPIEGEL = { R: 'L', L: 'R', H: 'J', J: 'H', W: 'Q', Q: 'W', K: 'M', M: 'K' };

function mirrorCode(code) {
  const teile = stTeile(code);
  if (!teile) return '';
  return stCode(teile.map((x) => SPIEGEL[x] || x));
}

function sqlStr(v) {
  return "'" + String(v === undefined || v === null ? '' : v).replace(/'/g, "''") + "'";
}

function sqlNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? String(n) : String(fallback);
}

async function fetchJson(query, label = query) {
  let lastErr = null;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const res = await fetch(GOOGLE_URL + '?' + query, { redirect: 'follow' });
      const text = await res.text();
      if (text.trim().startsWith('{')) {
        const j = JSON.parse(text);
        if (j && j.ok) return j;
        lastErr = new Error(j && j.fehler ? j.fehler : 'ok=false');
      } else {
        lastErr = new Error(`HTTP ${res.status} non-JSON (${text.slice(0, 80).replace(/\s+/g, ' ')})`);
      }
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 700 * attempt));
  }
  throw new Error(`Google Apps Script Fehler bei ${label}: ${lastErr && lastErr.message}`);
}

async function fetchJsonOptional(query) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(GOOGLE_URL + '?' + query, { redirect: 'follow' });
      const text = await res.text();
      if (text.trim().startsWith('{')) return JSON.parse(text);
    } catch {}
    await new Promise((r) => setTimeout(r, 500 * attempt));
  }
  return null;
}

async function runPool(items, concurrency, fn) {
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const cur = items[idx++];
      await fn(cur, idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, () => worker()));
}

function readChallengeCodesFromApp() {
  const p = path.join(REPO_ROOT, 'src', '72-challenges.js');
  if (!fs.existsSync(p)) return [];
  const src = fs.readFileSync(p, 'utf8');
  const codes = new Set();
  for (const m of src.matchAll(/code:\s*'([A-Z0-9@]+)'/g)) {
    codes.add(m[1].split('@')[0]);
  }
  return [...codes];
}

async function main() {
  const fromBackup = process.argv.includes('--from-backup');
  let zeitenRows, communityStrecken, communityZeiten, streckenZeiten, streckenVirtuell, spurenRows, studieCount, exportedAt;

  if (fromBackup) {
    const b = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'backup_google_export.json'), 'utf8'));
    zeitenRows = b.zeiten || [];
    communityStrecken = b.community_strecken || [];
    communityZeiten = b.community_zeiten || [];
    streckenZeiten = b.strecken_zeiten || [];
    streckenVirtuell = b.strecken_virtuell || [];
    spurenRows = b.spuren || [];
    studieCount = Number((b.counts && b.counts.studie) || 0);
    exportedAt = b.exportedAt || new Date().toISOString();
    console.log('=== Regeneriere D1-SQL aus vorhandenem backup_google_export.json ===');
  } else {
    console.log('=== OmegaSim Verlustfreier Export: Google Apps Script -> Cloudflare D1 ===');
    console.log('Quelle:', GOOGLE_URL);

  // 1. Grunddaten laden
  const [debug, alle, community, streckenList, vstreckenList, studieZ] = await Promise.all([
    fetchJson('debug=1', 'debug=1'),
    fetchJson('alle=1', 'alle=1'),
    fetchJson('community=1', 'community=1'),
    fetchJson('strecken=1', 'strecken=1'),
    fetchJson('vstrecken=1', 'vstrecken=1'),
    fetchJsonOptional('studie=zusammenfassung'),
  ]);

  // 2. Challenges (?alle=1)
  zeitenRows = [];
  for (const [key, bucket] of Object.entries(alle.listen || {})) {
    const parts = key.split('|');
    const challenge = parts[0] || '';
    const modus = parts[1] || '';
    const preset = parts[2] || '';
    const fahrt = parts[3] === 'v' ? 'virtuell' : '';
    for (const z of (bucket.zeiten || [])) {
      zeitenRows.push({
        zeitpunkt: tagAnonym(z.zeitpunkt),
        challenge,
        modus,
        preset,
        zeit_ms: Math.round(Number(z.zeit_ms) || 0),
        runden_ms: JSON.stringify(Array.isArray(z.runden_ms) ? z.runden_ms.map(Number) : []),
        auto: String(z.auto || ''),
        fahrer: String(z.fahrer || ''),
        geraet: String(z.geraet || ''),
        version: '',
        fahrt,
        fahrgefuehl: '',
      });
    }
  }
  if (zeitenRows.length !== Number(debug.zeilen || 0)) {
    throw new Error(`Challenge-Zeilen-Abweichung: debug=${debug.zeilen} vs alle=${zeitenRows.length}`);
  }
  console.log(`  [1/6] Challenges (zeiten): ${zeitenRows.length} Zeilen (exact match mit ?debug=1)`);

  // 3. Community-Strecken & Zeiten
  communityStrecken = (community.tracks || []).map((t) => ({
    id: String(t.id),
    zeitpunkt: tagAnonym(t.zeitpunkt),
    code: String(t.code),
    name: String(t.name || ''),
    geraet: '',
    preset: String(t.preset || 'pro'),
  }));
  communityZeiten = [];
  for (const [k, list] of Object.entries(community.zeiten || {})) {
    const isVirt = k.endsWith('|v');
    const streckeId = isVirt ? k.slice(0, -2) : k;
    for (const z of (list || [])) {
      communityZeiten.push({
        zeitpunkt: tagAnonym(z.zeitpunkt),
        strecke_id: streckeId,
        zeit_ms: Math.round(Number(z.zeit_ms) || 0),
        fahrer: String(z.fahrer || ''),
        geraet: String(z.geraet || ''),
        runden_ms: JSON.stringify(Array.isArray(z.runden_ms) ? z.runden_ms.map(Number) : []),
        fahrt: isVirt ? 'virtuell' : '',
        fahrgefuehl: '',
      });
    }
  }
  console.log(`  [2/6] Community: ${communityStrecken.length} Strecken, ${communityZeiten.length} Zeiten`);

  // 4. Echte Streckenzeiten
  const realTracks = streckenList.strecken || [];
  const expectedRealRuns = realTracks.reduce((s, t) => s + (Number(t.laeufe) || 0), 0);
  streckenZeiten = [];
  await runPool(realTracks, 6, async (t) => {
    const j = await fetchJson('strecke=' + encodeURIComponent(t.strecke), 'strecke=' + t.strecke);
    const key = stSchluessel(t.strecke) || t.strecke;
    const teile = stTeile(key);
    for (const z of (j.zeiten || [])) {
      streckenZeiten.push({
        zeitpunkt: tagAnonym(z.zeitpunkt),
        fahrer: String(z.fahrer || ''),
        strecke: key,
        zeit_ms: Math.round(Number(z.zeit_ms) || 0),
        runden_ms: JSON.stringify(Array.isArray(z.runden_ms) ? z.runden_ms.map(Number) : []),
        teile: teile ? teile.length : 0,
        version: '',
        geraet: String(z.geraet || ''),
        auto: String(z.auto || ''),
        quote: 1.0,
        streckenname: String(t.name || ''),
        fahrgefuehl: String(z.fahrgefuehl || 'unbekannt'),
        code: key,
      });
    }
  });
  if (streckenZeiten.length !== expectedRealRuns) {
    throw new Error(`Echte Streckenzeiten Abweichung: erwartet=${expectedRealRuns} vs geladen=${streckenZeiten.length}`);
  }
  console.log(`  [3/6] Echte Streckenzeiten: ${streckenZeiten.length} Laeufe auf ${realTracks.length} Strecken (100 % vollstaendig)`);

  // 5. Virtuelle Streckenzeiten
  const virtTracks = vstreckenList.strecken || [];
  const expectedVirtRuns = virtTracks.reduce((s, t) => s + (Number(t.laeufe) || 0), 0);
  streckenVirtuell = [];
  await runPool(virtTracks, 6, async (t) => {
    const j = await fetchJson('vstrecke=' + encodeURIComponent(t.strecke), 'vstrecke=' + t.strecke);
    const key = svSchluessel(t.strecke) || t.strecke;
    for (const z of (j.zeiten || [])) {
      streckenVirtuell.push({
        zeitpunkt: tagAnonym(z.zeitpunkt),
        fahrer: String(z.fahrer || ''),
        strecke: key,
        zeit_ms: Math.round(Number(z.zeit_ms) || 0),
        runden_ms: JSON.stringify(Array.isArray(z.runden_ms) ? z.runden_ms.map(Number) : []),
        version: '',
        geraet: String(z.geraet || ''),
        auto: String(z.auto || ''),
        streckenname: String(t.name || ''),
        fahrgefuehl: String(z.fahrgefuehl || 'vf-gt3'),
      });
    }
  });
  if (streckenVirtuell.length !== expectedVirtRuns) {
    throw new Error(`Virtuelle Streckenzeiten Abweichung: erwartet=${expectedVirtRuns} vs geladen=${streckenVirtuell.length}`);
  }
  console.log(`  [4/6] Virtuelle Streckenzeiten: ${streckenVirtuell.length} Laeufe auf ${virtTracks.length} Strecken (100 % vollstaendig)`);

  // 6. Alle Spuren / Drivatare (ueber alle Listen + alle bekannten Streckencodes)
  const spurenMap = new Map(); // `${liste}||${geraet}` -> row
  const spurListen = new Set();
  for (const k of Object.keys(alle.listen || {})) spurListen.add(k);
  for (const t of communityStrecken) {
    spurListen.add('community|' + t.id);
    spurListen.add('community|' + t.id + '|v');
  }
  for (const t of realTracks) spurListen.add('strecke|' + t.strecke);
  for (const t of virtTracks) {
    if (!String(t.strecke).startsWith('frei:')) spurListen.add('strecke|' + t.strecke + '|v');
  }

  const spurDownloads = [];
  await runPool([...spurListen], 6, async (liste) => {
    const j = await fetchJsonOptional('spurliste=' + encodeURIComponent(liste));
    if (j && j.ok && Array.isArray(j.spuren)) {
      for (const s of j.spuren) {
        spurDownloads.push({ liste, geraet: String(s.geraet || '') });
      }
    }
  });

  await runPool(spurDownloads, 6, async ({ liste, geraet }) => {
    const j = await fetchJson(
      'spur=' + encodeURIComponent(liste) + '&geraet=' + encodeURIComponent(geraet),
      `spur=${liste}&geraet=${geraet}`
    );
    if (j && j.ok && j.spur) {
      const code = String(j.spur.code || '').split('@')[0];
      spurenMap.set(liste + '||' + geraet, {
        liste,
        geraet: String(j.geraet || geraet),
        zeitpunkt: tagAnonym(),
        fahrer: String(j.fahrer || ''),
        zeit_ms: Math.round(Number(j.zeit_ms) || 0),
        code,
        spur_json: JSON.stringify(j.spur),
      });
    }
  });

  // Zusaetzlicher Tiefenscan ueber ?spurstrecke= fuer alle bekannten Streckencodes (+ Spiegel)
  const trackCodes = new Set();
  for (const c of readChallengeCodesFromApp()) trackCodes.add(c);
  for (const t of communityStrecken) trackCodes.add(String(t.code || '').split('@')[0]);
  for (const t of realTracks) trackCodes.add(String(t.strecke || '').split('@')[0]);
  for (const t of virtTracks) {
    const raw = String(t.strecke || '').split('|')[0];
    if (!raw.startsWith('frei:')) trackCodes.add(raw);
  }
  const uniquePairs = new Map();
  for (const c of trackCodes) {
    const clean = c.replace(/[^A-Z0-9]/g, '');
    if (!clean || clean.length < 3) continue;
    const key = stSchluessel(clean) || clean;
    if (!uniquePairs.has(key)) {
      const mir = mirrorCode(clean);
      const q = [...new Set([clean, mir, key, mirrorCode(key)].filter((x) => /^[A-Z0-9]{3,200}$/.test(x)))].slice(0, 4);
      if (q.length) uniquePairs.set(key, q.join(','));
    }
  }
  let extraFromSpurStrecke = 0;
  await runPool([...uniquePairs.values()], 6, async (qCodes) => {
    const j = await fetchJsonOptional('spurstrecke=' + encodeURIComponent(qCodes));
    if (j && j.ok && Array.isArray(j.spuren)) {
      for (const s of j.spuren) {
        const k = String(s.liste) + '||' + String(s.geraet);
        if (!spurenMap.has(k) && s.spur) {
          extraFromSpurStrecke++;
          spurenMap.set(k, {
            liste: String(s.liste),
            geraet: String(s.geraet),
            zeitpunkt: tagAnonym(),
            fahrer: String(s.fahrer || ''),
            zeit_ms: Math.round(Number(s.zeit_ms) || 0),
            code: String(s.spur.code || '').split('@')[0],
            spur_json: JSON.stringify(s.spur),
          });
        }
      }
    }
  });
  spurenRows = [...spurenMap.values()].sort((a, b) => a.liste.localeCompare(b.liste) || a.zeit_ms - b.zeit_ms);
  studieCount = studieZ && studieZ.ok ? Number(studieZ.n || 0) : 0;
  console.log(`  [5/6] Spuren / Drivatare: ${spurenRows.length} Spuren (${extraFromSpurStrecke} zusaetzlich via ?spurstrecke)`);
  console.log(`  [6/6] Studie (Studie2): ${studieCount} Teilnahmen`);

  // 7. JSON-Backup schreiben
  fs.mkdirSync(OUT_DIR, { recursive: true });
  exportedAt = new Date().toISOString();
  const backup = {
    exportedAt,
    sourceUrl: GOOGLE_URL,
    counts: {
      zeiten: zeitenRows.length,
      community_strecken: communityStrecken.length,
      community_zeiten: communityZeiten.length,
      strecken_zeiten: streckenZeiten.length,
      strecken_virtuell: streckenVirtuell.length,
      spuren: spurenRows.length,
      studie: studieCount,
    },
    zeiten: zeitenRows,
    community_strecken: communityStrecken,
    community_zeiten: communityZeiten,
    strecken_zeiten: streckenZeiten,
    strecken_virtuell: streckenVirtuell,
    spuren: spurenRows,
  };
  const backupPath = path.join(OUT_DIR, 'backup_google_export.json');
  fs.writeFileSync(backupPath, JSON.stringify(backup, null, 2) + '\n', 'utf8');
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const backupPath = path.join(OUT_DIR, 'backup_google_export.json');

  const lines = [
    `-- OmegaSim Verlustfreie Migration Google Apps Script -> Cloudflare D1`,
    `-- Exportiert am: ${exportedAt}`,
    `-- Anzahlen: zeiten=${zeitenRows.length}, community_strecken=${communityStrecken.length}, community_zeiten=${communityZeiten.length}, strecken_zeiten=${streckenZeiten.length}, strecken_virtuell=${streckenVirtuell.length}, spuren=${spurenRows.length}`,
    `-- Idempotent: Mehrfaches Ausfuehren legt keine Duplikate an.`,
    '',
  ];

  // Community-Strecken (PK: id, UNIQUE: code)
  for (const r of communityStrecken) {
    lines.push(
      `INSERT OR REPLACE INTO community_strecken (id, zeitpunkt, code, name, geraet, preset) VALUES (`
      + `${sqlStr(r.id)}, ${sqlStr(r.zeitpunkt)}, ${sqlStr(r.code)}, ${sqlStr(r.name)}, ${sqlStr(r.geraet)}, ${sqlStr(r.preset)});`
    );
  }
  lines.push('');

  // Challenge-Zeiten (idempotent + exakte Multiplizitaet bewahren)
  const zSeen = new Map();
  for (const r of zeitenRows) {
    const sig = [r.zeitpunkt, r.challenge, r.modus, r.preset, r.zeit_ms, r.runden_ms, r.auto, r.fahrer, r.geraet, r.fahrt].join('|');
    const need = (zSeen.get(sig) || 0) + 1;
    zSeen.set(sig, need);
    lines.push(
      `INSERT INTO zeiten (zeitpunkt, challenge, modus, preset, zeit_ms, runden_ms, auto, fahrer, geraet, version, fahrt, fahrgefuehl)`
      + ` SELECT ${sqlStr(r.zeitpunkt)}, ${sqlStr(r.challenge)}, ${sqlStr(r.modus)}, ${sqlStr(r.preset)}, ${sqlNum(r.zeit_ms)}, ${sqlStr(r.runden_ms)}, ${sqlStr(r.auto)}, ${sqlStr(r.fahrer)}, ${sqlStr(r.geraet)}, ${sqlStr(r.version)}, ${sqlStr(r.fahrt)}, ${sqlStr(r.fahrgefuehl)}`
      + ` WHERE (SELECT COUNT(*) FROM zeiten WHERE zeitpunkt=${sqlStr(r.zeitpunkt)} AND challenge=${sqlStr(r.challenge)} AND modus=${sqlStr(r.modus)} AND preset=${sqlStr(r.preset)} AND zeit_ms=${sqlNum(r.zeit_ms)} AND runden_ms=${sqlStr(r.runden_ms)} AND auto=${sqlStr(r.auto)} AND fahrer=${sqlStr(r.fahrer)} AND geraet=${sqlStr(r.geraet)} AND fahrt=${sqlStr(r.fahrt)}) < ${need};`
    );
  }
  lines.push('');

  // Community-Zeiten (idempotent + exakte Multiplizitaet bewahren)
  const czSeen = new Map();
  for (const r of communityZeiten) {
    const sig = [r.zeitpunkt, r.strecke_id, r.zeit_ms, r.runden_ms, r.fahrer, r.geraet, r.fahrt].join('|');
    const need = (czSeen.get(sig) || 0) + 1;
    czSeen.set(sig, need);
    lines.push(
      `INSERT INTO community_zeiten (zeitpunkt, strecke_id, zeit_ms, fahrer, geraet, runden_ms, fahrt, fahrgefuehl)`
      + ` SELECT ${sqlStr(r.zeitpunkt)}, ${sqlStr(r.strecke_id)}, ${sqlNum(r.zeit_ms)}, ${sqlStr(r.fahrer)}, ${sqlStr(r.geraet)}, ${sqlStr(r.runden_ms)}, ${sqlStr(r.fahrt)}, ${sqlStr(r.fahrgefuehl)}`
      + ` WHERE (SELECT COUNT(*) FROM community_zeiten WHERE zeitpunkt=${sqlStr(r.zeitpunkt)} AND strecke_id=${sqlStr(r.strecke_id)} AND zeit_ms=${sqlNum(r.zeit_ms)} AND runden_ms=${sqlStr(r.runden_ms)} AND fahrer=${sqlStr(r.fahrer)} AND geraet=${sqlStr(r.geraet)} AND fahrt=${sqlStr(r.fahrt)}) < ${need};`
    );
  }
  lines.push('');

  // Echte Streckenzeiten (Duplikate im Quelldatensatz werden mit Zaehlindex exakt erhalten!)
  const stSeen = new Map();
  for (const r of streckenZeiten) {
    const sig = [r.zeitpunkt, r.strecke, r.zeit_ms, r.runden_ms, r.geraet, r.fahrgefuehl, r.auto].join('|');
    const need = (stSeen.get(sig) || 0) + 1;
    stSeen.set(sig, need);
    lines.push(
      `INSERT INTO strecken_zeiten (zeitpunkt, fahrer, strecke, zeit_ms, runden_ms, teile, version, geraet, auto, quote, streckenname, fahrgefuehl, code)`
      + ` SELECT ${sqlStr(r.zeitpunkt)}, ${sqlStr(r.fahrer)}, ${sqlStr(r.strecke)}, ${sqlNum(r.zeit_ms)}, ${sqlStr(r.runden_ms)}, ${sqlNum(r.teile)}, ${sqlStr(r.version)}, ${sqlStr(r.geraet)}, ${sqlStr(r.auto)}, ${sqlNum(r.quote, 1)}, ${sqlStr(r.streckenname)}, ${sqlStr(r.fahrgefuehl)}, ${sqlStr(r.code)}`
      + ` WHERE (SELECT COUNT(*) FROM strecken_zeiten WHERE zeitpunkt=${sqlStr(r.zeitpunkt)} AND strecke=${sqlStr(r.strecke)} AND zeit_ms=${sqlNum(r.zeit_ms)} AND runden_ms=${sqlStr(r.runden_ms)} AND geraet=${sqlStr(r.geraet)} AND fahrgefuehl=${sqlStr(r.fahrgefuehl)} AND auto=${sqlStr(r.auto)}) < ${need};`
    );
  }
  lines.push('');

  // Virtuelle Streckenzeiten (exakte Multiplizitaet bewahren!)
  const svSeen = new Map();
  for (const r of streckenVirtuell) {
    const sig = [r.zeitpunkt, r.strecke, r.zeit_ms, r.runden_ms, r.geraet, r.fahrgefuehl, r.auto].join('|');
    const need = (svSeen.get(sig) || 0) + 1;
    svSeen.set(sig, need);
    lines.push(
      `INSERT INTO strecken_virtuell (zeitpunkt, fahrer, strecke, zeit_ms, runden_ms, version, geraet, auto, streckenname, fahrgefuehl)`
      + ` SELECT ${sqlStr(r.zeitpunkt)}, ${sqlStr(r.fahrer)}, ${sqlStr(r.strecke)}, ${sqlNum(r.zeit_ms)}, ${sqlStr(r.runden_ms)}, ${sqlStr(r.version)}, ${sqlStr(r.geraet)}, ${sqlStr(r.auto)}, ${sqlStr(r.streckenname)}, ${sqlStr(r.fahrgefuehl)}`
      + ` WHERE (SELECT COUNT(*) FROM strecken_virtuell WHERE zeitpunkt=${sqlStr(r.zeitpunkt)} AND strecke=${sqlStr(r.strecke)} AND zeit_ms=${sqlNum(r.zeit_ms)} AND runden_ms=${sqlStr(r.runden_ms)} AND geraet=${sqlStr(r.geraet)} AND fahrgefuehl=${sqlStr(r.fahrgefuehl)} AND auto=${sqlStr(r.auto)}) < ${need};`
    );
  }
  lines.push('');

  // Spuren / Drivatare (PK: liste, geraet)
  for (const r of spurenRows) {
    lines.push(
      `INSERT OR REPLACE INTO spuren (liste, geraet, zeitpunkt, fahrer, zeit_ms, code, spur_json) VALUES (`
      + `${sqlStr(r.liste)}, ${sqlStr(r.geraet)}, ${sqlStr(r.zeitpunkt)}, ${sqlStr(r.fahrer)}, ${sqlNum(r.zeit_ms)}, ${sqlStr(r.code)}, ${sqlStr(r.spur_json)});`
    );
  }
  lines.push('');

  const sqlPath = path.join(OUT_DIR, 'migration_from_google.sql');
  fs.writeFileSync(sqlPath, lines.join('\n'), 'utf8');

  console.log('\nEXPORT FERTIG:');
  console.log('  Backup JSON:', backupPath);
  console.log('  D1 SQL:     ', sqlPath, `(${(fs.statSync(sqlPath).size / 1024).toFixed(1)} KB)`);
  console.log('  Summe Datensaetze:', zeitenRows.length + communityStrecken.length + communityZeiten.length + streckenZeiten.length + streckenVirtuell.length + spurenRows.length);
}

main().catch((err) => {
  console.error('EXPORT FEHLGESCHLAGEN:', err);
  process.exit(1);
});
