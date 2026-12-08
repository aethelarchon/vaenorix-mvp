// ==================== VAENORIX API — শেয়ার্ড সিকিউরিটি লাইব্রেরি ====================
// ফাইলের নাম _ দিয়ে শুরু, তাই Vercel এটাকে আলাদা API এন্ডপয়েন্ট হিসেবে খুলবে না।
// এখানে আছে: ১) Firebase লগইন টোকেন যাচাই  ২) SSRF-নিরাপদ fetch  ৩) rate limit  ৪) ছোট সহায়ক ফাংশন

import dns from 'node:dns';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';

// Firebase প্রজেক্ট আইডি (গোপন কিছু নয়, index.html-এও আছে)। চাইলে Vercel env-এ FIREBASE_PROJECT_ID দিয়ে বদলানো যায়।
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'veanorix';

// ---------------------------------------------------------------------------
// ১) সাধারণ সহায়ক
// ---------------------------------------------------------------------------
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// req.body কখনো অবজেক্ট, কখনো স্ট্রিং হতে পারে
export function readJson(req) {
  const b = req.body;
  if (b && typeof b === 'object') return b;
  if (typeof b === 'string') {
    try { return JSON.parse(b); } catch { return {}; }
  }
  return {};
}

export function sendError(res, err, fallbackMessage = 'Something went wrong') {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  return res.status(500).json({ error: fallbackMessage });
}

// ---------------------------------------------------------------------------
// ২) Firebase ID Token যাচাই (কোনো বাইরের প্যাকেজ ছাড়া, Node-এর নিজস্ব crypto দিয়ে)
// ---------------------------------------------------------------------------
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let jwksCache = { keys: null, expires: 0 };

async function getGoogleKeys() {
  const now = Date.now();
  if (jwksCache.keys && now < jwksCache.expires) return jwksCache.keys;

  const r = await fetch(JWKS_URL);
  if (!r.ok) throw new HttpError(503, 'Could not verify login right now');
  const data = await r.json();
  const m = /max-age=(\d+)/.exec(r.headers.get('cache-control') || '');
  const ttl = (m ? parseInt(m[1], 10) : 3600) * 1000;
  jwksCache = { keys: data.keys || [], expires: now + Math.min(ttl, 6 * 3600 * 1000) };
  return jwksCache.keys;
}

function b64urlToBuffer(s) {
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

// খাঁটি ফাংশন (টেস্ট করা সহজ): টোকেন + কী-লিস্ট দিলে uid ফেরত দেয় বা HttpError ছোঁড়ে
export function verifyJwtWithKeys(token, keys, projectId, nowSec = Math.floor(Date.now() / 1000)) {
  const bad = () => new HttpError(401, 'Unauthorized: invalid token');
  const parts = String(token).split('.');
  if (parts.length !== 3) throw bad();

  let header, payload;
  try {
    header = JSON.parse(b64urlToBuffer(parts[0]).toString('utf8'));
    payload = JSON.parse(b64urlToBuffer(parts[1]).toString('utf8'));
  } catch {
    throw bad();
  }

  if (header.alg !== 'RS256' || !header.kid) throw bad();
  const jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) throw bad();

  let ok = false;
  try {
    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    ok = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), publicKey, b64urlToBuffer(parts[2]));
  } catch {
    ok = false;
  }
  if (!ok) throw bad();

  const skew = 60;
  if (typeof payload.exp !== 'number' || payload.exp < nowSec - skew) throw new HttpError(401, 'Unauthorized: token expired');
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + skew) throw bad();
  if (payload.aud !== projectId) throw bad();
  if (payload.iss !== 'https://securetoken.google.com/' + projectId) throw bad();
  if (typeof payload.sub !== 'string' || !payload.sub) throw bad();

  return payload.sub; // এটাই ইউজারের uid
}

// API হ্যান্ডলারের শুরুতে কল করুন: লগইন না থাকলে এখানেই থেমে যাবে
export async function requireUser(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) throw new HttpError(401, 'Unauthorized: missing token');
  const token = h.slice(7).trim();
  if (!token || token.length > 4096) throw new HttpError(401, 'Unauthorized: invalid token');
  const keys = await getGoogleKeys();
  return verifyJwtWithKeys(token, keys, FIREBASE_PROJECT_ID);
}

// ---------------------------------------------------------------------------
// ৩) Rate limit (মেমোরি-ভিত্তিক)
// ---------------------------------------------------------------------------
// সতর্কতা: Vercel serverless-এ প্রতিটি instance-এর মেমোরি আলাদা, তাই এটা "মোটামুটি সুরক্ষা"।
// বড় আকারে লঞ্চের আগে Upstash Redis / Vercel KV দিয়ে শক্ত rate limit বসানো উচিত।
const buckets = new Map();

export function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  }
  let b = buckets.get(key);
  if (!b || b.reset < now) {
    b = { count: 0, reset: now + windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  if (b.count > limit) {
    throw new HttpError(429, 'Too many requests. Please slow down.');
  }
}

// ---------------------------------------------------------------------------
// ৪) SSRF-নিরাপদ fetch
// ---------------------------------------------------------------------------
function ipv4ToInt(ip) {
  const p = ip.split('.').map(Number);
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

function inV4Range(n, base, bits) {
  const b = ipv4ToInt(base);
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return ((n & mask) >>> 0) === ((b & mask) >>> 0);
}

const BLOCKED_V4 = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]
];

function expandIPv6(ip) {
  // zone id (%eth0) বাদ
  ip = ip.split('%')[0].toLowerCase();
  // শেষে এম্বেডেড IPv4 থাকলে (::ffff:1.2.3.4) hex-এ রূপান্তর
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (v4) {
    const n = ipv4ToInt(v4[1]);
    ip = ip.replace(v4[1], ((n >>> 16) & 0xffff).toString(16) + ':' + (n & 0xffff).toString(16));
  }
  let [head, tail] = ip.split('::');
  const h = head ? head.split(':') : [];
  const t = tail !== undefined && tail !== '' ? tail.split(':') : [];
  let groups;
  if (tail === undefined) groups = h;
  else groups = [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
  return groups.map(g => parseInt(g || '0', 16));
}

export function isPrivateIp(ip) {
  const fam = net.isIP(ip);
  if (fam === 4) {
    const n = ipv4ToInt(ip);
    return BLOCKED_V4.some(([base, bits]) => inV4Range(n, base, bits));
  }
  if (fam === 6) {
    const g = expandIPv6(ip);
    if (g.length !== 8 || g.some(x => Number.isNaN(x))) return true;
    const allZeroFirst5 = g.slice(0, 5).every(x => x === 0);
    if (g.every(x => x === 0)) return true;                       // ::
    if (g.slice(0, 7).every(x => x === 0) && g[7] === 1) return true; // ::1
    if (allZeroFirst5 && (g[5] === 0xffff || g[5] === 0)) {        // IPv4-mapped / compatible
      return isPrivateIp(`${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`);
    }
    if ((g[0] & 0xfe00) === 0xfc00) return true;                   // fc00::/7 (ULA)
    if ((g[0] & 0xffc0) === 0xfe80) return true;                   // fe80::/10 (link-local)
    if ((g[0] & 0xff00) === 0xff00) return true;                   // ff00::/8 (multicast)
    if (g[0] === 0x0064 && g[1] === 0xff9b) return true;           // NAT64
    if (g[0] === 0x2002) return true;                              // 6to4
    if (g[0] === 0x2001 && (g[1] === 0x0db8 || g[1] === 0)) return true; // doc / Teredo
    return false;
  }
  return true; // বুঝতে না পারলে ব্লক
}

// URL আগেই যাচাই: স্কিম, পোর্ট, ইউজার-পাসওয়ার্ড, হোস্টনেম
export function assertPublicHttpUrl(input) {
  let u;
  try {
    u = new URL(String(input));
  } catch {
    throw new HttpError(400, 'Invalid or unsafe URL');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new HttpError(400, 'Invalid or unsafe URL');
  if (u.username || u.password) throw new HttpError(400, 'Invalid or unsafe URL');
  if (u.port && u.port !== '80' && u.port !== '443') throw new HttpError(400, 'Invalid or unsafe URL');

  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
      host.endsWith('.internal') || host.endsWith('.lan') || host.endsWith('.home.arpa')) {
    throw new HttpError(400, 'Invalid or unsafe URL');
  }
  if (net.isIP(host) && isPrivateIp(host)) throw new HttpError(400, 'Invalid or unsafe URL');
  return u;
}

// কানেকশনের ঠিক আগে DNS রেজল্ট যাচাই — DNS rebinding আটকানোর জন্য
function safeLookup(hostname, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  dns.lookup(hostname, { ...options, all: true }, (err, addrs) => {
    if (err) return callback(err);
    if (!addrs || addrs.length === 0 || addrs.some(a => isPrivateIp(a.address))) {
      return callback(new Error('blocked-address'));
    }
    if (options && options.all) return callback(null, addrs);
    callback(null, addrs[0].address, addrs[0].family);
  });
}

function requestOnce(u, { timeoutMs, maxBytes, userAgent }) {
  return new Promise((resolve, reject) => {
    const lib = u.protocol === 'https:' ? https : http;
    let settled = false;
    const done = (fn, v) => { if (!settled) { settled = true; clearTimeout(timer); fn(v); } };

    const req = lib.request({
      protocol: u.protocol,
      hostname: u.hostname.replace(/^\[|\]$/g, ''),
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname + u.search,
      method: 'GET',
      headers: {
        'User-Agent': userAgent,
        'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
        'Accept-Encoding': 'identity'
      },
      lookup: safeLookup
    }, (res) => {
      const chunks = [];
      let received = 0;
      res.on('data', (c) => {
        received += c.length;
        chunks.push(c);
        if (received > maxBytes) {
          res.destroy(); // সীমা পেরোলে বাকিটা পড়া বন্ধ
          done(resolve, { status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).subarray(0, maxBytes) });
        }
      });
      res.on('end', () => done(resolve, { status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', (e) => done(reject, e));
      res.on('close', () => done(resolve, { status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).subarray(0, maxBytes) }));
    });

    const timer = setTimeout(() => { req.destroy(new Error('timeout')); }, timeoutMs);
    req.on('error', (e) => done(reject, e));
    req.end();
  });
}

// অন্য সাইট থেকে HTML আনার একমাত্র নিরাপদ পথ। রিডাইরেক্টের প্রতিটি ধাপ আবার যাচাই হয়।
export async function safeFetchText(urlStr, { timeoutMs = 5000, maxBytes = 500 * 1024, userAgent = 'Vaenorix-Bot/1.0', maxRedirects = 3 } = {}) {
  let u = assertPublicHttpUrl(urlStr);
  const started = Date.now();

  for (let i = 0; i <= maxRedirects; i++) {
    const remaining = timeoutMs - (Date.now() - started);
    if (remaining <= 0) throw new HttpError(504, 'Request timed out');

    let r;
    try {
      r = await requestOnce(u, { timeoutMs: remaining, maxBytes, userAgent });
    } catch (e) {
      if (e && e.message === 'timeout') throw new HttpError(504, 'Request timed out');
      if (e && (e.message === 'blocked-address' || e.code === 'ERR_BLOCKED')) throw new HttpError(400, 'Invalid or unsafe URL');
      throw new HttpError(502, 'Failed to fetch the URL');
    }

    if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.location) {
      let next;
      try { next = new URL(r.headers.location, u); } catch { throw new HttpError(502, 'Bad redirect'); }
      u = assertPublicHttpUrl(next.href);
      continue;
    }
    if (r.status < 200 || r.status >= 300) throw new HttpError(502, 'Failed to fetch the URL');

    return {
      finalUrl: u.href,
      contentType: String(r.headers['content-type'] || '').toLowerCase(),
      text: r.body.toString('utf8')
    };
  }
  throw new HttpError(502, 'Too many redirects');
}

// ---------------------------------------------------------------------------
// ৫) HTML সহায়ক
// ---------------------------------------------------------------------------
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function decodeEntities(s) {
  return String(s || '')
    .replace(/&#(\d+);/g, (_, n) => { const c = parseInt(n, 10); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; })
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => { const c = parseInt(n, 16); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; })
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

// <meta> ট্যাগের name/property → content ম্যাপ
export function parseMeta(html) {
  const out = {};
  const tags = html.match(/<meta\s[^>]*>/gi) || [];
  for (const tag of tags) {
    const attrs = {};
    const re = /([a-zA-Z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = re.exec(tag))) attrs[m[1].toLowerCase()] = m[2] !== undefined ? m[2] : m[3];
    const key = (attrs.property || attrs.name || '').toLowerCase();
    if (key && attrs.content !== undefined && out[key] === undefined) out[key] = decodeEntities(attrs.content);
  }
  return out;
}
