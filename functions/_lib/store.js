// Penyimpanan berkas Galeri (gambar dan model).
//
// - Bila binding R2 `GALERI_R2` ada, berkas disimpan di R2 (kapasitas besar, cocok bila galeri ramai).
// - Bila tidak, berkas disimpan sebagai BLOB di D1 (tabel `berkas`). Ini cukup untuk tahap awal dan
//   tidak butuh R2 sama sekali. Batas D1: maksimal ~2 MB per baris, jadi setiap berkas dibatasi
//   MAX_BLOB byte (gambar dikirim LiteBIM sudah diperkecil dan dikompres).

export const MAX_BLOB = 1_900_000;

export function toBytes(v) {
  if (v == null) return null;
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  if (Array.isArray(v)) return Uint8Array.from(v); // D1 lama mengembalikan BLOB sebagai array angka
  return null;
}

export function makeStore(env) {
  const r2 = env && env.GALERI_R2;
  const db = env && env.GALERI_DB;
  if (r2) {
    return {
      kind: 'r2',
      async put(key, bytes, type) {
        await r2.put(key, bytes, { httpMetadata: { contentType: type } });
      },
      async get(key) {
        const o = await r2.get(key);
        if (!o) return null;
        return { bytes: new Uint8Array(await o.arrayBuffer()), type: (o.httpMetadata && o.httpMetadata.contentType) || 'application/octet-stream' };
      },
      async del(keys) {
        if (keys.length) await r2.delete(keys);
      },
    };
  }
  return {
    kind: 'd1',
    async put(key, bytes, type) {
      if (bytes.byteLength > MAX_BLOB) throw new Error('besar');
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      await db.prepare('INSERT OR REPLACE INTO berkas (key, type, size, data) VALUES (?, ?, ?, ?)').bind(key, type, bytes.byteLength, buf).run();
    },
    async get(key) {
      const r = await db.prepare('SELECT type, data FROM berkas WHERE key = ?').bind(key).first();
      if (!r) return null;
      return { bytes: toBytes(r.data), type: r.type };
    },
    async del(keys) {
      for (const k of keys) await db.prepare('DELETE FROM berkas WHERE key = ?').bind(k).run();
    },
  };
}

/** Kenali jenis gambar dari byte awal (tidak percaya nama atau content-type kiriman browser). */
export function sniffImage(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

/** Ukuran gambar (lebar, tinggi) dari header PNG/JPEG/WebP; null bila tidak terbaca. */
export function imageSize(b, type) {
  try {
    if (type === 'image/png') return { w: (b[16] << 24 | b[17] << 16 | b[18] << 8 | b[19]) >>> 0, h: (b[20] << 24 | b[21] << 16 | b[22] << 8 | b[23]) >>> 0 };
    if (type === 'image/webp') {
      const f = String.fromCharCode(b[12], b[13], b[14], b[15]);
      if (f === 'VP8 ') return { w: (b[26] | b[27] << 8) & 0x3fff, h: (b[28] | b[29] << 8) & 0x3fff };
      if (f === 'VP8L') { const n = b[21] | b[22] << 8 | b[23] << 16 | b[24] << 24; return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
      if (f === 'VP8X') return { w: 1 + (b[24] | b[25] << 8 | b[26] << 16), h: 1 + (b[27] | b[28] << 8 | b[29] << 16) };
    }
    if (type === 'image/jpeg') {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b[i + 5] << 8 | b[i + 6], w: b[i + 7] << 8 | b[i + 8] };
        i += 2 + (b[i + 2] << 8 | b[i + 3]);
      }
    }
  } catch (e) { /* abaikan */ }
  return null;
}
