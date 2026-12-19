// Header keamanan untuk semua respons Galeri. CSP bernonce: skrip inline hanya boleh bila diberi nonce
// oleh middleware. Galeri hanya memakai layanan luar Google Sign-In.

export function buildCsp(nonce) {
  return [
    "default-src 'self'",
    "script-src 'self' 'nonce-" + nonce + "' https://accounts.google.com/gsi/client",
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    "img-src 'self' data: blob: https://*.googleusercontent.com",
    "connect-src 'self' https://accounts.google.com/gsi/",
    'frame-src https://accounts.google.com/gsi/',
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function newNonce() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  let s = '';
  b.forEach((c) => { s += String.fromCharCode(c); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Header untuk setiap respons. `csp` dilewati untuk API (JSON) dan berkas gambar. */
export function securityHeaders({ nonce, csp = true, env } = {}) {
  const h = {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    // unsafe-none: halaman /kirim dibuka LiteBIM sebagai jendela baru dan perlu tetap terhubung
    // ke LiteBIM (window.opener) untuk menerima gambar lewat postMessage. Asal pesan selalu dicek.
    'cross-origin-opener-policy': 'unsafe-none',
    'strict-transport-security': 'max-age=31536000; includeSubDomains',
  };
  if (csp && nonce) {
    const name = env && env.CSP_REPORT_ONLY === '1' ? 'content-security-policy-report-only' : 'content-security-policy';
    h[name] = buildCsp(nonce);
  }
  return h;
}

export function withHeaders(res, extra) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(extra)) out.headers.set(k, v);
  return out;
}
