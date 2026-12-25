// Uji pesan ke pemilik karya: hak akses, kerahasiaan email, batas kirim, blokir, dan laporan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../functions/api/[[path]].js';
import { LIMIT_PESAN, namaAman } from '../functions/_lib/pesan.js';
import { signSession, COOKIE } from '../functions/_lib/auth.js';
import { resetRateLimit } from '../functions/_lib/ratelimit.js';
import { resetSchemaCache, resetSecretCache, ensureSchema } from '../functions/_lib/db.js';
import { makeD1 } from './d1shim.mjs';

const SECRET = 'rahasia-uji-yang-cukup-panjang-1234567890';
const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);
const BUDI = 'budi@example.com', SARI = 'sari@example.com', ORANG = 'orang@lain.com', ADMIN = 'admin@example.com';
let env, now;

test.beforeEach(async () => {
  resetRateLimit(); resetSchemaCache(); resetSecretCache();
  now = NOW;
  env = { SESSION_SECRET: SECRET, LOGIN_LOG_ENDPOINT: 'off', GALERI_DB: makeD1(), GALERI_ADMINS: ADMIN };
  await ensureSchema(env.GALERI_DB);
  for (let i = 1; i <= 12; i++) karya('k' + i);
});

function karya(id, status = 'approved') {
  env.GALERI_DB.raw.prepare('INSERT INTO karya (id, author_email, author_id, author_name, judul, status, dibuat, tayang) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, BUDI, 'aid', 'Budi', 'Rumah ' + id, status, NOW, NOW);
}

async function call(path, email, json, { csrf = true } = {}) {
  const h = {};
  if (email) h.cookie = COOKIE + '=' + encodeURIComponent(await signSession({ email, name: email.split('@')[0].toUpperCase() }, env, now));
  if (json && csrf) h['x-requested-with'] = 'galeri';
  const res = await handle(new Request('https://galeri.test/api/' + path, { method: json ? 'POST' : 'GET', headers: h, body: json && JSON.stringify(json) }), env, { now });
  const text = await res.text();
  // Tidak satu pun respons boleh memuat alamat email siapa pun.
  if (path !== 'me') assert.ok(!/@(example|lain)\.com/.test(text), path + ': ' + text);
  return { status: res.status, json: JSON.parse(text) };
}
const hubungi = (email, isi = 'Halo, saya tertarik.', id = 'k1') => call('karya/' + id + '/hubungi', email, { isi });

test('percakapan dua arah dengan tanda belum dibaca, tanpa email', async () => {
  const r = await hubungi(SARI);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const id = r.json.percakapan;
  assert.equal((await call('pesan/jumlah', BUDI)).json.belum, 1);
  assert.equal((await call('pesan/jumlah', SARI)).json.belum, 0);

  const kotak = (await call('pesan', BUDI)).json.percakapan;
  assert.equal(kotak.length, 1);
  assert.equal(kotak[0].lawan, 'SARI');
  assert.equal(kotak[0].belum, 1);
  assert.equal(kotak[0].dariSaya, false);

  const isi = (await call('pesan/' + id, BUDI)).json;
  assert.deepEqual(isi.pesan.map((m) => [m.saya, m.isi]), [[false, 'Halo, saya tertarik.']]);
  assert.equal((await call('pesan/jumlah', BUDI)).json.belum, 1); // membaca lewat GET tidak mengubah data
  await call('pesan/' + id + '/baca', BUDI, { sampai: isi.pesan[0].id });
  assert.equal((await call('pesan/jumlah', BUDI)).json.belum, 0);

  assert.equal((await call('pesan/' + id, BUDI, { isi: 'Silakan, lahannya berapa?' })).status, 200);
  assert.equal((await call('pesan/jumlah', SARI)).json.belum, 1);
  const s = (await call('pesan/' + id, SARI)).json;
  assert.equal(s.lawan, 'Budi');
  assert.deepEqual(s.pesan.map((m) => m.saya), [true, false]);
  // pesan kedua untuk karya yang sama masuk ke percakapan yang sama
  assert.equal((await hubungi(SARI, 'Lahannya 8x12')).json.percakapan, id);
});

test('hanya dua pihak yang bisa membuka percakapan; admin pun tidak', async () => {
  const id = (await hubungi(SARI)).json.percakapan;
  for (const e of [ORANG, ADMIN]) {
    assert.equal((await call('pesan/' + id, e)).status, 404);
    assert.equal((await call('pesan/' + id, e, { isi: 'x' })).status, 404);
    for (const [aksi, b] of [['baca', { sampai: 1 }], ['blokir', { blokir: true }], ['lapor', { alasan: 'spam' }]]) assert.equal((await call('pesan/' + id + '/' + aksi, e, b)).status, 404);
    assert.equal((await call('pesan', e)).json.percakapan.length, 0);
    assert.equal((await call('pesan/jumlah', e)).json.belum, 0);
  }
  for (const p of ['pesan', 'pesan/jumlah', 'pesan/' + id]) assert.equal((await call(p)).status, 401);
  assert.equal((await hubungi(null)).status, 401);
  assert.equal((await call('karya/k1/hubungi', SARI, { isi: 'x' }, { csrf: false })).status, 403);
});

test('tidak bisa menghubungi diri sendiri atau karya yang belum tayang; isi divalidasi', async () => {
  karya('tunda', 'pending');
  assert.equal((await hubungi(BUDI)).status, 400);
  assert.equal((await hubungi(SARI, 'halo', 'tunda')).status, 404);
  assert.equal((await hubungi(ADMIN, 'halo', 'tunda')).status, 404);
  assert.equal((await hubungi(SARI, 'halo', 'takada')).status, 404);
  assert.equal((await hubungi(SARI, '   ')).status, 400);
  assert.equal((await hubungi(SARI, 'a'.repeat(LIMIT_PESAN.isi + 1))).status, 400);
  assert.equal((await hubungi(SARI, { a: 1 })).status, 400);
  assert.equal((await call('pesan', SARI)).json.percakapan.length, 0);
});

test('batas: 3 pesan sebelum dibalas, percakapan baru dan pesan per hari', async () => {
  const id = (await hubungi(SARI)).json.percakapan;
  assert.equal((await call('pesan/' + id, SARI, { isi: '2' })).status, 200);
  assert.equal((await hubungi(SARI, '3')).status, 200);
  assert.equal((await call('pesan/' + id, SARI, { isi: '4' })).status, 429);
  assert.equal((await hubungi(SARI, '4')).status, 429);
  await call('pesan/' + id, BUDI, { isi: 'ya' });
  assert.equal((await call('pesan/' + id, SARI, { isi: '4' })).status, 200);

  for (let i = 2; i <= LIMIT_PESAN.percakapanBaru; i++) assert.equal((await hubungi(SARI, 'hai', 'k' + i)).status, 200);
  assert.equal((await hubungi(SARI, 'hai', 'k11')).status, 429);
  now += 86400001;
  assert.equal((await hubungi(SARI, 'hai', 'k11')).status, 200);

  const ins = env.GALERI_DB.raw.prepare("INSERT INTO pesan (percakapan_id, dari, pengirim_email, isi, dibuat) VALUES (?, 'pemilik', ?, 'x', ?)");
  for (let i = 0; i < LIMIT_PESAN.perHari; i++) ins.run(id, BUDI, now);
  assert.equal((await call('pesan/' + id, BUDI, { isi: 'lagi' })).status, 429);
});

test('blokir berlaku dua arah dan untuk semua karya, bisa dibuka lagi hanya oleh pemblokir', async () => {
  const id = (await hubungi(SARI)).json.percakapan;
  assert.equal((await call('pesan/' + id + '/blokir', BUDI, { blokir: true })).json.sayaBlokir, true);
  assert.equal((await call('pesan/' + id, SARI, { isi: 'x' })).status, 403);
  assert.equal((await hubungi(SARI, 'x', 'k2')).status, 403);
  assert.equal((await call('pesan/' + id, BUDI, { isi: 'x' })).status, 403);
  assert.equal((await call('pesan/' + id, SARI)).json.sayaBlokir, false);
  await call('pesan/' + id + '/blokir', SARI, { blokir: false });
  assert.equal((await call('pesan/' + id, SARI, { isi: 'x' })).status, 403);
  await call('pesan/' + id + '/blokir', BUDI, { blokir: false });
  assert.equal((await call('pesan/' + id, SARI, { isi: 'x' })).status, 200);
});

test('laporan: admin melihat salinan, bisa melarang dan memulihkan pengirim', async () => {
  const id = (await hubungi(SARI, 'pesan mengganggu')).json.percakapan;
  assert.equal((await call('pesan/' + id + '/lapor', BUDI, { alasan: '' })).status, 400);
  assert.equal((await call('pesan/' + id + '/lapor', BUDI, { alasan: 'Spam' })).status, 200);
  assert.equal((await call('pesan/' + id + '/lapor', BUDI, { alasan: 'Spam' })).status, 409);
  await call('pesan/' + id, BUDI, { isi: 'setelah laporan' });
  for (const e of [BUDI, SARI, ORANG]) assert.equal((await call('laporan', e)).status, 403);
  assert.equal((await call('laporan')).status, 401);

  const l = (await call('laporan', ADMIN)).json.laporan[0];
  assert.equal(l.terlapor, 'SARI');
  assert.deepEqual(l.pesan.map((m) => m.isi), ['pesan mengganggu']); // hanya salinan saat dilaporkan
  assert.equal((await call('laporan/' + l.id, SARI, { aksi: 'pulihkan' })).status, 403);
  assert.equal((await call('laporan/' + l.id, ADMIN, { aksi: 'larang' })).status, 200);
  assert.equal((await call('pesan/' + id, SARI, { isi: 'x' })).status, 403);
  assert.equal((await hubungi(SARI, 'x', 'k2')).status, 403);
  assert.equal((await call('laporan', ADMIN)).json.laporan[0].dilarang, true);
  await call('laporan/' + l.id, ADMIN, { aksi: 'pulihkan' });
  assert.equal((await call('pesan/' + id, SARI, { isi: 'x' })).status, 200);
});

test('nama yang berisi alamat email tidak diteruskan', () => {
  assert.equal(namaAman('budi@gmail.com'), 'Pengguna galeri');
  assert.equal(namaAman(''), 'Pengguna galeri');
  assert.equal(namaAman('Budi'), 'Budi');
});
