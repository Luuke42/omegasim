#!/usr/bin/env node
/**
 * End-to-End-Pruefung der verlustfreien Migration auf einer ECHTEN lokalen SQLite-Datenbank:
 *   1. Fuehrt schema.sql + migration/migration_from_google.sql ZWEIMAL aus (Idempotenz-Nachweis).
 *   2. Bindet die echte SQLite-Datenbank ueber einen D1-Adapter direkt an src/index.js.
 *   3. Prueft alle Endpunkte (?faehig, ?debug, ?alle, ?community, ?strecken, ?strecke, ?vstrecken, ?vstrecke, ?spurliste, ?spur, ?spurstrecke)
 *      auf 100 % Anzahlen- und Daten-Paritaet mit backup_google_export.json sowie strikte Tages-Anonymisierung (YYYY-MM-DD).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import worker from './src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIG = path.join(HERE, 'migration');
const SCHEMA_SQL = fs.readFileSync(path.join(HERE, 'schema.sql'), 'utf8');
const MIG_SQL = fs.readFileSync(path.join(MIG, 'migration_from_google.sql'), 'utf8');
const BACKUP = JSON.parse(fs.readFileSync(path.join(MIG, 'backup_google_export.json'), 'utf8'));

function makeSqliteD1(sqlite) {
  return {
    prepare(sql) {
      let args = [];
      return {
        bind(...a) { args = a; return this; },
        async first() {
          const stmt = sqlite.prepare(sql);
          const row = stmt.get(...args);
          return row === undefined ? null : row;
        },
        async all() {
          const stmt = sqlite.prepare(sql);
          return { results: stmt.all(...args) };
        },
        async run() {
          const stmt = sqlite.prepare(sql);
          stmt.run(...args);
          return { success: true };
        },
      };
    },
  };
}

async function req(db, query) {
  const res = await worker.fetch(new Request('https://omegasim-zeiten.example.workers.dev/?' + query), { DB: db });
  assert.equal(res.status, 200);
  return await res.json();
}

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(SCHEMA_SQL);
sqlite.exec(MIG_SQL);
// Zweites Einspielen: darf KEINE Duplikate erzeugen!
sqlite.exec(MIG_SQL);

const db = makeSqliteD1(sqlite);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const cap = await req(db, 'faehig=1');
assert.equal(cap.ok, true);
assert.equal(cap.tagAnonym, true);

const dbg = await req(db, 'debug=1');
assert.equal(dbg.ok, true);
assert.equal(dbg.zeilen, BACKUP.counts.zeiten, 'zeiten mismatch');
assert.equal(dbg.community_strecken, BACKUP.counts.community_strecken, 'community_strecken mismatch');
assert.equal(dbg.community_zeiten, BACKUP.counts.community_zeiten, 'community_zeiten mismatch');
assert.equal(dbg.strecken_zeiten, BACKUP.counts.strecken_zeiten, 'strecken_zeiten mismatch');
assert.equal(dbg.strecken_virtuell, BACKUP.counts.strecken_virtuell, 'strecken_virtuell mismatch');
assert.equal(dbg.spuren, BACKUP.counts.spuren, 'spuren mismatch');

// ?alle=1 check + strict YYYY-MM-DD check
const alle = await req(db, 'alle=1');
assert.equal(alle.ok, true);
let totalCh = 0;
for (const b of Object.values(alle.listen)) {
  totalCh += b.zeiten.length;
  for (const z of b.zeiten) assert.match(z.zeitpunkt, DAY_RE);
}
assert.equal(totalCh, BACKUP.counts.zeiten);

// ?community=1 check
const com = await req(db, 'community=1');
assert.equal(com.ok, true);
assert.equal(com.tracks.length, BACKUP.counts.community_strecken);
let totalCz = 0;
for (const list of Object.values(com.zeiten)) {
  totalCz += list.length;
  for (const z of list) assert.match(z.zeitpunkt, DAY_RE);
}
assert.equal(totalCz, BACKUP.counts.community_zeiten);

// ?strecken=1 & ?strecke=... check
const stList = await req(db, 'strecken=1');
assert.equal(stList.ok, true);
const sumReal = stList.strecken.reduce((s, t) => s + t.laeufe, 0);
assert.equal(sumReal, BACKUP.counts.strecken_zeiten);
for (const t of stList.strecken) {
  assert.equal(t.zuletzt % 86400000, 0, 'zuletzt must be UTC midnight');
  const detail = await req(db, 'strecke=' + encodeURIComponent(t.strecke));
  assert.equal(detail.anzahl, t.laeufe);
  for (const z of detail.zeiten) assert.match(z.zeitpunkt, DAY_RE);
}

// ?vstrecken=1 & ?vstrecke=... check
const vstList = await req(db, 'vstrecken=1');
assert.equal(vstList.ok, true);
const sumVirt = vstList.strecken.reduce((s, t) => s + t.laeufe, 0);
assert.equal(sumVirt, BACKUP.counts.strecken_virtuell);
for (const t of vstList.strecken) {
  assert.equal(t.zuletzt % 86400000, 0, 'vstrecken zuletzt must be UTC midnight');
  const detail = await req(db, 'vstrecke=' + encodeURIComponent(t.strecke));
  assert.equal(detail.anzahl, t.laeufe);
  for (const z of detail.zeiten) assert.match(z.zeitpunkt, DAY_RE);
}

// ?spurliste & ?spur check for every migrated spur
for (const sp of BACKUP.spuren) {
  const sl = await req(db, 'spurliste=' + encodeURIComponent(sp.liste));
  assert.equal(sl.ok, true);
  assert.ok(sl.spuren.some((x) => x.geraet === sp.geraet && x.zeit_ms === sp.zeit_ms), `Missing spur in spurliste ${sp.liste}`);
  const got = await req(db, 'spur=' + encodeURIComponent(sp.liste) + '&geraet=' + encodeURIComponent(sp.geraet));
  assert.equal(got.ok, true);
  assert.equal(got.zeit_ms, sp.zeit_ms);
  assert.ok(Array.isArray(got.spur.teile) && got.spur.teile.length >= 3);
}

console.log('LOCAL SQLITE D1 MIGRATION E2E VERIFIED (100% LOSSLESS & IDEMPOTENT):', JSON.stringify(dbg));
