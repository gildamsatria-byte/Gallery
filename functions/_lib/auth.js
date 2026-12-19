// Autentikasi Galeri Octonaut di server (disalin dari LiteBIM, cookie sendiri).
//
// Alur: browser mengirim "ID token" Google ke /api/login. Server memverifikasi tanda tangan, penerbit,
// audiens, masa berlaku, dan status email, lalu menerbitkan cookie sesi bertanda tangan (HMAC) yang
// HttpOnly. Browser tidak pernah dipercaya untuk menyatakan siapa dirinya: sesi di localStorage
// hanya dipakai sebagai petunjuk tampilan, bukan sebagai izin.
//
// Variabel lingkungan:
//   SESSION_SECRET     WAJIB, minimal 32 karakter acak. Tanpa ini server menolak semua sesi (gagal tertutup).
//   GOOGLE_CLIENT_ID   opsional; bawaan: client ID LiteBIM yang sudah dipakai di browser.
//   ALLOWED_EMAILS     opsional; daftar email dipisah koma. Bila diisi, hanya email ini yang boleh masuk.
//   ALLOWED_DOMAINS    opsional; daftar domain dipisah koma (mis. octonaut.id). Boleh dipakai bersama ALLOWED_EMAILS.
//                      Bila keduanya kosong, semua akun Google yang emailnya terverifikasi boleh masuk.

const enc = new TextEncoder();
const dec = new TextDecoder();

export const COOKIE = '__Host-galeri';
export const SESSION_TTL = 7 * 24 * 3600;
export const DEFAULT_CLIENT_ID = '440057667141-v9fa7kjfq3mpig3klge7n3alfocnfahm.apps.googleusercontent.com';
const MIN_SECRET = 32;
const TOKEN_MAX_AGE = 15 * 60; // ID token hanya diterima bila baru diterbitkan Google
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

const b64u = (buf) => {
  let s = '';
  new Uint8Array(buf).forEach((c) => { s += String.fromCharCode(c); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = (s) => {
  const t = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(t);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const nowSec = (now) => Math.floor((now === undefined ? Date.now() : now) / 1000);

/** true bila SESSION_SECRET ada dan cukup panjang. Tanpa ini tidak ada sesi yang diterbitkan atau diterima. */
export const secretReady = (env) => !!(env && typeof env.SESSION_SECRET === 'string' && env.SESSION_SECRET.length >= MIN_SECRET);

async function hmacKey(env, usage) {
  return crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, usage);
}

/* ---------------- cookie sesi ---------------- */

export async function signSession({ email, name }, env, now, ttl = SESSION_TTL) {
  if (!secretReady(env)) throw new Error('SESSION_SECRET belum diisi');
  const payload = b64u(enc.encode(JSON.stringify({ e: email, n: String(name || '').slice(0, 80), x: nowSec(now) + ttl })));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env, ['sign']), enc.encode(payload));
  return payload + '.' + b64u(sig);
}

export function getCookie(request, name) {
  const h = request.headers.get('cookie') || '';
  const m = h.split(/;\s*/).find((c) => c.startsWith(name + '='));
  if (!m) return '';
  try { return decodeURIComponent(m.slice(name.length + 1)); } catch (e) { return ''; }
}

/** Mengembalikan { email, name } bila cookie sah, selain itu null. */
export async function readSession(request, env, now) {
  if (!secretReady(env)) return null;
  const raw = getCookie(request, COOKIE);
  const p = raw.split('.');
  if (p.length !== 2 || raw.length > 1200) return null;
  let ok = false;
  try {
    ok = await crypto.subtle.verify('HMAC', await hmacKey(env, ['verify']), unb64u(p[1]), enc.encode(p[0]));
  } catch (e) { ok = false; }
  if (!ok) return null;
  let d;
  try { d = JSON.parse(dec.decode(unb64u(p[0]))); } catch (e) { return null; }
  if (!d || typeof d.e !== 'string' || !d.e || typeof d.x !== 'number' || d.x < nowSec(now)) return null;
  if (!isAllowed(d.e, env)) return null; // daftar izin yang diperketat berlaku juga untuk sesi lama
  return { email: d.e, name: typeof d.n === 'string' ? d.n : '' };
}

export function sessionCookie(value, maxAge = SESSION_TTL) {
  // Awalan __Host- mewajibkan Secure, Path=/, dan tanpa Domain, sehingga cookie tidak bisa ditimpa subdomain lain.
  return COOKIE + '=' + encodeURIComponent(value) + '; Path=/; Max-Age=' + maxAge + '; HttpOnly; Secure; SameSite=Lax';
}

/* ---------------- daftar izin ---------------- */

const list = (v) => String(v || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

export function isAllowed(email, env) {
  const e = String(email || '').toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(e)) return false;
  const emails = list(env && env.ALLOWED_EMAILS);
  const domains = list(env && env.ALLOWED_DOMAINS).map((d) => d.replace(/^@/, ''));
  if (!emails.length && !domains.length) return true;
  return emails.includes(e) || domains.includes(e.split('@')[1]);
}

/* ---------------- verifikasi ID token Google ---------------- */

let jwksCache = { at: 0, keys: null };
export function resetJwksCache() { jwksCache = { at: 0, keys: null }; }

async function googleKeys(fetchImpl, force, now) {
  const t = now === undefined ? Date.now() : now;
  if (!force && jwksCache.keys && t - jwksCache.at < 3600000) return jwksCache.keys;
  const r = await fetchImpl(JWKS_URL);
  if (!r.ok) throw new Error('jwks');
  const d = await r.json();
  jwksCache = { at: t, keys: d.keys || [] };
  return jwksCache.keys;
}

/**
 * Memverifikasi ID token Google. Mengembalikan { email, name } atau melempar Error(kode).
 * Kode kesalahan sengaja singkat; jangan tampilkan detailnya ke browser.
 */
export async function verifyGoogleIdToken(credential, env, fetchImpl = fetch, now) {
  if (typeof credential !== 'string' || credential.length < 20 || credential.length > 4096) throw new Error('format');
  const parts = credential.split('.');
  if (parts.length !== 3) throw new Error('format');
  let header, claims;
  try {
    header = JSON.parse(dec.decode(unb64u(parts[0])));
    claims = JSON.parse(dec.decode(unb64u(parts[1])));
  } catch (e) { throw new Error('format'); }
  if (header.alg !== 'RS256' || !header.kid) throw new Error('alg');

  let jwk = (await googleKeys(fetchImpl, false, now)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(fetchImpl, true, now)).find((k) => k.kid === header.kid); // kunci baru dirotasi
  if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64u(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
  if (!ok) throw new Error('signature');

  const t = nowSec(now);
  if (claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com') throw new Error('iss');
  if (claims.aud !== ((env && env.GOOGLE_CLIENT_ID) || DEFAULT_CLIENT_ID)) throw new Error('aud');
  if (typeof claims.exp !== 'number' || claims.exp < t) throw new Error('expired');
  if (typeof claims.iat !== 'number' || claims.iat > t + 60 || t - claims.iat > TOKEN_MAX_AGE) throw new Error('stale');
  if (claims.email_verified !== true && claims.email_verified !== 'true') throw new Error('unverified');
  if (typeof claims.email !== 'string' || !claims.email) throw new Error('email');
  return { email: claims.email.toLowerCase(), name: typeof claims.name === 'string' ? claims.name : '' };
}
