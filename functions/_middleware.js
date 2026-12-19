// Middleware Galeri: memasang header keamanan dan nonce CSP pada semua halaman.
// Halaman galeri publik (tidak ada gerbang login); hak akses data diatur di API (functions/api).

import { securityHeaders, withHeaders, newNonce } from './_lib/headers.js';

export async function onRequest(ctx) {
  return guard(ctx.request, ctx.env, () => ctx.next());
}

function addNonce(res, nonce) {
  if (typeof HTMLRewriter === 'undefined') return res; // lingkungan uji Node
  return new HTMLRewriter()
    .on('script', { element(el) { if (!el.hasAttribute('src')) el.setAttribute('nonce', nonce); } })
    .transform(res);
}

export async function guard(request, env, next) {
  const url = new URL(request.url);
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return next(); // API memasang header sendiri
  const method = request.method.toUpperCase();
  const nonce = newNonce();
  const sec = securityHeaders({ nonce, env });
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Metode tidak diizinkan.', { status: 405, headers: { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8', ...sec } });
  }
  const res = await next();
  const html = (res.headers.get('content-type') || '').toLowerCase().startsWith('text/html');
  return withHeaders(html ? addNonce(res, nonce) : res, html ? { ...sec, 'cache-control': 'no-cache' } : sec);
}
