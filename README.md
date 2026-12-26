# Galeri Desain Octopus

Galeri bergaya Pinterest untuk karya pengguna LiteBIM. Pengguna mengirim karya dari LiteBIM (tombol
**🖼 Kirim ke Galeri**), admin memoderasi, lalu karya tampil publik dengan gambar 3D, denah tiap lantai,
dan empat tampak. Pengunjung bisa mencari, memfilter kategori, menyukai karya, membuka halaman desainer,
dan (bila pemilik mengizinkan) mengunduh model LiteBIM-nya.

## Cara kerja

1. Di LiteBIM, `galeri-kirim.js` membuat gambar dari model yang terbuka memakai fungsi lembar kerja
   (3D dari sudut kamera saat ini, denah setiap lantai yang berisi, tampak depan/belakang/kiri/kanan).
   Model pengguna hanya dibaca, tidak diubah atau disimpan.
2. LiteBIM membuka `galeri.octonaut.id/kirim` di jendela baru dan menyerahkan gambar lewat `postMessage`.
   Halaman kirim hanya menerima pesan dari asal yang terdaftar (`GALERI_ASAL_KIRIM`).
3. Pengguna masuk dengan Google, mengisi judul, kategori, tag, memilih gambar dan sampul, mencentang
   pernyataan bahwa karya itu miliknya, lalu mengirim. Status awal: **Menunggu moderasi**.
4. Bila LiteBIM menyertakan jaring 3D ringkas (`model3d`, gzip "LBM3", ±20–500 KB), halaman karya punya tab
   **3D interaktif**: orbit (putar/geser/zoom), mode **Jalan** (W A S D atau tombol arah di layar sentuh, pilih
   lantai), tampilan Perspektif/Atas/Depan/Samping, penggeser **Potong** untuk melihat isi tiap lantai, dan layar
   penuh. Penampil memakai three.js r128 (`assets/three.min.js`, MIT) yang baru dimuat saat tab dibuka.
5. Admin membuka `/moderasi`: **Setujui & tayangkan**, **Tolak** (dengan alasan), **Turunkan** karya yang
   sudah tayang, atau **Hapus permanen**. Pemilik melihat status dan alasan di `/saya`, dan bisa menghapus
   karyanya sendiri kapan saja.
6. Judul, keterangan, kategori, tag, dan jumlah lantai bisa diubah dari halaman karya (tombol **Ubah karya &
   izin unduh**, atau **Ubah** di `/saya`). Perubahan oleh admin langsung berlaku. Perubahan oleh pemilik biasa
   mengembalikan karya ke **Menunggu moderasi**. Karya yang diturunkan hanya bisa diubah admin.
   Izin unduh model hanya bisa diubah pengunggahnya dan langsung berlaku tanpa moderasi ulang.
7. Pengunjung yang sudah masuk bisa menekan **Hubungi pemilik** di halaman karya. Percakapan berlangsung di
   `/pesan`, dengan tanda pesan belum dibaca di menu. Hanya dua pihak yang bisa membuka percakapan; email tidak
   ditampilkan ke siapa pun. Tiap pihak bisa memblokir atau melaporkan lawan bicaranya. Laporan membawa salinan 20 pesan
   terakhir ke `/moderasi?status=laporan`, dan admin bisa melarang akun terlapor mengirim pesan.
   Batas per akun per 24 jam: 10 percakapan baru dan 100 pesan. Sebelum dibalas, pengunjung hanya bisa mengirim 3 pesan.

Batas: 10 kiriman per pengguna per 24 jam, maksimal 5 yang menunggu moderasi, 16 gambar per karya,
1,9 MB per gambar. Gambar dicek dari isi berkasnya (JPEG/PNG/WebP saja). Email pengirim tidak pernah
tampil di galeri; hanya admin yang melihatnya.

## Struktur

| Berkas | Isi |
|---|---|
| `index.html`, `karya.html`, `kirim.html`, `saya.html`, `pesan.html`, `moderasi.html` | halaman (JS di `assets/`) |
| `functions/api/[[path]].js` | API: daftar, detail, gambar, kirim, suka, ubah, hapus, pesan, moderasi, login |
| `functions/_middleware.js` | header keamanan + CSP bernonce |
| `functions/_lib/` | login Google & cookie sesi (`__Host-galeri`), penyimpanan berkas, skema D1 |
| `schema.sql` | skema D1 (opsional: API membuat tabel sendiri saat pertama dipakai) |

## Pemasangan di Cloudflare

1. **Workers & Pages → Create → Pages → Connect to Git**, pilih repo ini. Build command kosong,
   output directory `/`.
2. **D1 → Create database**, nama `galeri`. Lalu di proyek Pages: **Settings → Bindings → D1 database**,
   nama variabel `GALERI_DB`, pilih database `galeri`.
3. **Settings → Variables and Secrets** (Production dan Preview):

| Nama | Jenis | Wajib | Keterangan |
|---|---|---|---|
| `SESSION_SECRET` | Secret | Tidak | Kunci cookie sesi. Bila kosong, galeri membuat kunci acak sendiri dan menyimpannya di D1 (tabel `pengaturan`). |
| `GALERI_ADMINS` | Variable | Ya | Email admin moderasi, dipisah koma. |
| `GALERI_ASAL_KIRIM` | Variable | Tidak | Bawaan `https://litebim.octonaut.id`. |
| `GALERI_PUBLIC` | Variable | Tidak | `0` = galeri hanya untuk pengguna yang sudah masuk. Bawaan: publik. |
| `GOOGLE_CLIENT_ID` | Variable | Tidak | Bawaan: client ID LiteBIM. |
| `LOGIN_LOG_ENDPOINT` | Variable | Tidak | URL Apps Script pencatat pengunjung. Kosong = tidak dicatat. |
| `ALLOWED_EMAILS` / `ALLOWED_DOMAINS` | Variable | Tidak | Batasi siapa yang boleh masuk. |

4. **Custom domains → Set up a custom domain**: `galeri.octonaut.id`.
5. Google Cloud Console → **APIs & Services → Credentials**, buka OAuth client LiteBIM, tambahkan
   `https://galeri.octonaut.id` (dan alamat `*.pages.dev` bila ingin login di pratinjau) ke
   **Authorized JavaScript origins**.
6. Opsional, bila galeri sudah ramai: buat bucket R2 dan pasang binding `GALERI_R2`. Berkas baru lalu
   disimpan di R2. Pasang R2 sebelum ada karya, karena berkas yang sudah tersimpan di D1 tidak
   dipindahkan otomatis dan tidak terbaca lagi setelah R2 dipasang.

## Biaya (paket gratis Cloudflare)

- **D1 gratis:** 5 GB per akun (500 MB per database), 5 juta baris dibaca dan 100 ribu baris ditulis per hari.
  Satu karya rata-rata ±0,35 MB gambar WebP, jadi satu database muat sekitar 1.000 karya.
- **Pages Functions:** 100 ribu permintaan per hari (kuota Workers gratis). Setiap gambar lewat fungsi,
  jadi satu halaman galeri berisi 24 kartu ≈ 25 permintaan, atau ±4.000 kunjungan halaman per hari.
  Gambar yang tayang di-cache di browser dan di edge Cloudflare.
- **R2** tidak dipakai kecuali binding `GALERI_R2` dipasang. R2 punya kuota gratis 10 GB, tetapi
  mengaktifkannya meminta kartu pembayaran di akun Cloudflare.

## SEO

- Kata kunci utama beranda: **kumpulan denah rumah tinggal**.
- `functions/_lib/seo.js` dipanggil middleware untuk `/` dan `/karya`: mengganti blok `<!--seo-->` di
  `<head>` (judul, deskripsi, canonical, Open Graph, JSON-LD) dan blok `<!--isi-->` di `<main>` (H1,
  pengantar, daftar karya dengan tautan dan alt gambar) dari data D1. JavaScript halaman lalu
  menggantikan daftar itu dengan tampilan interaktif; pengantar beranda tetap tampil.
- Pencarian (`?q=`) dan urutan selain terbaru (`?urut=terlama`, `?urut=populer`) diberi `noindex, follow`. Karya yang tidak ada dijawab 404.
- `/sitemap.xml` dibuat otomatis (beranda, kategori berisi, semua karya tayang beserta gambarnya).
  `robots.txt` mengizinkan `/api/karya/*/gambar/` supaya gambar bisa diindeks.
- Bila D1 gagal dibaca, halaman statis tetap dikirim dengan teks SEO bawaan.
- Tanggal posting (waktu karya disetujui tayang) tampil di kartu dan halaman karya sebagai `<time datetime>`,
  dan masuk ke JSON-LD (`datePublished`) serta `article:published_time`.
- Beranda memuat bagian **Tanya jawab** (teks biasa + `FAQPage` JSON-LD dari `FAQ` di `seo.js`; isinya harus sama).
- `/llms.txt` dibuat otomatis untuk asisten AI: ringkasan galeri, halaman utama, 200 karya tayang terbaru, tanya jawab.
- `robots.txt` menyebut crawler mesin pencari dan AI (GPTBot, OAI-SearchBot, Google-Extended, ClaudeBot,
  PerplexityBot, dll.) dengan aturan yang sama. Pastikan juga **Cloudflare → Security → Bots / AI Crawl Control**
  tidak memblokir crawler AI, karena pengaturan itu berlaku sebelum robots.txt dibaca.

## Uji

```
npm test
```

Uji memakai tiruan D1 di atas `node:sqlite` (Node 22.5+).
