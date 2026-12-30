// OmegaSim Free EU WebSocket Multiplayer Server (v1.8.183)
// BESTELLT: "Can you now do a free GDPR compliant online multiplayer server for OmegaSim that works for real car
// synchronization and virtual cars?" ("This must be free")
//
// GDPR / DSGVO by design:
//   1. jurisdiction('eu') on BOTH Durable Object namespaces (ROOM and LOBBY).
//   2. Zero IP sharing between players (clients talk only to the Cloudflare Worker, never P2P).
//   3. Zero persistent personal data: RAM-only state + minimal ephemeral WebSocket attachments for hibernation
//      (cleared on close); NEVER calls storage.sql.exec or storage.put; 1-hour inactivity cleanup alarm.
//   4. Zero IP reading, zero server logs (observability.enabled = false), zero cookies/analytics.
//   5. Host leaves -> room deleted immediately, unregistered from LOBBY, guests receive raum_zu & sockets close.

import { DurableObject } from 'cloudflare:workers';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PID_CHARS = 'abcdefghijkmnpqrstuvwxyz23456789';
const TOK_CHARS = 'abcdefghijkmnpqrstuvwxyz23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LEN = 5;
const MAX_PLAYERS = 8;
const MAX_ROOMS_INDEX = 40;
const MAX_WS_BYTES = 4096;
const MAX_HTTP_BYTES = 12000;
// v1.9.31: optional photo of a printed track ("Ausdruck" rooms). One small JPEG per room, RAM only, HTTP on demand,
// never part of room broadcasts, the room list or position frames. Deleted together with the room.
const MAX_PHOTO_CHARS = 64000;   // length of the data URL
const MAX_PHOTO_BODY = MAX_PHOTO_CHARS + 400;
const PHOTO_SET_MS = 1500;       // min. gap between two photo uploads per room
const ROOM_IDLE_MS = 3600_000;   // 1 hour inactivity cleanup
const HOST_GRACE_MS = 15_000;    // 15 s unexpected host disconnect reconnect grace
const GUEST_GRACE_MS = 30_000;   // 30 s unexpected guest disconnect reconnect grace
const LOBBY_THROTTLE_MS = 5_000; // throttle LobbyDO updates during active races
const START_LEAD_MS = 6_000;     // 6 s lead time for crisp 5-light synchronized start
const POS_RATE_MAX = 45;         // max incoming pos frames per second per WebSocket
const EVT_RATE_MAX = 15;         // max incoming control/event frames per second per WebSocket
const PING_RATE_MAX = 10;        // max incoming ping frames per second per WebSocket
const MODI = ['laps', 'time', 'practice', 'qualifying', 'endurance', 'knockout', 'derby'];

// v1.8.266/v1.8.267 BESTELLT: Two Dedicated Daily Practice rooms (up to 8 players each, virtual driving,
// practice only, daily rotating BUILT Carrera Hybrid tracks with pit lane B, forced Pacejka vs GT3 handling,
// forced fuel consumption & tyre wear, RAM-only EU DO with 0-cost hibernation when empty).
const DAILY_TZ = 'Europe/Berlin';
const DAILY_UMG_BAHN = { bo: 'rore', ba: 'kunststoff', tz: 'mittag', hm: 'klar', zm: 0, bm: 'modell', ma: 'aus', rf: 1, sn: 0 };
const DAILY_ROOMS = [
  { code: 'DAY24', name: 'Tägliches Training (Hybrid-Echt)', fg: 'schnell' },
  { code: 'DAYGT', name: 'Tägliches Training (Simulation)', fg: 'librecorsa' }
];
// v1.8.278 BESTELLT: "Taegliche Strecken sollten laenger sein im Multiplayer-Raum. Im Singleplayer-Raum ist die
// Laenge ok. Multiplayer-Laenge: mindestens so lang wie die Fallback-Strecke, mit Pitstop."
// Jede Strecke ist mindestens so lang wie die Fallback-Strecke Balkonia (SBRLGR3LGHLGLJR4G3R2, Mittellinie 10,89 m),
// hat genau eine Boxengasse B, schliesst streng (<= 3 cm) und ist kreuzungsfrei (wie der Zufallsknopf des Editors).
// Auch die geschaetzte Rundenzeit (Gold-Formel der Challenges) ist nicht kuerzer als auf Balkonia.
// Gleiche Liste als Spiegel im Client: IM_TAGES_STRECKEN in src/97c-internet.js (test_worker.mjs prueft Gleichheit,
// Selbsttest 'Online v1.8.278' prueft Laenge/Schluss/Box mit den Funktionen der App).
const DAILY_TRACKS = [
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
// Kopie der Liste fuer test_worker.mjs (Funktion statt exportierter Konstante, wie dailyInfo).
export function dailyTracks() {
  return DAILY_TRACKS.map((t) => ({ c: t.c, n: t.n }));
}

function dailyRoomDef(code) {
  for (let i = 0; i < DAILY_ROOMS.length; i++) {
    if (DAILY_ROOMS[i].code === code) return DAILY_ROOMS[i];
  }
  return null;
}

function isDailyCode(code) {
  return !!dailyRoomDef(code);
}

let dailyBerlinFmt = null;
export function dailyInfo(now = Date.now(), code = 'DAY24') {
  const def = dailyRoomDef(code) || DAILY_ROOMS[0];
  let y = 2026, mo = 1, d = 1, hh = 0, mm = 0, ss = 0;
  try {
    if (!dailyBerlinFmt) {
      dailyBerlinFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: DAILY_TZ,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    }
    const p = {};
    dailyBerlinFmt.formatToParts(new Date(now)).forEach((x) => { p[x.type] = x.value; });
    y = Number(p.year) || 2026;
    mo = Number(p.month) || 1;
    d = Number(p.day) || 1;
    hh = (Number(p.hour) || 0) % 24;
    mm = Number(p.minute) || 0;
    ss = Number(p.second) || 0;
  } catch (e) {
    const dt = new Date(now + 3600_000);
    y = dt.getUTCFullYear(); mo = dt.getUTCMonth() + 1; d = dt.getUTCDate();
    hh = dt.getUTCHours(); mm = dt.getUTCMinutes(); ss = dt.getUTCSeconds();
  }
  const pad2 = (n) => (n < 10 ? '0' + n : String(n));
  const key = `${y}-${pad2(mo)}-${pad2(d)}`;
  const dayNum = Math.floor(Date.UTC(y, mo - 1, d) / 86400000);
  const idx = ((dayNum % DAILY_TRACKS.length) + DAILY_TRACKS.length) % DAILY_TRACKS.length;
  const track = DAILY_TRACKS[idx];
  const secLeft = Math.max(5, 86400 - (hh * 3600 + mm * 60 + ss));
  const nextMidnightAt = now + secLeft * 1000;
  const st = { m: 'v', f: '', g: 0, c: track.c, n: track.n };
  const plan = sanitizePlan({
    modus: 'practice',
    limit: 0,
    wx: 'dry',
    wxChange: false,
    fliegend: false,
    pit: 0,
    tank: 0,
    autoGelb: 'aus',
    preset: '',
    ampelVerzog: 0,
    x: JSON.stringify({
      st,
      fz: {
        m: 'v',
        fg: def.fg,
        zw: 1,
        zwFg: 1,
        zwSpr: 1,
        zwRei: 1,
        zwUmg: 1,
        zwAuto: 0,
        sprS: 'eins',
        reiS: 'eins',
        sch: 0,
        spr: 1,
        rei: 1
      },
      umg: DAILY_UMG_BAHN,
      fest: 1,
      tag: key
    })
  });
  return { code: def.code, name: def.name, fg: def.fg, key, dayNum, idx, track, plan, nextMidnightAt };
}

function dailyLobbyEntry(now, code = 'DAY24', count = 0) {
  const d = dailyInfo(now, code);
  return {
    code: d.code,
    rname: d.name,
    host: '',
    track: d.track.n,
    tc: d.track.c,
    tf: '',
    n: Math.max(0, Math.min(MAX_PLAYERS, count | 0)),
    max: MAX_PLAYERS,
    m: 'v',
    fg: d.fg,
    phase: 'rennen',
    modus: 'practice',
    limit: 0,
    lap: 0,
    startAt: 0,
    alterS: 0,
    fest: true,
    tag: d.key
  };
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store'
};

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, CORS_HEADERS)
  });
}

function euStub(ns, name) {
  const scoped = ns && typeof ns.jurisdiction === 'function' ? ns.jurisdiction('eu') : ns;
  return scoped.get(scoped.idFromName(name));
}

function randStr(alphabet, len) {
  const buf = new Uint8Array(len);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < len; i++) out += alphabet[buf[i] % alphabet.length];
  return out;
}

function validCode(c) {
  if (typeof c !== 'string' || c.length !== CODE_LEN) return false;
  for (let i = 0; i < c.length; i++) {
    if (CODE_CHARS.indexOf(c[i]) < 0) return false;
  }
  return true;
}

function normCode(raw) {
  const c = String(raw || '').toUpperCase().replace(/[\s\-_.]/g, '');
  return validCode(c) ? c : '';
}

function sanitizeText(x, maxLen) {
  return String(x === undefined || x === null ? '' : x)
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeNum(x, min, max) {
  const v = Number(x);
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : null;
}

// Only a plain JPEG data URL (base64 of FF D8 FF ...) is accepted, '' otherwise.
function sanitizePhoto(x) {
  if (typeof x !== 'string' || x.length > MAX_PHOTO_CHARS) return '';
  return /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(x) ? x : '';
}

function sanitizeInfo(i) {
  i = i && typeof i === 'object' ? i : {};
  return {
    m: i.m === 'v' ? 'v' : 'r',
    a: sanitizeText(i.a, 24),
    l: /^#[0-9a-fA-F]{6}$/.test(String(i.l || '')) ? String(i.l) : '',
    lv: sanitizeText(i.lv, 16),
    sk: sanitizeText(i.sk, 120),
    c: sanitizeText(i.c, 160),
    sn: sanitizeText(i.sn, 32)
  };
}

function sanitizePlan(p) {
  p = p && typeof p === 'object' ? p : {};
  const modus = MODI.indexOf(p.modus) >= 0 ? p.modus : 'laps';
  // Training always runs without a limit (0).
  const limit = modus === 'practice' ? 0 : (sanitizeNum(p.limit, 1, 999) || 5);
  return {
    modus,
    limit,
    wx: sanitizeText(p.wx, 16),
    wxChange: !!p.wxChange,
    fliegend: !!p.fliegend,
    pit: sanitizeNum(p.pit, 0, 9) || 0,
    tank: sanitizeNum(p.tank, 0, 999) || 0,
    autoGelb: ['aus', 'npc', 'alle'].indexOf(p.autoGelb) >= 0 ? p.autoGelb : 'aus',
    preset: sanitizeText(p.preset, 24),
    ampelVerzog: sanitizeNum(p.ampelVerzog, 0, 4000) || 0,
    x: sanitizeText(p.x, 2000)
  };
}

function sanitizeStand(s) {
  s = s && typeof s === 'object' ? s : {};
  const ms = (x) => {
    const v = sanitizeNum(x, 0, 86400000);
    return v === null ? null : Math.round(v);
  };
  const out = {
    n: Math.round(sanitizeNum(s.n, 0, 9999) || 0),
    z: ms(s.z),
    l: ms(s.l),
    b: ms(s.b),
    f: s.f ? 1 : 0,
    g: sanitizeText(s.g, 60),
    r: sanitizeText(s.r, 12),
    pt: s.pt === 'r' ? 'r' : 'v',
    a: sanitizeText(s.a, 32)
  };
  const fl = sanitizeNum(s.fl, 0, 999);
  if (fl !== null) out.fl = Math.round(fl);
  const ab = sanitizeNum(s.ab, 0, 1000);
  if (ab !== null) out.ab = Math.round(ab);
  return out;
}

function sanitizePos(p) {
  if (!Array.isArray(p) || (p.length !== 3 && p.length !== 4)) return null;
  const out = [];
  for (let i = 0; i < p.length; i++) {
    const v = Number(p[i]);
    if (!Number.isFinite(v)) return null;
    out.push(i === 0 ? Math.round(v) : v);
  }
  return out;
}

function sanitizeMeister(m) {
  if (!m || typeof m !== 'object') return null;
  const o = {
    id: sanitizeNum(m.id, 0, 1e13) || 0,
    nr: Math.round(sanitizeNum(m.nr, 0, 99) || 0),
    von: Math.round(sanitizeNum(m.von, 0, 99) || 0),
    titel: sanitizeText(m.titel, 80)
  };
  if (m.fertig) o.fertig = 1;
  if (m.bahn === 0) o.bahn = 0;
  if (Array.isArray(m.stand)) {
    o.stand = m.stand.slice(0, 8).map((s) => {
      const e = { n: sanitizeText(s && s.n, 16), p: Math.round(sanitizeNum(s && s.p, 0, 99999) || 0) };
      const k = Math.round(sanitizeNum(s && s.k, 0, 999) || 0);
      if (k > 0) e.k = k;
      return e;
    });
  }
  if (m.ballast && typeof m.ballast === 'object' && !Array.isArray(m.ballast)) {
    const b = {};
    for (const k of Object.keys(m.ballast).slice(0, 12)) {
      const val = sanitizeNum(m.ballast[k], 0, 999);
      if (val !== null) b[sanitizeText(k, 24)] = Math.round(val);
    }
    if (Object.keys(b).length) o.ballast = b;
  }
  return JSON.stringify(o).length <= 2000 ? o : null;
}

function extractTrackMeta(raum) {
  let name = '', tc = '', tf = '';
  try {
    const x = raum.plan && raum.plan.x ? JSON.parse(raum.plan.x) : null;
    if (x && x.st) {
      // v1.9.31: printed track (x.st.d): only a name, there is no track code.
      if (x.st.d) return { name: sanitizeText(x.st.n, 40), tc: '', tf: '', dr: 1 };
      name = sanitizeText(x.st.n || x.st.f || '', 32);
      if (x.st.f) tf = sanitizeText(x.st.f, 24);
      else if (x.st.c) tc = sanitizeText(x.st.c, 120);
    }
  } catch (e) { name = ''; }
  const h = raum.spieler && raum.spieler[raum.host];
  if (!name && h && h.info && h.info.sn) name = sanitizeText(h.info.sn, 32);
  if (!tc && !tf && h && h.info && h.info.c) {
    const c = sanitizeText(h.info.c, 120);
    if (c.indexOf('frei:') === 0) tf = sanitizeText(c.slice(5).split('|')[0], 24);
    else tc = sanitizeText(c.split('|')[0], 120);
  }
  return { name, tc, tf };
}

function buildLobbyEntry(raum, now) {
  const pids = Object.keys(raum.spieler || {});
  const tm = extractTrackMeta(raum);
  if (raum.fest) {
    const d = dailyInfo(now, raum.code);
    return Object.assign(dailyLobbyEntry(now, raum.code, pids.length), {
      track: tm.name || d.track.n,
      tc: tm.tc || d.track.c,
      tf: tm.tf || '',
      erstellt: raum.erstellt || now,
      erneuert: now
    });
  }
  const host = raum.spieler[raum.host] || raum.spieler[pids[0]] || {};
  let maxLap = 0;
  let allFinished = false;
  let hasStand = false;
  if (raum.phase === 'rennen' && raum.start) {
    const nr = String(raum.start.nr || raum.nr || 0);
    let activeN = 0;
    let finishedN = 0;
    for (const pid of pids) {
      const x = raum.spieler[pid];
      const active = (now - Math.max(x.gesehen || x.seit, x.ts || 0)) <= 20000;
      if (active) activeN++;
      const s = x.s && String(x.s.r) === nr ? x.s : null;
      if (s) {
        hasStand = true;
        if (s.n > maxLap) maxLap = s.n;
        if (active && s.f) finishedN++;
      }
    }
    if (hasStand && activeN > 0 && finishedN >= activeN) allFinished = true;
  }
  const plan = raum.plan || {};
  const modus = plan.modus || 'laps';
  return {
    code: raum.code,
    rname: sanitizeText(raum.rname || '', 24),
    host: sanitizeText(host.name || '', 16),
    track: tm.name,
    tc: tm.tc,
    tf: tm.tf,
    dr: tm.dr ? 1 : 0,
    ft: tm.dr && raum.foto && raum.foto.daten ? 1 : 0,
    n: pids.length,
    max: MAX_PLAYERS,
    m: host.info && host.info.m === 'v' ? 'v' : 'r',
    phase: allFinished ? 'fertig' : (raum.phase || 'lobby'),
    modus,
    limit: modus === 'practice' ? 0 : (plan.limit || 5),
    lap: maxLap,
    startAt: raum.phase === 'rennen' && raum.start ? (raum.start.at || 0) : 0,
    erstellt: raum.erstellt || now,
    erneuert: now
  };
}

async function readJsonBody(request, maxBytes = MAX_HTTP_BYTES) {
  const text = await request.text();
  if (text.length > maxBytes) return { err: 'zu gross', status: 413 };
  if (!text) return { data: {} };
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { err: 'ungueltiges JSON', status: 400 };
    return { data: parsed };
  } catch (e) {
    return { err: 'ungueltiges JSON', status: 400 };
  }
}

function consumeToken(state, key, maxPerSec, now) {
  let b = state[key];
  if (!b) {
    b = { tokens: maxPerSec, at: now };
    state[key] = b;
  }
  const elapsedS = Math.max(0, (now - b.at) / 1000);
  b.tokens = Math.min(maxPerSec, b.tokens + elapsedS * maxPerSec);
  b.at = now;
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}

// ============================== LobbyDO (EU, RAM-only public room directory) ==============================
export class LobbyDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // RAM-only room index: code -> entry (NEVER persisted to SQLite/KV).
    this.rooms = new Map();
  }

  prune(now) {
    for (const [code, entry] of this.rooms.entries()) {
      if (!entry || (now - (entry.erneuert || 0)) >= ROOM_IDLE_MS) {
        this.rooms.delete(code);
      }
    }
  }

  async scheduleCleanup(now) {
    if (!this.rooms.size) {
      if (this.ctx && this.ctx.storage && typeof this.ctx.storage.deleteAlarm === 'function') {
        await this.ctx.storage.deleteAlarm();
      }
      return;
    }
    let earliest = now + ROOM_IDLE_MS;
    for (const entry of this.rooms.values()) {
      const exp = (entry.erneuert || now) + ROOM_IDLE_MS;
      if (exp < earliest) earliest = exp;
    }
    if (this.ctx && this.ctx.storage && typeof this.ctx.storage.setAlarm === 'function') {
      await this.ctx.storage.setAlarm(Math.max(now + 1000, earliest));
    }
  }

  async alarm() {
    const now = Date.now();
    this.prune(now);
    await this.scheduleCleanup(now);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const now = Date.now();
    this.prune(now);

    if (request.method === 'GET' && url.pathname === '/list') {
      const out = [];
      const dailyCounts = {};
      for (const e of this.rooms.values()) {
        if (isDailyCode(e.code)) {
          dailyCounts[e.code] = e.n || 0;
          continue;
        }
        out.push({
          code: e.code,
          rname: e.rname || '',
          host: e.host || '',
          track: e.track || '',
          tc: e.tc || '',
          tf: e.tf || '',
          dr: e.dr ? 1 : 0,
          ft: e.ft ? 1 : 0,
          n: e.n || 0,
          max: e.max || MAX_PLAYERS,
          m: e.m === 'v' ? 'v' : 'r',
          phase: e.phase || 'lobby',
          modus: e.modus || 'laps',
          limit: e.modus === 'practice' ? 0 : (e.limit || 5),
          lap: e.lap || 0,
          startAt: e.startAt || 0,
          alterS: Math.max(0, Math.round((now - (e.erstellt || now)) / 1000))
        });
      }
      out.sort((a, b) => (b.n - a.n) || (a.alterS - b.alterS));
      const pinned = DAILY_ROOMS.map((d) => dailyLobbyEntry(now, d.code, dailyCounts[d.code] || 0));
      return Response.json({ ok: true, zeit: now, raeume: pinned.concat(out) });
    }

    if (request.method === 'POST' && url.pathname === '/has') {
      const body = await readJsonBody(request);
      if (body.err) return Response.json({ ok: false, fehler: body.err }, { status: body.status });
      const code = normCode(body.data.code);
      return Response.json({ ok: true, exists: !!(code && (isDailyCode(code) || this.rooms.has(code))) });
    }

    if (request.method === 'POST' && url.pathname === '/upsert') {
      const body = await readJsonBody(request);
      if (body.err) return Response.json({ ok: false, fehler: body.err }, { status: body.status });
      const e = body.data && body.data.entry;
      if (!e || !validCode(e.code)) return Response.json({ ok: false, fehler: 'Code ungueltig' }, { status: 400 });
      this.rooms.set(e.code, Object.assign({}, e, { erneuert: now }));
      if (this.rooms.size > MAX_ROOMS_INDEX) {
        const sorted = Array.from(this.rooms.values()).sort((a, b) => (b.erneuert || 0) - (a.erneuert || 0));
        this.rooms.clear();
        for (const item of sorted.slice(0, MAX_ROOMS_INDEX)) this.rooms.set(item.code, item);
      }
      await this.scheduleCleanup(now);
      return Response.json({ ok: true });
    }

    if (request.method === 'POST' && url.pathname === '/remove') {
      const body = await readJsonBody(request);
      if (body.err) return Response.json({ ok: false, fehler: body.err }, { status: body.status });
      const code = normCode(body.data.code);
      if (code) this.rooms.delete(code);
      await this.scheduleCleanup(now);
      return Response.json({ ok: true });
    }

    return Response.json({ ok: false, fehler: 'nicht gefunden' }, { status: 404 });
  }
}

// ============================== RoomDO (EU, RAM-only + WebSocket Hibernation) ==============================
export class RoomDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.raum = null;
    this.meister = null;
    this.lastActivity = 0;
    this.lastLobbyPush = 0;
    this.hostOfflineAt = 0;
    this.closing = false;
    this.lastPhotoAt = 0;
    this.buckets = new WeakMap();
    this.replacedSockets = new WeakSet();
  }

  getSockets() {
    return this.ctx && typeof this.ctx.getWebSockets === 'function' ? this.ctx.getWebSockets() : [];
  }

  readAttachment(ws) {
    try {
      return typeof ws.deserializeAttachment === 'function' ? ws.deserializeAttachment() : null;
    } catch (e) {
      return null;
    }
  }

  writeAttachment(ws, player) {
    if (!ws || typeof ws.serializeAttachment !== 'function') return;
    try {
      if (!player || !this.raum) {
        ws.serializeAttachment(null);
        return;
      }
      const att = {
        pid: player.pid,
        tok: player.tok,
        name: player.name,
        info: player.info,
        seit: player.seit,
        code: this.raum.code,
        host: this.raum.host,
        pub: this.raum.pub !== false,
        rname: this.raum.rname || '',
        phase: this.raum.phase || 'lobby',
        nr: this.raum.nr || 0,
        endeNr: this.raum.endeNr || 0,
        erstellt: this.raum.erstellt || player.seit
      };
      // Include compact plan and active race start on host socket within the 2048 B hibernation attachment cap.
      if (player.pid === this.raum.host) {
        if (this.raum.start) att.start = this.raum.start;
        if (this.raum.plan) {
          const planStr = JSON.stringify(this.raum.plan);
          if (planStr.length <= 900) att.plan = this.raum.plan;
          else {
            let stKurz = null;
            try {
              const px = this.raum.plan.x ? JSON.parse(this.raum.plan.x) : null;
              if (px && px.st) stKurz = px.st;
            } catch (e) { /* egal */ }
            const kompakt = {
              modus: this.raum.plan.modus,
              limit: this.raum.plan.limit,
              x: stKurz ? JSON.stringify({ st: stKurz }) : ''
            };
            if (JSON.stringify(kompakt).length <= 900) att.plan = kompakt;
          }
        }
      }
      ws.serializeAttachment(att);
    } catch (e) {
      // Attachment is best-effort for hibernation recovery; never block gameplay.
    }
  }

  restoreIfHibernated() {
    if (this.raum) return;
    const sockets = this.getSockets();
    if (!sockets.length) return;
    const now = Date.now();
    let meta = null;
    const spieler = {};
    for (const ws of sockets) {
      const att = this.readAttachment(ws);
      if (!att || !att.pid || !att.code) continue;
      if (!meta || att.plan) meta = att;
      spieler[att.pid] = {
        pid: att.pid,
        tok: att.tok || '',
        name: att.name || '?',
        info: sanitizeInfo(att.info),
        seit: att.seit || now,
        gesehen: now,
        s: null,
        ts: null
      };
    }
    if (!meta || !Object.keys(spieler).length) return;
    const dailyDef = dailyRoomDef(meta.code);
    const isDaily = !!dailyDef;
    const hostPid = isDaily ? '' : (spieler[meta.host] ? meta.host : Object.keys(spieler)[0]);
    const daily = isDaily ? dailyInfo(now, dailyDef.code) : null;
    this.raum = {
      code: meta.code,
      host: hostPid,
      fest: isDaily,
      dayKey: daily ? daily.key : '',
      phase: isDaily ? 'rennen' : (meta.phase || 'lobby'),
      plan: daily ? daily.plan : (meta.plan ? sanitizePlan(meta.plan) : sanitizePlan({})),
      start: daily ? { nr: daily.dayNum, at: now } : (meta.start && meta.start.nr ? meta.start : null),
      nr: daily ? daily.dayNum : (meta.nr || 0),
      endeNr: meta.endeNr || 0,
      pub: isDaily ? true : (meta.pub !== false),
      rname: isDaily ? daily.name : (meta.rname || ''),
      erstellt: meta.erstellt || now,
      archiv: {},
      spieler
    };
    this.lastActivity = now;
  }

  ensureDailyRoom(now, code = '') {
    const targetCode = normCode(code) || (this.raum && this.raum.code) || DAILY_ROOMS[0].code;
    const d = dailyInfo(now, targetCode);
    if (!this.raum) {
      this.raum = {
        code: d.code,
        host: '',
        fest: true,
        dayKey: d.key,
        phase: 'rennen',
        plan: d.plan,
        start: { nr: d.dayNum, at: now },
        nr: d.dayNum,
        endeNr: 0,
        pub: true,
        rname: d.name,
        erstellt: now,
        archiv: {},
        spieler: {}
      };
      this.meister = null;
      this.hostOfflineAt = 0;
      this.lastActivity = now;
      return { rotated: false, info: d };
    }
    if (this.raum.fest && this.raum.dayKey !== d.key) {
      this.raum.dayKey = d.key;
      this.raum.plan = d.plan;
      this.raum.rname = d.name;
      this.raum.phase = 'rennen';
      this.raum.nr = d.dayNum;
      this.raum.start = { nr: d.dayNum, at: now + START_LEAD_MS };
      for (const p of Object.values(this.raum.spieler)) {
        p.s = null;
        p.ts = null;
      }
      return { rotated: true, info: d };
    }
    return { rotated: false, info: d };
  }

  async broadcastDailyRotation(now) {
    if (!this.raum || !this.raum.fest) return;
    const pubRoom = this.publicRoom(now);
    this.broadcast({
      t: 'start',
      start: this.raum.start,
      plan: this.raum.plan,
      phase: 'rennen',
      raum: pubRoom,
      zeit: now
    });
    await this.syncLobby(now, true);
    await this.updateAlarm(now);
  }

  publicRoom(now) {
    if (!this.raum) return null;
    const r = this.raum;
    const spieler = Object.keys(r.spieler).map((pid) => {
      const x = r.spieler[pid];
      return {
        pid,
        name: x.name,
        info: x.info,
        seit: x.seit,
        alter: Math.max(0, Math.round((now - Math.max(x.gesehen || x.seit, x.ts || 0)) / 1000)),
        s: x.s || null,
        ts: x.ts || null
      };
    }).sort((a, b) => a.seit - b.seit);
    return {
      code: r.code,
      host: r.host,
      fest: !!r.fest,
      tag: r.fest ? (r.dayKey || '') : '',
      max: MAX_PLAYERS,
      phase: r.phase,
      plan: r.plan,
      start: r.start || null,
      nr: r.nr || 0,
      endeNr: r.endeNr || 0,
      pub: r.pub !== false,
      rname: r.rname || '',
      erstellt: r.erstellt || 0,
      // Version of the track photo (0 = none); the photo itself is fetched on demand via POST /rooms/<code>/foto.
      foto: r.foto && r.foto.daten ? r.foto.ver : 0,
      spieler
    };
  }

  hasOpenSocketFor(pid, exceptWs = null) {
    for (const ws of this.getSockets()) {
      if (ws === exceptWs || this.replacedSockets.has(ws)) continue;
      if (typeof ws.readyState === 'number' && ws.readyState !== 1) continue;
      const att = this.readAttachment(ws);
      if (att && att.pid === pid) return true;
    }
    return false;
  }

  broadcast(payload, exceptWs = null) {
    const txt = typeof payload === 'string' ? payload : JSON.stringify(payload);
    for (const ws of this.getSockets()) {
      if (ws === exceptWs || this.replacedSockets.has(ws)) continue;
      if (typeof ws.readyState === 'number' && ws.readyState !== 1) continue;
      try {
        ws.send(txt);
      } catch (e) {
        // Socket closing; webSocketClose/Error will handle cleanup.
      }
    }
  }

  async updateAlarm(now) {
    if (!this.ctx || !this.ctx.storage || typeof this.ctx.storage.setAlarm !== 'function') return;
    if (!this.raum) {
      if (typeof this.ctx.storage.deleteAlarm === 'function') await this.ctx.storage.deleteAlarm();
      return;
    }
    const idleAt = (this.lastActivity || now) + ROOM_IDLE_MS;
    const hostAt = !this.raum.fest && this.hostOfflineAt > 0 ? (this.hostOfflineAt + HOST_GRACE_MS) : Infinity;
    let guestAt = Infinity;
    if (!this.raum.fest && this.raum.spieler) {
      for (const p of Object.values(this.raum.spieler)) {
        if (p && p.pid !== this.raum.host && p.offlineAt > 0) {
          guestAt = Math.min(guestAt, p.offlineAt + GUEST_GRACE_MS);
        }
      }
    }
    const dailyAt = this.raum.fest ? dailyInfo(now).nextMidnightAt : Infinity;
    await this.ctx.storage.setAlarm(Math.min(idleAt, hostAt, guestAt, dailyAt));
  }

  async syncLobby(now, force = false) {
    if (!this.env || !this.env.LOBBY || !this.raum) return;
    if (this.raum.pub === false || !Object.keys(this.raum.spieler || {}).length) {
      await this.removeFromLobby(this.raum.code);
      return;
    }
    if (!force && this.lastLobbyPush && (now - this.lastLobbyPush) < LOBBY_THROTTLE_MS) return;
    this.lastLobbyPush = now;
    try {
      const stub = euStub(this.env.LOBBY, 'global');
      await stub.fetch('https://lobby/upsert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entry: buildLobbyEntry(this.raum, now) })
      });
    } catch (e) {
      // Best-effort lobby sync.
    }
  }

  async removeFromLobby(code) {
    if (!this.env || !this.env.LOBBY || !code) return;
    try {
      const stub = euStub(this.env.LOBBY, 'global');
      await stub.fetch('https://lobby/remove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code })
      });
    } catch (e) {
      // Best-effort lobby cleanup.
    }
  }

  async closeRoomImmediately() {
    if (this.closing) return;
    this.closing = true;
    const now = Date.now();
    const code = this.raum ? this.raum.code : '';
    const hostPid = this.raum ? this.raum.host : '';
    const sockets = this.getSockets();
    const closeMsg = JSON.stringify({ t: 'raum_zu', zeit: now });

    for (const ws of sockets) {
      const att = this.readAttachment(ws);
      const isHost = att && att.pid === hostPid;
      if (!isHost) {
        try { ws.send(closeMsg); } catch (e) { /* already closed */ }
      }
      try { if (typeof ws.serializeAttachment === 'function') ws.serializeAttachment(null); } catch (e) { /* ignore */ }
      try { ws.close(1000, 'room closed'); } catch (e) { /* ignore */ }
    }

    this.raum = null;
    this.meister = null;
    this.hostOfflineAt = 0;
    this.lastActivity = 0;
    this.lastLobbyPush = 0;
    this.lastPhotoAt = 0;

    if (code) await this.removeFromLobby(code);
    if (this.ctx && this.ctx.storage && typeof this.ctx.storage.deleteAlarm === 'function') {
      await this.ctx.storage.deleteAlarm();
    }
    this.closing = false;
  }

  async removeGuest(pid, exceptWs = null) {
    if (!this.raum || !this.raum.spieler[pid] || (!this.raum.fest && pid === this.raum.host)) return;
    const now = Date.now();
    const wasDaily = !!this.raum.fest;
    const oldP = this.raum.spieler[pid];
    // Archive RAM-only during an active race so a guest can rejoin (e.g. battery swap) with the same pid and laps.
    if (!wasDaily && this.raum.phase === 'rennen' && oldP) {
      if (!this.raum.archiv) this.raum.archiv = {};
      this.raum.archiv[pid] = {
        pid: oldP.pid,
        tok: oldP.tok,
        rkey: oldP.rkey || '',
        name: oldP.name,
        info: oldP.info,
        seit: oldP.seit,
        s: oldP.s || null,
        ts: oldP.ts || null,
        at: now
      };
    }
    delete this.raum.spieler[pid];
    this.lastActivity = now;
    for (const ws of this.getSockets()) {
      const att = this.readAttachment(ws);
      if (att && att.pid === pid) {
        this.replacedSockets.add(ws);
        try { if (typeof ws.serializeAttachment === 'function') ws.serializeAttachment(null); } catch (e) { /* ignore */ }
        if (ws !== exceptWs) {
          try { ws.close(1000, 'left'); } catch (e) { /* ignore */ }
        }
      }
    }
    if (wasDaily && !Object.keys(this.raum.spieler).length) {
      // Dedicated room empty -> reset lobby count to 0 and release RAM for 0-cost hibernation.
      const dailyCode = this.raum.code;
      await this.removeFromLobby(dailyCode);
      this.raum = null;
      this.lastActivity = 0;
      this.lastLobbyPush = 0;
      if (this.ctx && this.ctx.storage && typeof this.ctx.storage.deleteAlarm === 'function') {
        await this.ctx.storage.deleteAlarm();
      }
      return;
    }
    this.broadcast({ t: 'raum', raum: this.publicRoom(now), zeit: now }, exceptWs);
    await this.syncLobby(now, true);
    await this.updateAlarm(now);
  }

  newPlayer(name, info, now, rkey = '') {
    let pid;
    do { pid = randStr(PID_CHARS, 6); } while (this.raum.spieler[pid] || (this.raum.archiv && this.raum.archiv[pid]));
    const tok = randStr(TOK_CHARS, 20);
    const player = {
      pid,
      tok,
      rkey: sanitizeText(rkey, 32),
      name: sanitizeText(name, 16) || '?',
      info: sanitizeInfo(info),
      seit: now,
      gesehen: now,
      offlineAt: 0,
      s: null,
      ts: null
    };
    this.raum.spieler[pid] = player;
    return player;
  }

  async fetch(request) {
    this.restoreIfHibernated();
    const url = new URL(request.url);
    const now = Date.now();

    if (request.method === 'POST' && url.pathname === '/init') {
      const body = await readJsonBody(request);
      if (body.err) return Response.json({ ok: false, fehler: body.err, zeit: now }, { status: body.status });
      if (this.raum && Object.keys(this.raum.spieler || {}).length) {
        return Response.json({ ok: false, fehler: 'Code belegt', zeit: now }, { status: 409 });
      }
      const d = body.data;
      const code = normCode(d.code);
      if (!code) return Response.json({ ok: false, fehler: 'Code ungueltig', zeit: now }, { status: 400 });
      this.raum = {
        code,
        host: '',
        phase: 'lobby',
        plan: sanitizePlan(d.plan),
        start: null,
        nr: 0,
        endeNr: 0,
        pub: d.pub === false ? false : true,
        rname: sanitizeText(d.rname || '', 24),
        erstellt: now,
        archiv: {},
        spieler: {}
      };
      this.meister = null;
      this.hostOfflineAt = 0;
      this.lastActivity = now;
      const host = this.newPlayer(d.name, d.info, now);
      this.raum.host = host.pid;
      await this.syncLobby(now, true);
      await this.updateAlarm(now);
      return Response.json({
        ok: true,
        code,
        pid: host.pid,
        tok: host.tok,
        zeit: now,
        raum: this.publicRoom(now)
      });
    }

    if (request.method === 'POST' && url.pathname === '/join') {
      const body = await readJsonBody(request);
      if (body.err) return Response.json({ ok: false, fehler: body.err, zeit: now }, { status: body.status });
      const d = body.data;
      const reqCode = normCode(d.code);
      if (isDailyCode(reqCode) || (this.raum && this.raum.fest)) {
        const rot = this.ensureDailyRoom(now, reqCode);
        if (rot.rotated) await this.broadcastDailyRotation(now);
      }
      if (!this.raum) {
        return Response.json({ ok: false, fehler: 'Raum nicht gefunden', weg: true, zeit: now }, { status: 404 });
      }
      this.lastActivity = now;
      const reqPid = String(d.pid || '');
      const reqTok = String(d.tok || '');
      const reqRkey = sanitizeText(d.rkey || '', 32);
      if (reqPid && reqTok && this.raum.spieler[reqPid] && this.raum.spieler[reqPid].tok === reqTok) {
        const p = this.raum.spieler[reqPid];
        p.gesehen = now;
        p.offlineAt = 0;
        if (reqRkey) p.rkey = reqRkey;
        if (d.info) p.info = sanitizeInfo(d.info);
        if (reqPid === this.raum.host) this.hostOfflineAt = 0;
        await this.updateAlarm(now);
        return Response.json({
          ok: true,
          code: this.raum.code,
          pid: p.pid,
          tok: p.tok,
          rejoined: true,
          zeit: now,
          raum: this.publicRoom(now)
        });
      }
      // Check RAM-only mid-race archive so a guest who left (e.g. battery swap) reclaims their pid and stand.
      if (!this.raum.fest && this.raum.phase === 'rennen' && this.raum.archiv) {
        let arch = null;
        if (reqPid && reqTok && this.raum.archiv[reqPid] && this.raum.archiv[reqPid].tok === reqTok) {
          arch = this.raum.archiv[reqPid];
        } else if (reqRkey) {
          arch = Object.values(this.raum.archiv).find((a) => a && a.rkey && a.rkey === reqRkey) || null;
        }
        if (arch) {
          if (Object.keys(this.raum.spieler).length >= MAX_PLAYERS) {
            return Response.json({ ok: false, fehler: 'Raum voll', zeit: now }, { status: 409 });
          }
          delete this.raum.archiv[arch.pid];
          const restored = {
            pid: arch.pid,
            tok: arch.tok,
            rkey: reqRkey || arch.rkey || '',
            name: d.name ? (sanitizeText(d.name, 16) || arch.name) : arch.name,
            info: d.info ? sanitizeInfo(d.info) : arch.info,
            seit: arch.seit || now,
            gesehen: now,
            offlineAt: 0,
            s: arch.s || null,
            ts: arch.ts || null
          };
          this.raum.spieler[restored.pid] = restored;
          const pubRoom = this.publicRoom(now);
          this.broadcast({ t: 'raum', raum: pubRoom, zeit: now });
          await this.syncLobby(now, true);
          await this.updateAlarm(now);
          return Response.json({
            ok: true,
            code: this.raum.code,
            pid: restored.pid,
            tok: restored.tok,
            rejoined: true,
            zeit: now,
            raum: pubRoom
          });
        }
      }
      if (Object.keys(this.raum.spieler).length >= MAX_PLAYERS) {
        return Response.json({ ok: false, fehler: 'Raum voll', zeit: now }, { status: 409 });
      }
      const p = this.newPlayer(d.name, d.info, now, reqRkey);
      const pubRoom = this.publicRoom(now);
      this.broadcast({ t: 'raum', raum: pubRoom, zeit: now });
      await this.syncLobby(now, true);
      await this.updateAlarm(now);
      return Response.json({
        ok: true,
        code: this.raum.code,
        pid: p.pid,
        tok: p.tok,
        zeit: now,
        raum: pubRoom
      });
    }

    if (request.method === 'POST' && url.pathname === '/leave') {
      const body = await readJsonBody(request);
      if (body.err) return Response.json({ ok: false, fehler: body.err, zeit: now }, { status: body.status });
      if (!this.raum) return Response.json({ ok: true, zeit: now });
      const pid = String(body.data.pid || '');
      const tok = String(body.data.tok || '');
      const p = this.raum.spieler[pid];
      if (!p || p.tok !== tok) return Response.json({ ok: false, fehler: 'nicht im Raum', weg: true, zeit: now }, { status: 403 });
      if (!this.raum.fest && pid === this.raum.host) {
        await this.closeRoomImmediately();
      } else {
        await this.removeGuest(pid);
      }
      return Response.json({ ok: true, zeit: now });
    }

    // v1.9.31: track photo. Body { pid, tok, foto } sets it (host only, '' removes it), { pid, tok } returns it (members only).
    if (request.method === 'POST' && url.pathname === '/foto') {
      const body = await readJsonBody(request, MAX_PHOTO_BODY);
      if (body.err) return Response.json({ ok: false, fehler: body.err, zeit: now }, { status: body.status });
      if (!this.raum) return Response.json({ ok: false, fehler: 'Raum nicht gefunden', weg: true, zeit: now }, { status: 404 });
      const d = body.data;
      const pid = String(d.pid || '');
      const p = this.raum.spieler[pid];
      if (!p || p.tok !== String(d.tok || '')) {
        return Response.json({ ok: false, fehler: 'nicht im Raum', weg: true, zeit: now }, { status: 403 });
      }
      if (d.foto === undefined) {
        const f = this.raum.foto;
        return Response.json({ ok: true, ver: f && f.daten ? f.ver : 0, foto: f ? f.daten : '', zeit: now });
      }
      if (this.raum.fest || pid !== this.raum.host) {
        return Response.json({ ok: false, fehler: 'nur der Host', zeit: now }, { status: 403 });
      }
      if (this.lastPhotoAt && now - this.lastPhotoAt < PHOTO_SET_MS) {
        return Response.json({ ok: false, fehler: 'zu schnell', zeit: now });
      }
      const daten = d.foto === '' ? '' : sanitizePhoto(d.foto);
      if (d.foto !== '' && !daten) return Response.json({ ok: false, fehler: 'Foto ungueltig', zeit: now }, { status: 400 });
      this.lastPhotoAt = now;
      this.lastActivity = now;
      // The version is the server time, so a re-upload after hibernation never reuses an old number.
      this.raum.foto = daten ? { ver: now, daten } : null;
      this.broadcast({ t: 'raum', raum: this.publicRoom(now), zeit: now });
      await this.syncLobby(now, true);
      await this.updateAlarm(now);
      return Response.json({ ok: true, ver: daten ? now : 0, zeit: now });
    }

    if (request.method === 'GET' && url.pathname === '/ws') {
      const upgrade = request.headers.get('Upgrade');
      if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
        return Response.json({ ok: false, fehler: 'WebSocket erwartet', zeit: now }, { status: 426 });
      }
      if (!this.raum) {
        return Response.json({ ok: false, fehler: 'Raum nicht gefunden', weg: true, zeit: now }, { status: 404 });
      }
      if (this.raum.fest) {
        const rot = this.ensureDailyRoom(now);
        if (rot.rotated) await this.broadcastDailyRotation(now);
      }
      const pid = String(url.searchParams.get('pid') || '');
      const tok = String(url.searchParams.get('tok') || '');
      const player = this.raum.spieler[pid];
      if (!player || player.tok !== tok) {
        return Response.json({ ok: false, fehler: 'nicht im Raum', weg: true, zeit: now }, { status: 403 });
      }
      // Close any stale duplicate socket for this pid cleanly before accepting the new one.
      for (const oldWs of this.getSockets()) {
        const att = this.readAttachment(oldWs);
        if (att && att.pid === pid) {
          this.replacedSockets.add(oldWs);
          try { if (typeof oldWs.serializeAttachment === 'function') oldWs.serializeAttachment(null); } catch (e) { /* ignore */ }
          try { oldWs.close(1000, 'replaced'); } catch (e) { /* ignore */ }
        }
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      player.gesehen = now;
      player.offlineAt = 0;
      this.lastActivity = now;
      if (pid === this.raum.host) this.hostOfflineAt = 0;
      this.writeAttachment(server, player);
      await this.updateAlarm(now);

      const pubRoom = this.publicRoom(now);
      try {
        server.send(JSON.stringify({ t: 'raum', raum: pubRoom, zeit: now }));
        if (this.meister) server.send(JSON.stringify({ t: 'meister', meister: this.meister }));
      } catch (e) { /* ignore */ }
      this.broadcast({ t: 'raum', raum: pubRoom, zeit: now }, server);

      return new Response(null, { status: 101, webSocket: client });
    }

    return Response.json({ ok: false, fehler: 'nicht gefunden', zeit: now }, { status: 404 });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_WS_BYTES) return;
    this.restoreIfHibernated();
    if (!this.raum) {
      try { ws.close(1000, 'room closed'); } catch (e) { /* ignore */ }
      return;
    }
    const att = this.readAttachment(ws);
    const pid = att && att.pid ? String(att.pid) : '';
    const player = pid ? this.raum.spieler[pid] : null;
    if (!player) {
      try { ws.close(1008, 'not in room'); } catch (e) { /* ignore */ }
      return;
    }

    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    const now = Date.now();
    player.gesehen = now;
    this.lastActivity = now;

    let bucket = this.buckets.get(ws);
    if (!bucket) {
      bucket = {};
      this.buckets.set(ws, bucket);
    }

    // Fast path: compact position array ['p', [t, v, q, k]] or object { t: 'pos', p: [...] }.
    if (Array.isArray(msg)) {
      if (msg[0] !== 'p') return;
      if (!consumeToken(bucket, 'pos', POS_RATE_MAX, now)) return;
      const pos = sanitizePos(msg[1]);
      if (!pos) return;
      this.broadcast(JSON.stringify(['p', pid, pos]), ws);
      return;
    }

    if (!msg || typeof msg !== 'object') return;
    const type = String(msg.t || '');

    if (type === 'pos') {
      if (!consumeToken(bucket, 'pos', POS_RATE_MAX, now)) return;
      const pos = sanitizePos(msg.p);
      if (!pos) return;
      this.broadcast(JSON.stringify(['p', pid, pos]), ws);
      return;
    }

    if (type === 'ping') {
      if (!consumeToken(bucket, 'ping', PING_RATE_MAX, now)) return;
      const ts = sanitizeNum(msg.ts, 0, 1e15);
      if (ts === null) return;
      try { ws.send(JSON.stringify({ t: 'pong', ts, srv: Date.now() })); } catch (e) { /* ignore */ }
      return;
    }

    if (!consumeToken(bucket, 'evt', EVT_RATE_MAX, now)) return;

    const isHost = !this.raum.fest && pid === this.raum.host;
    if (this.raum.fest && this.raum.dayKey !== dailyInfo(now).key) {
      const rot = this.ensureDailyRoom(now);
      if (rot.rotated) await this.broadcastDailyRotation(now);
    }

    if (type === 'info') {
      const prevInfo = player.info || {};
      const nextInfo = sanitizeInfo(msg.info);
      player.info = nextInfo;
      this.writeAttachment(ws, player);
      const pubRoom = this.publicRoom(now);
      this.broadcast({ t: 'raum', raum: pubRoom, zeit: now });
      if (isHost && (prevInfo.sn !== nextInfo.sn || prevInfo.m !== nextInfo.m || prevInfo.c !== nextInfo.c)) {
        await this.syncLobby(now, false);
      }
      return;
    }

    if (type === 'plan') {
      if (!isHost) return;
      this.raum.plan = sanitizePlan(msg.plan);
      let pubToggled = false;
      if (typeof msg.pub === 'boolean' && this.raum.pub !== msg.pub) {
        this.raum.pub = msg.pub;
        pubToggled = true;
      }
      if (typeof msg.rname === 'string') {
        this.raum.rname = sanitizeText(msg.rname, 24);
      }
      this.writeAttachment(ws, player);
      const pubRoom = this.publicRoom(now);
      this.broadcast({ t: 'plan', plan: this.raum.plan, raum: pubRoom, zeit: now });
      await this.syncLobby(now, pubToggled);
      return;
    }

    if (type === 'start') {
      if (!isHost) return;
      if (msg.plan && typeof msg.plan === 'object') {
        this.raum.plan = sanitizePlan(msg.plan);
      }
      this.raum.nr = (this.raum.nr || 0) + 1;
      this.raum.phase = 'rennen';
      this.raum.archiv = {};
      this.raum.start = { nr: this.raum.nr, at: now + START_LEAD_MS };
      for (const p of Object.values(this.raum.spieler)) {
        p.s = null;
        p.ts = null;
      }
      this.writeAttachment(ws, player);
      const pubRoom = this.publicRoom(now);
      this.broadcast({
        t: 'start',
        start: this.raum.start,
        plan: this.raum.plan,
        phase: 'rennen',
        raum: pubRoom,
        zeit: now
      });
      await this.syncLobby(now, true);
      await this.updateAlarm(now);
      return;
    }

    if (type === 'stand') {
      const cleanS = sanitizeStand(msg.s);
      player.s = cleanS;
      player.ts = now;
      this.broadcast({ t: 'stand', pid, s: cleanS, zeit: now }, ws);
      if (this.raum.phase === 'rennen') {
        await this.syncLobby(now, false);
      }
      return;
    }

    if (type === 'ende') {
      if (!isHost) return;
      this.raum.phase = 'lobby';
      this.raum.archiv = {};
      this.raum.endeNr = (this.raum.endeNr || 0) + 1;
      this.writeAttachment(ws, player);
      const pubRoom = this.publicRoom(now);
      this.broadcast({ t: 'ende', endeNr: this.raum.endeNr, raum: pubRoom, zeit: now });
      await this.syncLobby(now, true);
      return;
    }

    if (type === 'meister') {
      if (!isHost) return;
      const cleanM = sanitizeMeister(msg.meister);
      if (!cleanM) return;
      this.meister = cleanM;
      this.broadcast({ t: 'meister', meister: cleanM }, ws);
      return;
    }

    if (type === 'umzug_as') {
      if (!isHost) return;
      const targetCode = normCode(msg.code);
      if (!targetCode) return;
      this.broadcast({ t: 'umzug_as', code: targetCode }, ws);
      return;
    }

    if (type === 'weg') {
      if (isHost) {
        await this.closeRoomImmediately();
      } else {
        await this.removeGuest(pid, ws);
        try { ws.close(1000, 'left'); } catch (e) { /* ignore */ }
      }
    }
  }

  async handleDisconnect(ws) {
    if (this.closing || this.replacedSockets.has(ws)) return;
    const att = this.readAttachment(ws);
    try { if (typeof ws.serializeAttachment === 'function') ws.serializeAttachment(null); } catch (e) { /* ignore */ }
    this.restoreIfHibernated();
    if (!this.raum || !att || !att.pid) return;
    const pid = String(att.pid);
    if (!this.raum.spieler[pid]) return;
    if (this.hasOpenSocketFor(pid, ws)) return;

    const now = Date.now();
    if (!this.raum.fest && pid === this.raum.host) {
      this.hostOfflineAt = now;
      await this.updateAlarm(now);
    } else if (!this.raum.fest) {
      const p = this.raum.spieler[pid];
      if (p) {
        p.offlineAt = now;
        await this.updateAlarm(now);
      }
    } else {
      await this.removeGuest(pid, ws);
    }
  }

  async webSocketClose(ws) {
    await this.handleDisconnect(ws);
  }

  async webSocketError(ws) {
    await this.handleDisconnect(ws);
  }

  async alarm() {
    this.restoreIfHibernated();
    if (!this.raum) return;
    const now = Date.now();
    if (this.raum.fest) {
      if (!Object.keys(this.raum.spieler || {}).length) {
        const dailyCode = this.raum.code;
        await this.removeFromLobby(dailyCode);
        this.raum = null;
        if (this.ctx && this.ctx.storage && typeof this.ctx.storage.deleteAlarm === 'function') {
          await this.ctx.storage.deleteAlarm();
        }
        return;
      }
      if ((now - (this.lastActivity || 0)) >= ROOM_IDLE_MS - 100) {
        await this.closeRoomImmediately();
        return;
      }
      const rot = this.ensureDailyRoom(now);
      if (rot.rotated) {
        await this.broadcastDailyRotation(now);
        return;
      }
      await this.updateAlarm(now);
      return;
    }
    if (this.hostOfflineAt > 0 && (now - this.hostOfflineAt) >= HOST_GRACE_MS - 100) {
      if (!this.hasOpenSocketFor(this.raum.host)) {
        await this.closeRoomImmediately();
        return;
      }
      this.hostOfflineAt = 0;
    }
    if (!this.raum.fest && this.raum.spieler) {
      const expired = [];
      for (const p of Object.values(this.raum.spieler)) {
        if (p && p.pid !== this.raum.host && p.offlineAt > 0 && (now - p.offlineAt) >= GUEST_GRACE_MS - 100) {
          if (!this.hasOpenSocketFor(p.pid)) expired.push(p.pid);
          else p.offlineAt = 0;
        }
      }
      for (const ep of expired) await this.removeGuest(ep);
    }
    if ((now - (this.lastActivity || 0)) >= ROOM_IDLE_MS - 100) {
      await this.closeRoomImmediately();
      return;
    }
    await this.updateAlarm(now);
  }
}

// ============================== Worker HTTP & WebSocket Router ==============================
export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const now = Date.now();

    if (request.method === 'GET' && path === '/health') {
      return jsonRes({ ok: true, region: 'eu', ver: 1, zeit: now });
    }

    // Lightweight edge WebSocket reachability probe (0 Durable Object calls, 0 storage, 0 IP reads).
    // Detects firewalls that allow HTTPS/HTTP3 but reset TCP WebSocket upgrades (close 1006).
    if (request.method === 'GET' && path === '/ws-ping') {
      const upgrade = request.headers.get('Upgrade');
      if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
        return jsonRes({ ok: false, fehler: 'WebSocket erwartet', zeit: now }, 426);
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      if (typeof server.accept === 'function') server.accept();
      try { server.send(JSON.stringify({ ok: true, region: 'eu', ws: true, zeit: now })); } catch (e) { /* ignore */ }
      try { server.close(1000, 'ok'); } catch (e) { /* ignore */ }
      return new Response(null, { status: 101, webSocket: client });
    }

    if (request.method === 'GET' && path === '/rooms') {
      const lobby = euStub(env.LOBBY, 'global');
      const res = await lobby.fetch('https://lobby/list');
      const data = await res.json();
      return jsonRes(data, res.status);
    }

    if (request.method === 'POST' && path === '/rooms') {
      const body = await readJsonBody(request);
      if (body.err) return jsonRes({ ok: false, fehler: body.err, zeit: now }, body.status);
      const lobby = euStub(env.LOBBY, 'global');
      const reqCode = normCode(body.data && body.data.code);
      if (isDailyCode(reqCode)) {
        return jsonRes({ ok: false, fehler: 'Code reserviert', zeit: now }, 409);
      }
      for (let tries = 0; tries < 10; tries++) {
        const code = (tries === 0 && reqCode) ? reqCode : randStr(CODE_CHARS, CODE_LEN);
        if (isDailyCode(code)) continue;
        const check = await lobby.fetch('https://lobby/has', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code })
        });
        const checkJson = await check.json();
        if (checkJson && checkJson.exists) continue;
        const room = euStub(env.ROOM, 'room:' + code);
        const initRes = await room.fetch('https://room/init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({}, body.data, { code }))
        });
        if (initRes.status === 409) continue;
        const initJson = await initRes.json();
        return jsonRes(initJson, initRes.status);
      }
      return jsonRes({ ok: false, fehler: 'kein Code frei', zeit: Date.now() }, 503);
    }

    const joinMatch = path.match(/^\/rooms\/([^/]+)\/join$/);
    if (request.method === 'POST' && joinMatch) {
      const code = normCode(decodeURIComponent(joinMatch[1]));
      if (!code) return jsonRes({ ok: false, fehler: 'Code ungueltig', zeit: now }, 400);
      const body = await readJsonBody(request);
      if (body.err) return jsonRes({ ok: false, fehler: body.err, zeit: now }, body.status);
      const room = euStub(env.ROOM, 'room:' + code);
      const res = await room.fetch('https://room/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({}, body.data, { code }))
      });
      const data = await res.json();
      return jsonRes(data, res.status);
    }

    const fotoMatch = path.match(/^\/rooms\/([^/]+)\/foto$/);
    if (request.method === 'POST' && fotoMatch) {
      const code = normCode(decodeURIComponent(fotoMatch[1]));
      if (!code) return jsonRes({ ok: false, fehler: 'Code ungueltig', zeit: now }, 400);
      const body = await readJsonBody(request, MAX_PHOTO_BODY);
      if (body.err) return jsonRes({ ok: false, fehler: body.err, zeit: now }, body.status);
      const room = euStub(env.ROOM, 'room:' + code);
      const res = await room.fetch('https://room/foto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body.data)
      });
      const data = await res.json();
      return jsonRes(data, res.status);
    }

    const leaveMatch = path.match(/^\/rooms\/([^/]+)\/leave$/);
    if (request.method === 'POST' && leaveMatch) {
      const code = normCode(decodeURIComponent(leaveMatch[1]));
      if (!code) return jsonRes({ ok: false, fehler: 'Code ungueltig', zeit: now }, 400);
      const body = await readJsonBody(request);
      if (body.err) return jsonRes({ ok: false, fehler: body.err, zeit: now }, body.status);
      const room = euStub(env.ROOM, 'room:' + code);
      const res = await room.fetch('https://room/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body.data)
      });
      const data = await res.json();
      return jsonRes(data, res.status);
    }

    if (request.method === 'GET' && path === '/ws') {
      const code = normCode(url.searchParams.get('code'));
      if (!code) return jsonRes({ ok: false, fehler: 'Code ungueltig', zeit: now }, 400);
      const room = euStub(env.ROOM, 'room:' + code);
      const res = await room.fetch(request);
      if (res.status === 101) return res;
      const data = await res.json();
      return jsonRes(data, res.status);
    }

    return jsonRes({ ok: false, fehler: 'nicht gefunden', zeit: now }, 404);
  }
};
