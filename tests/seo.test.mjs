// Uji SEO sisi server: judul, canonical, JSON-LD, isi awal halaman, peta situs, robots.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handle } from '../functions/api/[[path]].js';
import { guard } from '../functions/_middleware.js';
import { sitemapXml, ringkasKarya, ldJson } from '../functions/_lib/seo.js';
import { signSession, COOKIE, resetJwksCache } from '../functions/_lib/auth.js';
import { resetRateLimit } from '../functions/_lib/ratelimit.js';
import { resetSchemaCache, resetSecretCache } from '../functions/_lib/db.js';
import { makeD1 } from './d1shim.mjs';

const SECRET = 'rahasia-uji-yang-cukup-panjang-1234567890';
const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEklEQVR4nGP4z8DAwMDAwMAAAA0AAQ9sMS0AAAAASUVORK5CYII=', 'base64'));
const INDEX = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const KARYA = readFileSync(new URL('../karya.html', import.meta.url), 'utf8');
let env;

test.beforeEach(() => {
  resetRateLimit(); resetSchemaCache(); resetJwksCache(); resetSecretCache();
  env = { SESSION_SECRET: SECRET, LOGIN_LOG_ENDPOINT: 'off', GALERI_DB: makeD1(), GALERI_ADMINS: 'admin@example.com' };
});

const cookieFor = async (email, name = 'Uji') => COOKIE + '=' + encodeURIComponent(await signSession({ email, name }, env, NOW));
async function api(path, { form, json, cookie }) {
  const h = { 'x-requested-with': 'galeri', cookie };
  if (json) h['content-type'] = 'application/json';
  return (await handle(new Request('https://galeri.test/api/' + path, { method: 'POST', headers: h, body: form || JSON.stringify(json) }), env, { now: NOW })).json();
}
async function kirim({ judul = 'Rumah Tipe 36 <Minimalis>', setujui = true, kategori = 'rumah' } = {}) {
  const meta = {
    judul, deskripsi: 'Teras depan lebar.', kategori, tags: ['tipe-36'], lantai: 1, luas: 36, setuju: true,
    gambar: [{ jenis: '3d', label: '3D' }, { jenis: 'denah', label: 'Denah Lantai 1' }, { jenis: 'tampak', label: 'Tampak Depan' }],
  };
  const f = new FormData();
  f.set('meta', JSON.stringify(meta));
  for (let i = 0; i < 3; i++) f.set('g' + i, new Blob([PNG], { type: 'image/png' }), 'g.png');
  const r = await api('kirim', { form: f, cookie: await cookieFor('budi@example.com', 'Budi') });
  if (setujui) await api('moderasi/' + r.id, { json: { aksi: 'setujui' }, cookie: await cookieFor('admin@example.com') });
  return r.id;
}
const page = (html) => async () => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
const get = (path, html) => guard(new Request('https://galeri.test' + path), env, page(html));

test('HTML statis beranda sudah memuat kata kunci, H1, dan canonical', () => {
  assert.match(INDEX, /<title>Kumpulan Denah Rumah Tinggal/);
  assert.match(INDEX, /<h1>Kumpulan Denah Rumah Tinggal<\/h1>/);
  assert.match(INDEX, /<link rel="canonical" href="https:\/\/galeri.octonaut.id\/">/);
  assert.match(INDEX, /name="description" content="Kumpulan denah rumah tinggal/);
});

test('beranda: judul, deskripsi, JSON-LD, og:image, dan daftar karya dari server', async () => {
  const id = await kirim();
  await kirim({ judul: 'Belum tayang', setujui: false });
  const r = await get('/', INDEX);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.equal((html.match(/<title>/g) || []).length, 1);
  assert.match(html, /<title>Kumpulan Denah Rumah Tinggal, 3D &amp; Tampak \| Galeri Octopus<\/title>/);
  assert.match(html, /<h1>Kumpulan Denah Rumah Tinggal<\/h1>/);
  assert.match(html, new RegExp('og:image" content="https://galeri.octonaut.id/api/karya/' + id + '/gambar/0"'));
  assert.match(html, /"@type":"WebSite"/);
  assert.match(html, /"@type":"ItemList"/);
  assert.match(html, new RegExp('href="/karya\\?id=' + id + '"'));
  assert.match(html, /alt="Model 3D Rumah Tipe 36 &lt;Minimalis&gt;"/);
  assert.doesNotMatch(html, /Belum tayang/);
  assert.doesNotMatch(html, /<Minimalis>/); // judul di-escape
  assert.doesNotMatch(html, /name="robots"/);
  assert.match(r.headers.get('content-security-policy'), /nonce-/);
});

test('beranda: kategori diindeks dengan canonical sendiri, pencarian dan urutan tidak', async () => {
  await kirim();
  let html = await (await get('/?kategori=rumah', INDEX)).text();
  assert.match(html, /<link rel="canonical" href="https:\/\/galeri.octonaut.id\/\?kategori=rumah">/);
  assert.match(html, /<h1>Denah Rumah Tinggal<\/h1>/);
  assert.doesNotMatch(html, /name="robots"/);
  html = await (await get('/?kategori=villa', INDEX)).text();
  assert.match(html, /name="robots" content="noindex, follow"/); // kategori kosong
  html = await (await get('/?q=tipe', INDEX)).text();
  assert.match(html, /name="robots" content="noindex, follow"/);
  assert.doesNotMatch(html, /<h1>/);
  for (const u of ['populer', 'terlama']) {
    html = await (await get('/?urut=' + u, INDEX)).text();
    assert.match(html, /name="robots" content="noindex, follow"/);
  }
});

test('detail karya: judul unik, canonical, JSON-LD CreativeWork, alt gambar', async () => {
  const id = await kirim();
  const r = await get('/karya?id=' + id, KARYA);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<title>Denah Rumah Tipe 36 &lt;Minimalis&gt; \| Galeri Octopus<\/title>/);
  assert.match(html, new RegExp('<link rel="canonical" href="https://galeri.octonaut.id/karya\\?id=' + id + '">'));
  assert.match(html, /name="description" content="Rumah Tipe 36 &lt;Minimalis&gt;: denah rumah tinggal 1 lantai, luas 36 m²/);
  assert.match(html, /<p class="desc">Teras depan lebar\.<\/p>/); // keterangan lengkap ada di HTML awal
  assert.match(html, /"@type":"CreativeWork"/);
  assert.match(html, /"@type":"BreadcrumbList"/);
  assert.match(html, /\\u003cMinimalis\\u003e/); // JSON-LD aman di dalam <script>
  assert.match(html, /alt="Denah Lantai 1 Rumah Tipe 36 &lt;Minimalis&gt;"/);
  assert.match(html, /<h1>Rumah Tipe 36 &lt;Minimalis&gt;<\/h1>/);
});

test('detail karya: tidak ada = 404 noindex, belum tayang = noindex tanpa isi', async () => {
  let r = await get('/karya?id=tidakada', KARYA);
  assert.equal(r.status, 404);
  assert.match(await r.text(), /noindex/);
  const id = await kirim({ setujui: false });
  r = await get('/karya?id=' + id, KARYA);
  assert.equal(r.status, 200); // pemilik masih bisa membuka lewat JavaScript
  const html = await r.text();
  assert.match(html, /noindex/);
  assert.doesNotMatch(html, /Minimalis/);
});

test('galeri tertutup (GALERI_PUBLIC=0): tidak ada isi karya di HTML', async () => {
  await kirim();
  env.GALERI_PUBLIC = '0';
  const html = await (await get('/', INDEX)).text();
  assert.doesNotMatch(html, /Minimalis/);
  assert.match(await sitemapXml(env), /<loc>https:\/\/galeri.octonaut.id\/<\/loc>/);
  assert.doesNotMatch(await sitemapXml(env), /karya\?id/);
});

test('basis data gagal: halaman statis tetap dikirim', async () => {
  env.GALERI_DB = { prepare() { throw new Error('rusak'); }, batch() { throw new Error('rusak'); } };
  const r = await get('/', INDEX);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /<h1>Kumpulan Denah Rumah Tinggal<\/h1>/);
});

test('peta situs: beranda, kategori, karya tayang, dan gambar', async () => {
  const id = await kirim();
  const hid = await kirim({ setujui: false, judul: 'Rahasia' });
  const xml = await sitemapXml(env);
  assert.match(xml, /<loc>https:\/\/galeri.octonaut.id\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/galeri.octonaut.id\/\?kategori=rumah<\/loc>/);
  assert.match(xml, new RegExp('<loc>https://galeri.octonaut.id/karya\\?id=' + id + '</loc><lastmod>2026-12-19</lastmod>'));
  assert.match(xml, new RegExp('<image:loc>https://galeri.octonaut.id/api/karya/' + id + '/gambar/1</image:loc>'));
  assert.doesNotMatch(xml, new RegExp(hid));
});

test('robots.txt mengizinkan gambar karya dan menunjuk peta situs', () => {
  const robots = readFileSync(new URL('../robots.txt', import.meta.url), 'utf8');
  assert.match(robots, /^Allow: \/api\/karya\/\*\/gambar\/$/m);
  assert.match(robots, /^Sitemap: https:\/\/galeri.octonaut.id\/sitemap.xml$/m);
});

test('ringkasan dan JSON-LD aman', () => {
  assert.equal(ringkasKarya({ judul: 'Rumah A', kategori: 'rumah', lantai: 2, luas: 120.55 }), 'Rumah A: denah rumah tinggal 2 lantai, luas 120,6 m², lengkap dengan model 3D, denah tiap lantai, dan tampak.');
  assert.equal(ringkasKarya({ judul: 'Rumah A', kategori: 'rumah', lantai: 1, luas: 36, deskripsi: 'Dua kamar tidur.' }), 'Rumah A: denah rumah tinggal 1 lantai, luas 36 m². Dua kamar tidur.');
  assert.ok(ringkasKarya({ judul: 'X', kategori: 'rumah', deskripsi: 'kata '.repeat(100) }).length <= 158);
  assert.equal(ldJson({ a: '</script>' }), '{"a":"\\u003c/script\\u003e"}');
});

test('aset diberi versi dan selalu dicek ulang', async () => {
  assert.match(INDEX, /\/assets\/beranda\.js\?v=\d+"/);
  assert.match(KARYA, /\/assets\/galeri\.css\?v=\d+"/);
  const r = await guard(new Request('https://galeri.test/assets/beranda.js?v=2'), env, async () => new Response('x', { headers: { 'content-type': 'text/javascript' } }));
  assert.equal(r.headers.get('cache-control'), 'no-cache');
});

test('tanggal posting tampil di kartu beranda dan halaman karya, juga di JSON-LD', async () => {
  const id = await kirim();
  let html = await (await get('/', INDEX)).text();
  assert.match(html, /<div class="d"><time datetime="2026-12-19T12:00:00.000Z">19 Des 2026<\/time><\/div>/);
  assert.match(html, /"datePublished":"2026-12-19T12:00:00.000Z"/);
  assert.match(html, /"@type":"ListItem","position":1,"item":\{"@type":"CreativeWork"/);
  html = await (await get('/karya?id=' + id, KARYA)).text();
  assert.match(html, /<dt>Tanggal tayang<\/dt><dd><time datetime="2026-12-19T12:00:00.000Z">19 Des 2026<\/time><\/dd>/);
  assert.match(html, /<meta property="article:published_time" content="2026-12-19T12:00:00.000Z">/);
  assert.match(html, /<meta name="author" content="Budi">/);
  assert.match(html, /adalah desain rumah tinggal 1 lantai dengan luas ruang 36 m² karya Budi/);
  assert.match(html, /Diposting di Galeri Desain Octopus pada 19 Des 2026\./);
});

test('beranda: tanya jawab tampil dan sama dengan FAQPage JSON-LD', async () => {
  await kirim();
  let html = await (await get('/', INDEX)).text();
  assert.match(html, /<section class="faq"[^>]*><h2 id="faq-judul">Tanya jawab<\/h2><h3>Apa isi Galeri Desain Octopus\?<\/h3>/);
  assert.match(html, /"@type":"FAQPage"/);
  html = await (await get('/?kategori=rumah', INDEX)).text();
  assert.doesNotMatch(html, /FAQPage/);
});

test('llms.txt berisi ringkasan dan karya tayang saja', async () => {
  const { llmsTxt } = await import('../functions/_lib/seo.js');
  const id = await kirim();
  await kirim({ setujui: false, judul: 'Rahasia' });
  const txt = await llmsTxt(env);
  assert.match(txt, /^# Galeri Desain Octopus\n/);
  assert.match(txt, new RegExp('- \\[Rumah Tipe 36 <Minimalis>\\]\\(https://galeri.octonaut.id/karya\\?id=' + id + '\\): Rumah tinggal, 1 lantai, 36 m², karya Budi, diposting 2026-12-19'));
  assert.doesNotMatch(txt, /Rahasia/);
  assert.match(txt, /## Tanya jawab/);
});

test('robots.txt mengizinkan crawler AI dan mesin pencari', () => {
  const robots = readFileSync(new URL('../robots.txt', import.meta.url), 'utf8');
  for (const ua of ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'Google-Extended', 'ClaudeBot', 'PerplexityBot', 'Bingbot']) {
    assert.match(robots, new RegExp('^User-agent: ' + ua + '$', 'm'));
  }
  assert.doesNotMatch(robots, /^Disallow: \/$/m);
});
