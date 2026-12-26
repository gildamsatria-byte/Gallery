// Uji API Galeri. Jalankan: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, LIMIT } from '../functions/api/[[path]].js';
import { guard } from '../functions/_middleware.js';
import { signSession, COOKIE, DEFAULT_CLIENT_ID, resetJwksCache } from '../functions/_lib/auth.js';
import { resetRateLimit } from '../functions/_lib/ratelimit.js';
import { resetSchemaCache, resetSecretCache } from '../functions/_lib/db.js';
import { sniffImage, imageSize } from '../functions/_lib/store.js';
import { makeD1 } from './d1shim.mjs';

const SECRET = 'rahasia-uji-yang-cukup-panjang-1234567890';
const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);
let env;

// PNG 3x2 piksel yang sah
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEklEQVR4nGP4z8DAwMDAwMAAAA0AAQ9sMS0AAAAASUVORK5CYII=', 'base64'));

test.beforeEach(() => {
  resetRateLimit(); resetSchemaCache(); resetJwksCache(); resetSecretCache();
  env = { SESSION_SECRET: SECRET, LOGIN_LOG_ENDPOINT: 'off', GALERI_DB: makeD1(), GALERI_ADMINS: 'admin@example.com' };
});

const cookieFor = async (email, name = 'Uji') => COOKIE + '=' + encodeURIComponent(await signSession({ email, name }, env, NOW));

async function call(path, { method, json, form, cookie, csrf = true, origin } = {}) {
  const m = method || (json !== undefined || form ? 'POST' : 'GET');
  const h = {};
  if (cookie) h.cookie = cookie;
  if (m === 'POST' && csrf) h['x-requested-with'] = 'galeri';
  if (origin) h.origin = origin;
  let body;
  if (json !== undefined) { h['content-type'] = 'application/json'; body = JSON.stringify(json); }
  if (form) body = form;
  const res = await handle(new Request('https://galeri.test/api/' + path, { method: m, headers: h, body }), env, { now: NOW });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : new Uint8Array(await res.arrayBuffer());
  return { status: res.status, json: data, headers: res.headers };
}

function kiriman(over = {}, { gambar = 3, model, model3d } = {}) {
  const meta = {
    judul: 'Rumah Tropis 2 Lantai', deskripsi: 'Rumah dengan teras lebar.', kategori: 'rumah', tags: ['Tropis', 'rumah minimalis'],
    lantai: 2, luas: 120.55, setuju: true, boleh_unduh: !!model,
    gambar: Array.from({ length: gambar }, (_, i) => ({ jenis: i === 0 ? '3d' : i === 1 ? 'denah' : 'tampak', label: 'G' + i })),
    ...over,
  };
  const f = new FormData();
  f.set('meta', JSON.stringify(meta));
  for (let i = 0; i < meta.gambar.length; i++) f.set('g' + i, new Blob([PNG], { type: 'image/png' }), 'g' + i + '.png');
  if (model) f.set('model', new Blob([model]), 'model.gz');
  if (model3d) f.set('model3d', new Blob([model3d]), 'model3d.gz');
  return f;
}

async function kirimDanSetujui(email = 'budi@example.com', over) {
  const c = await cookieFor(email, 'Budi');
  const r = await call('kirim', { form: kiriman(over), cookie: c });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const a = await call('moderasi/' + r.json.id, { json: { aksi: 'setujui' }, cookie: await cookieFor('admin@example.com') });
  assert.equal(a.status, 200, JSON.stringify(a.json));
  return r.json.id;
}

test('config publik tanpa login', async () => {
  const r = await call('config');
  assert.equal(r.status, 200);
  assert.equal(r.json.clientId, DEFAULT_CLIENT_ID);
  assert.equal(r.json.publik, true);
  assert.equal(r.json.siap, true);
});

test('tanpa database: gagal tertutup', async () => {
  env.GALERI_DB = undefined;
  assert.equal((await call('karya')).status, 503);
  env.SESSION_SECRET = '';
  assert.equal((await call('karya')).status, 503);
});

test('tanpa SESSION_SECRET: kunci acak dibuat sekali di D1 dan sesi tetap sah', async () => {
  env.SESSION_SECRET = '';
  assert.equal((await call('karya')).status, 200);
  const k = env.GALERI_DB.raw.prepare("SELECT v FROM pengaturan WHERE k = 'session_secret'").get().v;
  assert.equal(k.length, 64);
  const c = COOKIE + '=' + encodeURIComponent(await signSession({ email: 'budi@example.com', name: 'Budi' }, { SESSION_SECRET: k }, NOW));
  const me = await call('me', { cookie: c });
  assert.equal(me.status, 200);
  assert.equal(me.json.email, 'budi@example.com');
  // cookie yang ditandatangani kunci lain ditolak
  assert.equal((await call('me', { cookie: COOKIE + '=' + encodeURIComponent(await signSession({ email: 'budi@example.com' }, { SESSION_SECRET: SECRET }, NOW)) })).status, 401);
  resetSecretCache();
  assert.equal((await call('me', { cookie: c })).status, 200); // kunci yang sama dibaca ulang dari D1
});

test('kirim butuh login dan CSRF', async () => {
  assert.equal((await call('kirim', { form: kiriman() })).status, 401);
  const c = await cookieFor('budi@example.com');
  assert.equal((await call('kirim', { form: kiriman(), cookie: c, csrf: false })).status, 403);
  assert.equal((await call('kirim', { form: kiriman(), cookie: c, origin: 'https://jahat.example' })).status, 403);
});

test('karya baru menunggu moderasi: tidak tampil di galeri, terlihat oleh pemilik dan admin', async () => {
  const c = await cookieFor('budi@example.com', 'Budi');
  const r = await call('kirim', { form: kiriman(), cookie: c });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, 'pending');
  const id = r.json.id;

  assert.equal((await call('karya')).json.karya.length, 0);
  assert.equal((await call('karya/' + id)).status, 404);
  assert.equal((await call('karya/' + id + '/gambar/0')).status, 404);
  assert.equal((await call('karya/' + id, { cookie: await cookieFor('orang@lain.com') })).status, 404);

  const own = await call('karya/' + id, { cookie: c });
  assert.equal(own.status, 200);
  assert.equal(own.json.karya.status, 'pending');
  assert.equal(own.json.karya.gambar.length, 3);
  assert.deepEqual(own.json.karya.tags, ['tropis', 'rumah-minimalis']);
  assert.equal(own.json.karya.luas, 120.6);

  const saya = await call('saya', { cookie: c });
  assert.equal(saya.json.karya.length, 1);
  assert.equal(saya.json.karya[0].status, 'pending');

  const q = await call('moderasi', { cookie: await cookieFor('admin@example.com') });
  assert.equal(q.status, 200);
  assert.equal(q.json.karya.length, 1);
  assert.equal(q.json.karya[0].email, 'budi@example.com');
  assert.equal(q.json.jumlah.pending, 1);
});

test('hanya admin yang bisa memoderasi', async () => {
  const c = await cookieFor('budi@example.com');
  const r = await call('kirim', { form: kiriman(), cookie: c });
  assert.equal((await call('moderasi', { cookie: c })).status, 403);
  assert.equal((await call('moderasi/' + r.json.id, { json: { aksi: 'setujui' }, cookie: c })).status, 403);
  assert.equal((await call('moderasi')).status, 401);
});

test('disetujui: tampil publik dengan gambar; email penulis tidak pernah bocor', async () => {
  const id = await kirimDanSetujui();
  const list = await call('karya');
  assert.equal(list.json.karya.length, 1);
  const k = list.json.karya[0];
  assert.equal(k.id, id);
  assert.equal(k.penulis.nama, 'Budi');
  assert.equal(k.sampul.jenis, '3d');
  assert.equal(k.sampul.w, 3);
  assert.equal(k.sampul.h, 2);
  assert.ok(!JSON.stringify(list.json).includes('budi@example.com'));

  const d = await call('karya/' + id);
  assert.equal(d.status, 200);
  assert.ok(!JSON.stringify(d.json).includes('budi@example.com'));
  assert.equal(d.json.karya.status, undefined);
  assert.deepEqual(d.json.karya.gambar.map((g) => g.jenis), ['3d', 'denah', 'tampak']);

  const img = await call('karya/' + id + '/gambar/1');
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.match(img.headers.get('cache-control'), /public/);
  assert.deepEqual(Array.from(img.json), Array.from(PNG));
});

test('ditolak: tetap tersembunyi, pemilik melihat alasan', async () => {
  const c = await cookieFor('budi@example.com');
  const r = await call('kirim', { form: kiriman(), cookie: c });
  const a = await call('moderasi/' + r.json.id, { json: { aksi: 'tolak', alasan: 'Gambar denah kosong' }, cookie: await cookieFor('admin@example.com') });
  assert.equal(a.json.status, 'rejected');
  assert.equal((await call('karya')).json.karya.length, 0);
  const saya = await call('saya', { cookie: c });
  assert.equal(saya.json.karya[0].status, 'rejected');
  assert.equal(saya.json.karya[0].alasan, 'Gambar denah kosong');
});

test('turunkan karya yang sudah tayang', async () => {
  const id = await kirimDanSetujui();
  const adm = await cookieFor('admin@example.com');
  assert.equal((await call('moderasi/' + id, { json: { aksi: 'tolak' }, cookie: adm })).status, 409);
  assert.equal((await call('moderasi/' + id, { json: { aksi: 'turunkan', alasan: 'Laporan hak cipta' }, cookie: adm })).json.status, 'removed');
  assert.equal((await call('karya')).json.karya.length, 0);
  assert.equal((await call('karya/' + id + '/gambar/0')).status, 404);
});

test('validasi kiriman', async () => {
  const c = await cookieFor('budi@example.com');
  assert.equal((await call('kirim', { form: kiriman({ setuju: false }), cookie: c })).status, 400);
  assert.equal((await call('kirim', { form: kiriman({ judul: 'a' }), cookie: c })).status, 400);
  assert.equal((await call('kirim', { form: kiriman({ gambar: [] }), cookie: c })).status, 400);
  // berkas yang bukan gambar ditolak walau namanya .png
  const f = kiriman();
  f.set('g1', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'x.png');
  assert.equal((await call('kirim', { form: f, cookie: c })).status, 400);
  // gambar kurang dari yang dideklarasikan
  const f2 = kiriman(); f2.delete('g2');
  assert.equal((await call('kirim', { form: f2, cookie: c })).status, 400);
  assert.equal((await call('saya', { cookie: c })).json.karya.length, 0);
});

test('batas karya menunggu moderasi per pengguna', async () => {
  const c = await cookieFor('budi@example.com');
  for (let i = 0; i < LIMIT.pending; i++) assert.equal((await call('kirim', { form: kiriman(), cookie: c })).status, 200);
  assert.equal((await call('kirim', { form: kiriman(), cookie: c })).status, 429);
});

test('suka: butuh login, bisa dibatalkan, jumlah benar', async () => {
  const id = await kirimDanSetujui();
  assert.equal((await call('karya/' + id + '/suka', { json: {} })).status, 401);
  const a = await cookieFor('a@example.com'), b = await cookieFor('b@example.com');
  assert.equal((await call('karya/' + id + '/suka', { json: {}, cookie: a })).json.suka, 1);
  assert.equal((await call('karya/' + id + '/suka', { json: {}, cookie: b })).json.suka, 2);
  const r = await call('karya/' + id + '/suka', { json: {}, cookie: a });
  assert.equal(r.json.disukai, false);
  assert.equal(r.json.suka, 1);
  const l = await call('karya', { cookie: b });
  assert.equal(l.json.karya[0].disukai, true);
});

test('model: hanya bila diizinkan, butuh login, dikirim sebagai unduhan', async () => {
  const gz = Uint8Array.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3, 1, 2, 3]);
  const c = await cookieFor('budi@example.com');
  const r = await call('kirim', { form: kiriman({}, { model: gz }), cookie: c });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  await call('moderasi/' + r.json.id, { json: { aksi: 'setujui' }, cookie: await cookieFor('admin@example.com') });
  const d = await call('karya/' + r.json.id);
  assert.equal(d.json.karya.unduh, true);
  assert.equal((await call('karya/' + r.json.id + '/model')).status, 401);
  const m = await call('karya/' + r.json.id + '/model', { cookie: await cookieFor('x@example.com') });
  assert.equal(m.status, 200);
  assert.equal(m.headers.get('content-type'), 'application/octet-stream');
  assert.match(m.headers.get('content-disposition'), /attachment/);

  // tanpa izin unduh: model tidak disimpan
  const id2 = await kirimDanSetujui('c@example.com');
  assert.equal((await call('karya/' + id2 + '/model', { cookie: c })).status, 404);
});

test('izin unduh: hanya pemilik yang mengubah, langsung berlaku pada berkasnya', async () => {
  const gz = Uint8Array.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3, 1, 2, 3]);
  const c = await cookieFor('budi@example.com');
  const adm = await cookieFor('admin@example.com');
  const lain = await cookieFor('x@example.com');
  const id = (await call('kirim', { form: kiriman({}, { model: gz }), cookie: c })).json.id;
  await call('moderasi/' + id, { json: { aksi: 'setujui' }, cookie: adm });
  const ubah = (json, cookie) => call('karya/' + id + '/ubah', { json, cookie });
  const model = async (cookie) => (await call('karya/' + id + '/model', { cookie })).status;

  // mati: tautan langsung ditolak untuk siapa pun selain pemilik, dan karya tetap tayang
  const r = await ubah({ judul: 'Rumah Tropis 2 Lantai', boleh_unduh: false }, c);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, 'approved');
  assert.equal((await call('karya/' + id)).json.karya.unduh, false);
  assert.equal((await call('karya/' + id)).json.karya.ada_model, undefined);
  assert.equal((await call('karya/' + id, { cookie: c })).json.karya.ada_model, true);
  assert.equal(await model(), 404);
  assert.equal(await model(lain), 404);
  assert.equal(await model(adm), 404);
  assert.equal(await model(c), 200);

  // orang lain dan admin tidak bisa menyalakannya; ubah isi tidak mengubah izin
  assert.equal((await ubah({ boleh_unduh: true }, lain)).status, 403);
  assert.equal((await ubah({ boleh_unduh: true }, adm)).status, 403);
  assert.equal((await ubah({ boleh_unduh: 1 }, c)).status, 400);
  assert.equal((await ubah({ judul: 'Judul Admin' }, adm)).status, 200);
  assert.equal(await model(lain), 404);

  // nyala lagi oleh pemilik; mengganti isi sekaligus tetap ditinjau ulang
  assert.equal((await ubah({ boleh_unduh: true }, c)).json.status, 'approved');
  assert.equal(await model(lain), 200);
  assert.equal((await ubah({ judul: 'Judul Baru', boleh_unduh: false }, c)).json.status, 'pending');
  await call('moderasi/' + id, { json: { aksi: 'setujui' }, cookie: adm });
  assert.equal(await model(lain), 404);

  // karya yang dikirim tanpa izin tidak punya berkas untuk dibagikan
  const id2 = await kirimDanSetujui('budi@example.com');
  assert.equal((await call('karya/' + id2 + '/ubah', { json: { boleh_unduh: true }, cookie: c })).status, 400);
});

test('hapus: pemilik dan admin saja, berkas ikut terhapus', async () => {
  const id = await kirimDanSetujui();
  assert.equal((await call('karya/' + id + '/hapus', { json: {}, cookie: await cookieFor('orang@lain.com') })).status, 403);
  assert.equal((await call('karya/' + id + '/hapus', { json: {}, cookie: await cookieFor('budi@example.com') })).status, 200);
  assert.equal((await call('karya/' + id)).status, 404);
  const n = env.GALERI_DB.raw.prepare('SELECT COUNT(*) AS n FROM berkas').get().n;
  assert.equal(n, 0);
});

test('cari, filter kategori, dan halaman penulis', async () => {
  await kirimDanSetujui('budi@example.com', { judul: 'Villa Bambu', kategori: 'villa', tags: ['bambu'] });
  await kirimDanSetujui('sari@example.com', { judul: 'Ruko Tiga Lantai', kategori: 'ruko' });
  assert.equal((await call('karya?q=bambu')).json.karya.length, 1);
  assert.equal((await call('karya?q=100%25')).json.karya.length, 0);
  assert.equal((await call('karya?kategori=ruko')).json.karya[0].judul, 'Ruko Tiga Lantai');
  const all = await call('karya');
  const pid = all.json.karya.find((k) => k.judul === 'Villa Bambu').penulis.id;
  const p = await call('karya?penulis=' + encodeURIComponent(pid));
  assert.equal(p.json.karya.length, 1);
  assert.equal(p.json.penulis.id, pid);
});

test('mode tertutup (GALERI_PUBLIC=0): galeri butuh login', async () => {
  const id = await kirimDanSetujui();
  env.GALERI_PUBLIC = '0';
  assert.equal((await call('karya')).status, 401);
  assert.equal((await call('karya/' + id)).status, 404);
  assert.equal((await call('karya', { cookie: await cookieFor('x@example.com') })).json.karya.length, 1);
});

test('middleware: header keamanan dan CSP pada halaman, POST ditolak', async () => {
  const next = async () => new Response('<html><script>1</script></html>', { headers: { 'content-type': 'text/html' } });
  const r = await guard(new Request('https://galeri.test/'), env, next);
  assert.match(r.headers.get('content-security-policy'), /script-src 'self' 'nonce-/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('cross-origin-opener-policy'), 'unsafe-none');
  assert.equal((await guard(new Request('https://galeri.test/', { method: 'POST' }), env, next)).status, 405);
});

test('pengenal jenis dan ukuran gambar', () => {
  assert.equal(sniffImage(PNG), 'image/png');
  assert.deepEqual(imageSize(PNG, 'image/png'), { w: 3, h: 2 });
  assert.equal(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">')), null);
});

test('model 3D interaktif: disimpan, tampil di detail, disajikan, dan ikut terhapus', async () => {
  const gz = Uint8Array.from([0x1f, 0x8b, 8, 0, 1, 2, 3, 4]);
  const c = await cookieFor('budi@example.com', 'Budi');
  // berkas bukan gzip ditolak
  assert.equal((await call('kirim', { form: kiriman({}, { model3d: Uint8Array.from([1, 2, 3]) }), cookie: c })).status, 400);
  const r = await call('kirim', { form: kiriman({}, { model3d: gz }), cookie: c });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const id = r.json.id;
  // belum disetujui: publik tidak bisa mengambil
  assert.equal((await call('karya/' + id + '/model3d')).status, 404);
  await call('moderasi/' + id, { json: { aksi: 'setujui' }, cookie: await cookieFor('admin@example.com') });
  const d = await call('karya/' + id);
  assert.equal(d.json.karya.model3d, '/api/karya/' + id + '/model3d');
  const m = await call('karya/' + id + '/model3d');
  assert.equal(m.status, 200);
  assert.deepEqual(Array.from(m.json), Array.from(gz));
  // karya tanpa model 3D: tidak ada tautan
  const id2 = await kirimDanSetujui('ani@example.com');
  assert.equal((await call('karya/' + id2)).json.karya.model3d, undefined);
  assert.equal((await call('karya/' + id2 + '/model3d')).status, 404);
  // hapus
  assert.equal((await call('karya/' + id + '/hapus', { json: {}, cookie: c })).status, 200);
  assert.equal((await call('karya/' + id + '/model3d')).status, 404);
});

test('ubah oleh admin: isi berganti, tetap tayang, kolom yang tidak dikirim tidak berubah', async () => {
  const id = await kirimDanSetujui();
  const adm = await cookieFor('admin@example.com');
  const r = await call('karya/' + id + '/ubah', { json: { judul: 'Rumah 1 Lantai + Mezanin', lantai: 1, tags: ['Dua Kamar', 'dua kamar'] }, cookie: adm });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, 'approved');
  const k = (await call('karya/' + id)).json.karya;
  assert.equal(k.judul, 'Rumah 1 Lantai + Mezanin');
  assert.equal(k.lantai, 1);
  assert.deepEqual(k.tags, ['dua-kamar']);
  assert.equal(k.deskripsi, 'Rumah dengan teras lebar.');
  assert.equal(k.kategori, 'rumah');
  assert.equal(k.penulis.nama, 'Budi');
});

test('ubah oleh pemilik biasa: kembali menunggu moderasi', async () => {
  const id = await kirimDanSetujui();
  const c = await cookieFor('budi@example.com');
  assert.equal((await call('karya/' + id + '/ubah', { json: { judul: 'Judul Baru' }, cookie: c })).json.status, 'pending');
  assert.equal((await call('karya')).json.karya.length, 0);
  assert.equal((await call('karya/' + id)).status, 404);
  assert.equal((await call('karya/' + id, { cookie: c })).json.karya.judul, 'Judul Baru');
});

test('ubah: hak akses dan validasi', async () => {
  const id = await kirimDanSetujui();
  const c = await cookieFor('budi@example.com'), adm = await cookieFor('admin@example.com');
  const u = (json, cookie, over) => call('karya/' + id + '/ubah', { json, cookie, ...over });
  assert.equal((await u({ judul: 'Diganti' })).status, 401);
  assert.equal((await u({ judul: 'Diganti' }, await cookieFor('orang@lain.com'))).status, 403);
  assert.equal((await u({ judul: 'Diganti' }, adm, { csrf: false })).status, 403);
  assert.equal((await u({ judul: 'a' }, adm)).status, 400);
  assert.equal((await u({ kategori: 'kapal' }, adm)).status, 400);
  assert.equal((await call('karya/' + id)).json.karya.judul, 'Rumah Tropis 2 Lantai');
  // karya yang diturunkan moderator tidak bisa dihidupkan lagi oleh pemiliknya
  await call('moderasi/' + id, { json: { aksi: 'turunkan', alasan: 'x' }, cookie: adm });
  assert.equal((await u({ judul: 'Diganti' }, c)).status, 403);
  assert.equal((await u({ judul: 'Diganti' }, adm)).json.status, 'removed');
});

test('urutan daftar: terbaru, terlama, like terbanyak', async () => {
  const ids = [];
  for (const [i, suka] of [[0, 1], [1, 5], [2, 0]]) {
    const id = await kirimDanSetujui('budi@example.com', { judul: 'Rumah ' + i });
    await env.GALERI_DB.prepare('UPDATE karya SET tayang = ?, suka = ? WHERE id = ?').bind(NOW + i * 1000, suka, id).run();
    ids.push(id);
  }
  const urut = async (u) => (await call('karya' + u)).json.karya.map((k) => ids.indexOf(k.id));
  assert.deepEqual(await urut(''), [2, 1, 0]);
  assert.deepEqual(await urut('?urut=terbaru'), [2, 1, 0]);
  assert.deepEqual(await urut('?urut=terlama'), [0, 1, 2]);
  assert.deepEqual(await urut('?urut=populer'), [1, 0, 2]);
  assert.deepEqual(await urut('?urut=toString'), [2, 1, 0]);
});
