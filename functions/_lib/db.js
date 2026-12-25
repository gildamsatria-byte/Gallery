// Skema D1 Galeri. Dibuat otomatis saat pertama dipakai (CREATE ... IF NOT EXISTS), jadi tidak perlu
// menjalankan migrasi manual. Isi yang sama ada di schema.sql untuk dijalankan lewat wrangler bila mau.

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS karya (
    id TEXT PRIMARY KEY,
    author_email TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL DEFAULT '',
    judul TEXT NOT NULL,
    deskripsi TEXT NOT NULL DEFAULT '',
    kategori TEXT NOT NULL DEFAULT 'lainnya',
    tags TEXT NOT NULL DEFAULT '',
    lantai INTEGER NOT NULL DEFAULT 0,
    luas REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    alasan TEXT NOT NULL DEFAULT '',
    boleh_unduh INTEGER NOT NULL DEFAULT 0,
    ada_model INTEGER NOT NULL DEFAULT 0,
    sampul INTEGER NOT NULL DEFAULT 0,
    suka INTEGER NOT NULL DEFAULT 0,
    dibuat INTEGER NOT NULL,
    ditinjau INTEGER NOT NULL DEFAULT 0,
    peninjau TEXT NOT NULL DEFAULT '',
    tayang INTEGER NOT NULL DEFAULT 0
  )`,
  'CREATE INDEX IF NOT EXISTS karya_status_tayang ON karya (status, tayang DESC)',
  'CREATE INDEX IF NOT EXISTS karya_status_suka ON karya (status, suka DESC)',
  'CREATE INDEX IF NOT EXISTS karya_author ON karya (author_email, dibuat DESC)',
  'CREATE INDEX IF NOT EXISTS karya_author_id ON karya (author_id, status)',
  `CREATE TABLE IF NOT EXISTS gambar (
    karya_id TEXT NOT NULL,
    idx INTEGER NOT NULL,
    jenis TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    kunci TEXT NOT NULL,
    tipe TEXT NOT NULL,
    w INTEGER NOT NULL DEFAULT 0,
    h INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (karya_id, idx)
  )`,
  `CREATE TABLE IF NOT EXISTS suka (
    karya_id TEXT NOT NULL,
    email TEXT NOT NULL,
    dibuat INTEGER NOT NULL,
    PRIMARY KEY (karya_id, email)
  )`,
  `CREATE TABLE IF NOT EXISTS model3d (
    karya_id TEXT PRIMARY KEY,
    kunci TEXT NOT NULL,
    ukuran INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS pengaturan (
    k TEXT PRIMARY KEY,
    v TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS berkas (
    key TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    size INTEGER NOT NULL,
    data BLOB NOT NULL
  )`,
  // pesan pengunjung ke pemilik karya (functions/_lib/pesan.js)
  `CREATE TABLE IF NOT EXISTS percakapan (
    id TEXT PRIMARY KEY,
    karya_id TEXT NOT NULL,
    judul TEXT NOT NULL,
    pemilik_email TEXT NOT NULL,
    pemilik_nama TEXT NOT NULL,
    tamu_email TEXT NOT NULL,
    tamu_nama TEXT NOT NULL,
    dibuat INTEGER NOT NULL,
    terakhir INTEGER NOT NULL,
    baca_pemilik INTEGER NOT NULL DEFAULT 0,
    baca_tamu INTEGER NOT NULL DEFAULT 0,
    UNIQUE (karya_id, tamu_email)
  )`,
  `CREATE INDEX IF NOT EXISTS percakapan_pemilik ON percakapan (pemilik_email, terakhir DESC)`,
  `CREATE INDEX IF NOT EXISTS percakapan_tamu ON percakapan (tamu_email, terakhir DESC)`,
  `CREATE TABLE IF NOT EXISTS pesan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    percakapan_id TEXT NOT NULL,
    dari TEXT NOT NULL,
    pengirim_email TEXT NOT NULL,
    isi TEXT NOT NULL,
    dibuat INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS pesan_percakapan ON pesan (percakapan_id, id)`,
  `CREATE INDEX IF NOT EXISTS pesan_pengirim ON pesan (pengirim_email, dibuat)`,
  `CREATE TABLE IF NOT EXISTS blokir (
    pemblokir TEXT NOT NULL,
    diblokir TEXT NOT NULL,
    dibuat INTEGER NOT NULL,
    PRIMARY KEY (pemblokir, diblokir)
  )`,
  `CREATE TABLE IF NOT EXISTS laporan (
    id TEXT PRIMARY KEY,
    percakapan_id TEXT NOT NULL,
    judul TEXT NOT NULL,
    pelapor_email TEXT NOT NULL,
    pelapor_nama TEXT NOT NULL,
    terlapor_email TEXT NOT NULL,
    terlapor_nama TEXT NOT NULL,
    alasan TEXT NOT NULL,
    salinan TEXT NOT NULL,
    status TEXT NOT NULL,
    dibuat INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS larangan_pesan (
    email TEXT PRIMARY KEY,
    dibuat INTEGER NOT NULL
  )`,
];

let ready = new WeakSet();
export function resetSchemaCache() { ready = new WeakSet(); }

export async function ensureSchema(db) {
  if (ready.has(db)) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  ready.add(db);
}

/**
 * Kunci penanda tangan cookie sesi. Bila SESSION_SECRET diisi di Cloudflare, itu yang dipakai.
 * Bila tidak, galeri membuat kunci acak sekali dan menyimpannya di D1 (tabel pengaturan), sehingga
 * tidak ada orang yang perlu mengetik atau menyalin rahasia. Menghapus baris itu mengeluarkan semua sesi.
 */
let cachedSecret = null;
export function resetSecretCache() { cachedSecret = null; }
export async function sessionSecret(db) {
  if (cachedSecret) return cachedSecret;
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  const fresh = Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
  await db.prepare("INSERT OR IGNORE INTO pengaturan (k, v) VALUES ('session_secret', ?)").bind(fresh).run();
  const r = await db.prepare("SELECT v FROM pengaturan WHERE k = 'session_secret'").first();
  cachedSecret = r && r.v;
  return cachedSecret;
}
