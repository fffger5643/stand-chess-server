/* STAND CHESS — авторитетный сервер для онлайн-режима (Node 18+, без зависимостей).
   Сервер сам хранит позицию, проверяет каждый ход и способность через общий движок (engine.js),
   ведёт часы и считает Эло. Клиент — только «пульт»: подделать рейтинг или сходить нелегально через консоль нельзя. */
'use strict';
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const E = require('./engine.js');
const PORT = +process.env.PORT || 8080;
const DATA = process.env.DATA_FILE || path.join(__dirname, 'ratings.json');
const BLITZ_MS = 180000, START_RATING = 200, DELTA = 8, READY_MS = 12000;
const STANDS = ['chronos','astral_striker','omen','verdant_genesis','zero_rewind','nova_fuse','seraph_gate','vortex_bind','rift_step','steel_comet'];

/* ---------- рейтинги (JSON-файл; для продакшена замените на Supabase/Postgres, см. README) ---------- */
let accounts = {}; try { accounts = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch (e) {}
let dirty = false;
setInterval(() => { if (dirty) { dirty = false; try { fs.writeFileSync(DATA + '.tmp', JSON.stringify(accounts)); fs.renameSync(DATA + '.tmp', DATA); } catch (e) { console.error('save', e.message); } } }, 3000).unref();
const acc = tok => accounts[tok] || (accounts[tok] = { r: START_RATING, w: 0, l: 0, d: 0 });

/* ---------- WebSocket (RFC 6455, минимальная реализация) ---------- */
function frame(op, buf) {
  const n = buf.length; let h;
  if (n < 126) h = Buffer.from([0x80 | op, n]); else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2); } else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([h, buf]);
}
class Sock {
  constructor(sock, onmsg, onclose) {
    this.s = sock; this.buf = Buffer.alloc(0); this.frag = []; this.closed = false; this.onmsg = onmsg; this.onclose = onclose; this.cnt = 0; this.win = Date.now();
    sock.on('data', d => { this.buf = Buffer.concat([this.buf, d]); if (this.buf.length > 1 << 16) return this.kill(); this.parse(); });
    sock.on('close', () => this.kill()); sock.on('error', () => this.kill());
  }
  parse() {
    for (;;) {
      const b = this.buf; if (b.length < 2) return;
      const fin = !!(b[0] & 0x80), op = b[0] & 15, masked = !!(b[1] & 0x80); let len = b[1] & 127, off = 2;
      if (!masked) return this.kill();
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; } else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
      if (len > 8192) return this.kill();
      if (b.length < off + 4 + len) return;
      const mask = b.slice(off, off + 4), p = Buffer.from(b.slice(off + 4, off + 4 + len)); for (let i = 0; i < len; i++) p[i] ^= mask[i & 3];
      this.buf = b.slice(off + 4 + len);
      if (op === 8) return this.kill(); if (op === 9) { this.raw(frame(10, p)); continue; } if (op === 10) continue;
      this.frag.push(p); if (!fin) continue;
      const msg = Buffer.concat(this.frag).toString('utf8'); this.frag = [];
      const now = Date.now(); if (now - this.win > 1000) { this.win = now; this.cnt = 0; } if (++this.cnt > 40) return this.kill();   // защита от флуда
      this.onmsg(msg);
    }
  }
  raw(b) { if (!this.closed) try { this.s.write(b); } catch (e) {} }
  send(o) { this.raw(frame(1, Buffer.from(JSON.stringify(o)))); }
  kill() { if (this.closed) return; this.closed = true; try { this.s.destroy(); } catch (e) {} this.onclose(); }
}

/* ---------- состояние ---------- */
const clients = new Set(), queues = { casual: [], ranked: [] }, games = new Set();
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>&"'`]/g, '').trim().slice(0, n);
function counts(kind) { return { searching: queues[kind].length, online: clients.size }; }
function pushStatus() { for (const k of ['casual', 'ranked']) for (const c of queues[k]) c.ws.send(Object.assign({ t: 'status', rating: acc(c.token).r }, counts(k))); }
setInterval(pushStatus, 2000).unref();

function dequeue(c) { for (const k of ['casual', 'ranked']) { const i = queues[k].indexOf(c); if (i >= 0) queues[k].splice(i, 1); } }

function tryPair(kind) {
  const q = queues[kind];
  for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) {
    if (q[i].token === q[j].token) continue;        // не играть самому с собой
    const a = q[i], b = q[j]; q.splice(j, 1); q.splice(i, 1); makeGame(kind, a, b); return tryPair(kind);
  }
}
function makeGame(kind, a, b) {
  const first = Math.random() < .5, P = first ? [a, b] : [b, a];   // P[0] — белые
  const pos = E.fromFEN(E.START); 
  const g = { kind, P, pos, hist: [E.snap(pos)], clock: [BLITZ_MS, BLITZ_MS], last: Date.now(), ready: [false, false], started: false, over: false, timer: null };
  pos.rewind = null; pos.rewind2 = null;
  P.forEach((c, i) => { c.game = g; c.col = i; });
  games.add(g);
  const ratings = [acc(P[0].token).r, acc(P[1].token).r], names = [P[0].name, P[1].name], stands = [P[0].stand, P[1].stand];
  P.forEach((c, i) => c.ws.send({ t: 'match', you: i, names, stands, ratings, kind }));
  g.readyTimer = setTimeout(() => { if (!g.started) abort(g, null); }, READY_MS);
}
function abort(g, who) {   // матч не подтверждён: тем, кто уже принял, сообщаем; остальных возвращаем в очередь
  if (g.over) return; g.over = true; games.delete(g); clearTimeout(g.readyTimer);
  g.P.forEach((c, i) => {
    c.game = null; if (c.ws.closed || i === who) return;
    if (g.ready[i]) c.ws.send({ t: 'over', winner: null, reason: 'cancelled', ratings: [acc(g.P[0].token).r, acc(g.P[1].token).r], delta: [0, 0] });
    requeue(c);
  });
  if (who != null && !g.P[who].ws.closed) requeue(g.P[who]);
}
function requeue(c) { if (!queues[c.kind].includes(c)) { queues[c.kind].push(c); tryPair(c.kind); } }

function startClock(g) { g.started = true; g.last = Date.now(); g.timer = setInterval(() => tick(g), 250); }
function tick(g) {
  if (g.over) return; const now = Date.now(), t = g.pos.turn, left = g.clock[t] - (now - g.last);
  if (left <= 0) { g.clock[t] = 0; finish(g, 1 - t, 'time'); }
}
function finish(g, winner, reason) {   // winner: 0|1|null
  if (g.over) return; g.over = true; games.delete(g); clearInterval(g.timer); clearTimeout(g.readyTimer);
  const ratings = [acc(g.P[0].token).r, acc(g.P[1].token).r], delta = [0, 0];
  if (g.kind === 'ranked' && g.started) {
    if (winner === 0 || winner === 1) {
      const w = acc(g.P[winner].token), l = acc(g.P[1 - winner].token);
      w.r += DELTA; w.w++; delta[winner] = DELTA; const nl = Math.max(0, l.r - DELTA); delta[1 - winner] = nl - l.r; l.r = nl; l.l++;
    } else { g.P.forEach(c => acc(c.token).d++); }
    dirty = true;
  }
  g.P.forEach((c, i) => { ratings[i] = acc(c.token).r; });
  const msg = { t: 'over', winner, reason, ratings, delta };
  g.P.forEach(c => { c.game = null; c.ws.send(msg); });
}

function sameOpt(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function onAct(c, d) {
  const g = c.game; if (!g || !g.started || g.over) return;
  const now = Date.now(), pos = g.pos;
  if (pos.turn !== c.col) return;                                      // не твой ход
  g.clock[pos.turn] -= now - g.last; g.last = now;
  if (g.clock[pos.turn] <= 0) return finish(g, 1 - pos.turn, 'time');
  let next = null, fwd = null;
  if (d.k === 'move') {
    const mv = E.legalMoves(pos).find(m => m.f === d.f && m.t === d.to && (m.pr || 0) === (d.pr || 0)); if (!mv) return bad(c);
    next = E.applyMove(pos, mv); fwd = { t: 'act', k: 'move', f: mv.f, to: mv.t, pr: mv.pr };
  } else if (d.k === 'abil') {
    if (d.stand !== c.stand) return bad(c);
    const opts = E.abilityOptions(pos, d.stand); const opt = opts.find(o => sameOpt(o, d.opt)); if (!opt) return bad(c);
    const r = E.applyAbility(pos, d.stand, opt); next = r.pos; fwd = { t: 'act', k: 'abil', stand: d.stand, opt };
    if (d.stand === 'zero_rewind') { const drop = 1; g.hist.length = Math.max(1, g.hist.length - drop); }
  } else if (d.k === 'end') {
    if (!pos.seq) return bad(c); next = E.endSeq(pos); fwd = { t: 'act', k: 'end' };
  } else return;
  const turned = next.turn !== pos.turn;
  if (turned || d.stand === 'zero_rewind') {
    g.hist.push(E.snap(next)); next.rewind = g.hist.length >= 2 ? g.hist[g.hist.length - 2] : null; next.rewind2 = g.hist.length >= 4 ? g.hist[g.hist.length - 4] : null;
    if (d.stand === 'zero_rewind') { next.rewind = null; next.rewind2 = null; }
  } else { next.rewind = pos.rewind; next.rewind2 = pos.rewind2; }
  g.pos = next; g.last = Date.now();
  g.P[1 - c.col].ws.send(fwd);
  const st = E.status(next);
  if (st.over) finish(g, st.winner === undefined ? null : st.winner, st.winner === undefined ? 'draw' : 'mate');
}
function bad(c) { c.bad = (c.bad || 0) + 1; c.ws.send({ t: 'error', msg: 'illegal' }); if (c.bad > 5) c.ws.kill(); }

function onMsg(c, raw) {
  let d; try { d = JSON.parse(raw); } catch (e) { return; } if (!d || typeof d.t !== 'string') return;
  if (d.t === 'queue') {
    if (c.game || queues.casual.includes(c) || queues.ranked.includes(c)) return;
    const kind = d.kind === 'ranked' ? 'ranked' : 'casual', tok = clean(d.token, 64); if (tok.length < 8) return c.ws.kill();
    if (!STANDS.includes(d.stand)) return;
    c.token = tok; c.name = clean(d.name, 16) || 'Player'; c.stand = d.stand; c.kind = kind;
    queues[kind].push(c); c.ws.send(Object.assign({ t: 'status', rating: acc(tok).r }, counts(kind))); tryPair(kind);
  } else if (d.t === 'ready') {
    const g = c.game; if (!g) return c.ws.send({ t: 'over', winner: null, reason: 'cancelled', ratings: [START_RATING, START_RATING], delta: [0, 0] }); if (g.started) return; g.ready[c.col] = true; if (g.ready[0] && g.ready[1]) { clearTimeout(g.readyTimer); startClock(g); }
  } else if (d.t === 'decline') {
    const g = c.game; if (g && !g.started) abort(g, c.col);
  } else if (d.t === 'act') onAct(c, d);
  else if (d.t === 'resign') { const g = c.game; if (g && g.started) finish(g, 1 - c.col, 'resign'); }
  else if (d.t === 'flag') { const g = c.game; if (g && g.started) tick(g); }
}

/* ---------- HTTP + upgrade ---------- */
/* ---------- общие заголовки CORS: на ВСЕХ маршрутах (включая ошибки и 404) ---------- */
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, OPTIONS', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'x-tts-source, x-tts-rate' };
const reply = (res, code, obj, extra) => { if (res.headersSent || res.writableEnded) return; const body = typeof obj === 'string' || Buffer.isBuffer(obj) ? obj : JSON.stringify(obj); res.writeHead(code, Object.assign({ 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }, CORS, extra || {})); res.end(body); };

/* ---------- /tts: озвучка тренера. 1) Edge TTS (мужской нейро-голос, таймаут 2.5 с) → 2) Google Translate TTS (чанки ≤180, таймаут 2.5 с) → 3) мгновенный JSON 502 ---------- */
const TTS = require('./tts.js'), ttsCache = new Map(), ttsHits = new Map(); let ttsBusy = 0;
const GOOGLE_RATE = '0.88';   // клиент проигрывает резервный (женский) голос с playbackRate 0.88 и preservesPitch=false — получается ниже, «баритон»
function handleTts(req, res) {
  let q; try { q = new URL(req.url, 'http://x').searchParams; } catch (e) { return reply(res, 400, { error: 'bad_request' }); }
  const lang = q.get('lang') || 'uk', text = String(q.get('text') || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 600);
  if (!TTS.VOICES[lang] || !text) return reply(res, 400, { error: 'bad_request' });
  const key = lang + '|' + text, hit = ttsCache.get(key), ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim(), now = Date.now();
  const send = r => { const ex = { 'content-type': 'audio/mpeg', 'cache-control': 'public, max-age=86400', 'x-tts-source': r.source }; if (r.source === 'google') ex['x-tts-rate'] = GOOGLE_RATE; reply(res, 200, r.buf, ex); };
  if (hit) { ttsCache.delete(key); ttsCache.set(key, hit); return send(hit); }
  const h = (ttsHits.get(ip) || []).filter(t => now - t < 60000); if (h.length >= 40 || ttsBusy >= 6) return reply(res, 429, { error: 'rate_limited' });
  h.push(now); ttsHits.set(ip, h); ttsBusy++;
  const dog = setTimeout(() => reply(res, 502, { error: 'tts_unavailable', details: 'watchdog 6s' }), 6000);   // страховка: ответ уйдёт в любом случае
  TTS.synthSafe(text, lang).then(r => { ttsCache.set(key, r); if (ttsCache.size > 300) ttsCache.delete(ttsCache.keys().next().value); send(r); })
    .catch(e => reply(res, 502, { error: 'tts_unavailable', details: e.details || String(e && e.message || e) }))
    .finally(() => { clearTimeout(dog); ttsBusy--; });
}
const server = http.createServer((req, res) => {
  const path = String(req.url).split('?')[0];
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  if (path === '/tts') return handleTts(req, res);
  if (path === '/health') return reply(res, 200, { status: 'ok', uptime: process.uptime(), wsClients: clients.size, games: games.size, searching: { casual: queues.casual.length, ranked: queues.ranked.length }, ttsCache: ttsCache.size });
  if (path === '/stats') return reply(res, 200, { online: clients.size, searching: { casual: queues.casual.length, ranked: queues.ranked.length }, games: games.size });
  reply(res, 404, { error: 'not_found' });
});
server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key']; if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') return sock.destroy();
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
  const c = { ws: null, token: null, name: '', stand: null, kind: null, game: null, col: 0 };
  c.ws = new Sock(sock, m => onMsg(c, m), () => {
    clients.delete(c); dequeue(c);
    const g = c.game; if (g && !g.over) { if (g.started) finish(g, 1 - c.col, 'left'); else abort(g, null); }
  });
  clients.add(c);
});
if (require.main === module) server.listen(PORT, () => console.log('STAND CHESS server on :' + PORT));
module.exports = { server, accounts, E };
