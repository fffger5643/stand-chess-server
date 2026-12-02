/* Проверка /tts на ЛОКАЛЬНОМ макете сервера Microsoft (без интернета): протокол, заголовки, SSML, кэш, ошибки. */
'use strict';
const http = require('http'), crypto = require('crypto');
let calls = 0, mode = 'ok', seen = {};
const mock = http.createServer((q, r) => { r.writeHead(404); r.end(); });
mock.on('upgrade', (req, sock) => {
  calls++; seen.headers = req.headers; seen.url = req.url;
  if (mode === '403') { sock.write('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n'); return sock.destroy(); }
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
  let buf = Buffer.alloc(0); const texts = [];
  const send = (op, p) => { const n = p.length; let h; if (n < 126) h = Buffer.from([0x80 | op, n]); else { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2); } sock.write(Buffer.concat([h, p])); };
  sock.on('data', d => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (buf.length < 2) return; const op = buf[0] & 15; if (!(buf[1] & 0x80)) throw new Error('client frame not masked'); let len = buf[1] & 127, off = 2;
      if (len === 126) { len = buf.readUInt16BE(2); off = 4; } if (buf.length < off + 4 + len) return;
      const m = buf.slice(off, off + 4), p = Buffer.from(buf.slice(off + 4, off + 4 + len)); for (let i = 0; i < len; i++) p[i] ^= m[i & 3]; buf = buf.slice(off + 4 + len);
      if (op !== 1) continue; texts.push(p.toString());
      if (/Path:ssml/.test(texts[texts.length - 1])) {
        seen.cfg = texts[0]; seen.ssml = texts[texts.length - 1];
        const hdr = Buffer.from('X-RequestId:1\r\nContent-Type:audio/mpeg\r\nX-Stream-Id:2\r\nPath:audio\r\n'), mk = body => { const l = Buffer.alloc(2); l.writeUInt16BE(hdr.length); return Buffer.concat([l, hdr, body]); };
        send(2, Buffer.concat([Buffer.alloc(2), Buffer.from('X-RequestId:1\r\nContent-Type:audio/mpeg\r\nPath:turn.start\r\n')]).slice(0, 0));   // пустой кадр — не должен ломать
        send(2, mk(Buffer.from('ID3-AAA'))); send(2, mk(Buffer.from('-BBB')));
        send(1, Buffer.from('X-RequestId:1\r\nContent-Type:text/plain\r\nPath:turn.end\r\n\r\n{}'));
      }
    }
  });
});
mock.listen(0, '127.0.0.1', async () => {
  process.env.EDGE_TTS_URL = 'ws://127.0.0.1:' + mock.address().port + '/mock';
  const { server } = require('./server.js'); await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port, get = u => new Promise(r => http.get(base + u, res => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => r({ s: res.statusCode, h: res.headers, b: Buffer.concat(c) })); }));
  let ok = 0, bad = 0; const t = (c, m) => { c ? ok++ : (bad++, console.log('FAIL', m)); };
  let r = await get('/tts?lang=uk&text=' + encodeURIComponent('Привіт, <тренер> & "друг"'));
  t(r.s === 200 && r.h['content-type'] === 'audio/mpeg' && r.b.toString() === 'ID3-AAA-BBB', 'mp3 bytes: ' + r.s + ' ' + r.b.toString());
  t(r.h['access-control-allow-origin'] === '*', 'CORS');
  t(/uk-UA-OstapNeural/.test(seen.ssml) && /pitch='-4Hz'/.test(seen.ssml) && /rate='\+0%'/.test(seen.ssml) && /xml:lang='uk-UA'/.test(seen.ssml), 'ssml voice/pitch/rate');
  t(/&lt;тренер&gt; &amp; &quot;друг&quot;/.test(seen.ssml), 'ssml escaped: ' + seen.ssml.slice(-120));
  t(/audio-24khz-48kbitrate-mono-mp3/.test(seen.cfg) && /Path:speech\.config/.test(seen.cfg), 'config message');
  t(/TrustedClientToken=6A5AA1D4EAFF4E9FB37E23D68491D6F4/.test(seen.url) && /Sec-MS-GEC=[0-9A-F]{64}/.test(seen.url) && /Sec-MS-GEC-Version=1-/.test(seen.url) && /ConnectionId=/.test(seen.url), 'url params');
  t(/chrome-extension:\/\//.test(seen.headers.origin) && /Edg\//.test(seen.headers['user-agent']), 'origin / UA headers');
  r = await get('/tts?lang=uk&text=' + encodeURIComponent('Привіт, <тренер> & "друг"')); t(r.s === 200 && calls === 1, 'second request served from cache, calls=' + calls);
  mode = '403'; r = await get('/tts?lang=uk&text=' + encodeURIComponent('інший текст')); t(r.s === 502, 'upstream refused → 502, got ' + r.s);
  r = await get('/tts?lang=xx&text=a'); t(r.s === 400, 'bad lang 400'); r = await get('/tts?lang=uk'); t(r.s === 400, 'no text 400');
  console.log('tts ok', ok, 'bad', bad); process.exit(bad ? 1 : 0);
});
