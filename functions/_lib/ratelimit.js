// Pembatas laju sederhana per alamat IP (jendela geser). Disimpan di memori per server Cloudflare,
// jadi bersifat "upaya terbaik": cukup untuk menahan tebak-tebakan beruntun dari satu sumber,
// bukan jaminan global. Untuk batas yang berlaku di semua server, pasang aturan Rate Limiting
// di Cloudflare (WAF) pada /api/login.

const HITS = new Map();
const MAX_KEYS = 5000;

export function resetRateLimit() { HITS.clear(); }

/** Mengembalikan true bila permintaan ini DIIZINKAN. */
export function allow(key, { limit = 20, windowMs = 10 * 60 * 1000, now = Date.now() } = {}) {
  const k = String(key || 'anon');
  const arr = (HITS.get(k) || []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) { HITS.set(k, arr); return false; }
  arr.push(now);
  HITS.set(k, arr);
  if (HITS.size > MAX_KEYS) { // buang entri tertua agar memori tidak membengkak
    for (const [kk, v] of HITS) { if (!v.length || now - v[v.length - 1] >= windowMs) HITS.delete(kk); }
    if (HITS.size > MAX_KEYS) HITS.delete(HITS.keys().next().value);
  }
  return true;
}
