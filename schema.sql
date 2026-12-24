-- Skema D1 Galeri. Tidak wajib dijalankan: API membuat tabel ini sendiri saat pertama dipakai.
-- Bila ingin menjalankan manual:  npx wrangler d1 execute galeri --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS karya (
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
  );

CREATE INDEX IF NOT EXISTS karya_status_tayang ON karya (status, tayang DESC);

CREATE INDEX IF NOT EXISTS karya_status_suka ON karya (status, suka DESC);

CREATE INDEX IF NOT EXISTS karya_author ON karya (author_email, dibuat DESC);

CREATE INDEX IF NOT EXISTS karya_author_id ON karya (author_id, status);

CREATE TABLE IF NOT EXISTS gambar (
  karya_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  jenis TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  kunci TEXT NOT NULL,
  tipe TEXT NOT NULL,
  w INTEGER NOT NULL DEFAULT 0,
  h INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (karya_id, idx)
  );

CREATE TABLE IF NOT EXISTS suka (
  karya_id TEXT NOT NULL,
  email TEXT NOT NULL,
  dibuat INTEGER NOT NULL,
  PRIMARY KEY (karya_id, email)
  );

CREATE TABLE IF NOT EXISTS berkas (
  key TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  data BLOB NOT NULL
  );

-- Jaring 3D ringkas untuk penampil 3D interaktif (opsional per karya)
CREATE TABLE IF NOT EXISTS model3d (
  karya_id TEXT PRIMARY KEY,
  kunci TEXT NOT NULL,
  ukuran INTEGER NOT NULL DEFAULT 0
  );
