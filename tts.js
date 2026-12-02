/* STAND CHESS — прокси нейросетевой озвучки (Microsoft Edge «Read aloud», голоса *Neural).
   Браузер/WebView не могут подключиться к этому WebSocket напрямую (нельзя задать нужные заголовки), поэтому это делает сервер.
   Без зависимостей (Node 18+): минимальный WebSocket-клиент поверх http/https upgrade.
   ВАЖНО: эндпоинт неофициальный и может измениться; при любой ошибке клиент автоматически уходит на системный голос. */
'use strict';
const https = require('https'), http = require('http'), crypto = require('crypto');
const TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const CHROMIUM = process.env.EDGE_CHROMIUM || '143.0.3650.75';            // актуальная версия Edge/Chromium (как в edge-tts); при смене — обновите или задайте EDGE_CHROMIUM
const GEC_PREFIX = process.env.EDGE_GEC_PREFIX || '1-';                     // префикс Sec-MS-GEC-Version
const BASE = process.env.EDGE_TTS_URL || 'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1';
const GOOGLE = process.env.GOOGLE_TTS_URL || 'https://translate.google.com/translate_tts';
const EDGE_MS = 2500, GOOGLE_MS = 2500;                                      // жёсткие таймауты на каждый способ
const VOICES = {   // язык → голос (мужские нейросетевые), rate / pitch в формате SSML
  uk: { name: 'uk-UA-OstapNeural', locale: 'uk-UA', rate: '+0%', pitch: '-4Hz' },
  ru: { name: 'ru-RU-DmitryNeural', locale: 'ru-RU', rate: '+0%', pitch: '-4Hz' },
  en: { name: 'en-US-GuyNeural', locale: 'en-US', rate: '+0%', pitch: '-4Hz' }
};
// Sec-MS-GEC = SHA256( windowsFileTimeTicks(округлено до 5 мин) + TrustedClientToken ), ticks = секунды * 1e7
const gecToken = () => { let t = Math.floor(Date.now() / 1000) + 11644473600; t -= t % 300; return crypto.createHash('sha256').update(BigInt(t) * 10000000n + TOKEN).digest('hex').toUpperCase(); };
const esc = s => s.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const ts = () => new Date().toString().replace(/\(.*\)/, '').trim();

function wsFrame(op, payload) {   // кадр клиента: обязательно с маской
  const n = payload.length, mask = crypto.randomBytes(4); let h;
  if (n < 126) h = Buffer.from([0x80 | op, 0x80 | n]); else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 0x80 | 126; h.writeUInt16BE(n, 2); } else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 0x80 | 127; h.writeBigUInt64BE(BigInt(n), 2); }
  const p = Buffer.from(payload); for (let i = 0; i < n; i++) p[i] ^= mask[i & 3];
  return Buffer.concat([h, mask, p]);
}

/* synth(text, lang) → Promise<Buffer(mp3)> */
function synth(text, lang, timeoutMs = EDGE_MS) {
  const v = VOICES[lang]; if (!v) return Promise.reject(new Error('lang'));
  return new Promise((resolve, reject) => {
    const url = new URL(BASE + '?TrustedClientToken=' + TOKEN + '&ConnectionId=' + crypto.randomBytes(16).toString('hex') + '&Sec-MS-GEC=' + gecToken() + '&Sec-MS-GEC-Version=' + GEC_PREFIX + CHROMIUM);
    const lib = url.protocol === 'wss:' ? https : http, key = crypto.randomBytes(16).toString('base64');
    let done = false; const chunks = []; let buf = Buffer.alloc(0), frag = [], fragOp = 0, sock = null;
    const fin = (err, val) => { if (done) return; done = true; clearTimeout(tm); try { sock && sock.destroy(); } catch (e) {} try { req.destroy(); } catch (e) {} err ? reject(err) : resolve(val); };   // «terminate»: рвём и сокет, и сам запрос
    const tm = setTimeout(() => fin(new Error('timeout ' + timeoutMs + 'ms')), timeoutMs);
    const req = lib.request({
      hostname: url.hostname, port: url.port || (url.protocol === 'wss:' ? 443 : 80), path: url.pathname + url.search, method: 'GET',
      headers: {
        Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': key,
        Pragma: 'no-cache', 'Cache-Control': 'no-cache', Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + CHROMIUM.split('.')[0] + '.0.0.0 Safari/537.36 Edg/' + CHROMIUM.split('.')[0] + '.0.0.0',
        'Accept-Encoding': 'gzip, deflate, br, zstd', 'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    req.on('error', e => fin(e));
    req.on('response', r => fin(new Error('http ' + r.statusCode)));
    req.on('upgrade', (res, s, head) => {
      sock = s; s.on('error', e => fin(e)); s.on('close', () => fin(new Error('closed')));
      const id = crypto.randomBytes(16).toString('hex');
      s.write(wsFrame(1, Buffer.from('X-Timestamp:' + ts() + '\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n')));
      const ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='" + v.locale + "'><voice name='" + v.name + "'><prosody pitch='" + v.pitch + "' rate='" + v.rate + "' volume='+0%'>" + esc(text) + '</prosody></voice></speak>';
      s.write(wsFrame(1, Buffer.from('X-RequestId:' + id + '\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:' + ts() + 'Z\r\nPath:ssml\r\n\r\n' + ssml)));
      const onMsg = (op, p) => {
        if (op === 1) { const t = p.toString('utf8'); if (/Path:turn\.end/.test(t)) fin(null, Buffer.concat(chunks)); }
        else if (op === 2) { if (p.length < 2) return; const hl = p.readUInt16BE(0); const hd = p.slice(2, 2 + hl).toString('utf8'); if (/Path:audio/.test(hd)) chunks.push(p.slice(2 + hl)); }
      };
      const parse = () => {
        for (;;) {
          if (buf.length < 2) return; const fb = !!(buf[0] & 0x80), op = buf[0] & 15; let len = buf[1] & 127, off = 2;
          if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; } else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
          if (buf.length < off + len) return; const p = buf.slice(off, off + len); buf = buf.slice(off + len);
          if (op === 8) return fin(new Error('close')); if (op === 9) { s.write(wsFrame(10, p)); continue; } if (op === 10) continue;
          if (op === 0) { frag.push(p); if (fb) { onMsg(fragOp, Buffer.concat(frag)); frag = []; } } else if (fb) onMsg(op, p); else { fragOp = op; frag = [p]; }
        }
      };
      s.on('data', d => { buf = Buffer.concat([buf, d]); parse(); });
      if (head && head.length) { buf = Buffer.concat([buf, head]); parse(); }
    });
    req.end();
  });
}

/* ---------- резервный HTTP TTS (Google Translate, женский голос; клиент играет его с playbackRate 0.88 и preservesPitch=false) ---------- */
function chunks(text, max = 180) {
  const out = []; let cur = '';
  const push = w => { if (!w) return; if ((cur + ' ' + w).trim().length <= max) cur = (cur + ' ' + w).trim(); else { if (cur) out.push(cur); cur = w; } };
  for (const sent of text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?…;:])\s+/)) {
    if (sent.length <= max) { push(sent); continue; }
    for (const part of sent.split(/(?<=,)\s+/)) {
      if (part.length <= max) { push(part); continue; }
      for (let w of part.split(' ')) { while (w.length > max) { push(w.slice(0, max)); w = w.slice(max); } push(w); }
    }
  }
  if (cur) out.push(cur); return out;
}
function httpGet(urlStr, ms) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr), lib = u.protocol === 'https:' ? https : http; let done = false;
    const fin = (e, v) => { if (done) return; done = true; clearTimeout(tm); try { req.destroy(); } catch (x) {} e ? reject(e) : resolve(v); };
    const tm = setTimeout(() => fin(new Error('timeout ' + ms + 'ms')), ms);
    const req = lib.get({ hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + CHROMIUM.split('.')[0] + '.0.0.0 Safari/537.36', Referer: 'https://translate.google.com/' } }, r => {
      if (r.statusCode !== 200) { r.resume(); return fin(new Error('http ' + r.statusCode)); }
      const c = []; r.on('data', d => c.push(d)); r.on('end', () => fin(null, Buffer.concat(c))); r.on('error', e => fin(e));
    });
    req.on('error', e => fin(e));
  });
}
function googleSynth(text, lang, ms = GOOGLE_MS) {
  const parts = chunks(text, 180); if (!parts.length) return Promise.reject(new Error('empty'));
  const t0 = Date.now();   // общий бюджет на все чанки
  return Promise.all(parts.map(q => httpGet(GOOGLE + '?ie=UTF-8&client=tw-ob&tl=' + encodeURIComponent(lang) + '&q=' + encodeURIComponent(q) + '&total=1&idx=0&textlen=' + q.length, Math.max(300, ms - (Date.now() - t0)))))
    .then(bufs => { const b = Buffer.concat(bufs); if (!b.length) throw new Error('empty'); return b; });
}
/* synthSafe → { buf, source: 'edge'|'google' }; при отказе обоих — ошибка с .details = { edge, google } (никогда не висит дольше ~5 с) */
async function synthSafe(text, lang) {
  const details = {};
  try { const buf = await synth(text, lang, EDGE_MS); if (buf.length) return { buf, source: 'edge' }; details.edge = 'empty'; } catch (e) { details.edge = String(e && e.message || e); }
  try { return { buf: await googleSynth(text, lang, GOOGLE_MS), source: 'google' }; } catch (e) { details.google = String(e && e.message || e); }
  const err = new Error('tts_unavailable'); err.details = details; throw err;
}
module.exports = { synth, synthSafe, googleSynth, chunks, VOICES, gecToken, CHROMIUM };
