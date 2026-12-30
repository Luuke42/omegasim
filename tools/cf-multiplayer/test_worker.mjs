// Unit & GDPR audit tests for tools/cf-multiplayer/src/index.js (run with plain `node tools/cf-multiplayer/test_worker.mjs`)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Provide a minimal cloudflare:workers shim so plain Node loads src/index.js unmodified.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'cloudflare:workers') {
      return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
});

// Mock Cloudflare WebSocketPair (in-memory pair with Hibernation attachment support).
class MockWebSocket {
  constructor() {
    this.readyState = 1; // OPEN
    this.peer = null;
    this.attachment = null;
    this.received = [];
    this.closed = null;
  }
  accept() {
    this.accepted = true;
  }
  send(data) {
    if (this.readyState !== 1) throw new Error('WebSocket not open');
    if (this.peer && this.peer.readyState === 1) {
      this.peer.received.push(String(data));
    }
  }
  close(code = 1000, reason = '') {
    this.readyState = 3;
    this.closed = { code, reason };
    if (this.peer && this.peer.readyState === 1) {
      this.peer.readyState = 3;
      this.peer.closed = { code, reason };
    }
  }
  serializeAttachment(val) {
    if (val !== null && val !== undefined) {
      const len = JSON.stringify(val).length;
      if (len > 2048) throw new Error('Attachment exceeds 2048 bytes: ' + len);
    }
    this.attachment = val === undefined ? null : structuredClone(val);
  }
  deserializeAttachment() {
    return this.attachment === null ? null : structuredClone(this.attachment);
  }
}

class MockWebSocketPair {
  constructor() {
    const a = new MockWebSocket();
    const b = new MockWebSocket();
    a.peer = b;
    b.peer = a;
    this[0] = a;
    this[1] = b;
  }
}
globalThis.WebSocketPair = MockWebSocketPair;

// Patch Response so status 101 + webSocket works in Node's undici Response (which rejects 101).
const RealResponse = globalThis.Response;
class WorkerResponse extends RealResponse {
  constructor(body, init) {
    if (init && init.status === 101 && init.webSocket) {
      super(null, { status: 200 });
      this._status = 101;
      this.webSocket = init.webSocket;
    } else {
      super(body, init);
      this._status = null;
    }
  }
  get status() {
    return this._status !== null ? this._status : super.status;
  }
}
globalThis.Response = WorkerResponse;

const workerMod = await import('./src/index.js');
const { RoomDO, LobbyDO } = workerMod;
const worker = workerMod.default;

function createMockHarness() {
  const audit = {
    sqlExecCalls: 0,
    storagePutCalls: 0,
    jurisdictionCalls: [],
    ipHeaderReads: []
  };

  function makeCtx() {
    const sockets = new Set();
    let alarmAt = null;
    return {
      _sockets: sockets,
      _getAlarm: () => alarmAt,
      acceptWebSocket(ws) {
        sockets.add(ws);
      },
      getWebSockets() {
        return Array.from(sockets).filter((s) => s.readyState === 1);
      },
      storage: {
        sql: {
          exec() {
            audit.sqlExecCalls++;
            throw new Error('GDPR violation: sql.exec must NEVER be called');
          }
        },
        async put() {
          audit.storagePutCalls++;
          throw new Error('GDPR violation: storage.put must NEVER be called');
        },
        async setAlarm(ts) { alarmAt = ts; },
        async deleteAlarm() { alarmAt = null; },
        async getAlarm() { return alarmAt; }
      }
    };
  }

  function makeNamespace(name, Cls, envRef) {
    const instances = new Map();
    const makeNsObj = (jur) => ({
      jurisdiction(j) {
        audit.jurisdictionCalls.push({ ns: name, jurisdiction: j });
        return makeNsObj(j);
      },
      idFromName(key) { return `${name}:${jur || 'default'}:${key}`; },
      get(id) {
        if (!instances.has(id)) {
          const ctx = makeCtx();
          const inst = new Cls(ctx, envRef);
          instances.set(id, { inst, ctx });
        }
        const entry = instances.get(id);
        return {
          _inst: entry.inst,
          _ctx: entry.ctx,
          fetch(reqOrUrl, init) {
            const req = reqOrUrl instanceof Request ? reqOrUrl : new Request(reqOrUrl, init);
            return entry.inst.fetch(req);
          }
        };
      }
    });
    const ns = makeNsObj(null);
    ns._instances = instances;
    return ns;
  }

  const env = {};
  env.LOBBY = makeNamespace('LOBBY', LobbyDO, env);
  env.ROOM = makeNamespace('ROOM', RoomDO, env);

  function spyRequest(url, init = {}) {
    const headers = new Headers(init.headers || {});
    // Attach fake IP headers to prove the Worker NEVER reads them!
    headers.set('CF-Connecting-IP', '203.0.113.42');
    headers.set('X-Forwarded-For', '203.0.113.42');
    headers.set('True-Client-IP', '203.0.113.42');
    const req = new Request(url, Object.assign({}, init, { headers }));
    const origGet = req.headers.get.bind(req.headers);
    req.headers.get = (k) => {
      const low = String(k || '').toLowerCase();
      if (low === 'cf-connecting-ip' || low === 'x-forwarded-for' || low === 'x-real-ip' || low === 'true-client-ip') {
        audit.ipHeaderReads.push(low);
      }
      return origGet(k);
    };
    return req;
  }

  async function call(pathAndQuery, init) {
    return worker.fetch(spyRequest('https://omegasim-mp.example.workers.dev' + pathAndQuery, init), env);
  }

  function getRoomEntry(code) {
    const id = `ROOM:eu:room:${code}`;
    return env.ROOM._instances.get(id);
  }

  return { env, audit, call, getRoomEntry };
}

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('PASS:', name);
  } catch (err) {
    console.error('FAIL:', name);
    console.error(err);
    process.exitCode = 1;
  }
}

await test('1. Health endpoint, CORS headers and OPTIONS preflight', async () => {
  const h = createMockHarness();
  const opt = await h.call('/rooms', { method: 'OPTIONS' });
  assert.equal(opt.status, 204);
  assert.equal(opt.headers.get('Access-Control-Allow-Origin'), '*');
  const res = await h.call('/health');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(res.headers.get('Set-Cookie'), null);
  const j = await res.json();
  assert.equal(j.ok, true);
  assert.equal(j.region, 'eu');
  assert.equal(j.ver, 1);
  assert.equal(typeof j.zeit, 'number');
});

await test('2. Create public & private rooms, list rooms with practice limit=0, EU jurisdiction', async () => {
  const h = createMockHarness();
  const c1 = await h.call('/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Lukas',
      info: { m: 'v', a: 'gt3', c: 'frei:hockenheim', sk: 'frei:hockenheim', sn: 'Hockenheim' },
      plan: { modus: 'practice', limit: 99, x: JSON.stringify({ st: { m: 'v', f: 'hockenheim', n: 'Hockenheim' } }) },
      pub: true,
      rname: 'Abendtraining'
    })
  });
  assert.equal(c1.status, 200);
  const j1 = await c1.json();
  assert.equal(j1.ok, true);
  assert.equal(j1.code.length, 5);
  assert.equal(j1.raum.plan.modus, 'practice');
  assert.equal(j1.raum.plan.limit, 0, 'practice limit must be 0');
  assert.equal(j1.raum.spieler[0].tok, undefined, 'public room must not leak tok');

  const c2 = await h.call('/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'PrivatHost', info: { m: 'r' }, plan: { modus: 'laps', limit: 10 }, pub: false, rname: 'Geheim' })
  });
  const j2 = await c2.json();
  assert.equal(j2.ok, true);

  const listRes = await h.call('/rooms');
  const listJson = await listRes.json();
  assert.equal(listJson.ok, true);
  assert.equal(listJson.raeume[0].code, 'DAY24', 'Daily Practice room must be pinned first');
  const userRooms = listJson.raeume.filter((r) => !r.fest);
  assert.equal(userRooms.length, 1, 'private room must not appear in public list');
  const entry = userRooms[0];
  assert.equal(entry.code, j1.code);
  assert.equal(entry.rname, 'Abendtraining');
  assert.equal(entry.host, 'Lukas');
  assert.equal(entry.track, 'Hockenheim');
  assert.equal(entry.n, 1);
  assert.equal(entry.max, 8);
  assert.equal(entry.m, 'v');
  assert.equal(entry.phase, 'lobby');
  assert.equal(entry.modus, 'practice');
  assert.equal(entry.limit, 0);
  assert.equal(typeof entry.alterS, 'number');

  // Verify EU jurisdiction called for BOTH ROOM and LOBBY.
  assert.ok(h.audit.jurisdictionCalls.some((x) => x.ns === 'ROOM' && x.jurisdiction === 'eu'));
  assert.ok(h.audit.jurisdictionCalls.some((x) => x.ns === 'LOBBY' && x.jurisdiction === 'eu'));
});

await test('3. Join, reconnect, max 8 players, WebSocket auth, ping/pong, virtual & real-car pos broadcast', async () => {
  const h = createMockHarness();
  const hostJ = await (await h.call('/rooms', {
    method: 'POST',
    body: JSON.stringify({ name: 'Host', info: { m: 'v', c: 'SG3R2G3R2', sk: 'SG3R2G3R2' }, plan: { modus: 'laps', limit: 5 }, pub: true })
  })).json();
  const code = hostJ.code;

  const guestJ = await (await h.call(`/rooms/${code}/join`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Gast1', info: { m: 'r', c: 'SG3R2G3R2', sk: 'SG3R2G3R2' } })
  })).json();
  assert.equal(guestJ.ok, true);
  assert.equal(guestJ.raum.spieler.length, 2);

  // Reconnect with same pid + tok keeps player count at 2.
  const reconnJ = await (await h.call(`/rooms/${code}/join`, {
    method: 'POST',
    body: JSON.stringify({ pid: guestJ.pid, tok: guestJ.tok, info: { m: 'r', c: 'SG3R2G3R2', sk: 'SG3R2G3R2', a: 'gt3' } })
  })).json();
  assert.equal(reconnJ.ok, true);
  assert.equal(reconnJ.pid, guestJ.pid);
  assert.equal(reconnJ.raum.spieler.length, 2);

  // Bad WS token rejected.
  const badWs = await h.call(`/ws?code=${code}&pid=${guestJ.pid}&tok=wrong`, { headers: { Upgrade: 'websocket' } });
  assert.equal(badWs.status, 403);

  // Upgrade Host & Guest WebSockets.
  const wsHostRes = await h.call(`/ws?code=${code}&pid=${hostJ.pid}&tok=${hostJ.tok}`, { headers: { Upgrade: 'websocket' } });
  assert.equal(wsHostRes.status, 101);
  const hostClient = wsHostRes.webSocket;
  const hostServer = hostClient.peer;

  const wsGuestRes = await h.call(`/ws?code=${code}&pid=${guestJ.pid}&tok=${guestJ.tok}`, { headers: { Upgrade: 'websocket' } });
  assert.equal(wsGuestRes.status, 101);
  const guestClient = wsGuestRes.webSocket;
  const guestServer = guestClient.peer;

  const { inst: roomDO } = h.getRoomEntry(code);

  // Initial raum received by both.
  assert.ok(hostClient.received.some((m) => JSON.parse(m).t === 'raum'));
  assert.ok(guestClient.received.some((m) => JSON.parse(m).t === 'raum'));
  hostClient.received.length = 0;
  guestClient.received.length = 0;

  // Ping / Pong clock sync.
  await roomDO.webSocketMessage(guestServer, JSON.stringify({ t: 'ping', ts: 1234567 }));
  assert.equal(guestClient.received.length, 1);
  const pong = JSON.parse(guestClient.received.pop());
  assert.equal(pong.t, 'pong');
  assert.equal(pong.ts, 1234567);
  assert.equal(typeof pong.srv, 'number');
  assert.equal(hostClient.received.length, 0, 'pong must not broadcast to others');

  // Virtual pos (compact array): broadcast to Guest, NOT echoed to Host.
  await roomDO.webSocketMessage(hostServer, JSON.stringify(['p', [1000, 0.412, -1.25, 13456]]));
  assert.equal(hostClient.received.length, 0, 'pos must not echo to sender');
  assert.equal(guestClient.received.length, 1);
  assert.deepEqual(JSON.parse(guestClient.received.pop()), ['p', hostJ.pid, [1000, 0.412, -1.25, 13456]]);

  // Real-car pos (object form, v = tile + phase = 7.45): broadcast to Host, NOT echoed to Guest.
  await roomDO.webSocketMessage(guestServer, JSON.stringify({ t: 'pos', p: [1045, 7.45, 0, 22222] }));
  assert.equal(guestClient.received.length, 0);
  assert.equal(hostClient.received.length, 1);
  assert.deepEqual(JSON.parse(hostClient.received.pop()), ['p', guestJ.pid, [1045, 7.45, 0, 22222]]);

  // Invalid pos (NaN / string) silently dropped.
  await roomDO.webSocketMessage(guestServer, JSON.stringify(['p', [1000, 'bad', 0]]));
  assert.equal(hostClient.received.length, 0);
});

await test('4. Plan (x up to 2000, practice limit 0), Start (broadcast to all), Stand (lobby progress), Ende, Meister', async () => {
  const h = createMockHarness();
  const hostJ = await (await h.call('/rooms', {
    method: 'POST',
    body: JSON.stringify({ name: 'Host', info: { m: 'v' }, plan: { modus: 'laps', limit: 5 }, pub: true })
  })).json();
  const code = hostJ.code;
  const guestJ = await (await h.call(`/rooms/${code}/join`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Gast', info: { m: 'v' } })
  })).json();

  const hostClient = (await h.call(`/ws?code=${code}&pid=${hostJ.pid}&tok=${hostJ.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const guestClient = (await h.call(`/ws?code=${code}&pid=${guestJ.pid}&tok=${guestJ.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const { inst: roomDO } = h.getRoomEntry(code);
  hostClient.received.length = 0;
  guestClient.received.length = 0;

  // Guest cannot change plan or start.
  await roomDO.webSocketMessage(guestClient.peer, JSON.stringify({ t: 'plan', plan: { modus: 'time', limit: 10 } }));
  await roomDO.webSocketMessage(guestClient.peer, JSON.stringify({ t: 'start' }));
  assert.equal(hostClient.received.length, 0);

  // Host updates plan with 1800-char x and practice mode -> limit forced to 0.
  const longX = JSON.stringify({ pad: 'a'.repeat(1750) });
  await roomDO.webSocketMessage(hostClient.peer, JSON.stringify({ t: 'plan', plan: { modus: 'practice', limit: 12, x: longX } }));
  const planEvt = JSON.parse(guestClient.received.pop());
  assert.equal(planEvt.t, 'plan');
  assert.equal(planEvt.plan.limit, 0);
  assert.equal(planEvt.plan.x.length, longX.length);
  hostClient.received.length = 0;

  // Host starts race (laps = 3) -> BOTH host and guest receive start with ~6s lead.
  await roomDO.webSocketMessage(hostClient.peer, JSON.stringify({ t: 'start', plan: { modus: 'laps', limit: 3 } }));
  const hStart = JSON.parse(hostClient.received.pop());
  const gStart = JSON.parse(guestClient.received.pop());
  assert.equal(hStart.t, 'start');
  assert.equal(gStart.t, 'start');
  assert.equal(hStart.phase, 'rennen');
  assert.equal(hStart.start.nr, 1);
  assert.ok(hStart.start.at > Date.now() + 4000 && hStart.start.at <= Date.now() + 7000);

  // Guest sends stand (lap 2, real car pt:'r', car model a:'Vulture V5.R') -> host receives, LobbyDO updates progress.
  roomDO.lastLobbyPush = 0; // bypass 5 s throttle for deterministic check
  await roomDO.webSocketMessage(guestClient.peer, JSON.stringify({
    t: 'stand', s: { r: '1', n: 2, z: 34500, l: 17100, b: 17100, f: 0, g: '', pt: 'r', a: 'Vulture V5.R' }
  }));
  const hStand = JSON.parse(hostClient.received.pop());
  assert.equal(hStand.t, 'stand');
  assert.equal(hStand.pid, guestJ.pid);
  assert.equal(hStand.s.n, 2);
  assert.equal(hStand.s.pt, 'r');
  assert.equal(hStand.s.a, 'Vulture V5.R');

  const listJson = await (await h.call('/rooms')).json();
  const roomEntry = listJson.raeume.find((r) => r.code === code);
  assert.ok(roomEntry, 'race room must be in lobby list');
  assert.equal(roomEntry.phase, 'rennen');
  assert.equal(roomEntry.lap, 2);

  // Host sends meister & ende.
  await roomDO.webSocketMessage(hostClient.peer, JSON.stringify({
    t: 'meister', meister: { id: 1, nr: 1, von: 3, titel: 'Cup', stand: [{ n: 'Host', p: 25 }] }
  }));
  assert.equal(JSON.parse(guestClient.received.pop()).t, 'meister');

  await roomDO.webSocketMessage(hostClient.peer, JSON.stringify({ t: 'ende' }));
  const gEnde = JSON.parse(guestClient.received.pop());
  assert.equal(gEnde.t, 'ende');
  assert.equal(gEnde.endeNr, 1);
  assert.equal(gEnde.raum.phase, 'lobby');
});

await test('5. Host weg immediately deletes room, removes from LobbyDO, pushes raum_zu & closes sockets', async () => {
  const h = createMockHarness();
  const hostJ = await (await h.call('/rooms', {
    method: 'POST',
    body: JSON.stringify({ name: 'Host', info: { m: 'v' }, plan: { modus: 'laps', limit: 5 }, pub: true })
  })).json();
  const code = hostJ.code;
  const guestJ = await (await h.call(`/rooms/${code}/join`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Gast', info: { m: 'v' } })
  })).json();

  const hostClient = (await h.call(`/ws?code=${code}&pid=${hostJ.pid}&tok=${hostJ.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const guestClient = (await h.call(`/ws?code=${code}&pid=${guestJ.pid}&tok=${guestJ.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const { inst: roomDO } = h.getRoomEntry(code);
  guestClient.received.length = 0;

  await roomDO.webSocketMessage(hostClient.peer, JSON.stringify({ t: 'weg' }));

  assert.ok(guestClient.received.some((m) => JSON.parse(m).t === 'raum_zu'), 'guest must receive raum_zu');
  assert.equal(guestClient.readyState, 3, 'guest socket must be closed');
  assert.equal(hostClient.readyState, 3, 'host socket must be closed');
  assert.equal(roomDO.raum, null, 'room RAM must be cleared');

  const listJson = await (await h.call('/rooms')).json();
  assert.equal(listJson.raeume.filter((r) => !r.fest).length, 0, 'room must vanish from public lobby');

  const rejoin = await h.call(`/rooms/${code}/join`, { method: 'POST', body: JSON.stringify({ name: 'Late' }) });
  assert.equal(rejoin.status, 404);
});

await test('6. Unexpected host disconnect gives 15s reconnect grace, alarm closes room if not returned', async () => {
  const h = createMockHarness();
  const hostJ = await (await h.call('/rooms', {
    method: 'POST',
    body: JSON.stringify({ name: 'Host', info: { m: 'v' }, plan: { modus: 'laps', limit: 5 }, pub: true })
  })).json();
  const code = hostJ.code;
  const guestJ = await (await h.call(`/rooms/${code}/join`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Gast', info: { m: 'v' } })
  })).json();
  const hostClient = (await h.call(`/ws?code=${code}&pid=${hostJ.pid}&tok=${hostJ.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const guestClient = (await h.call(`/ws?code=${code}&pid=${guestJ.pid}&tok=${guestJ.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const { inst: roomDO, ctx: roomCtx } = h.getRoomEntry(code);
  guestClient.received.length = 0;

  hostClient.peer.readyState = 3;
  await roomDO.webSocketClose(hostClient.peer);
  assert.ok(roomDO.raum !== null, 'room stays alive during 15s grace');
  const alarmAt = roomCtx._getAlarm();
  assert.ok(alarmAt && alarmAt <= Date.now() + 16000, '15s grace alarm scheduled');

  // Simulate 15s elapsed and alarm firing.
  roomDO.hostOfflineAt = Date.now() - 16000;
  await roomDO.alarm();
  assert.equal(roomDO.raum, null, 'room deleted after 15s grace alarm');
  assert.ok(guestClient.received.some((m) => JSON.parse(m).t === 'raum_zu'));
  const listJson = await (await h.call('/rooms')).json();
  assert.equal(listJson.raeume.filter((r) => !r.fest).length, 0);
});

await test('7. Hibernation wakeup restores RAM room from WebSocket attachments with 0 SQLite writes', async () => {
  const h = createMockHarness();
  const hostJ = await (await h.call('/rooms', {
    method: 'POST',
    body: JSON.stringify({ name: 'Host', info: { m: 'v' }, plan: { modus: 'laps', limit: 5 }, pub: true })
  })).json();
  const code = hostJ.code;
  const guestJ = await (await h.call(`/rooms/${code}/join`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Gast', info: { m: 'v' } })
  })).json();
  const hostClient = (await h.call(`/ws?code=${code}&pid=${hostJ.pid}&tok=${hostJ.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const guestClient = (await h.call(`/ws?code=${code}&pid=${guestJ.pid}&tok=${guestJ.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const { inst: roomDO } = h.getRoomEntry(code);
  guestClient.received.length = 0;

  // Simulate hibernation RAM eviction.
  roomDO.raum = null;
  await roomDO.webSocketMessage(hostClient.peer, JSON.stringify(['p', [2000, 0.5, 0.1, 16]]));
  assert.ok(roomDO.raum !== null, 'room restored from WS attachments');
  assert.equal(guestClient.received.length, 1);
  assert.deepEqual(JSON.parse(guestClient.received.pop()), ['p', hostJ.pid, [2000, 0.5, 0.1, 16]]);
});

await test('8. Per-WS rate limiting (<=45 pos/s, <=15 evt/s) & oversized frame (>4096 B) rejection', async () => {
  const h = createMockHarness();
  const hostJ = await (await h.call('/rooms', {
    method: 'POST',
    body: JSON.stringify({ name: 'Host', info: { m: 'v' }, plan: { modus: 'laps', limit: 5 }, pub: false })
  })).json();
  const code = hostJ.code;
  const guestJ = await (await h.call(`/rooms/${code}/join`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Gast', info: { m: 'v' } })
  })).json();
  const hostClient = (await h.call(`/ws?code=${code}&pid=${hostJ.pid}&tok=${hostJ.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const guestClient = (await h.call(`/ws?code=${code}&pid=${guestJ.pid}&tok=${guestJ.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const { inst: roomDO } = h.getRoomEntry(code);
  guestClient.received.length = 0;

  // Oversized frame > 4096 bytes dropped.
  await roomDO.webSocketMessage(hostClient.peer, JSON.stringify({ t: 'info', info: { sn: 'x'.repeat(4200) } }));
  assert.equal(guestClient.received.length, 0);

  // Send 70 pos frames in same millisecond -> capped at 45.
  for (let i = 0; i < 70; i++) {
    await roomDO.webSocketMessage(hostClient.peer, JSON.stringify(['p', [1000 + i, 0.1, 0]]));
  }
  assert.ok(guestClient.received.length <= 46 && guestClient.received.length >= 44, 'pos rate limit expected ~45, got ' + guestClient.received.length);

  // Send 30 info events in same millisecond -> capped at 15.
  guestClient.received.length = 0;
  for (let i = 0; i < 30; i++) {
    await roomDO.webSocketMessage(hostClient.peer, JSON.stringify({ t: 'info', info: { m: 'v', a: 'gt3' } }));
  }
  assert.ok(guestClient.received.length <= 16 && guestClient.received.length >= 14, 'evt rate limit expected ~15, got ' + guestClient.received.length);
});

await test('9. GDPR Audit: ZERO sql.exec, ZERO storage.put, ZERO IP reads, observability disabled', async () => {
  const h = createMockHarness();
  const hostJ = await (await h.call('/rooms', {
    method: 'POST',
    body: JSON.stringify({ name: 'AuditHost', info: { m: 'v' }, plan: { modus: 'laps', limit: 3 }, pub: true })
  })).json();
  await h.call('/rooms');
  await h.call(`/rooms/${hostJ.code}/join`, { method: 'POST', body: JSON.stringify({ name: 'AuditGuest', info: { m: 'r' } }) });
  const hostClient = (await h.call(`/ws?code=${hostJ.code}&pid=${hostJ.pid}&tok=${hostJ.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const { inst: roomDO } = h.getRoomEntry(hostJ.code);
  await roomDO.webSocketMessage(hostClient.peer, JSON.stringify({ t: 'weg' }));

  // Runtime audit
  assert.equal(h.audit.sqlExecCalls, 0, 'ZERO sql.exec calls allowed');
  assert.equal(h.audit.storagePutCalls, 0, 'ZERO storage.put calls allowed');
  assert.equal(h.audit.ipHeaderReads.length, 0, 'ZERO IP header reads allowed');

  // Static code audit on src/index.js & wrangler.jsonc
  const srcText = fs.readFileSync(path.join(__dirname, 'src/index.js'), 'utf8');
  const codeWithoutComments = srcText.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\.sql\.exec\s*\(/.test(codeWithoutComments), 'src/index.js must not call sql.exec');
  assert.ok(!/storage\.put\s*\(/.test(codeWithoutComments), 'src/index.js must not call storage.put');
  assert.ok(!/cf-connecting-ip|x-forwarded-for|true-client-ip|x-real-ip/i.test(codeWithoutComments), 'src/index.js must not reference IP headers');
  assert.ok(!/set-cookie/i.test(codeWithoutComments), 'src/index.js must not set cookies');
  assert.ok(/jurisdiction\(\s*['"]eu['"]\s*\)/.test(codeWithoutComments), 'src/index.js must enforce jurisdiction("eu")');

  const wranglerRaw = fs.readFileSync(path.join(__dirname, 'wrangler.jsonc'), 'utf8');
  const wranglerJson = JSON.parse(wranglerRaw.replace(/\/\/.*$/gm, ''));
  assert.equal(wranglerJson.observability.enabled, false, 'observability must be disabled');
  assert.deepEqual(wranglerJson.migrations[0].new_sqlite_classes, ['RoomDO', 'LobbyDO']);
});

await test('10. Edge /ws-ping probe (0 DO calls, 101 upgrade + clean close, 426 without Upgrade)', async () => {
  const h = createMockHarness();
  const r426 = await h.call('/ws-ping');
  assert.equal(r426.status, 426);
  const r101 = await h.call('/ws-ping', { headers: { Upgrade: 'websocket' } });
  assert.equal(r101.status, 101);
  assert.ok(r101.webSocket, 'expected client webSocket');
  assert.equal(r101.webSocket.received.length, 1);
  const msg = JSON.parse(r101.webSocket.received[0]);
  assert.equal(msg.ok, true);
  assert.equal(msg.ws, true);
  assert.equal(r101.webSocket.closed && r101.webSocket.closed.code, 1000);
  assert.equal(h.audit.jurisdictionCalls.length, 0, '/ws-ping must not wake any Durable Object');
});

await test('11. Cross-network bridge: optional requested room code on POST /rooms (collision fallback) & umzug_as host relay', async () => {
  const h = createMockHarness();
  const r1 = await (await h.call('/rooms', {
    method: 'POST',
    body: JSON.stringify({ code: 'AB234', name: 'PhoneHost', info: { m: 'v' }, plan: { modus: 'laps', limit: 3 }, pub: true })
  })).json();
  assert.equal(r1.ok, true);
  assert.equal(r1.code, 'AB234', 'requested valid room code should be honored when free');

  // Second room requesting an already-occupied code must fall back cleanly to a different 5-char code.
  const r2 = await (await h.call('/rooms', {
    method: 'POST',
    body: JSON.stringify({ code: 'AB234', name: 'OtherHost', info: { m: 'v' }, plan: { modus: 'laps', limit: 3 }, pub: true })
  })).json();
  assert.equal(r2.ok, true);
  assert.notEqual(r2.code, 'AB234');
  assert.equal(r2.code.length, 5);

  // umzug_as is host-only and relays target Apps Script code to CF guests.
  const g1 = await (await h.call('/rooms/AB234/join', {
    method: 'POST',
    body: JSON.stringify({ name: 'CfGuest', info: { m: 'v' } })
  })).json();
  const hostWs = (await h.call(`/ws?code=AB234&pid=${r1.pid}&tok=${r1.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const guestWs = (await h.call(`/ws?code=AB234&pid=${g1.pid}&tok=${g1.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const { inst: roomDO } = h.getRoomEntry('AB234');
  hostWs.received.length = 0;
  guestWs.received.length = 0;

  // Guest cannot broadcast umzug_as.
  await roomDO.webSocketMessage(guestWs.peer, JSON.stringify({ t: 'umzug_as', code: 'AB234' }));
  assert.equal(hostWs.received.length, 0);

  // Host broadcasts umzug_as to guests (never echoed back to host).
  await roomDO.webSocketMessage(hostWs.peer, JSON.stringify({ t: 'umzug_as', code: 'AB234' }));
  assert.equal(hostWs.received.length, 0);
  assert.equal(guestWs.received.length, 1);
  assert.deepEqual(JSON.parse(guestWs.received[0]), { t: 'umzug_as', code: 'AB234' });
});

await test('12. Two Daily Practice rooms (DAY24 Hybrid-Echt & DAYGT Simulation): pinned, built tracks with pit lane, forced handling+fuel+tyres, daily rotation, v1.8.278 long pool = client mirror', async () => {
  const h = createMockHarness();
  const list0 = await (await h.call('/rooms')).json();
  assert.equal(list0.ok, true);
  assert.equal(list0.raeume.length, 2, 'both daily rooms must be pinned in /rooms');
  const dPac = list0.raeume[0];
  const dGt3 = list0.raeume[1];
  assert.equal(dPac.code, 'DAY24');
  assert.equal(dGt3.code, 'DAYGT');
  assert.equal(dPac.rname, 'Tägliches Training (Hybrid-Echt)');
  assert.equal(dGt3.rname, 'Tägliches Training (Simulation)');
  assert.equal(/Pacejka/i.test(dPac.rname), false, 'DAY24 room name must not contain Pacejka');
  assert.equal(dPac.fg, 'schnell');
  assert.equal(dGt3.fg, 'librecorsa');
  for (const d0 of [dPac, dGt3]) {
    assert.equal(d0.fest, true);
    assert.equal(d0.m, 'v');
    assert.equal(d0.modus, 'practice');
    assert.equal(d0.limit, 0);
    assert.equal(d0.max, 8);
    assert.equal(d0.n, 0);
    assert.ok(d0.track && d0.track.length > 3, 'daily room must have a track name');
    assert.ok(d0.tc && d0.tc.indexOf('B') >= 0, 'daily track must be built Carrera track with pit lane B');
    assert.equal(d0.tf, '', 'daily room must not use free/OSM tracks');
  }

  // Cannot create a normal room with reserved codes DAY24 or DAYGT
  const bad1 = await h.call('/rooms', { method: 'POST', body: JSON.stringify({ code: 'DAY24', name: 'Hijack' }) });
  const bad2 = await h.call('/rooms', { method: 'POST', body: JSON.stringify({ code: 'DAYGT', name: 'Hijack' }) });
  assert.equal(bad1.status, 409);
  assert.equal(bad2.status, 409);

  // Join DAY24 (Hybrid-Echt) & DAYGT (Simulation) and verify forced handling + fuel + tyre wear + built track with B
  const jGt3 = await (await h.call('/rooms/DAYGT/join', {
    method: 'POST',
    body: JSON.stringify({ name: 'GT3Driver', info: { m: 'v', a: 'boxer96' } })
  })).json();
  assert.equal(jGt3.ok, true);
  assert.equal(jGt3.code, 'DAYGT');
  const xGt3 = JSON.parse(jGt3.raum.plan.x);
  assert.equal(xGt3.st.f, '');
  assert.ok(xGt3.st.c && xGt3.st.c.indexOf('B') >= 0);
  assert.equal(xGt3.fz.fg, 'librecorsa');
  assert.equal(xGt3.fz.zwFg, 1);
  assert.equal(xGt3.fz.zwSpr, 1);
  assert.equal(xGt3.fz.zwRei, 1);
  assert.equal(xGt3.fz.sprS, 'eins');
  assert.equal(xGt3.fz.reiS, 'eins');

  // Join 8 players into DAY24 -> all succeed; 9th rejected with 409
  const joined = [];
  for (let i = 0; i < 8; i++) {
    const res = await h.call('/rooms/DAY24/join', {
      method: 'POST',
      body: JSON.stringify({ name: 'P' + (i + 1), info: { m: 'v', a: 'gt3' } })
    });
    assert.equal(res.status, 200, 'player ' + (i + 1) + ' must join DAY24');
    const j = await res.json();
    assert.equal(j.raum.fest, true);
    assert.equal(j.raum.host, '');
    assert.equal(j.raum.phase, 'rennen');
    assert.equal(j.raum.plan.modus, 'practice');
    assert.equal(j.raum.plan.limit, 0);
    const x = JSON.parse(j.raum.plan.x);
    assert.equal(x.st.m, 'v');
    assert.equal(x.st.f, '');
    assert.ok(x.st.c && x.st.c.indexOf('B') >= 0, 'DAY24 track must be built with pit lane B');
    assert.equal(x.fz.fg, 'schnell');
    assert.equal(x.fz.zwFg, 1);
    assert.equal(x.fz.zwSpr, 1);
    assert.equal(x.fz.zwRei, 1);
    assert.equal(x.fest, 1);
    assert.ok(x.umg && x.umg.bo === 'rore');
    joined.push(j);
  }
  const ninth = await h.call('/rooms/DAY24/join', { method: 'POST', body: JSON.stringify({ name: 'P9', info: { m: 'v' } }) });
  assert.equal(ninth.status, 409, '9th player must be rejected');

  const list8 = await (await h.call('/rooms')).json();
  assert.equal(list8.raeume[0].code, 'DAY24');
  assert.equal(list8.raeume[0].n, 8);
  assert.equal(list8.raeume[1].code, 'DAYGT');
  assert.equal(list8.raeume[1].n, 1);

  // Player 1 & 2 connect via WS; host-only commands ignored; leaving must NOT close room
  const ws1 = (await h.call(`/ws?code=DAY24&pid=${joined[0].pid}&tok=${joined[0].tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const ws2 = (await h.call(`/ws?code=DAY24&pid=${joined[1].pid}&tok=${joined[1].tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const { inst: dailyDO } = h.getRoomEntry('DAY24');
  ws1.received.length = 0;
  ws2.received.length = 0;
  await dailyDO.webSocketMessage(ws1.peer, JSON.stringify({ t: 'plan', plan: { modus: 'laps', limit: 99 } }));
  await dailyDO.webSocketMessage(ws1.peer, JSON.stringify({ t: 'ende' }));
  assert.equal(dailyDO.raum.plan.modus, 'practice', 'players cannot mutate dedicated room plan');
  assert.equal(dailyDO.raum.phase, 'rennen', 'players cannot end dedicated room');

  // Player 1 leaves -> room stays open for players 2..8
  await dailyDO.webSocketMessage(ws1.peer, JSON.stringify({ t: 'weg' }));
  const ws2Msgs = ws2.received.map((s) => JSON.parse(s));
  assert.equal(ws2Msgs.some((m) => m.t === 'raum_zu'), false, 'leaving DAY24 must never close room');
  assert.equal(Object.keys(dailyDO.raum.spieler).length, 7);

  // Daily rotation across consecutive Berlin dates (always built tracks with pit lane B, never free tracks)
  for (let d = 0; d < 14; d++) {
    const info = workerMod.dailyInfo(Date.UTC(2026, 11, 1 + d, 12, 0, 0), 'DAY24');
    assert.ok(info.track.c && info.track.c.indexOf('B') >= 0, 'day ' + d + ' track must have pit lane B');
    assert.ok(!info.track.f, 'day ' + d + ' must not be a free track');
  }
  const dayA = workerMod.dailyInfo(Date.UTC(2026, 11, 11, 12, 0, 0), 'DAY24');
  const dayB = workerMod.dailyInfo(Date.UTC(2026, 11, 12, 12, 0, 0), 'DAY24');
  assert.notEqual(dayA.key, dayB.key);
  assert.notEqual(dayA.track.n, dayB.track.n, 'consecutive days must rotate tracks');

  // v1.8.278: longer daily tracks (>= fallback Balkonia, with pit lane B), pool >= 7, client mirror identical
  const pool = workerMod.dailyTracks();
  assert.ok(pool.length >= 7, 'daily pool must hold at least 7 tracks, has ' + pool.length);
  assert.equal(new Set(pool.map((t) => t.c)).size, pool.length, 'daily track codes must be unique');
  assert.equal(new Set(pool.map((t) => t.n)).size, pool.length, 'daily track names must be unique');
  for (const t of pool) {
    assert.match(t.c, /^S[GRLHJBWQ0-9]+$/, 'daily track code must use built pieces only: ' + t.c);
    assert.equal(t.c.split('B').length - 1, 1, 'daily track must have exactly one pit lane B: ' + t.c);
    assert.ok(t.n && t.n.length > 3, 'daily track needs a name');
  }
  const seenIdx = new Set();
  for (let d = 0; d < pool.length; d++) {
    const info = workerMod.dailyInfo(Date.UTC(2027, 0, 1 + d, 12, 0, 0), 'DAYGT');
    seenIdx.add(info.track.c);
    assert.equal(JSON.parse(info.plan.x).st.c, info.track.c, 'plan carries the daily track code');
  }
  assert.equal(seenIdx.size, pool.length, 'rotation must visit every daily track once per cycle');
  const clientSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '97c-internet.js'), 'utf8');
  const mirrorBlock = clientSrc.slice(clientSrc.indexOf('const IM_TAGES_STRECKEN = ['), clientSrc.indexOf('];', clientSrc.indexOf('const IM_TAGES_STRECKEN = [')));
  const mirror = [...mirrorBlock.matchAll(/\{ c: '([^']+)', n: '([^']+)' \}/g)].map((m) => ({ c: m[1], n: m[2] }));
  assert.deepEqual(mirror, pool, 'client mirror IM_TAGES_STRECKEN (src/97c-internet.js) must equal Worker DAILY_TRACKS');

  // Force stale dayKey on RoomDO and trigger alarm -> rotates and broadcasts start to ws2
  ws2.received.length = 0;
  dailyDO.raum.dayKey = '1999-01-01';
  await dailyDO.alarm();
  const rotMsgs = ws2.received.map((s) => JSON.parse(s));
  assert.equal(rotMsgs.some((m) => m.t === 'start'), true, 'midnight rotation must push start with new track');

  // All remaining players leave -> lobby resets to 0/8, DO releases RAM, still joinable afterwards
  for (let i = 1; i < 8; i++) {
    await h.call('/rooms/DAY24/leave', { method: 'POST', body: JSON.stringify({ pid: joined[i].pid, tok: joined[i].tok }) });
  }
  await h.call('/rooms/DAYGT/leave', { method: 'POST', body: JSON.stringify({ pid: jGt3.pid, tok: jGt3.tok }) });
  assert.equal(dailyDO.raum, null, 'empty DAY24 releases RAM for hibernation');
  const listEmpty = await (await h.call('/rooms')).json();
  assert.equal(listEmpty.raeume[0].code, 'DAY24');
  assert.equal(listEmpty.raeume[0].n, 0);
  assert.equal(listEmpty.raeume[1].code, 'DAYGT');
  assert.equal(listEmpty.raeume[1].n, 0);
  const rejoinRes = await h.call('/rooms/DAY24/join', { method: 'POST', body: JSON.stringify({ name: 'Fresh', info: { m: 'v' } }) });
  assert.equal(rejoinRes.status, 200, 'DAY24 remains joinable after emptying');
  assert.equal(h.audit.sqlExecCalls, 0);
  assert.equal(h.audit.storagePutCalls, 0);
});

await test('13. v1.9.31 printed-track room: name in list, photo host-only, on demand, size/type limits, never in broadcasts, gone with the room', async () => {
  const h = createMockHarness();
  const post = async (p, body) => { const r = await h.call(p, { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
  const st = { m: 'r', f: '', g: 0, c: '', n: 'Wohnzimmer GP mit langem Namen 40 Zeichen', d: 1, ft: 1 };
  const mk = await post('/rooms', { name: 'Host', info: { m: 'r', c: '', sk: 'druck:x', sn: 'Wohnzimmer' }, plan: { modus: 'laps', limit: 5, x: JSON.stringify({ st }) }, pub: true });
  const host = mk.j, code = host.code;
  assert.equal(host.raum.foto, 0);
  const gast = (await post(`/rooms/${code}/join`, { name: 'Gast', info: { m: 'r' } })).j;
  const eintrag = async () => (await (await h.call('/rooms')).json()).raeume.find((r) => r.code === code);
  let e = await eintrag();
  assert.equal(e.dr, 1);
  assert.equal(e.ft, 0);
  assert.equal(e.track, st.n.slice(0, 40));
  assert.equal(e.tc, '');
  assert.equal(e.tf, '');

  const hostWs = (await h.call(`/ws?code=${code}&pid=${host.pid}&tok=${host.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const gastWs = (await h.call(`/ws?code=${code}&pid=${gast.pid}&tok=${gast.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  hostWs.received.length = 0; gastWs.received.length = 0;
  const F = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(55000);

  // Wrong token, guest, outsider, wrong type, script content and oversize are all rejected.
  assert.equal((await post(`/rooms/${code}/foto`, { pid: host.pid, tok: 'falsch', foto: F })).status, 403);
  assert.equal((await post(`/rooms/${code}/foto`, { pid: gast.pid, tok: gast.tok, foto: F })).status, 403);
  assert.equal((await post(`/rooms/${code}/foto`, {})).status, 403);
  for (const boese of ['data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,/9j/AA"><script>', 'https://example.org/x.jpg', 'data:image/jpeg;base64,iVBORw0K', 7, null]) {
    assert.equal((await post(`/rooms/${code}/foto`, { pid: host.pid, tok: host.tok, foto: boese })).status, 400, String(boese));
  }
  assert.equal((await post(`/rooms/${code}/foto`, { pid: host.pid, tok: host.tok, foto: 'data:image/jpeg;base64,/9j/' + 'A'.repeat(64100) })).j.ok, false);
  assert.equal((await eintrag()).ft, 0);

  const set = await post(`/rooms/${code}/foto`, { pid: host.pid, tok: host.tok, foto: F });
  assert.equal(set.j.ok, true);
  assert.ok(set.j.ver > 0);
  assert.equal((await post(`/rooms/${code}/foto`, { pid: host.pid, tok: host.tok, foto: F })).j.fehler, 'zu schnell');
  // The broadcast only carries the version number, never the photo.
  const msg = JSON.parse(gastWs.received[gastWs.received.length - 1]);
  assert.equal(msg.t, 'raum');
  assert.equal(msg.raum.foto, set.j.ver);
  assert.ok(gastWs.received.every((x) => x.indexOf('base64') < 0 && x.length < 4096));
  const liste = JSON.stringify(await (await h.call('/rooms')).json());
  assert.ok(liste.indexOf('base64') < 0);
  assert.equal((await eintrag()).ft, 1);
  const hol = await post(`/rooms/${code}/foto`, { pid: gast.pid, tok: gast.tok });
  assert.equal(hol.j.foto, F);
  assert.equal(hol.j.ver, set.j.ver);

  // Remove, then delete the room.
  const { inst } = h.getRoomEntry(code);
  inst.lastPhotoAt = 0;
  assert.equal((await post(`/rooms/${code}/foto`, { pid: host.pid, tok: host.tok, foto: '' })).j.ver, 0);
  assert.equal((await eintrag()).ft, 0);
  inst.lastPhotoAt = 0;
  await post(`/rooms/${code}/foto`, { pid: host.pid, tok: host.tok, foto: F });
  await post(`/rooms/${code}/leave`, { pid: host.pid, tok: host.tok });
  assert.equal(inst.raum, null);
  assert.equal((await post(`/rooms/${code}/foto`, { pid: gast.pid, tok: gast.tok })).status, 404);
  assert.equal(h.audit.storagePutCalls, 0);
  assert.equal(h.audit.sqlExecCalls, 0);
});

await test('14. v1.9.79 connected-car time packets (art===3) and stand broadcast in printed-track room', async () => {
  const h = createMockHarness();
  const post = async (p, body) => { const r = await h.call(p, { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
  const st = { m: 'r', f: '', g: 0, c: '', n: 'Tischkurs', d: 1, ft: 0 };
  const mk = await post('/rooms', { name: 'Host', info: { m: 'r', c: '', sk: 'druck:tischkurs', sn: 'Tischkurs' }, plan: { modus: 'laps', limit: 3, x: JSON.stringify({ st }) }, pub: false });
  assert.equal(mk.status, 200);
  const host = mk.j, code = host.code;
  const gast = (await post(`/rooms/${code}/join`, { name: 'Gast', info: { m: 'r', c: '', sk: 'druck:tischkurs', sn: 'Tischkurs' } })).j;
  assert.equal(gast.ok, true);

  const hostWs = (await h.call(`/ws?code=${code}&pid=${host.pid}&tok=${host.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const gastWs = (await h.call(`/ws?code=${code}&pid=${gast.pid}&tok=${gast.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const { inst } = h.getRoomEntry(code);
  hostWs.received.length = 0; gastWs.received.length = 0;
  await inst.webSocketMessage(hostWs.peer, JSON.stringify({ t: 'start', plan: { modus: 'laps', limit: 3, x: JSON.stringify({ st }) } }));
  assert.ok(hostWs.received.some((x) => JSON.parse(x).t === 'start'), 'host receives start');
  assert.ok(gastWs.received.some((x) => JSON.parse(x).t === 'start'), 'guest receives start');
  hostWs.received.length = 0; gastWs.received.length = 0;

  // Stand broadcast goes to peer (not echoed back to sender).
  const standMsg = { t: 'stand', s: { r: '1', n: 2, z: 18500, l: 9100, b: 9100, f: 0, g: '', pt: 'r', a: 'Car 1' } };
  await inst.webSocketMessage(hostWs.peer, JSON.stringify(standMsg));
  const gastStand = gastWs.received.map((x) => JSON.parse(x)).find((m) => m.t === 'stand');
  assert.ok(gastStand && gastStand.pid === host.pid && gastStand.s.n === 2 && gastStand.s.z === 18500, 'guest receives host stand');
  assert.equal(hostWs.received.length, 0, 'sender does not get echoed stand');

  // art === 3 info & time packets pass sanitizePos intact.
  const ts = Date.now();
  const infoPkt = [-(ts * 4 + 3), 0 + 2 * 0 + 32 * 1 + 64 * 0 + 512 * 1 + 32768 * 0x38bdf8, 1234567890, 987654321];
  const zeitPkt = [-(ts * 4 + 3), 1 + 2 * 0 + 32 * 0 + 64 * 1 + 4096 * 2 + 16777216 * 1, 17900, 8900 + 1048576 * 8800];
  await inst.webSocketMessage(gastWs.peer, JSON.stringify(['p', infoPkt]));
  await inst.webSocketMessage(gastWs.peer, JSON.stringify(['p', zeitPkt]));
  const rx = hostWs.received.map((x) => JSON.parse(x)).filter((m) => Array.isArray(m) && m[0] === 'p');
  assert.equal(rx.length, 2, 'host receives both art===3 packets');
  assert.deepEqual(rx[0], ['p', gast.pid, infoPkt], 'info packet passes unmodified');
  assert.deepEqual(rx[1], ['p', gast.pid, zeitPkt], 'time packet passes unmodified');
  assert.equal(h.audit.storagePutCalls, 0);
  assert.equal(h.audit.sqlExecCalls, 0);
});

await test('15. v1.9.89 guest grace window & mid-race RAM-only leave/rejoin archive (rkey & pid/tok)', async () => {
  const h = createMockHarness();
  const post = async (p, body) => { const r = await h.call(p, { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
  const mk = await post('/rooms', { name: 'Host', info: { m: 'r', c: 'SG4R3G4R3', sk: 'SG4R3G4R3' }, plan: { modus: 'laps', limit: 5 }, pub: false });
  assert.equal(mk.status, 200);
  const host = mk.j, code = host.code;
  const rkey = 'rk_test_akku_swap_1';
  const gast = (await post(`/rooms/${code}/join`, { name: 'Gast', rkey, info: { m: 'r', c: 'SG4R3G4R3', sk: 'SG4R3G4R3' } })).j;
  assert.equal(gast.ok, true);

  const hostWs = (await h.call(`/ws?code=${code}&pid=${host.pid}&tok=${host.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const gastWs = (await h.call(`/ws?code=${code}&pid=${gast.pid}&tok=${gast.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const { inst } = h.getRoomEntry(code);

  // Start race and report guest stand (lap 3).
  await inst.webSocketMessage(hostWs.peer, JSON.stringify({ t: 'start', plan: { modus: 'laps', limit: 5 } }));
  await inst.webSocketMessage(gastWs.peer, JSON.stringify({ t: 'stand', s: { r: '1', n: 3, z: 32400, l: 10500, b: 10200, f: 0, pt: 'r', a: 'GT3', fl: 1, ab: 125 } }));
  assert.equal(inst.raum.spieler[gast.pid].s.n, 3);

  // Unexpected WS disconnect triggers GUEST_GRACE_MS (keeps slot, sets offlineAt).
  await inst.handleDisconnect(gastWs.peer);
  assert.ok(inst.raum.spieler[gast.pid], 'guest slot stays during grace window');
  assert.ok(inst.raum.spieler[gast.pid].offlineAt > 0, 'offlineAt set on disconnect');

  // Explicit /leave archives guest in RAM-only archiv during active race.
  const lv = await post(`/rooms/${code}/leave`, { pid: gast.pid, tok: gast.tok });
  assert.equal(lv.j.ok, true);
  assert.equal(inst.raum.spieler[gast.pid], undefined, 'guest removed from active spieler on leave');
  assert.ok(inst.raum.archiv[gast.pid], 'guest archived during active race');
  assert.equal(inst.raum.archiv[gast.pid].rkey, rkey);

  // Rejoin using rkey only (simulating reloaded client / car swap) reclaims exact pid & stand.
  const rej1 = await post(`/rooms/${code}/join`, { name: 'Gast', rkey, info: { m: 'r', c: 'SG4R3G4R3', sk: 'SG4R3G4R3', a: '911' } });
  assert.equal(rej1.j.ok, true);
  assert.equal(rej1.j.rejoined, true);
  assert.equal(rej1.j.pid, gast.pid, 'rkey reclaim keeps original pid');
  assert.equal(rej1.j.tok, gast.tok, 'rkey reclaim keeps original tok');
  assert.equal(rej1.j.raum.spieler.find((p) => p.pid === gast.pid).s.n, 3, 'stand preserved across rejoin');
  assert.equal(inst.raum.archiv[gast.pid], undefined, 'archive entry removed after reclaim');

  // Leave again and rejoin via pid + tok.
  await post(`/rooms/${code}/leave`, { pid: gast.pid, tok: gast.tok });
  const rej2 = await post(`/rooms/${code}/join`, { pid: gast.pid, tok: gast.tok, info: { m: 'r', c: 'SG4R3G4R3', sk: 'SG4R3G4R3' } });
  assert.equal(rej2.j.ok, true);
  assert.equal(rej2.j.pid, gast.pid, 'pid+tok reclaim keeps original pid');
  assert.equal(rej2.j.raum.spieler.find((p) => p.pid === gast.pid).s.fl, 1, 'fl preserved across rejoin');

  // Archive is cleared on ende, and on start, and room close removes everything.
  await post(`/rooms/${code}/leave`, { pid: gast.pid, tok: gast.tok });
  assert.ok(Object.keys(inst.raum.archiv).length === 1);
  await inst.webSocketMessage(hostWs.peer, JSON.stringify({ t: 'ende' }));
  assert.equal(Object.keys(inst.raum.archiv).length, 0, 'archive cleared on ende');

  // Archive is also cleared on start and when host leaves.
  const g2 = (await post(`/rooms/${code}/join`, { name: 'Gast2', rkey: 'rk2', info: { m: 'r' } })).j;
  await inst.webSocketMessage(hostWs.peer, JSON.stringify({ t: 'start', plan: { modus: 'laps', limit: 3 } }));
  await post(`/rooms/${code}/leave`, { pid: g2.pid, tok: g2.tok });
  assert.ok(Object.keys(inst.raum.archiv).length === 1);
  await inst.webSocketMessage(hostWs.peer, JSON.stringify({ t: 'start', plan: { modus: 'laps', limit: 3 } }));
  assert.equal(Object.keys(inst.raum.archiv).length, 0, 'archive cleared on new start');
  await post(`/rooms/${code}/leave`, { pid: host.pid, tok: host.tok });
  assert.equal(inst.raum, null, 'room deleted when host leaves');
  assert.equal(h.audit.storagePutCalls, 0);
  assert.equal(h.audit.sqlExecCalls, 0);
});

await test('16. v1.9.89 sanitizeStand fl/ab clamping & compact hibernation preserves phase/start/plan', async () => {
  const h = createMockHarness();
  const post = async (p, body) => { const r = await h.call(p, { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
  const bigX = JSON.stringify({ st: { m: 'r', c: 'SG4R3G4R3', n: 'Testbahn' }, zev: { pad: 'X'.repeat(1100) } });
  const mk = await post('/rooms', { name: 'Host', info: { m: 'r', c: 'SG4R3G4R3', sk: 'SG4R3G4R3' }, plan: { modus: 'laps', limit: 5, x: bigX }, pub: false });
  const host = mk.j, code = host.code;
  const gast = (await post(`/rooms/${code}/join`, { name: 'Gast', info: { m: 'r', c: 'SG4R3G4R3', sk: 'SG4R3G4R3' } })).j;

  const hostWs = (await h.call(`/ws?code=${code}&pid=${host.pid}&tok=${host.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const gastWs = (await h.call(`/ws?code=${code}&pid=${gast.pid}&tok=${gast.tok}`, { headers: { Upgrade: 'websocket' } })).webSocket;
  const { inst } = h.getRoomEntry(code);
  gastWs.received.length = 0;

  await inst.webSocketMessage(hostWs.peer, JSON.stringify({ t: 'start', plan: { modus: 'laps', limit: 5, x: bigX } }));
  const origStart = structuredClone(inst.raum.start);

  // Send out-of-range fl/ab and verify clamped ints pass through sanitizeStand.
  await inst.webSocketMessage(gastWs.peer, JSON.stringify({ t: 'stand', s: { r: '1', n: 2, z: 22000, l: 10900, b: 10900, f: 0, pt: 'r', a: 'Car', fl: 1200, ab: 1500 } }));
  assert.equal(inst.raum.spieler[gast.pid].s.fl, 999, 'fl clamped to 999');
  assert.equal(inst.raum.spieler[gast.pid].s.ab, 1000, 'ab clamped to 1000');
  await inst.webSocketMessage(gastWs.peer, JSON.stringify({ t: 'stand', s: { r: '1', n: 2, z: 22000, l: 10900, b: 10900, f: 0, pt: 'r', a: 'Car', fl: 2, ab: 45 } }));
  assert.equal(inst.raum.spieler[gast.pid].s.fl, 2, 'valid fl preserved');
  assert.equal(inst.raum.spieler[gast.pid].s.ab, 45, 'valid ab preserved');

  // Verify host hibernation attachment stayed <= 2048 B and reconstructed phase/start/compact st.
  const hostAtt = hostWs.peer.deserializeAttachment();
  assert.ok(hostAtt, 'host attachment exists');
  assert.ok(JSON.stringify(hostAtt).length <= 2048, 'host attachment fits 2048 B cap');
  assert.equal(hostAtt.phase, 'rennen');
  assert.deepEqual(hostAtt.start, origStart);
  assert.ok(hostAtt.plan && hostAtt.plan.x && JSON.parse(hostAtt.plan.x).st.c === 'SG4R3G4R3', 'compact plan keeps st');

  // Simulate DO hibernation eviction (this.raum = null) and restore.
  inst.raum = null;
  inst.restoreIfHibernated();
  assert.ok(inst.raum, 'room restored from hibernation attachments');
  assert.equal(inst.raum.phase, 'rennen', 'phase restored');
  assert.deepEqual(inst.raum.start, origStart, 'start restored');
  assert.equal(Object.keys(inst.raum.spieler).length, 2, 'both players restored');
  assert.equal(JSON.parse(inst.raum.plan.x).st.c, 'SG4R3G4R3', 'compact track restored');
  assert.equal(h.audit.storagePutCalls, 0);
  assert.equal(h.audit.sqlExecCalls, 0);
});

if (!process.exitCode) {
  console.log(`\nALL ${passed} WORKER + GDPR TESTS PASSED.`);
}
