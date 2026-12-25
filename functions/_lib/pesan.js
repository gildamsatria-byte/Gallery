// Pesan antara pengunjung dan pemilik karya (tombol "Hubungi pemilik" dan halaman /pesan).
//
// Aturan akses, semuanya ditegakkan di sini (bukan di tampilan):
// - hanya pengguna yang sudah masuk yang bisa mengirim;
// - percakapan hanya bisa dibaca dan dibalas dua pihaknya. Orang lain, termasuk admin, mendapat 404;
// - admin hanya melihat salinan pesan yang dilampirkan pelapor saat melaporkan percakapan;
// - alamat email dipakai di dalam database saja dan tidak pernah ikut di respons.

export const LIMIT_PESAN = {
  isi: 2000,
  percakapanBaru: 10, // per pengirim per 24 jam
  perHari: 100, // pesan per pengirim per 24 jam
  sebelumDibalas: 3, // pesan pengunjung sebelum pemilik membalas
  tampil: 200,
  salinanLaporan: 20,
};

const HARI = 86400000;

/** Nama untuk ditampilkan ke pihak lain. Nama yang memuat alamat email tidak diteruskan. */
export const namaAman = (n) => {
  const s = String(n || '').trim();
  return !s || s.includes('@') ? 'Pengguna galeri' : s.slice(0, 60);
};

/** Menangani rute pesan. Mengembalikan Response, atau null bila rutenya bukan urusan modul ini. */
export async function rutePesan({ db, me, parts, method, t, ok, fail, readJson, allow, clean, newId, canRead }) {
  const post = method === 'POST';
  const hubungi = parts[0] === 'karya' && parts[2] === 'hubungi' && parts.length === 3 && post;
  if (!hubungi && parts[0] !== 'pesan' && parts[0] !== 'laporan') return null;
  if (!me) return fail(401, 'Masuk dulu untuk mengirim atau membaca pesan.');

  let body = {};
  if (post) {
    try { body = await readJson(); } catch (e) { return fail(e.status || 400, 'Format permintaan tidak valid.'); }
  }
  const satu = (sql, ...args) => db.prepare(sql).bind(...args).first();
  const semua = async (sql, ...args) => (await db.prepare(sql).bind(...args).all()).results || [];
  const jalankan = (sql, ...args) => db.prepare(sql).bind(...args).run();

  /** Alasan pesan `me` ke `tujuan` ditolak (Response), atau null bila boleh. `p` kosong = percakapan baru. */
  async function tolakKirim(tujuan, p) {
    if (await satu('SELECT 1 AS x FROM larangan_pesan WHERE email = ?', me.email)) return fail(403, 'Pengiriman pesan dari akun Anda dinonaktifkan moderator.');
    const b = await satu('SELECT pemblokir FROM blokir WHERE (pemblokir = ? AND diblokir = ?) OR (pemblokir = ? AND diblokir = ?) ORDER BY pemblokir = ? DESC LIMIT 1', me.email, tujuan, tujuan, me.email, me.email);
    if (b) return fail(403, b.pemblokir === me.email ? 'Anda memblokir pengguna ini. Buka blokir dulu untuk mengirim pesan.' : 'Pesan tidak bisa dikirim ke pengguna ini.');
    const n = await satu(`SELECT COUNT(*) AS n FROM pesan WHERE dibuat > ? AND pengirim_email = ?`, t - HARI, me.email);
    if (n.n >= LIMIT_PESAN.perHari) return fail(429, 'Batas ' + LIMIT_PESAN.perHari + ' pesan per 24 jam sudah tercapai. Coba lagi besok.');
    if (!p) {
      const c = await satu('SELECT COUNT(*) AS n FROM percakapan WHERE tamu_email = ? AND dibuat > ?', me.email, t - HARI);
      if (c.n >= LIMIT_PESAN.percakapanBaru) return fail(429, 'Batas ' + LIMIT_PESAN.percakapanBaru + ' percakapan baru per 24 jam sudah tercapai. Coba lagi besok.');
    } else if (p.tamu_email === me.email) {
      const s = await satu("SELECT COALESCE(SUM(dari = 'pemilik'), 0) AS balasan, COUNT(*) AS n FROM pesan WHERE percakapan_id = ?", p.id);
      if (!s.balasan && s.n >= LIMIT_PESAN.sebelumDibalas) return fail(429, 'Tunggu balasan pemilik karya sebelum mengirim pesan lagi.');
    }
    return null;
  }

  async function simpan(pid, dari, isi) {
    const kolom = dari === 'pemilik' ? 'baca_pemilik' : 'baca_tamu';
    // Mengirim pesan berarti pesan sebelumnya sudah terbaca.
    await db.batch([
      db.prepare('INSERT INTO pesan (percakapan_id, dari, pengirim_email, isi, dibuat) VALUES (?, ?, ?, ?, ?)').bind(pid, dari, me.email, isi, t),
      db.prepare(`UPDATE percakapan SET terakhir = ?, ${kolom} = (SELECT MAX(id) FROM pesan WHERE percakapan_id = ?) WHERE id = ?`).bind(t, pid, pid),
    ]);
  }

  const isiPesan = () => clean(typeof body.isi === 'string' ? body.isi : '', LIMIT_PESAN.isi + 1);
  const cekIsi = (isi) => (!isi ? fail(400, 'Tulis pesan dulu.') : isi.length > LIMIT_PESAN.isi ? fail(400, 'Pesan maksimal ' + LIMIT_PESAN.isi + ' karakter.') : null);
  const cepat = () => (allow('pesan|' + me.email, { limit: 20, windowMs: 60000, now: t }) ? null : fail(429, 'Terlalu cepat. Coba lagi sebentar lagi.'));

  /* ----- tombol Hubungi pemilik ----- */
  if (hubungi) {
    const k = await satu('SELECT id, judul, status, author_email, author_name FROM karya WHERE id = ?', parts[1]);
    if (!k || k.status !== 'approved' || !canRead()) return fail(404, 'Karya tidak ditemukan.');
    if (k.author_email === me.email) return fail(400, 'Ini karya Anda sendiri.');
    const isi = isiPesan();
    const cari = () => satu('SELECT * FROM percakapan WHERE karya_id = ? AND pemilik_email = ? AND tamu_email = ?', k.id, k.author_email, me.email);
    let p = await cari();
    const tolak = cekIsi(isi) || cepat() || (await tolakKirim(k.author_email, p));
    if (tolak) return tolak;
    if (!p) {
      await jalankan('INSERT OR IGNORE INTO percakapan (id, karya_id, judul, pemilik_email, pemilik_nama, tamu_email, tamu_nama, dibuat, terakhir) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        newId(), k.id, k.judul, k.author_email, namaAman(k.author_name), me.email, namaAman(me.name), t, t);
      p = await cari();
    }
    await simpan(p.id, 'tamu', isi);
    return ok({ ok: true, percakapan: p.id });
  }

  /* ----- laporan (admin) ----- */
  if (parts[0] === 'laporan') {
    if (!me.admin) return fail(403, 'Hanya admin galeri yang bisa melihat laporan.');
    if (parts.length === 1 && !post) {
      const rows = await semua(`SELECT l.*, EXISTS (SELECT 1 FROM larangan_pesan x WHERE x.email = l.terlapor_email) AS dilarang
        FROM laporan l ORDER BY l.status = 'baru' DESC, l.dibuat DESC LIMIT 100`);
      return ok({ laporan: rows.map((r) => ({
        id: r.id, judul: r.judul, pelapor: r.pelapor_nama, terlapor: r.terlapor_nama, alasan: r.alasan, dibuat: r.dibuat,
        status: r.status, dilarang: !!r.dilarang, pesan: JSON.parse(r.salinan),
      })) });
    }
    if (parts.length === 2 && post) {
      const l = await satu('SELECT id, terlapor_email FROM laporan WHERE id = ?', parts[1]);
      if (!l) return fail(404, 'Laporan tidak ditemukan.');
      if (!['selesai', 'larang', 'pulihkan'].includes(body.aksi)) return fail(400, 'Aksi tidak dikenal.');
      if (body.aksi === 'larang') await jalankan('INSERT OR IGNORE INTO larangan_pesan (email, dibuat) VALUES (?, ?)', l.terlapor_email, t);
      if (body.aksi === 'pulihkan') await jalankan('DELETE FROM larangan_pesan WHERE email = ?', l.terlapor_email);
      await jalankan("UPDATE laporan SET status = 'selesai' WHERE id = ?", l.id);
      return ok({ ok: true });
    }
    return fail(404, 'Rute tidak dikenal.');
  }

  /* ----- kotak masuk ----- */
  const BELUM = `(SELECT COUNT(*) FROM pesan m WHERE m.percakapan_id = p.id AND (
    (p.pemilik_email = ?1 AND m.dari = 'tamu' AND m.id > p.baca_pemilik) OR (p.tamu_email = ?1 AND m.dari = 'pemilik' AND m.id > p.baca_tamu)))`;
  if (parts.length === 2 && parts[1] === 'jumlah' && !post) {
    const r = await satu(`SELECT COALESCE(SUM(${BELUM}), 0) AS n FROM percakapan p WHERE p.pemilik_email = ?1 OR p.tamu_email = ?1`, me.email);
    return ok({ belum: r.n });
  }
  const ringkas = (p) => {
    const pemilik = p.pemilik_email === me.email;
    return { id: p.id, karya: { id: p.karya_id, judul: p.judul, tayang: !!p.karya_tayang }, lawan: pemilik ? p.tamu_nama : p.pemilik_nama, sayaPemilik: pemilik };
  };
  const TAYANG = "EXISTS (SELECT 1 FROM karya k WHERE k.id = p.karya_id AND k.status = 'approved') AS karya_tayang";
  if (parts.length === 1 && !post) {
    const rows = await semua(`SELECT p.*, ${TAYANG}, ${BELUM} AS belum, z.isi AS z_isi, z.dari AS z_dari
      FROM percakapan p JOIN pesan z ON z.id = (SELECT MAX(id) FROM pesan WHERE percakapan_id = p.id)
      WHERE p.pemilik_email = ?1 OR p.tamu_email = ?1 ORDER BY p.terakhir DESC LIMIT 100`, me.email);
    return ok({ percakapan: rows.map((p) => {
      const o = ringkas(p);
      return Object.assign(o, { terakhir: p.terakhir, cuplikan: p.z_isi.slice(0, 120), dariSaya: (p.z_dari === 'pemilik') === o.sayaPemilik, belum: p.belum });
    }) });
  }

  /* ----- satu percakapan: hanya dua pihaknya ----- */
  const p = parts.length >= 2 ? await satu(`SELECT p.*, ${TAYANG} FROM percakapan p WHERE p.id = ?1 AND (p.pemilik_email = ?2 OR p.tamu_email = ?2)`, parts[1], me.email) : null;
  if (!p) return fail(404, 'Percakapan tidak ditemukan.');
  const saya = p.pemilik_email === me.email ? 'pemilik' : 'tamu';
  const lawan = saya === 'pemilik' ? { email: p.tamu_email, nama: p.tamu_nama } : { email: p.pemilik_email, nama: p.pemilik_nama };

  if (parts.length === 2 && !post) {
    const rows = (await semua('SELECT id, dari, isi, dibuat FROM pesan WHERE percakapan_id = ? ORDER BY id DESC LIMIT ?', p.id, LIMIT_PESAN.tampil)).reverse();
    const b = await satu('SELECT 1 AS x FROM blokir WHERE pemblokir = ? AND diblokir = ?', me.email, lawan.email);
    return ok({ ...ringkas(p), sayaBlokir: !!b, pesan: rows.map((m) => ({ id: m.id, saya: m.dari === saya, isi: m.isi, dibuat: m.dibuat })) });
  }
  if (parts.length === 2) {
    const isi = isiPesan();
    const tolak = cekIsi(isi) || cepat() || (await tolakKirim(lawan.email, p));
    if (tolak) return tolak;
    await simpan(p.id, saya, isi);
    return ok({ ok: true });
  }
  if (parts.length === 3 && post && parts[2] === 'baca') {
    // `sampai` = id pesan terakhir yang benar-benar tampil, supaya pesan yang baru masuk tetap bertanda.
    const kolom = saya === 'pemilik' ? 'baca_pemilik' : 'baca_tamu';
    const sampai = Number.isInteger(body.sampai) ? body.sampai : 0;
    await jalankan(`UPDATE percakapan SET ${kolom} = MAX(${kolom}, MIN(?, (SELECT MAX(id) FROM pesan WHERE percakapan_id = ?))) WHERE id = ?`, sampai, p.id, p.id);
    return ok({ ok: true });
  }
  if (parts.length === 3 && post && parts[2] === 'blokir') {
    if (typeof body.blokir !== 'boolean') return fail(400, 'Pilihan blokir tidak valid.');
    if (body.blokir) await jalankan('INSERT OR IGNORE INTO blokir (pemblokir, diblokir, dibuat) VALUES (?, ?, ?)', me.email, lawan.email, t);
    else await jalankan('DELETE FROM blokir WHERE pemblokir = ? AND diblokir = ?', me.email, lawan.email);
    return ok({ ok: true, sayaBlokir: body.blokir });
  }
  if (parts.length === 3 && post && parts[2] === 'lapor') {
    const alasan = clean(body.alasan, 300);
    if (alasan.length < 3) return fail(400, 'Tulis alasan laporan.');
    if (await satu("SELECT 1 AS x FROM laporan WHERE percakapan_id = ? AND pelapor_email = ? AND status = 'baru'", p.id, me.email)) return fail(409, 'Laporan Anda untuk percakapan ini masih menunggu ditinjau.');
    const rows = (await semua('SELECT dari, isi, dibuat FROM pesan WHERE percakapan_id = ? ORDER BY id DESC LIMIT ?', p.id, LIMIT_PESAN.salinanLaporan)).reverse();
    const salinan = JSON.stringify(rows.map((m) => ({ pelapor: m.dari === saya, isi: m.isi, dibuat: m.dibuat })));
    await jalankan("INSERT INTO laporan (id, percakapan_id, judul, pelapor_email, pelapor_nama, terlapor_email, terlapor_nama, alasan, salinan, status, dibuat) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'baru', ?)",
      newId(), p.id, p.judul, me.email, saya === 'pemilik' ? p.pemilik_nama : p.tamu_nama, lawan.email, lawan.nama, alasan, salinan, t);
    return ok({ ok: true });
  }
  return fail(404, 'Rute tidak dikenal.');
}
