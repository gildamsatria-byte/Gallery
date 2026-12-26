// API Galeri Octonaut (Cloudflare Pages Functions).
//
// Publik (bila GALERI_PUBLIC bukan "0"):
//   GET  /api/config                 client ID Google + mode publik
//   GET  /api/karya                  daftar karya yang sudah disetujui (?urut=terbaru|terlama|populer&q=&kategori=&penulis=&hal=)
//   GET  /api/karya/:id              detail karya (yang belum disetujui hanya untuk pemilik dan admin)
//   GET  /api/karya/:id/gambar/:n    berkas gambar
//   GET  /api/karya/:id/model        berkas .litebim (hanya bila pemilik mengizinkan unduh)
//   GET  /api/karya/:id/model3d      jaring 3D ringkas (gzip) untuk penampil 3D interaktif
// Perlu login:
//   GET  /api/me                     siapa yang masuk (+ apakah admin)
//   POST /api/login | /api/logout
//   POST /api/kirim                  kirim karya baru (multipart), status awal "pending"
//   GET  /api/saya                   karya milik sendiri beserta statusnya
//   POST /api/karya/:id/suka         suka / batal suka
//   POST /api/karya/:id/ubah         ubah judul, keterangan, kategori, tag, jumlah lantai (pemilik atau admin); izin unduh model (hanya pemilik)
//   POST /api/karya/:id/hubungi      kirim pesan ke pemilik karya { isi }
//   GET  /api/pesan                  daftar percakapan sendiri; /api/pesan/jumlah = pesan belum dibaca
//   GET  /api/pesan/:id              isi satu percakapan (hanya dua pihaknya); POST = balas { isi }
//   POST /api/pesan/:id/baca | /blokir | /lapor
//   POST /api/karya/:id/hapus        hapus karya sendiri (admin: karya siapa pun)
// Admin (email di GALERI_ADMINS):
//   GET  /api/moderasi?status=pending|approved|rejected|removed
//   POST /api/moderasi/:id           { aksi: setujui | tolak | turunkan, alasan }
//   GET  /api/laporan                laporan percakapan beserta salinan pesan dari pelapor
//   POST /api/laporan/:id            { aksi: selesai | larang | pulihkan }

import { readSession, signSession, sessionCookie, verifyGoogleIdToken, isAllowed, secretReady, DEFAULT_CLIENT_ID } from '../_lib/auth.js';
import { allow } from '../_lib/ratelimit.js';
import { securityHeaders } from '../_lib/headers.js';
import { ensureSchema, sessionSecret } from '../_lib/db.js';
import { makeStore, sniffImage, imageSize, MAX_BLOB } from '../_lib/store.js';
import { rutePesan } from '../_lib/pesan.js';

export const CSRF_VALUE = 'galeri';
// Urutan daftar karya. id = penentu terakhir supaya halaman berikutnya tidak mengulang/melewatkan karya.
const URUT = {
  terbaru: 'k.tayang DESC, k.id',
  terlama: 'k.tayang ASC, k.id',
  populer: 'k.suka DESC, k.tayang DESC, k.id',
};
const APP_NAME = 'Galeri';

export const KATEGORI = ['rumah', 'ruko', 'kantor', 'sekolah', 'ibadah', 'villa', 'interior', 'lainnya'];
export const JENIS = ['3d', 'denah', 'tampak', 'potongan', 'foto'];
export const LIMIT = {
  gambar: 16,
  model: 8_000_000, // R2; di D1 dibatasi MAX_BLOB
  body: 30_000_000,
  perHari: 10,
  pending: 5,
  halaman: 24,
};

const list = (v) => String(v || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
export const isAdmin = (email, env) => !!email && list(env && env.GALERI_ADMINS).includes(String(email).toLowerCase());
const isPublic = (env) => !(env && env.GALERI_PUBLIC === '0');

const respond = (obj, status = 200, extra = {}, env) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...securityHeaders({ csp: false, env }), ...extra },
  });

export async function onRequest({ request, env, waitUntil }) {
  return handle(request, env, { waitUntil });
}

function newId() {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  a.forEach((c) => { s += abc[c % abc.length]; });
  return s + Date.now().toString(36).slice(-3);
}

async function authorId(email, env) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('penulis:' + email)));
  let s = '';
  for (let i = 0; i < 9; i++) s += String.fromCharCode(sig[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);

const bersihTags = (v) => (Array.isArray(v) ? v : [])
  .map((x) => clean(x, 24).toLowerCase().replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-+|-+$/g, ''))
  .filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).slice(0, 6);
const bersihLantai = (v) => Math.max(0, Math.min(200, Math.round(+v || 0)));

function karyaPublik(r, { gambar, me, liked, model3d } = {}) {
  const o = {
    id: r.id,
    judul: r.judul,
    deskripsi: r.deskripsi,
    kategori: r.kategori,
    tags: r.tags ? r.tags.split(',') : [],
    lantai: r.lantai,
    luas: r.luas,
    penulis: { id: r.author_id, nama: r.author_name },
    suka: r.suka,
    tayang: r.tayang || null,
    unduh: !!(r.boleh_unduh && r.ada_model),
  };
  if (gambar) o.gambar = gambar.map((g) => ({ n: g.idx, jenis: g.jenis, label: g.label, w: g.w, h: g.h, url: '/api/karya/' + r.id + '/gambar/' + g.idx }));
  if (me && (me.email === r.author_email || me.admin)) {
    o.status = r.status;
    o.alasan = r.alasan;
    o.dibuat = r.dibuat;
    o.milik = me.email === r.author_email;
    if (o.milik) o.ada_model = !!r.ada_model;
  }
  if (liked !== undefined) o.disukai = !!liked;
  if (model3d) o.model3d = '/api/karya/' + r.id + '/model3d';
  return o;
}

export async function handle(request, env, { fetchImpl = fetch, waitUntil = () => {}, now } = {}) {
  if (!secretReady(env) && env && env.GALERI_DB) {
    // Tanpa SESSION_SECRET: pakai kunci acak yang dibuat sekali dan disimpan di D1.
    await ensureSchema(env.GALERI_DB);
    env = { ...env, SESSION_SECRET: await sessionSecret(env.GALERI_DB) };
  }
  const url = new URL(request.url);
  const parts = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '').split('/').filter(Boolean);
  const method = request.method.toUpperCase();
  const fail = (status, error, extra) => respond({ error }, status, extra, env);
  const ok = (obj, extra) => respond(obj, 200, extra, env);
  const t = now === undefined ? Date.now() : now;

  if (method === 'POST') {
    // Pertahanan CSRF: harus dari situs ini sendiri dan membawa header khusus.
    const origin = request.headers.get('origin');
    if (origin) {
      let same = false;
      try { same = new URL(origin).host === url.host; } catch (e) { same = false; }
      if (!same) return fail(403, 'Asal permintaan tidak diizinkan.');
    }
    if (request.headers.get('x-requested-with') !== CSRF_VALUE) return fail(403, 'Permintaan tidak valid.');
  } else if (method !== 'GET' && method !== 'HEAD') {
    return fail(405, 'Metode tidak diizinkan.');
  }

  const r0 = parts[0] || '';

  if (r0 === 'config' && parts.length === 1 && method !== 'POST') {
    return ok({
      clientId: env.GOOGLE_CLIENT_ID || DEFAULT_CLIENT_ID,
      publik: isPublic(env),
      siap: !!(env.GALERI_DB && secretReady(env)),
      // aplikasi yang boleh mengirim karya ke halaman /kirim lewat postMessage
      asalKirim: list(env.GALERI_ASAL_KIRIM || 'https://litebim.octonaut.id'),
      kategori: KATEGORI,
      batasGambar: MAX_BLOB,
      batasModel: env.GALERI_R2 ? LIMIT.model : MAX_BLOB,
      maksGambar: LIMIT.gambar,
    });
  }

  if (!secretReady(env)) return fail(503, 'Galeri belum dikonfigurasi (database GALERI_DB).');

  const readJson = async () => {
    const text = await request.text();
    if (text.length > 6000) throw Object.assign(new Error('besar'), { status: 413 });
    if (!text) return {};
    let b;
    try { b = JSON.parse(text); } catch (e) { throw Object.assign(new Error('format'), { status: 400 }); }
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw Object.assign(new Error('format'), { status: 400 });
    return b;
  };

  const session = await readSession(request, env, now);
  const me = session ? { email: session.email, name: session.name, admin: isAdmin(session.email, env) } : null;

  /* ----- sesi ----- */
  if (r0 === 'me' && parts.length === 1 && method !== 'POST') {
    if (!me) return fail(401, 'Belum masuk.');
    return ok({ email: me.email, name: me.name, admin: me.admin });
  }
  if (r0 === 'logout' && method === 'POST') return ok({ ok: true }, { 'set-cookie': sessionCookie('', 0) });
  if (r0 === 'login' && method === 'POST') {
    let body;
    try { body = await readJson(); } catch (e) { return fail(e.status || 400, 'Format permintaan tidak valid.'); }
    const ip = request.headers.get('cf-connecting-ip') || 'anon';
    if (!allow('login|' + ip, { limit: 20, windowMs: 10 * 60 * 1000, now })) {
      return fail(429, 'Terlalu banyak percobaan masuk. Coba lagi beberapa menit lagi.', { 'retry-after': '600' });
    }
    let who;
    try {
      who = await verifyGoogleIdToken(body.credential, env, fetchImpl, now);
    } catch (e) {
      if (e && e.message === 'jwks') return fail(503, 'Layanan verifikasi Google sedang tidak tersedia. Coba lagi.');
      return fail(401, 'Login Google tidak dapat diverifikasi.');
    }
    if (!isAllowed(who.email, env)) return fail(403, 'Akun ini belum diizinkan memakai Galeri.');
    // Pencatat pengunjung (Apps Script "Data Visitor") hanya aktif bila URL-nya diisi di Cloudflare.
    const endpoint = env.LOGIN_LOG_ENDPOINT || '';
    if (endpoint && endpoint !== 'off') {
      waitUntil(fetchImpl(endpoint, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ credential: body.credential, app: APP_NAME }) }).catch(() => {}));
    }
    return ok({ ok: true, email: who.email, name: who.name, admin: isAdmin(who.email, env) }, { 'set-cookie': sessionCookie(await signSession(who, env, now)) });
  }

  /* ----- semua rute di bawah ini butuh database ----- */
  const db = env.GALERI_DB;
  if (!db) return fail(503, 'Galeri belum dikonfigurasi (database GALERI_DB).');
  await ensureSchema(db);
  const store = makeStore(env);

  const needLogin = () => (me ? null : fail(401, 'Masuk dulu untuk melakukan ini.'));
  const canRead = () => isPublic(env) || !!me;

  /* ----- daftar karya ----- */
  if (r0 === 'karya' && parts.length === 1 && method !== 'POST') {
    if (!canRead()) return fail(401, 'Masuk dulu untuk melihat galeri.');
    const hal = Math.max(0, Math.min(500, parseInt(url.searchParams.get('hal') || '0', 10) || 0));
    const pilih = url.searchParams.get('urut');
    const urut = Object.hasOwn(URUT, pilih) ? URUT[pilih] : URUT.terbaru;
    const where = ["k.status = 'approved'"];
    const args = [];
    const kat = url.searchParams.get('kategori');
    if (kat && KATEGORI.includes(kat)) { where.push('k.kategori = ?'); args.push(kat); }
    const pen = clean(url.searchParams.get('penulis'), 40);
    if (pen) { where.push('k.author_id = ?'); args.push(pen); }
    const q = clean(url.searchParams.get('q'), 60).toLowerCase();
    if (q) {
      const like = '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
      where.push("(lower(k.judul) LIKE ? ESCAPE '\\' OR lower(k.tags) LIKE ? ESCAPE '\\' OR lower(k.author_name) LIKE ? ESCAPE '\\')");
      args.push(like, like, like);
    }
    const rows = (await db.prepare(
      `SELECT k.*, g.idx AS g_idx, g.w AS g_w, g.h AS g_h, g.jenis AS g_jenis FROM karya k LEFT JOIN gambar g ON g.karya_id = k.id AND g.idx = k.sampul
       WHERE ${where.join(' AND ')} ORDER BY ${urut} LIMIT ? OFFSET ?`,
    ).bind(...args, LIMIT.halaman + 1, hal * LIMIT.halaman).all()).results || [];
    let liked = new Set();
    if (me && rows.length) {
      const ids = rows.map((r) => r.id);
      const lr = (await db.prepare(`SELECT karya_id FROM suka WHERE email = ? AND karya_id IN (${ids.map(() => '?').join(',')})`).bind(me.email, ...ids).all()).results || [];
      liked = new Set(lr.map((x) => x.karya_id));
    }
    const out = rows.slice(0, LIMIT.halaman).map((r) => {
      const o = karyaPublik(r, { liked: me ? liked.has(r.id) : undefined });
      o.sampul = r.g_idx == null ? null : { url: '/api/karya/' + r.id + '/gambar/' + r.g_idx, w: r.g_w, h: r.g_h, jenis: r.g_jenis };
      delete o.deskripsi;
      return o;
    });
    let penulis;
    if (pen && out.length) penulis = out[0].penulis;
    else if (pen) {
      const p = await db.prepare("SELECT author_id, author_name FROM karya WHERE author_id = ? AND status = 'approved' LIMIT 1").bind(pen).first();
      if (p) penulis = { id: p.author_id, nama: p.author_name };
    }
    return ok({ karya: out, lagi: rows.length > LIMIT.halaman, hal, penulis });
  }

  /* ----- kirim karya ----- */
  if (r0 === 'kirim' && parts.length === 1 && method === 'POST') {
    const nl = needLogin(); if (nl) return nl;
    const len = +request.headers.get('content-length') || 0;
    if (len > LIMIT.body) return fail(413, 'Kiriman terlalu besar.');
    const day = await db.prepare('SELECT COUNT(*) AS n FROM karya WHERE author_email = ? AND dibuat > ?').bind(me.email, t - 86400000).first();
    if (day && day.n >= LIMIT.perHari) return fail(429, 'Batas kiriman hari ini sudah tercapai (' + LIMIT.perHari + ' karya per 24 jam).');
    const pend = await db.prepare("SELECT COUNT(*) AS n FROM karya WHERE author_email = ? AND status = 'pending'").bind(me.email).first();
    if (pend && pend.n >= LIMIT.pending) return fail(429, 'Masih ada ' + pend.n + ' karya Anda yang menunggu moderasi. Tunggu sampai ditinjau dulu.');

    let form;
    try { form = await request.formData(); } catch (e) { return fail(400, 'Format kiriman tidak valid.'); }
    let meta;
    try { meta = JSON.parse(String(form.get('meta') || '')); } catch (e) { return fail(400, 'Data karya tidak valid.'); }
    if (!meta || typeof meta !== 'object') return fail(400, 'Data karya tidak valid.');
    if (meta.setuju !== true) return fail(400, 'Centang pernyataan bahwa karya ini milik Anda dan boleh ditampilkan publik.');
    const judul = clean(meta.judul, 80);
    if (judul.length < 3) return fail(400, 'Judul minimal 3 huruf.');
    const deskripsi = clean(meta.deskripsi, 1000);
    const kategori = KATEGORI.includes(meta.kategori) ? meta.kategori : 'lainnya';
    const tags = bersihTags(meta.tags);
    const lantai = bersihLantai(meta.lantai);
    const luas = Math.max(0, Math.min(1e6, Math.round((+meta.luas || 0) * 10) / 10));
    const daftar = Array.isArray(meta.gambar) ? meta.gambar : [];
    if (!daftar.length) return fail(400, 'Kiriman harus berisi minimal satu gambar.');
    if (daftar.length > LIMIT.gambar) return fail(400, 'Maksimal ' + LIMIT.gambar + ' gambar per karya.');

    const id = newId();
    const files = [];
    for (let i = 0; i < daftar.length; i++) {
      const d = daftar[i] || {};
      const f = form.get('g' + i);
      if (!f || typeof f === 'string') return fail(400, 'Gambar ke-' + (i + 1) + ' tidak ada.');
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (bytes.byteLength > MAX_BLOB) return fail(413, 'Gambar ke-' + (i + 1) + ' terlalu besar (maks. 1,9 MB).');
      const tipe = sniffImage(bytes);
      if (!tipe) return fail(400, 'Gambar ke-' + (i + 1) + ' bukan JPEG, PNG, atau WebP.');
      const sz = imageSize(bytes, tipe) || { w: 0, h: 0 };
      if (sz.w > 8000 || sz.h > 8000) return fail(400, 'Gambar ke-' + (i + 1) + ' terlalu besar ukurannya.');
      files.push({ idx: i, jenis: JENIS.includes(d.jenis) ? d.jenis : '3d', label: clean(d.label, 60), kunci: 'k/' + id + '/' + i, tipe, bytes, w: sz.w, h: sz.h });
    }
    let model = null;
    const boleh = meta.boleh_unduh === true;
    const mf = form.get('model');
    if (boleh && mf && typeof mf !== 'string') {
      const b = new Uint8Array(await mf.arrayBuffer());
      const max = store.kind === 'r2' ? LIMIT.model : MAX_BLOB;
      if (b.byteLength > max) return fail(413, 'Berkas model terlalu besar untuk diunggah (maks. ' + Math.floor(max / 1e6 * 10) / 10 + ' MB terkompresi). Kirim tanpa izin unduh model.');
      if (!(b[0] === 0x1f && b[1] === 0x8b)) return fail(400, 'Berkas model tidak valid.');
      model = b;
    }
    // Jaring 3D ringkas dari LiteBIM (gzip berisi "LBM3"): untuk penampil 3D interaktif. Opsional.
    let mesh = null;
    const m3 = form.get('model3d');
    if (m3 && typeof m3 !== 'string') {
      const b = new Uint8Array(await m3.arrayBuffer());
      if (b.byteLength > MAX_BLOB) return fail(413, 'Model 3D interaktif terlalu besar (maks. 1,9 MB terkompresi). Kirim tanpa 3D interaktif.');
      if (!(b[0] === 0x1f && b[1] === 0x8b)) return fail(400, 'Berkas model 3D interaktif tidak valid.');
      mesh = b;
    }
    const pilih = Number.isInteger(meta.sampul) && meta.sampul >= 0 && meta.sampul < files.length ? meta.sampul : -1;
    const sampulIdx = pilih >= 0 ? pilih : Math.max(0, files.findIndex((f) => f.jenis === '3d'));

    const written = [];
    try {
      for (const f of files) { await store.put(f.kunci, f.bytes, f.tipe); written.push(f.kunci); }
      if (model) { await store.put('k/' + id + '/model', model, 'application/gzip'); written.push('k/' + id + '/model'); }
      if (mesh) { await store.put('k/' + id + '/model3d', mesh, 'application/gzip'); written.push('k/' + id + '/model3d'); }
      const aid = await authorId(me.email, env);
      await db.batch([
        db.prepare(`INSERT INTO karya (id, author_email, author_id, author_name, judul, deskripsi, kategori, tags, lantai, luas, status, boleh_unduh, ada_model, sampul, dibuat)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`)
          .bind(id, me.email, aid, clean(meta.nama_tampil || me.name || 'Pengguna galeri', 60), judul, deskripsi, kategori, tags.join(','), lantai, luas, boleh ? 1 : 0, model ? 1 : 0, sampulIdx, t),
        ...files.map((f) => db.prepare('INSERT INTO gambar (karya_id, idx, jenis, label, kunci, tipe, w, h) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, f.idx, f.jenis, f.label, f.kunci, f.tipe, f.w, f.h)),
        ...(mesh ? [db.prepare('INSERT INTO model3d (karya_id, kunci, ukuran) VALUES (?, ?, ?)').bind(id, 'k/' + id + '/model3d', mesh.byteLength)] : []),
      ]);
    } catch (e) {
      try { await store.del(written); } catch (e2) { /* abaikan */ }
      return fail(500, 'Karya gagal disimpan. Coba lagi.');
    }
    return ok({ ok: true, id, status: 'pending' });
  }

  /* ----- karya milik sendiri ----- */
  if (r0 === 'saya' && parts.length === 1 && method !== 'POST') {
    const nl = needLogin(); if (nl) return nl;
    const rows = (await db.prepare(
      'SELECT k.*, g.idx AS g_idx, g.w AS g_w, g.h AS g_h FROM karya k LEFT JOIN gambar g ON g.karya_id = k.id AND g.idx = k.sampul WHERE k.author_email = ? ORDER BY k.dibuat DESC LIMIT 200',
    ).bind(me.email).all()).results || [];
    return ok({ karya: rows.map((r) => Object.assign(karyaPublik(r, { me }), { sampul: r.g_idx == null ? null : { url: '/api/karya/' + r.id + '/gambar/' + r.g_idx, w: r.g_w, h: r.g_h } })) });
  }

  /* ----- moderasi ----- */
  if (r0 === 'moderasi') {
    const nl = needLogin(); if (nl) return nl;
    if (!me.admin) return fail(403, 'Hanya admin galeri yang bisa memoderasi.');
    if (parts.length === 1 && method !== 'POST') {
      const st = ['pending', 'approved', 'rejected', 'removed'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'pending';
      const rows = (await db.prepare(`SELECT * FROM karya WHERE status = ? ORDER BY ${st === 'pending' ? 'dibuat ASC' : 'ditinjau DESC'} LIMIT 100`).bind(st).all()).results || [];
      const ids = rows.map((r) => r.id);
      const gs = ids.length ? ((await db.prepare(`SELECT * FROM gambar WHERE karya_id IN (${ids.map(() => '?').join(',')}) ORDER BY karya_id, idx`).bind(...ids).all()).results || []) : [];
      const counts = (await db.prepare('SELECT status, COUNT(*) AS n FROM karya GROUP BY status').all()).results || [];
      return ok({
        status: st,
        laporan: (await db.prepare("SELECT COUNT(*) AS n FROM laporan WHERE status = 'baru'").first()).n,
        jumlah: Object.fromEntries(counts.map((c) => [c.status, c.n])),
        karya: rows.map((r) => Object.assign(karyaPublik(r, { me, gambar: gs.filter((g) => g.karya_id === r.id) }), { email: r.author_email, peninjau: r.peninjau, ditinjau: r.ditinjau || null })),
      });
    }
    if (parts.length === 2 && method === 'POST') {
      let body;
      try { body = await readJson(); } catch (e) { return fail(e.status || 400, 'Format permintaan tidak valid.'); }
      const k = await db.prepare('SELECT id, status FROM karya WHERE id = ?').bind(parts[1]).first();
      if (!k) return fail(404, 'Karya tidak ditemukan.');
      const alasan = clean(body.alasan, 300);
      const next = { setujui: 'approved', tolak: 'rejected', turunkan: 'removed' }[body.aksi];
      if (!next) return fail(400, 'Aksi tidak dikenal.');
      if (next === 'rejected' && k.status === 'approved') return fail(409, 'Karya ini sudah tayang. Pakai "Turunkan" untuk menurunkannya.');
      const tayang = next === 'approved' ? t : 0;
      await db.prepare('UPDATE karya SET status = ?, alasan = ?, ditinjau = ?, peninjau = ?, tayang = CASE WHEN ? > 0 THEN ? ELSE tayang END WHERE id = ?')
        .bind(next, next === 'approved' ? '' : alasan, t, me.email, tayang, tayang, k.id).run();
      if (next !== 'approved') waitUntil(purgeCache(url.origin, k.id, db));
      return ok({ ok: true, id: k.id, status: next });
    }
    return fail(404, 'Rute tidak dikenal.');
  }

  /* ----- pesan ke pemilik karya ----- */
  const pesan = await rutePesan({ db, me, parts, method, t, ok, fail, readJson, allow, clean, newId, canRead });
  if (pesan) return pesan;

  /* ----- satu karya ----- */
  if (r0 === 'karya' && parts.length >= 2) {
    const id = parts[1];
    const k = await db.prepare('SELECT * FROM karya WHERE id = ?').bind(id).first();
    const own = !!(k && me && me.email === k.author_email);
    const visible = !!k && (k.status === 'approved' ? canRead() : (own || (me && me.admin)));
    if (!visible) return fail(404, 'Karya tidak ditemukan.');

    if (parts.length === 2 && method !== 'POST') {
      const gs = (await db.prepare('SELECT * FROM gambar WHERE karya_id = ? ORDER BY idx').bind(id).all()).results || [];
      let liked;
      if (me) liked = !!(await db.prepare('SELECT 1 AS x FROM suka WHERE karya_id = ? AND email = ?').bind(id, me.email).first());
      const m3d = await db.prepare('SELECT 1 AS x FROM model3d WHERE karya_id = ?').bind(id).first();
      return ok({ karya: karyaPublik(k, { gambar: gs, me, liked, model3d: !!m3d }) });
    }

    if (parts[2] === 'gambar' && parts.length === 4 && method !== 'POST') {
      const n = parseInt(parts[3], 10);
      const g = await db.prepare('SELECT kunci, tipe FROM gambar WHERE karya_id = ? AND idx = ?').bind(id, n).first();
      if (!g) return fail(404, 'Gambar tidak ditemukan.');
      const pub = k.status === 'approved' && isPublic(env);
      const cache = pub && typeof caches !== 'undefined' ? caches.default : null;
      if (cache) {
        const hit = await cache.match(new Request(url.origin + url.pathname));
        if (hit) return hit;
      }
      const f = await store.get(g.kunci);
      if (!f) return fail(404, 'Gambar tidak ditemukan.');
      const res = new Response(method === 'HEAD' ? null : f.bytes, {
        status: 200,
        headers: {
          'content-type': g.tipe,
          'cache-control': pub ? 'public, max-age=3600' : 'private, no-store',
          'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
          ...securityHeaders({ csp: false, env }),
        },
      });
      if (cache && method !== 'HEAD') waitUntil(cache.put(new Request(url.origin + url.pathname), res.clone()));
      return res;
    }

    if (parts[2] === 'model3d' && parts.length === 3 && method !== 'POST') {
      const row = await db.prepare('SELECT kunci FROM model3d WHERE karya_id = ?').bind(id).first();
      if (!row) return fail(404, 'Model 3D tidak tersedia.');
      const pub = k.status === 'approved' && isPublic(env);
      const cache = pub && typeof caches !== 'undefined' ? caches.default : null;
      if (cache) {
        const hit = await cache.match(new Request(url.origin + url.pathname));
        if (hit) return hit;
      }
      const f = await store.get(row.kunci);
      if (!f) return fail(404, 'Model 3D tidak ditemukan.');
      // Dikirim apa adanya (gzip mentah, tanpa content-encoding); penampil membuka gzip-nya sendiri.
      const res = new Response(method === 'HEAD' ? null : f.bytes, {
        status: 200,
        headers: {
          'content-type': 'application/octet-stream',
          'cache-control': pub ? 'public, max-age=3600' : 'private, no-store',
          'content-security-policy': "default-src 'none'",
          ...securityHeaders({ csp: false, env }),
        },
      });
      if (cache && method !== 'HEAD') waitUntil(cache.put(new Request(url.origin + url.pathname), res.clone()));
      return res;
    }

    if (parts[2] === 'model' && parts.length === 3 && method !== 'POST') {
      // Tanpa izin, berkas hanya untuk pengunggahnya sendiri. Admin pun tidak dikecualikan.
      if (!k.ada_model || !(k.boleh_unduh || own)) return fail(404, 'Model tidak tersedia untuk diunduh.');
      if (!me) return fail(401, 'Masuk dulu untuk mengunduh model.');
      const f = await store.get('k/' + id + '/model');
      if (!f) return fail(404, 'Model tidak ditemukan.');
      const name = (k.judul.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-') || 'karya') + '.litebim.gz';
      return new Response(f.bytes, {
        status: 200,
        headers: {
          'content-type': 'application/octet-stream',
          'content-disposition': "attachment; filename=\"karya.litebim.gz\"; filename*=UTF-8''" + encodeURIComponent(name),
          'cache-control': 'private, no-store',
          ...securityHeaders({ csp: false, env }),
        },
      });
    }

    if (parts[2] === 'suka' && parts.length === 3 && method === 'POST') {
      const nl = needLogin(); if (nl) return nl;
      if (k.status !== 'approved') return fail(409, 'Karya ini belum tayang.');
      if (!allow('suka|' + me.email, { limit: 120, windowMs: 10 * 60 * 1000, now })) return fail(429, 'Terlalu cepat. Coba lagi sebentar lagi.');
      const ada = await db.prepare('SELECT 1 AS x FROM suka WHERE karya_id = ? AND email = ?').bind(id, me.email).first();
      if (ada) {
        await db.batch([
          db.prepare('DELETE FROM suka WHERE karya_id = ? AND email = ?').bind(id, me.email),
          db.prepare('UPDATE karya SET suka = (SELECT COUNT(*) FROM suka WHERE karya_id = ?) WHERE id = ?').bind(id, id),
        ]);
      } else {
        await db.batch([
          db.prepare('INSERT OR IGNORE INTO suka (karya_id, email, dibuat) VALUES (?, ?, ?)').bind(id, me.email, t),
          db.prepare('UPDATE karya SET suka = (SELECT COUNT(*) FROM suka WHERE karya_id = ?) WHERE id = ?').bind(id, id),
        ]);
      }
      const n = await db.prepare('SELECT suka FROM karya WHERE id = ?').bind(id).first();
      return ok({ ok: true, disukai: !ada, suka: n ? n.suka : 0 });
    }

    if (parts[2] === 'ubah' && parts.length === 3 && method === 'POST') {
      const nl = needLogin(); if (nl) return nl;
      if (!own && !me.admin) return fail(403, 'Hanya pemilik atau admin yang bisa mengubah karya ini.');
      if (!me.admin && k.status === 'removed') return fail(403, 'Karya yang diturunkan moderator tidak bisa diubah.');
      if (!allow('ubah|' + me.email, { limit: 60, windowMs: 10 * 60 * 1000, now })) return fail(429, 'Terlalu cepat. Coba lagi sebentar lagi.');
      let b;
      try { b = await readJson(); } catch (e) { return fail(e.status || 400, 'Format permintaan tidak valid.'); }
      // Kolom yang tidak dikirim tidak diubah.
      const judul = b.judul === undefined ? k.judul : clean(b.judul, 80);
      if (judul.length < 3) return fail(400, 'Judul minimal 3 huruf.');
      const deskripsi = b.deskripsi === undefined ? k.deskripsi : clean(b.deskripsi, 1000);
      if (b.kategori !== undefined && !KATEGORI.includes(b.kategori)) return fail(400, 'Kategori tidak dikenal.');
      const kategori = b.kategori === undefined ? k.kategori : b.kategori;
      const tags = b.tags === undefined ? k.tags : bersihTags(b.tags).join(',');
      const lantai = b.lantai === undefined ? k.lantai : bersihLantai(b.lantai);
      // Izin unduh adalah keputusan pengunggah: admin tidak bisa menyalakan atau mematikannya untuk orang lain.
      let boleh = k.boleh_unduh ? 1 : 0;
      if (b.boleh_unduh !== undefined) {
        if (!own) return fail(403, 'Hanya pemilik karya yang bisa mengubah izin unduh.');
        if (typeof b.boleh_unduh !== 'boolean') return fail(400, 'Izin unduh tidak valid.');
        if (b.boleh_unduh && !k.ada_model) return fail(400, 'Berkas model tidak tersimpan untuk karya ini. Kirim ulang karya dengan izin unduh untuk membagikannya.');
        boleh = b.boleh_unduh ? 1 : 0;
      }
      const isiBerubah = judul !== k.judul || deskripsi !== k.deskripsi || kategori !== k.kategori || tags !== k.tags || lantai !== k.lantai;
      if (!isiBerubah && b.boleh_unduh !== undefined) {
        // Hanya izin unduh: langsung berlaku, tidak perlu ditinjau ulang.
        await db.prepare('UPDATE karya SET boleh_unduh = ? WHERE id = ?').bind(boleh, id).run();
        return ok({ ok: true, id, status: k.status });
      }
      // Admin: status tetap. Pemilik biasa: ditinjau ulang, supaya isi yang sudah disetujui
      // tidak bisa diganti diam-diam tanpa moderasi.
      const status = me.admin ? k.status : 'pending';
      await db.prepare('UPDATE karya SET judul = ?, deskripsi = ?, kategori = ?, tags = ?, lantai = ?, boleh_unduh = ?, status = ?, alasan = ?, ditinjau = ?, peninjau = ? WHERE id = ?')
        .bind(judul, deskripsi, kategori, tags, lantai, boleh, status, me.admin ? k.alasan : '', me.admin ? t : k.ditinjau, me.admin ? me.email : k.peninjau, id).run();
      if (k.status === 'approved' && status !== 'approved') await purgeCache(url.origin, id, db);
      return ok({ ok: true, id, status });
    }

    if (parts[2] === 'hapus' && parts.length === 3 && method === 'POST') {
      const nl = needLogin(); if (nl) return nl;
      if (!own && !me.admin) return fail(403, 'Hanya pemilik atau admin yang bisa menghapus karya ini.');
      const gs = (await db.prepare('SELECT kunci FROM gambar WHERE karya_id = ?').bind(id).all()).results || [];
      await purgeCache(url.origin, id, db);
      await db.batch([
        db.prepare('DELETE FROM karya WHERE id = ?').bind(id),
        db.prepare('DELETE FROM gambar WHERE karya_id = ?').bind(id),
        db.prepare('DELETE FROM suka WHERE karya_id = ?').bind(id),
        db.prepare('DELETE FROM model3d WHERE karya_id = ?').bind(id),
      ]);
      try { await store.del([...gs.map((g) => g.kunci), 'k/' + id + '/model', 'k/' + id + '/model3d']); } catch (e) { /* berkas yatim tidak terlihat publik */ }
      return ok({ ok: true });
    }
  }

  return fail(404, 'Rute tidak dikenal.');
}

async function purgeCache(origin, id, db) {
  if (typeof caches === 'undefined') return;
  try {
    const gs = (await db.prepare('SELECT idx FROM gambar WHERE karya_id = ?').bind(id).all()).results || [];
    await Promise.all(gs.map((g) => caches.default.delete(new Request(origin + '/api/karya/' + id + '/gambar/' + g.idx))));
    await caches.default.delete(new Request(origin + '/api/karya/' + id + '/model3d'));
  } catch (e) { /* abaikan */ }
}
