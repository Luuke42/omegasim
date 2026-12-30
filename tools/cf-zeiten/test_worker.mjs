import assert from 'node:assert/strict';
import worker, { stSchluessel, svSchluessel, tagAnonym } from './src/index.js';

// Leichtgewichtiger In-Memory-Mock fuer Cloudflare D1 (fuer lokale Unit-Tests ohne Wrangler/Netz)
function makeMockDB() {
  const tables = {
    zeiten: [],
    community_strecken: [],
    community_zeiten: [],
    strecken_zeiten: [],
    strecken_virtuell: [],
    spuren: new Map(),
    studie_teilnahmen: [],
    rate_limits: new Map(),
  };

  function runQuery(sql, args) {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (s.startsWith('SELECT bis_ms FROM rate_limits')) {
      const v = tables.rate_limits.get(args[0]);
      return { results: v !== undefined ? [{ bis_ms: v }] : [] };
    }
    if (s.startsWith('INSERT OR REPLACE INTO rate_limits')) {
      tables.rate_limits.set(args[0], args[1]);
      return { results: [] };
    }
    if (s.startsWith('SELECT zeit_ms FROM spuren WHERE liste = ? AND geraet = ?')) {
      const r = tables.spuren.get(args[0] + '||' + args[1]);
      return { results: r ? [{ zeit_ms: r.zeit_ms }] : [] };
    }
    if (s.startsWith('INSERT OR REPLACE INTO spuren')) {
      const [liste, geraet, zeitpunkt, fahrer, zeit_ms, code, spur_json] = args;
      tables.spuren.set(liste + '||' + geraet, { liste, geraet, zeitpunkt, fahrer, zeit_ms, code, spur_json });
      return { results: [] };
    }
    if (s.startsWith('SELECT geraet, fahrer, zeit_ms FROM spuren WHERE liste = ?')) {
      const res = [...tables.spuren.values()].filter((r) => r.liste === args[0]).sort((a, b) => a.zeit_ms - b.zeit_ms);
      return { results: res.slice(0, args[1] || 500) };
    }
    if (s.startsWith('SELECT liste, geraet, fahrer, zeit_ms, spur_json FROM spuren WHERE liste = ? AND geraet = ?')) {
      const r = tables.spuren.get(args[0] + '||' + args[1]);
      return { results: r ? [r] : [] };
    }
    if (s.startsWith('SELECT liste, geraet, fahrer, zeit_ms, spur_json FROM spuren WHERE liste = ? ORDER BY')) {
      const res = [...tables.spuren.values()].filter((r) => r.liste === args[0]).sort((a, b) => a.zeit_ms - b.zeit_ms);
      return { results: res.slice(0, 1) };
    }
    if (s.startsWith('SELECT liste, geraet, fahrer, zeit_ms, code, spur_json FROM spuren ORDER BY')) {
      const res = [...tables.spuren.values()].sort((a, b) => a.zeit_ms - b.zeit_ms);
      return { results: res };
    }
    if (s.startsWith('INSERT INTO zeiten')) {
      const [zeitpunkt, challenge, modus, preset, zeit_ms, runden_ms, auto, fahrer, geraet, version, fahrt, fahrgefuehl] = args;
      tables.zeiten.push({ zeitpunkt, challenge, modus, preset, zeit_ms, runden_ms, auto, fahrer, geraet, version, fahrt, fahrgefuehl });
      return { results: [] };
    }
    if (s.startsWith('SELECT * FROM zeiten WHERE challenge = ?')) {
      const [ch, mo, pr, fa, lim] = args;
      const res = tables.zeiten.filter((r) => r.challenge === ch && r.modus === mo && r.preset === pr && r.fahrt === fa)
        .sort((a, b) => a.zeit_ms - b.zeit_ms).slice(0, lim);
      return { results: res };
    }
    if (s.startsWith('SELECT * FROM zeiten ORDER BY')) {
      return { results: tables.zeiten.slice().sort((a, b) => a.zeit_ms - b.zeit_ms) };
    }
    if (s.startsWith('SELECT COUNT(*) AS n FROM zeiten')) return { results: [{ n: tables.zeiten.length }] };
    if (s.startsWith('SELECT COUNT(*) AS n FROM community_strecken')) return { results: [{ n: tables.community_strecken.length }] };
    if (s.startsWith('SELECT COUNT(*) AS n FROM community_zeiten')) return { results: [{ n: tables.community_zeiten.length }] };
    if (s.startsWith('SELECT COUNT(*) AS n FROM strecken_zeiten')) return { results: [{ n: tables.strecken_zeiten.length }] };
    if (s.startsWith('SELECT COUNT(*) AS n FROM strecken_virtuell')) return { results: [{ n: tables.strecken_virtuell.length }] };
    if (s.startsWith('SELECT COUNT(*) AS n FROM spuren')) return { results: [{ n: tables.spuren.size }] };
    if (s.startsWith('SELECT COUNT(*) AS n FROM studie_teilnahmen')) return { results: [{ n: tables.studie_teilnahmen.length }] };
    if (s.startsWith('SELECT challenge AS id, COUNT(*) AS n FROM zeiten')) {
      const m = new Map();
      for (const r of tables.zeiten) m.set(r.challenge, (m.get(r.challenge) || 0) + 1);
      return { results: [...m.entries()].map(([id, n]) => ({ id, n })) };
    }
    if (s.startsWith('INSERT INTO strecken_zeiten')) {
      const [zeitpunkt, fahrer, strecke, zeit_ms, runden_ms, teile, version, geraet, auto, quote, streckenname, fahrgefuehl, code] = args;
      tables.strecken_zeiten.push({ zeitpunkt, fahrer, strecke, zeit_ms, runden_ms, teile, version, geraet, auto, quote, streckenname, fahrgefuehl, code });
      return { results: [] };
    }
    if (s.startsWith('INSERT INTO strecken_virtuell')) {
      const [zeitpunkt, fahrer, strecke, zeit_ms, runden_ms, version, geraet, auto, streckenname, fahrgefuehl] = args;
      tables.strecken_virtuell.push({ zeitpunkt, fahrer, strecke, zeit_ms, runden_ms, version, geraet, auto, streckenname, fahrgefuehl });
      return { results: [] };
    }
    if (s.includes('FROM strecken_zeiten WHERE strecke = ?')) {
      const res = tables.strecken_zeiten.filter((r) => r.strecke === args[0]).sort((a, b) => a.zeit_ms - b.zeit_ms);
      return { results: res };
    }
    if (s.includes('FROM strecken_virtuell WHERE strecke = ?')) {
      const res = tables.strecken_virtuell.filter((r) => r.strecke === args[0]).sort((a, b) => a.zeit_ms - b.zeit_ms);
      return { results: res };
    }
    if (s.includes('FROM strecken_zeiten')) return { results: tables.strecken_zeiten.slice() };
    if (s.includes('FROM strecken_virtuell')) return { results: tables.strecken_virtuell.slice() };
    if (s.startsWith('SELECT id FROM community_strecken WHERE code = ?')) {
      const f = tables.community_strecken.find((r) => r.code === args[0]);
      return { results: f ? [f] : [] };
    }
    if (s.startsWith('SELECT id FROM community_strecken WHERE id = ?')) {
      const f = tables.community_strecken.find((r) => r.id === args[0]);
      return { results: f ? [f] : [] };
    }
    if (s.startsWith('SELECT id FROM community_strecken')) return { results: tables.community_strecken.slice() };
    if (s.startsWith('INSERT INTO community_strecken')) {
      const [id, zeitpunkt, code, name, geraet, preset] = args;
      tables.community_strecken.push({ id, zeitpunkt, code, name, geraet, preset });
      return { results: [] };
    }
    if (s.startsWith('INSERT INTO community_zeiten')) {
      const [zeitpunkt, strecke_id, zeit_ms, fahrer, geraet, runden_ms, fahrt, fahrgefuehl] = args;
      tables.community_zeiten.push({ zeitpunkt, strecke_id, zeit_ms, fahrer, geraet, runden_ms, fahrt, fahrgefuehl });
      return { results: [] };
    }
    if (s.startsWith('SELECT zeitpunkt, id, code, name, preset FROM community_strecken')) {
      return { results: tables.community_strecken.slice() };
    }
    if (s.startsWith('SELECT zeitpunkt, strecke_id, zeit_ms, fahrer, geraet, runden_ms, fahrt FROM community_zeiten')) {
      return { results: tables.community_zeiten.slice().sort((a, b) => a.zeit_ms - b.zeit_ms) };
    }
    if (s.startsWith('INSERT INTO studie_teilnahmen')) {
      const [zeitpunkt, geraet, daten_json] = args;
      tables.studie_teilnahmen.push({ id: tables.studie_teilnahmen.length + 1, zeitpunkt, geraet, daten_json });
      return { results: [] };
    }
    if (s.startsWith('SELECT geraet, daten_json FROM studie_teilnahmen')) {
      return { results: tables.studie_teilnahmen.slice() };
    }
    throw new Error('Unhandled SQL in mock: ' + s);
  }

  return {
    tables,
    prepare(sql) {
      let args = [];
      return {
        bind(...a) { args = a; return this; },
        async first() { const r = runQuery(sql, args); return r.results[0] || null; },
        async all() { return runQuery(sql, args); },
        async run() { runQuery(sql, args); return { success: true }; },
      };
    },
  };
}

async function req(db, method, query = '', body = null) {
  const url = 'https://omegasim-zeiten.example.workers.dev/' + (query ? '?' + query : '');
  const init = { method };
  if (body !== null) init.body = JSON.stringify(body);
  const res = await worker.fetch(new Request(url, init), { DB: db });
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  return res.status === 204 ? null : await res.json();
}

const db = makeMockDB();
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

// 1. Key & day-anonymization parity
assert.equal(stSchluessel('SBR3G2R3'), stSchluessel('SG2L3G2L3'));
assert.equal(svSchluessel('frei:nordschleife|gegen'), 'frei:nordschleife|gegen');
assert.equal(tagAnonym('2026-12-30T14:22:19.123Z'), '2026-12-30');
assert.match(tagAnonym(), DAY_RE);

// 2. Capabilities & CORS preflight
assert.equal(await req(db, 'OPTIONS'), null);
const cap = await req(db, 'GET', 'faehig=1');
assert.equal(cap.ok, true);
assert.equal(cap.virtuell, true);
assert.equal(cap.vstrecken, true);
assert.equal(cap.spurstrecke, true);
assert.equal(cap.tagAnonym, true);

// 3. Streckenzeit + Spur upload -> ?strecken, ?strecke, ?spurstrecke (incl. B <-> G2 merge across 2 devices!)
const spur = {
  v: 1, code: 'SR3G2R3G', n: 10, ms: 7500,
  teile: [0, 750, 1500, 2250, 3000, 3750, 4500, 5250, 6000, 6750],
  proben: [[0, 30, 80, 0, 1, 0], [500, 65, 100, 0, 2, 10]],
};
const r1 = await req(db, 'POST', '', {
  art: 'strecke-zeit', geraet: 'dev-1', fahrer: 'Lukas', code: 'SR3G2R3G',
  zeit_ms: 7500, runden_ms: [7800, 7500], quote: 1.0, auto: 'Porsche 911',
  fahrgefuehl: 'librecorsa', streckenname: 'Heimstrecke', spur,
});
assert.equal(r1.ok, true);

// Second device drives same track with pit lane B instead of G2
const spurB = {
  v: 1, code: 'SR3BR3G', n: 9, ms: 7300,
  teile: [0, 800, 1600, 2400, 3200, 4000, 4800, 5600, 6400],
  proben: [[0, 32, 82, 0, 1, 0]],
};
const r1b = await req(db, 'POST', '', {
  art: 'strecke-zeit', geraet: 'dev-2', fahrer: 'Anna', code: 'SR3BR3G',
  zeit_ms: 7300, runden_ms: [7300], quote: 1.0, auto: 'BMW M4 GT3',
  fahrgefuehl: 'librecorsa', streckenname: 'Heimstrecke', spur: spurB,
});
assert.equal(r1b.ok, true);

// Rate limit blocks immediate second POST from same device
const r1dup = await req(db, 'POST', '', {
  art: 'strecke-zeit', geraet: 'dev-1', fahrer: 'Lukas', code: 'SR3G2R3G',
  zeit_ms: 7400, runden_ms: [7400], quote: 1.0, fahrgefuehl: 'librecorsa',
});
assert.equal(r1dup.ok, false);
assert.equal(r1dup.fehler, 'zu schnell hintereinander');

// GET ?strecke returns day-anonymized zeitpunkt (YYYY-MM-DD)
const stGet = await req(db, 'GET', 'strecke=SR3G2R3G');
assert.equal(stGet.anzahl, 2);
assert.match(stGet.zeiten[0].zeitpunkt, DAY_RE);

// GET ?spurstrecke returns BOTH Lukas (G2) and Anna (B) traces merged!
const dvRes = await req(db, 'GET', 'spurstrecke=SR3G2R3G,SL3G2L3G');
assert.equal(dvRes.ok, true);
assert.equal(dvRes.spuren.length, 2);
assert.equal(dvRes.spuren[0].fahrer, 'Anna');
assert.equal(dvRes.spuren[1].fahrer, 'Lukas');

// 4. Virtual track time
db.tables.rate_limits.clear();
const rVirt = await req(db, 'POST', '', {
  art: 'strecke-zeit', fahrt: 'virtuell', geraet: 'dev-1', fahrer: 'Lukas',
  strecke: 'frei:nordschleife', zeit_ms: 420000, runden_ms: [420000],
  fahrgefuehl: 'vf-librecorsa', auto: 'porsche911',
});
assert.equal(rVirt.ok, true);
const vList = await req(db, 'GET', 'vstrecken=1&geraet=dev-1');
assert.equal(vList.strecken.length, 1);
assert.equal(vList.strecken[0].eigene, true);
assert.equal(vList.strecken[0].zuletzt % 86400000, 0);

// 5. Challenge POST + GET + ?alle=1 + day-only zeitpunkt
const spurCh = {
  v: 1, code: 'SR3G2R3G', n: 10, ms: 6800,
  teile: [0, 680, 1360, 2040, 2720, 3400, 4080, 4760, 5440, 6120],
  proben: [[0, 2.5, 1, 0], [3400, 1.9, 0.4, 0.2]],
};
const rCh = await req(db, 'POST', '', {
  challenge: 'oval', modus: 'hotlap', preset: 'librecorsa',
  zeit_ms: 6800, runden_ms: [7100, 6800], auto: 'Porsche 911', fahrer: 'Lukas', geraet: 'dev-1', spur: spurCh,
});
assert.equal(rCh.ok, true);
const chList = await req(db, 'GET', 'challenge=oval&modus=hotlap&preset=librecorsa');
assert.equal(chList.anzahl, 1);
assert.equal(chList.zeiten[0].fahrer, 'Lukas');
assert.match(chList.zeiten[0].zeitpunkt, DAY_RE);
const spList = await req(db, 'GET', 'spurliste=oval|hotlap|librecorsa');
assert.equal(spList.spuren.length, 1);

// 6. Community track + time
const rCom = await req(db, 'POST', '', { art: 'community-strecke', geraet: 'dev-1', code: 'SR3G2R3G', name: 'Testoval', preset: 'propacejka' });
assert.equal(rCom.ok, true);
assert.equal(rCom.id, '0001');
db.tables.rate_limits.clear();
const rComT = await req(db, 'POST', '', { art: 'community-zeit', geraet: 'dev-1', id: '0001', zeit_ms: 7500, runden_ms: [7500], fahrer: 'Lukas', spur });
assert.equal(rComT.ok, true);
const comAll = await req(db, 'GET', 'community=1');
assert.equal(comAll.tracks.length, 1);
assert.match(comAll.tracks[0].zeitpunkt, DAY_RE);
assert.equal(comAll.zeiten['0001'].length, 1);
assert.match(comAll.zeiten['0001'][0].zeitpunkt, DAY_RE);

// 7. Studie POST + summary + anonymized data + ?debug=1 full table counts
const rSt = await req(db, 'POST', '', {
  art: 'studie', geraet: 'dev-st1', alter: 30, geschlecht: 'm', volljaehrig: true, einwilligung: true,
  narq: [2, 3, 2, 4, 2, 3], selbst: 5, rt_ms: [240, 250, 230, 260, 245, 255, 235, 248, 252, 242],
  fahrt: { gueltig: true, preset: 'simplus', runden_ms: [8400, 8200], gesamt_ms: 16600, stil: { vollgas: 0.62 } },
});
assert.equal(rSt.ok, true);
const stSum = await req(db, 'GET', 'studie=zusammenfassung');
assert.equal(stSum.ok, true);
assert.equal(stSum.n, 1);
const stDat = await req(db, 'GET', 'studie=daten');
assert.equal(stDat.ok, true);
assert.equal(stDat.n, 1);
assert.equal(stDat.daten[0].geraet, undefined);
assert.equal(stDat.daten[0].zeitpunkt, undefined);

const dbg = await req(db, 'GET', 'debug=1');
assert.equal(dbg.ok, true);
assert.equal(dbg.zeilen, 1);
assert.equal(dbg.community_strecken, 1);
assert.equal(dbg.community_zeiten, 1);
assert.equal(dbg.strecken_zeiten, 2);
assert.equal(dbg.strecken_virtuell, 1);
assert.equal(dbg.spuren, 4);
assert.equal(dbg.studie, 1);

console.log('ALL cf-zeiten tests PASSED (7/7 groups)');
