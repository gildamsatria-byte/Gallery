// Middleware Galeri: memasang header keamanan dan nonce CSP pada semua halaman.
// Halaman galeri publik (tidak ada gerbang login); hak akses data diatur di API (functions/api).

import { securityHeaders, withHeaders, newNonce } from './_lib/headers.js';
import { seoRoute, inject } from './_lib/seo.js';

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
  let res = await next();
  const html = (res.headers.get('content-type') || '').toLowerCase().startsWith('text/html');
  if (html && res.ok) res = await withSeo(res, url, env);
  // Aset (JS/CSS) selalu dicek ulang ke server (murah lewat ETag), supaya browser tidak memakai versi lama
  // yang tidak cocok dengan HTML baru.
  const extra = html || url.pathname.startsWith('/assets/') ? { ...sec, 'cache-control': 'no-cache' } : sec;
  return withHeaders(html ? addNonce(res, nonce) : res, extra);
}

// Judul, deskripsi, canonical, Open Graph, JSON-LD, dan isi awal <main> untuk mesin pencari.
// Bila basis data gagal dibaca, halaman statis dikirim apa adanya (berisi teks SEO bawaan).
async function withSeo(res, url, env) {
  const render = seoRoute(url.pathname);
  if (!render) return res;
  let seo;
  try { seo = await render(url, env); } catch (e) { return res; }
  const html = inject(await res.text(), seo);
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  headers.delete('etag');
  return new Response(html, { status: seo.status || res.status, headers });
}
