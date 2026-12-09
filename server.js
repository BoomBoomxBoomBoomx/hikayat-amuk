#!/usr/bin/env node
/*
 * HIKAYAT AMUK — game host server (LAN or online).
 * Zero dependencies: needs only Node.js 18 or newer.
 *   node server.js            (port 7777, opens your browser)
 *   node server.js 8080       (custom port)
 *   node server.js --no-open  (don't open a browser)
 * Online: deploy this folder to a Singapore region (see DEPLOY.md). Cloud hosts set PORT for you.
 * Env: PORT, DATA_DIR (where the leaderboard file is saved), MAX_PER_IP, MAX_GAMES,
 *      UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (free permanent leaderboard storage).
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const os = require('os');
const { exec } = require('child_process');

const ROOT = path.join(__dirname, 'public');
for (const f of ['data.js', 'world.js', 'sim.js', 'room.js']) require(path.join(ROOT, 'js', 'shared', f));
const HB = globalThis.HB;

const args = process.argv.slice(2);
const CLOUD = !!(process.env.FLY_APP_NAME || process.env.RENDER || process.env.RAILWAY_ENVIRONMENT || process.env.K_SERVICE || process.env.KOYEB_APP_NAME || process.env.ONLINE === '1' || args.includes('--online'));
const PORT = +(process.env.PORT || args.find((a) => /^\d+$/.test(a)) || 7777);
const NO_OPEN = args.includes('--no-open') || CLOUD || !!process.env.PORT;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const MAX_PER_IP = +(process.env.MAX_PER_IP || 10);
const MAX_ROOMS = 400;
const MAX_GAMES = +(process.env.MAX_GAMES || 0); // 0 = no limit; small free servers set a few
const RESUME_GRACE = +(process.env.RESUME_GRACE_MS || 45000); // how long a dropped player's seat is kept
const REGION_NAMES = { sin: 'Singapura', nrt: 'Tokyo', syd: 'Sydney', bom: 'Mumbai', hkg: 'Hong Kong', lax: 'Los Angeles', fra: 'Frankfurt', ams: 'Amsterdam', lhr: 'London', iad: 'Virginia' };
const REGION = process.env.FLY_REGION || process.env.SERVER_REGION || '';
const REGION_LABEL = process.env.REGION_LABEL || REGION_NAMES[REGION] || (REGION ? REGION.toUpperCase() : (CLOUD ? 'Online' : 'LAN'));

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

function lanIPs() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const a of ifs[name] || []) if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push(a.address);
  }
  out.sort((a, b) => (/^(192\.168|10\.|172\.)/.test(b) ? 1 : 0) - (/^(192\.168|10\.|172\.)/.test(a) ? 1 : 0));
  return out;
}

/* ---------------- leaderboard (solo / duo) ----------------
 * Saved to DATA_DIR/leaderboard.json, and also to an Upstash Redis database when
 * UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN are set (free hosts wipe their disk on restart). */
const LB_FILE = path.join(DATA_DIR, 'leaderboard.json');
const KV_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const KV_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const KV_KEY = process.env.LEADERBOARD_KEY || 'hikayat-amuk:leaderboard';
const KV = !!(KV_URL && KV_TOKEN);
let LB = { solo: [], duo: [] };
try { const j = JSON.parse(fs.readFileSync(LB_FILE, 'utf8')); if (j && Array.isArray(j.solo) && Array.isArray(j.duo)) LB = j; } catch (e) { /* first run */ }
const runKey = (e) => e.d + '|' + e.s + '|' + e.p.map((p) => p.n).join('+');
function mergeLB(a, b) {
  const out = {};
  for (const mode of ['solo', 'duo']) {
    const seen = new Map();
    for (const e of [...(a[mode] || []), ...(b[mode] || [])]) if (e && typeof e.s === 'number' && Array.isArray(e.p)) seen.set(runKey(e), e);
    out[mode] = [...seen.values()].sort((x, y) => y.s - x.s || x.t - y.t).slice(0, 100);
  }
  return out;
}
async function kv(cmd) {
  const r = await fetch(KV_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + KV_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(8000) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
let kvLoaded = !KV, kvLoading = null;
function kvLoad() {
  if (kvLoaded) return Promise.resolve(true);
  if (!kvLoading) {
    kvLoading = kv(['GET', KV_KEY]).then((raw) => {
      const remote = raw ? JSON.parse(raw) : { solo: [], duo: [] };
      LB = mergeLB(remote, LB); kvLoaded = true;
      console.log(`  Leaderboard loaded from Upstash (${LB.solo.length} solo, ${LB.duo.length} duo runs)`);
      return true;
    }).catch((e) => { console.error('  Upstash leaderboard load failed:', e.message, '- will retry'); return false; })
      .finally(() => { kvLoading = null; });
  }
  return kvLoading;
}
if (KV) { kvLoad(); setInterval(() => { if (!kvLoaded) kvLoad(); }, 30000).unref(); }
let lbSaveT = null, lbDirty = false;
async function flushLB() {
  clearTimeout(lbSaveT); lbSaveT = null;
  if (!lbDirty) return;
  lbDirty = false;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(LB_FILE + '.tmp', JSON.stringify(LB));
    fs.renameSync(LB_FILE + '.tmp', LB_FILE);
  } catch (e) { console.error('leaderboard file save failed:', e.message); }
  if (KV) {
    // never overwrite the stored board before we've read it (we'd lose older runs)
    if (!(await kvLoad())) { lbDirty = true; return; }
    try { await kv(['SET', KV_KEY, JSON.stringify(LB)]); } catch (e) { console.error('Upstash leaderboard save failed:', e.message); lbDirty = true; }
  }
}
function saveLB() { lbDirty = true; clearTimeout(lbSaveT); lbSaveT = setTimeout(flushLB, 1500); }
// free hosts stop or restart the server with SIGTERM: save first
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { flushLB().finally(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); });
const lbTop = (n) => ({ solo: LB.solo.slice(0, n), duo: LB.duo.slice(0, n) });
function recordRun(room, sim) {
  const info = sim.endInfo;
  if (!info || !info.score || info.score.total <= 0 || info.time < 30) return;
  const mode = sim.np >= 2 ? 'duo' : 'solo';
  const e = { s: info.score.total, w: info.won ? 1 : 0, t: info.time, lv: info.level, k: info.kills,
    p: info.players.map((p) => ({ n: String(p.name).slice(0, 16), c: p.char })), d: Date.now() };
  const list = LB[mode];
  list.push(e);
  list.sort((a, b) => b.s - a.s || a.t - b.t);
  const rank = list.indexOf(e) + 1;
  LB[mode] = list.slice(0, 100);
  saveLB();
  const msg = JSON.stringify({ t: 'lb', lb: lbTop(10) });
  for (const c of clients.values()) c.send(msg);
  for (const m of room.members) { const c = clients.get(m.pid); if (c) c.json({ t: 'rank', mode, rank: rank <= 100 ? rank : 0 }); }
  console.log(`  # ${mode} run recorded: ${e.s} pts (${e.p.map((p) => p.n).join(' + ')}) rank ${rank}`);
}

/* ---------------- static files + small API ---------------- */
const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch (e) { res.writeHead(400); res.end(); return; }
  if (url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
  if (url === '/api/info') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ game: 'hikayat-amuk', version: HB.Data.VERSION, ips: CLOUD ? [] : lanIPs(), port: PORT, online: CLOUD, region: REGION, regionLabel: REGION_LABEL, players: clients.size, games: activeGames(), storage: KV ? 'upstash' : 'file', rooms: roomList() }));
    return;
  }
  if (url === '/api/leaderboard') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify(lbTop(20)));
    return;
  }
  if (url === '/') url = '/index.html';
  const fp = path.normalize(path.join(ROOT, url));
  if (!fp.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  const gz = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  serveFile(fp, gz, (err, f) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
    const h = { 'Content-Type': f.type, 'Cache-Control': 'no-cache', ETag: f.etag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, h); res.end(); return; }
    if (gz && f.gz) h['Content-Encoding'] = 'gzip';
    res.writeHead(200, h);
    res.end(gz && f.gz ? f.gz : f.raw);
  });
});
// static files are read once and kept (with a gzipped copy) in memory; re-read if the file changes
const fileCache = new Map();
function serveFile(fp, gz, cb) {
  fs.stat(fp, (err, st) => {
    if (err || !st.isFile()) { cb(err || new Error('not a file')); return; }
    const hit = fileCache.get(fp);
    if (hit && hit.mtime === st.mtimeMs) { cb(null, hit); return; }
    fs.readFile(fp, (err2, raw) => {
      if (err2) { cb(err2); return; }
      const type = MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream';
      const f = { raw, type, mtime: st.mtimeMs, etag: '"' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16) + '"',
        gz: /^(text|application\/json|image\/svg)/.test(type) && raw.length > 1024 ? zlib.gzipSync(raw, { level: 9 }) : null };
      fileCache.set(fp, f);
      cb(null, f);
    });
  });
}

/* ---------------- minimal WebSocket (RFC 6455 + permessage-deflate) ---------------- */
const clients = new Map(); // pid -> Client
const pendingResume = new Map(); // token -> { pid, name, room, timer } for players who dropped mid-run
const rooms = new Map();   // id -> Room
const ipCount = new Map();
let nextPid = 1, nextRoom = 1;
const TAIL = Buffer.from([0x00, 0x00, 0xff, 0xff]);

function frameBuf(op, payload, rsv1) {
  const len = payload.length;
  let h;
  if (len < 126) { h = Buffer.alloc(2); h[1] = len; }
  else if (len < 65536) { h = Buffer.alloc(4); h[1] = 126; h.writeUInt16BE(len, 2); }
  else { h = Buffer.alloc(10); h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); }
  h[0] = 0x80 | (rsv1 ? 0x40 : 0) | op;
  return Buffer.concat([h, payload]);
}
// Encode a text message once; compressed and plain frames are built lazily and shared by all receivers.
class Out {
  constructor(str) { this.buf = Buffer.from(str, 'utf8'); this.p = null; this.c = null; }
  plain() { return this.p || (this.p = frameBuf(0x1, this.buf, false)); }
  comp() {
    if (this.buf.length < 200) return this.plain();
    if (!this.c) {
      const d = zlib.deflateRawSync(this.buf, { level: 1, finishFlush: zlib.constants.Z_SYNC_FLUSH }); // level 1: nearly as small, much less CPU
      this.c = frameBuf(0x1, d.subarray(0, d.length - 4), true);
    }
    return this.c;
  }
}

class Client {
  constructor(sock, ip, deflate) {
    this.sock = sock; this.ip = ip; this.deflate = deflate;
    this.buf = Buffer.alloc(0); this.frag = null; this.fragComp = false;
    this.pid = nextPid++; this.name = 'Pemain'; this.room = null; this.alive = true;
    this.lastSeen = Date.now(); this.tokens = 900; this.tokT = Date.now(); this.dropped = 0; this.pwFails = 0; this.pwBlock = 0;
    this.token = crypto.randomBytes(12).toString('hex'); // lets this player rejoin a run after a dropped connection
    sock.setNoDelay(true);
    sock.on('data', (d) => { try { this.onData(d); } catch (e) { console.error('ws data error', e.message); this.close(); } });
    sock.on('close', () => this.onClose());
    sock.on('error', () => this.onClose());
    clients.set(this.pid, this);
  }
  onData(d) {
    this.lastSeen = Date.now();
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = b[0] & 0x80, rsv1 = b[0] & 0x40, op = b[0] & 0x0f, masked = b[1] & 0x80;
      let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
      if (len > 1 << 20) { this.close(); return; }
      const ml = masked ? 4 : 0;
      if (b.length < off + ml + len) return;
      const pl = Buffer.from(b.subarray(off + ml, off + ml + len));
      if (masked) { const m = b.subarray(off, off + 4); for (let i = 0; i < pl.length; i++) pl[i] ^= m[i & 3]; }
      this.buf = b.subarray(off + ml + len);
      if (op === 0x8) { this.close(); return; }
      if (op === 0x9) { this.raw(frameBuf(0xa, pl, false)); continue; }
      if (op === 0xa) continue;
      if (op === 0x1 || op === 0x2) {
        if (fin) this.onPayload(pl, !!rsv1); else { this.frag = [pl]; this.fragComp = !!rsv1; }
      } else if (op === 0x0 && this.frag) {
        this.frag.push(pl);
        if (fin) { const all = Buffer.concat(this.frag); this.frag = null; this.onPayload(all, this.fragComp); }
      }
    }
  }
  onPayload(pl, compressed) {
    if (compressed) {
      if (!this.deflate) { this.close(); return; }
      pl = zlib.inflateRawSync(Buffer.concat([pl, TAIL]), { finishFlush: zlib.constants.Z_SYNC_FLUSH, maxOutputLength: 1 << 20 });
    }
    // flood protection (token bucket): ~31 messages/s are normal. When a busy server catches up it reads a
    // backlog all at once, so bursts are allowed; excess messages are dropped, and only real floods disconnect.
    const now = Date.now();
    this.tokens = Math.min(900, this.tokens + (now - this.tokT) * 0.12); this.tokT = now;
    if (this.tokens < 1) { if (++this.dropped > 20000) this.close(); return; }
    this.tokens -= 1;
    let m;
    try { m = JSON.parse(pl.toString('utf8')); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    handle(this, m);
  }
  raw(frame) { if (this.alive && !this.sock.destroyed) this.sock.write(frame); }
  // o: string or Out; droppable snapshots are skipped on a congested link
  send(o, droppable) {
    if (!this.alive || this.sock.destroyed) return;
    if (droppable && this.sock.writableLength > 512 * 1024) return;
    const out = typeof o === 'string' ? new Out(o) : o;
    this.raw(this.deflate ? out.comp() : out.plain());
  }
  json(o) { this.send(JSON.stringify(o)); }
  close() {
    if (!this.alive) return;
    try { this.raw(frameBuf(0x8, Buffer.alloc(0), false)); } catch (e) { /* ignore */ }
    try { this.sock.end(); } catch (e) { /* ignore */ }
    this.onClose();
  }
  onClose() {
    if (!this.alive) return;
    this.alive = false;
    if (clients.get(this.pid) === this) clients.delete(this.pid);
    ipCount.set(this.ip, Math.max(0, (ipCount.get(this.ip) || 1) - 1));
    const r = this.room;
    if (r && r.away(this.pid)) {
      // mid-run: keep the seat for a while so the player can reconnect and carry on
      this.room = null;
      const token = this.token, pid = this.pid, name = this.name;
      const timer = setTimeout(() => {
        pendingResume.delete(token);
        r.remove(pid);
        if (!r.members.length) rooms.delete(r.id);
        sendRooms();
        console.log(`  - ${name}'s seat expired`);
      }, RESUME_GRACE);
      pendingResume.set(token, { pid, name, room: r, timer });
      console.log(`  ~ ${name} dropped mid-run, seat kept ${Math.round(RESUME_GRACE / 1000)}s (${clients.size} online)`);
      return;
    }
    if (r) leaveRoom(this);
    console.log(`  - ${this.name} disconnected (${clients.size} online)`);
  }
}

server.on('upgrade', (req, sock) => {
  if (req.url.split('?')[0] !== '/ws' || String(req.headers.upgrade).toLowerCase() !== 'websocket' || !req.headers['sec-websocket-key']) { sock.destroy(); return; }
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?';
  if ((ipCount.get(ip) || 0) >= MAX_PER_IP) { sock.end('HTTP/1.1 429 Too Many Requests\r\n\r\n'); return; }
  ipCount.set(ip, (ipCount.get(ip) || 0) + 1);
  const deflate = /permessage-deflate/i.test(String(req.headers['sec-websocket-extensions'] || ''));
  const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n' +
    (deflate ? 'Sec-WebSocket-Extensions: permessage-deflate; server_no_context_takeover; client_no_context_takeover\r\n' : '') + '\r\n');
  new Client(sock, ip, deflate);
});

// keep idle connections alive through cloud proxies, drop dead ones
setInterval(() => {
  const now = Date.now(), ping = frameBuf(0x9, Buffer.alloc(0), false);
  for (const c of clients.values()) {
    if (now - c.lastSeen > 70000) c.close();
    else c.raw(ping);
  }
}, 20000);

/* ---------------- lobbies ---------------- */
const hashPw = (salt, pw) => crypto.createHash('sha256').update(salt + '\u0000' + pw).digest('hex');
function roomList() { return [...rooms.values()].filter((r) => !r.solo).map((r) => r.info()); }
function activeGames() { let n = 0; for (const r of rooms.values()) if (r.state === 'game') n++; return n; }
function sendRooms(to) {
  const msg = JSON.stringify({ t: 'rooms', l: roomList() });
  if (to) { to.send(msg); return; }
  for (const c of clients.values()) if (!c.room) c.send(msg);
}
function makeRoom(name, opts) {
  const id = nextRoom++;
  const r = new HB.Room(id, name,
    (pid, o) => { const c = clients.get(pid); if (c) c.json(o); },
    (o) => {
      const out = new Out(JSON.stringify(o)), drop = o.t === 'snap';
      for (const m of r.members) { const c = clients.get(m.pid); if (c) c.send(out, drop); }
    });
  r.snapEvery = CLOUD ? 2 : 1; // online: 15 compressed snapshots/s (light on mobile data); LAN: 30/s
  r.solo = !!opts.solo;
  if (opts.pw) { r.locked = true; r.salt = crypto.randomBytes(8).toString('hex'); r.pwHash = hashPw(r.salt, opts.pw); }
  r.onEnd = recordRun;
  rooms.set(id, r);
  return r;
}
function leaveRoomById(r, pid) {
  r.remove(pid);
  if (!r.members.length) rooms.delete(r.id);
  sendRooms();
}
function leaveRoom(c) {
  const r = c.room;
  c.room = null;
  if (!r) return;
  r.remove(c.pid);
  if (!r.members.length) rooms.delete(r.id);
  sendRooms();
}
const clean = (s, n) => String(s || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, n);

function handle(c, m) {
  switch (m.t) {
    case 'hello':
      c.name = clean(m.name, 16) || 'Pemain';
      c.json({ t: 'welcome', pid: c.pid, token: c.token, ips: CLOUD ? [] : lanIPs(), port: PORT, version: HB.Data.VERSION, online: CLOUD, region: REGION_LABEL });
      sendRooms(c);
      c.json({ t: 'lb', lb: lbTop(10) });
      console.log(`  + ${c.name} connected (${clients.size} online)`);
      return;
    case 'ping': c.json({ t: 'pong', c: m.c }); return;
    case 'resume': { // a player whose connection dropped mid-run comes back
      const token = String(m.token || '');
      if (!token) return;
      // the old socket may not have noticed it is dead yet (Wi-Fi switch): retire it first
      for (const o of [...clients.values()]) if (o !== c && o.token === token) o.close();
      const p = pendingResume.get(token);
      if (!p || !rooms.has(p.room.id) || p.room.state !== 'game') { c.json({ t: 'err', code: 'resume', msg: 'That game has ended.' }); return; }
      clearTimeout(p.timer); pendingResume.delete(token);
      if (clients.get(c.pid) === c) clients.delete(c.pid);
      c.pid = p.pid; c.name = p.name; c.token = token; c.room = p.room;
      clients.set(c.pid, c);
      c.json({ t: 'welcome', pid: c.pid, token, resumed: true, ips: [], port: PORT, version: HB.Data.VERSION, online: CLOUD, region: REGION_LABEL });
      if (!p.room.back(c.pid)) { c.room = null; leaveRoomById(p.room, c.pid); c.json({ t: 'err', code: 'resume', msg: 'That game has ended.' }); return; }
      console.log(`  ~ ${c.name} reconnected to "${p.room.name}"`);
      return;
    }
    case 'list': sendRooms(c); return;
    case 'lb': c.json({ t: 'lb', lb: lbTop(10) }); return;
    case 'create': {
      if (rooms.size >= MAX_ROOMS) { c.json({ t: 'err', msg: 'The server is full right now — try again soon.' }); return; }
      if (c.room) leaveRoom(c);
      const solo = !!m.solo;
      const pw = solo ? '' : clean(m.pw, 32);
      const r = makeRoom(solo ? 'Solo' : clean(m.name, 24) || c.name + "'s Kampung", { solo, pw });
      c.room = r; r.add(c.pid, c.name);
      if (!solo) { sendRooms(); console.log(`  * ${c.name} created lobby "${r.name}"${r.locked ? ' (password)' : ''}`); }
      return;
    }
    case 'join': {
      const r = rooms.get(m.id | 0);
      if (!r || r.solo) { c.json({ t: 'err', msg: 'That lobby no longer exists.' }); sendRooms(c); return; }
      if (c.room === r) return;
      if (r.locked) {
        if (Date.now() < c.pwBlock) { c.json({ t: 'err', code: 'pw', msg: 'Too many wrong passwords — wait a few seconds.' }); return; }
        if (hashPw(r.salt, clean(m.pw, 32)) !== r.pwHash) {
          if (++c.pwFails >= 5) { c.pwFails = 0; c.pwBlock = Date.now() + 15000; }
          c.json({ t: 'err', code: 'pw', id: r.id, msg: m.pw ? 'Wrong password.' : 'This lobby needs a password.' });
          return;
        }
      }
      const err = r.add(c.pid, c.name);
      if (err) { c.json({ t: 'err', msg: err }); return; }
      if (c.room) leaveRoom(c);
      c.room = r; c.pwFails = 0;
      sendRooms();
      console.log(`  * ${c.name} joined lobby "${r.name}"`);
      return;
    }
    case 'leave':
      if (c.room) leaveRoom(c);
      sendRooms(c);
      return;
    case '_t': // automated tests only (TEST_HOOKS=1): end the current run after `time` seconds
      if (process.env.TEST_HOOKS === '1' && c.room && c.room.sim && c.room.sim.phase !== 'won' && c.room.sim.phase !== 'lost') {
        const s = c.room.sim; s.t = Math.max(s.t, +m.time || 0); s.sb.kills += +m.kills || 0; s.phase = m.won ? 'won' : 'lost'; s.finish(!!m.won);
      }
      return;
    default:
      if (c.room) {
        if (m.t === 'start' && MAX_GAMES && c.room.state === 'lobby' && c.room.host === c.pid && activeGames() >= MAX_GAMES) {
          c.json({ t: 'err', msg: `Server is busy (${MAX_GAMES} games running) — try again in a few minutes.` });
          return;
        }
        try { c.room.handle(c.pid, m); } catch (e) { console.error('room error', e); }
        if (m.t === 'start' || m.t === 'back') sendRooms();
      }
  }
}

/* ---------------- game loop (30 Hz) ---------------- */
const t0 = process.hrtime.bigint();
const now = () => Number(process.hrtime.bigint() - t0) / 1e9;
let last = now();
setInterval(() => {
  const t = now();
  const dt = Math.min(0.1, Math.max(0, t - last));
  last = t;
  for (const r of rooms.values()) {
    try { r.tick(dt, t); } catch (e) { console.error('tick error', e); }
  }
}, 1000 / 30);

process.on('uncaughtException', (e) => console.error('uncaught', e));

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`\n  Port ${PORT} is busy. Try:  node server.js 8080\n`);
  else console.error(e);
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  const line = '='.repeat(62);
  console.log('\n' + line);
  console.log('   HIKAYAT AMUK  —  host server is running' + (CLOUD ? ' (online · ' + REGION_LABEL + ')' : ''));
  console.log(line);
  if (CLOUD) {
    console.log(`   Listening on port ${PORT}. Players open your app's public URL.`);
    console.log(KV ? '   Leaderboard: Upstash Redis (permanent)' : `   Leaderboard file: ${LB_FILE}`);
    if (MAX_GAMES) console.log(`   Max games at once: ${MAX_GAMES}`);
  } else {
    const ips = lanIPs();
    console.log(`   You (this computer):   http://localhost:${PORT}`);
    if (ips.length) {
      console.log('   Your friend on the same Wi-Fi/LAN opens:');
      for (const ip of ips) console.log(`        http://${ip}:${PORT}`);
    } else console.log('   (No LAN address found - are you connected to a network?)');
    console.log('   Max 2 players per lobby. Keep this window open while playing.');
    console.log('   If your friend cannot connect, allow Node.js through your firewall');
    console.log('   for PRIVATE networks.  Press Ctrl+C to stop the server.');
  }
  console.log(line + '\n');
  if (!NO_OPEN) {
    const url = `http://localhost:${PORT}`;
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}" >/dev/null 2>&1`;
    exec(cmd, () => {});
  }
});
