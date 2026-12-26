// SEO sisi server untuk halaman publik Galeri (beranda dan detail karya).
//
// Halaman galeri digambar oleh JavaScript, jadi tanpa ini mesin pencari dan pratinjau tautan
// (WhatsApp, Facebook, X) hanya melihat <title> umum dan <main> kosong. Middleware memanggil
// renderSeo() untuk mengganti blok <!--seo-->…<!--/seo--> di <head> (judul, deskripsi, canonical,
// Open Graph, JSON-LD) dan blok <!--isi-->…<!--/isi--> di <main> (H1, teks pengantar, daftar karya
// dengan tautan dan gambar ber-alt). JavaScript halaman mengganti isi <main> saat berjalan, jadi
// tampilan untuk pengunjung tetap sama.
//
// Kata kunci utama beranda: "kumpulan denah rumah tinggal".

import { ensureSchema } from './db.js';

export const SITE = 'https://galeri.octonaut.id';
const NAMA = 'Galeri Desain Octopus';
const KATEGORI = {
  rumah: 'Rumah tinggal', villa: 'Villa', ruko: 'Ruko', kantor: 'Kantor', sekolah: 'Sekolah',
  ibadah: 'Tempat ibadah', interior: 'Interior', lainnya: 'Lainnya',
};
const JENIS = { '3d': '3D', denah: 'Denah', tampak: 'Tampak', potongan: 'Potongan', foto: 'Gambar' };
const DAFTAR_MAKS = 48;

export const BERANDA = {
  title: 'Kumpulan Denah Rumah Tinggal, 3D & Tampak | Galeri Octopus',
  description:
    'Kumpulan denah rumah tinggal dari pengguna LiteBIM, dari rumah tipe 36 sampai rumah 2 lantai. ' +
    'Setiap desain dilengkapi model 3D, denah tiap lantai, dan tampak.',
  h1: 'Kumpulan Denah Rumah Tinggal',
  intro:
    'Lihat denah rumah tinggal karya pengguna LiteBIM, dari rumah tipe 36 sampai rumah 2 lantai. ' +
    'Setiap desain dilengkapi model 3D, denah tiap lantai, dan tampak depan, belakang, serta samping, ' +
    'jadi Anda bisa membandingkan tata ruang, ukuran, dan bentuk atap sebelum membangun.',
};

// Tanya jawab di beranda: tampil sebagai teks biasa dan sebagai FAQPage JSON-LD (isinya harus sama).
export const FAQ = [
  ['Apa isi Galeri Desain Octopus?',
    'Galeri Desain Octopus adalah kumpulan denah rumah tinggal dan desain bangunan karya pengguna LiteBIM. ' +
    'Setiap karya menampilkan model 3D, denah tiap lantai, tampak depan, belakang, dan samping, jumlah lantai, luas ruang, nama desainer, dan tanggal posting.'],
  ['Apakah galeri ini bisa dilihat tanpa daftar?',
    'Ya. Semua karya yang sudah tayang bisa dilihat dan dicari tanpa masuk akun. Masuk dengan Google hanya diperlukan untuk memberi like, mengirim karya, atau mengunduh model.'],
  ['Bagaimana cara mengirim desain rumah ke galeri?',
    'Buat denah dan model rumah di LiteBIM (litebim.octonaut.id), lalu klik tombol Kirim ke Galeri. ' +
    'Gambar 3D, denah, dan tampak dibuat otomatis dari model. Karya tampil di galeri setelah ditinjau moderator.'],
  ['Bisakah model desainnya diunduh?',
    'Bisa, bila pemilik karya mengizinkan. Tombol Unduh model LiteBIM muncul di halaman karya untuk pengunjung yang sudah masuk dengan Google.'],
];

const KAT_TEKS = {
  rumah: {
    title: 'Denah Rumah Tinggal 1 & 2 Lantai, Lengkap 3D | Galeri Octopus',
    h1: 'Denah Rumah Tinggal',
    intro: 'Desain rumah tinggal dari pengguna LiteBIM, lengkap dengan denah tiap lantai, model 3D, dan tampak. Pilih desain untuk melihat luas ruang, jumlah lantai, dan semua gambarnya.',
  },
};

export const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** JSON-LD aman untuk disisipkan di <script>: < > & ditulis sebagai escape unicode. */
export const ldJson = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

const angka = (x) => {
  const n = Number(x || 0);
  return (Math.round(n * 10) / 10).toString().replace('.', ',');
};
const potong = (s, n) => {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n - 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), n - 20)).replace(/[\s,.;:–-]+$/, '') + '…';
};
const isoDate = (ms) => (ms ? new Date(ms).toISOString() : undefined);
const ZONA = 'Asia/Jakarta';
/** Tanggal tampil, mis. "24 Des 2026" (zona WIB). */
export function tanggal(ms) {
  if (!ms) return '';
  try { return new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: ZONA }); }
  catch (e) { return new Date(ms).toISOString().slice(0, 10); }
}
/** <time> yang bisa dibaca mesin pencari: datetime ISO, teks tanggal Indonesia. */
const timeHtml = (ms) => '<time datetime="' + isoDate(ms) + '">' + esc(tanggal(ms)) + '</time>';
const karyaUrl = (id) => SITE + '/karya?id=' + encodeURIComponent(id);
const gambarUrl = (id, idx) => SITE + '/api/karya/' + encodeURIComponent(id) + '/gambar/' + idx;
const isPublic = (env) => !(env && env.GALERI_PUBLIC === '0');

/** Teks alt gambar: "Denah Lantai 1 Rumah Tipe 36 Minimalis Pelana". */
export function altGambar(g, judul) {
  const label = String(g.label || JENIS[g.jenis] || '').trim();
  const pref = g.jenis === '3d' ? 'Model 3D' : label;
  return (pref ? pref + ' ' : '') + judul;
}

const RINGKAS_BAKU = ', lengkap dengan model 3D, denah tiap lantai, dan tampak.';

/** Ringkasan karya untuk meta description. */
export function ringkasKarya(k) {
  const bagian = [];
  if (k.lantai) bagian.push(k.lantai + ' lantai');
  if (k.luas) bagian.push('luas ' + angka(k.luas) + ' m²');
  const jenis = k.kategori === 'rumah' ? 'denah rumah tinggal' : 'denah dan desain ' + (KATEGORI[k.kategori] || 'bangunan').toLowerCase();
  const s = k.judul + ': ' + jenis + (bagian.length ? ' ' + bagian.join(', ') : '');
  // Keterangan dari desainer lebih berguna di hasil pencarian daripada kalimat baku yang sama di semua karya.
  return potong(k.deskripsi ? s + '. ' + k.deskripsi : s + RINGKAS_BAKU, 158);
}

function headHtml({ title, description, canonical, robots, ogType = 'website', image, ld, article }) {
  const t = [
    '<title>' + esc(title) + '</title>',
    '<meta name="description" content="' + esc(description) + '">',
  ];
  if (robots) t.push('<meta name="robots" content="' + esc(robots) + '">');
  if (canonical) t.push('<link rel="canonical" href="' + esc(canonical) + '">');
  t.push(
    '<meta property="og:site_name" content="' + NAMA + '">',
    '<meta property="og:locale" content="id_ID">',
    '<meta property="og:type" content="' + esc(ogType) + '">',
    '<meta property="og:title" content="' + esc(title) + '">',
    '<meta property="og:description" content="' + esc(description) + '">',
  );
  if (canonical) t.push('<meta property="og:url" content="' + esc(canonical) + '">');
  if (image) {
    t.push('<meta property="og:image" content="' + esc(image.url) + '">');
    if (image.w && image.h) t.push('<meta property="og:image:width" content="' + image.w + '">', '<meta property="og:image:height" content="' + image.h + '">');
    if (image.alt) t.push('<meta property="og:image:alt" content="' + esc(image.alt) + '">');
  }
  if (article) {
    if (article.published) t.push('<meta property="article:published_time" content="' + article.published + '">');
    if (article.modified) t.push('<meta property="article:modified_time" content="' + article.modified + '">');
    if (article.author) t.push('<meta name="author" content="' + esc(article.author) + '">');
  }
  t.push('<meta name="twitter:card" content="' + (image ? 'summary_large_image' : 'summary') + '">');
  for (const obj of ld || []) t.push('<script type="application/ld+json">' + ldJson(obj) + '</script>');
  return t.join('\n');
}

function pinHtml(r) {
  const img = r.g_idx == null ? '' :
    '<img src="/api/karya/' + esc(r.id) + '/gambar/' + r.g_idx + '" alt="' + esc(altGambar({ jenis: r.g_jenis, label: r.g_label }, r.judul)) + '"' +
    (r.g_w && r.g_h ? ' width="' + r.g_w + '" height="' + r.g_h + '"' : '') + ' loading="lazy" decoding="async">';
  const info = [KATEGORI[r.kategori] || '', r.lantai ? r.lantai + ' lantai' : '', r.luas ? angka(r.luas) + ' m²' : ''].filter(Boolean).join(' · ');
  return '<a class="pin" href="/karya?id=' + encodeURIComponent(r.id) + '"><div class="ph">' + img + '</div>' +
    '<div class="cap"><h2 class="t">' + esc(r.judul) + '</h2><div class="m"><span>' + esc(r.author_name) + '</span><span>' + esc(info) + '</span></div>' +
    (r.tayang ? '<div class="d">' + timeHtml(r.tayang) + '</div>' : '') + '</div></a>';
}

/** Data dan HTML SEO untuk beranda (/, /?kategori=, /?penulis=, /?q=). */
export async function seoBeranda(url, env) {
  const kat = KATEGORI[url.searchParams.get('kategori')] ? url.searchParams.get('kategori') : '';
  const q = (url.searchParams.get('q') || '').trim();
  const penulis = (url.searchParams.get('penulis') || '').trim().slice(0, 40);
  const urut = ['populer', 'terlama'].includes(url.searchParams.get('urut'));
  const pub = isPublic(env);

  let rows = [];
  if (pub && env && env.GALERI_DB && !q) {
    const db = env.GALERI_DB;
    await ensureSchema(db);
    const where = ["k.status = 'approved'"];
    const args = [];
    if (kat) { where.push('k.kategori = ?'); args.push(kat); }
    if (penulis) { where.push('k.author_id = ?'); args.push(penulis); }
    rows = (await db.prepare(
      `SELECT k.id, k.judul, k.kategori, k.lantai, k.luas, k.author_id, k.author_name, k.tayang, k.ditinjau,
              g.idx AS g_idx, g.w AS g_w, g.h AS g_h, g.jenis AS g_jenis, g.label AS g_label
       FROM karya k LEFT JOIN gambar g ON g.karya_id = k.id AND g.idx = k.sampul
       WHERE ${where.join(' AND ')} ORDER BY k.tayang DESC LIMIT ?`,
    ).bind(...args, DAFTAR_MAKS).all()).results || [];
  }

  let title = BERANDA.title, description = BERANDA.description, h1 = BERANDA.h1, intro = BERANDA.intro;
  let canonical = SITE + '/', robots = '';
  if (kat) {
    const label = KATEGORI[kat];
    const t = KAT_TEKS[kat] || {
      title: 'Desain ' + label + ': Denah, 3D & Tampak | Galeri Octopus',
      h1: 'Desain ' + label,
      intro: 'Desain ' + label.toLowerCase() + ' dari pengguna LiteBIM, lengkap dengan denah tiap lantai, model 3D, dan tampak.',
    };
    title = t.title; h1 = t.h1; intro = t.intro;
    description = potong(t.intro, 158);
    canonical = SITE + '/?kategori=' + kat;
    if (!rows.length) robots = 'noindex, follow';
  }
  if (penulis) {
    const nama = rows[0] && rows[0].author_name;
    title = (nama ? 'Desain karya ' + nama : 'Karya desainer') + ' | Galeri Octopus';
    description = nama ? potong('Kumpulan desain rumah dan bangunan karya ' + nama + ' di ' + NAMA + ': model 3D, denah tiap lantai, dan tampak.', 158) : description;
    canonical = SITE + '/?penulis=' + encodeURIComponent(penulis);
    h1 = ''; // beranda.js menampilkan nama desainer sebagai H1
    if (!rows.length) robots = 'noindex, follow';
  }
  if (q || urut) {
    // Hasil pencarian dan urutan lain adalah salinan beranda: jangan diindeks, tautannya tetap diikuti.
    robots = 'noindex, follow';
    if (q) { title = 'Cari "' + potong(q, 40) + '" | Galeri Octopus'; h1 = ''; }
  }

  const first = rows.find((r) => r.g_idx != null);
  const image = first ? { url: gambarUrl(first.id, first.g_idx), w: first.g_w, h: first.g_h, alt: altGambar({ jenis: first.g_jenis, label: first.g_label }, first.judul) } : null;

  const ld = [];
  if (!kat && !penulis && !q) {
    ld.push({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      '@id': SITE + '/#website',
      name: NAMA,
      alternateName: 'Kumpulan Denah Rumah Tinggal',
      url: SITE + '/',
      description: BERANDA.description,
      inLanguage: 'id-ID',
      publisher: { '@type': 'Organization', name: 'Octonaut', url: 'https://octonaut.id/' },
      potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: SITE + '/?q={search_term_string}' }, 'query-input': 'required name=search_term_string' },
    });
  }
  if (!q && rows.length) {
    ld.push({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: h1 || title,
      description,
      url: canonical,
      inLanguage: 'id-ID',
      isPartOf: { '@id': SITE + '/#website' },
      dateModified: isoDate(Math.max(...rows.map((r) => Math.max(r.tayang || 0, r.ditinjau || 0)))),
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: rows.length,
        itemListElement: rows.map((r, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          item: {
            '@type': 'CreativeWork',
            '@id': karyaUrl(r.id) + '#karya',
            name: r.judul,
            url: karyaUrl(r.id),
            genre: r.kategori === 'rumah' ? 'Denah rumah tinggal' : 'Desain ' + (KATEGORI[r.kategori] || 'bangunan').toLowerCase(),
            author: { '@type': 'Person', name: r.author_name, url: SITE + '/?penulis=' + encodeURIComponent(r.author_id) },
            datePublished: isoDate(r.tayang),
            image: r.g_idx != null ? gambarUrl(r.id, r.g_idx) : undefined,
          },
        })),
      },
    });
  }

  // .intro tetap tampil setelah JavaScript berjalan; .ssr (daftar karya) diganti oleh beranda.js.
  const body = [];
  if (h1) {
    const ajak = !kat && !penulis && !q
      ? '<p class="muted">Punya desain sendiri? Buat denah dan model rumah di <a href="https://litebim.octonaut.id">LiteBIM</a>, lalu kirim ke galeri.</p>'
      : '';
    body.push('<section class="intro"><h1>' + esc(h1) + '</h1><p>' + esc(intro) + '</p>' + ajak + '</section>');
  }
  if (rows.length) body.push('<div class="masonry ssr">' + rows.map(pinHtml).join('') + '</div>');
  if (!kat && !penulis && !q) {
    // Tetap tampil setelah JavaScript berjalan (beranda.js memindahkannya ke bawah daftar karya).
    body.push('<section class="faq" aria-labelledby="faq-judul"><h2 id="faq-judul">Tanya jawab</h2>' +
      FAQ.map((f) => '<h3>' + esc(f[0]) + '</h3><p>' + esc(f[1]) + '</p>').join('') + '</section>');
    ld.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      inLanguage: 'id-ID',
      mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f[0], acceptedAnswer: { '@type': 'Answer', text: f[1] } })),
    });
  }

  return { status: 200, head: headHtml({ title, description, canonical, robots, image, ld }), body: body.join('\n') };
}

/** Data dan HTML SEO untuk halaman detail karya (/karya?id=…). */
export async function seoKarya(url, env) {
  const id = (url.searchParams.get('id') || '').trim().slice(0, 40);
  const notFound = {
    status: 404,
    head: headHtml({ title: 'Karya tidak ditemukan | Galeri Octopus', description: BERANDA.description, robots: 'noindex, follow' }),
    body: '',
  };
  if (!id || !env || !env.GALERI_DB) return notFound;
  if (!isPublic(env)) return { status: 200, head: headHtml({ title: 'Karya · ' + NAMA, description: BERANDA.description, robots: 'noindex, follow' }), body: '' };
  const db = env.GALERI_DB;
  await ensureSchema(db);
  const k = await db.prepare("SELECT * FROM karya WHERE id = ? AND status = 'approved'").bind(id).first();
  if (!k) {
    // Karya belum tayang (milik sendiri / admin) tetap bisa dibuka lewat JavaScript, tapi tidak diindeks.
    const ada = await db.prepare('SELECT 1 AS x FROM karya WHERE id = ?').bind(id).first();
    return ada ? { ...notFound, status: 200 } : notFound;
  }
  const gs = (await db.prepare('SELECT idx, jenis, label, w, h FROM gambar WHERE karya_id = ? ORDER BY idx').bind(id).all()).results || [];
  const tags = k.tags ? k.tags.split(',').filter(Boolean) : [];
  const canonical = karyaUrl(k.id);
  const isRumah = k.kategori === 'rumah';
  const judulDenah = /denah/i.test(k.judul) ? k.judul : 'Denah ' + k.judul;
  const title = judulDenah + ' | Galeri Octopus';
  const description = ringkasKarya(k);
  const sampul = gs.find((g) => g.idx === k.sampul) || gs[0];
  const image = sampul ? { url: gambarUrl(k.id, sampul.idx), w: sampul.w, h: sampul.h, alt: altGambar(sampul, k.judul) } : null;
  const katLabel = KATEGORI[k.kategori] || 'Lainnya';

  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'CreativeWork',
      '@id': canonical + '#karya',
      name: k.judul,
      headline: judulDenah,
      description,
      url: canonical,
      inLanguage: 'id-ID',
      genre: isRumah ? 'Denah rumah tinggal' : 'Desain ' + katLabel.toLowerCase(),
      keywords: [isRumah ? 'denah rumah tinggal' : 'denah ' + katLabel.toLowerCase(), ...tags.map((t) => t.replace(/-/g, ' '))].join(', '),
      author: { '@type': 'Person', name: k.author_name, url: SITE + '/?penulis=' + encodeURIComponent(k.author_id) },
      datePublished: isoDate(k.tayang),
      dateModified: isoDate(Math.max(k.tayang || 0, k.ditinjau || 0)),
      image: gs.map((g) => ({ '@type': 'ImageObject', contentUrl: gambarUrl(k.id, g.idx), caption: altGambar(g, k.judul), width: g.w || undefined, height: g.h || undefined })),
      isPartOf: { '@id': SITE + '/#website' },
      interactionStatistic: { '@type': 'InteractionCounter', interactionType: 'https://schema.org/LikeAction', userInteractionCount: k.suka || 0 },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: BERANDA.h1, item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: isRumah ? 'Denah Rumah Tinggal' : 'Desain ' + katLabel, item: SITE + '/?kategori=' + k.kategori },
        { '@type': 'ListItem', position: 3, name: k.judul, item: canonical },
      ],
    },
  ];

  const facts = [
    ['Kategori', katLabel], ['Jumlah lantai', k.lantai ? String(k.lantai) : '-'],
    ['Luas ruang', k.luas ? angka(k.luas) + ' m²' : '-'], ['Desainer', k.author_name],
  ];
  const ciri = [k.lantai ? k.lantai + ' lantai' : '', k.luas ? 'luas ruang ' + angka(k.luas) + ' m²' : ''].filter(Boolean).join(' dengan ');
  const tentang = k.judul + ' adalah ' + (isRumah ? 'desain rumah tinggal' : 'desain ' + katLabel.toLowerCase()) + (ciri ? ' ' + ciri : '') +
    ' karya ' + k.author_name + ', dibuat dengan LiteBIM' + (gs.length ? ' dan dilengkapi ' + gs.length + ' gambar (model 3D, denah, dan tampak)' : '') + '.';
  const body = [
    '<nav class="crumbs" aria-label="Breadcrumb"><a href="/">' + esc(BERANDA.h1) + '</a> › <a href="/?kategori=' + esc(k.kategori) + '">' + esc(isRumah ? 'Denah Rumah Tinggal' : 'Desain ' + katLabel) + '</a></nav>',
    '<article class="page"><h1>' + esc(k.judul) + '</h1>',
    '<p class="lead">' + esc(ringkasKarya({ ...k, deskripsi: '' })) + '</p>',
    k.deskripsi ? '<p class="desc">' + esc(k.deskripsi) + '</p>' : '',
    '<dl class="facts">' + facts.map((f) => '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>').join('') +
      (k.tayang ? '<div><dt>Tanggal tayang</dt><dd>' + timeHtml(k.tayang) + '</dd></div>' : '') + '</dl>',
    '<p>' + esc(tentang) + (k.tayang ? ' Diposting di ' + NAMA + ' pada ' + esc(tanggal(k.tayang)) + '.' : '') + '</p>',
    gs.map((g) => '<figure><img src="/api/karya/' + esc(k.id) + '/gambar/' + g.idx + '" alt="' + esc(altGambar(g, k.judul)) + '"' +
      (g.w && g.h ? ' width="' + g.w + '" height="' + g.h + '"' : '') + ' loading="lazy" decoding="async"><figcaption>' + esc(g.label || JENIS[g.jenis] || '') + '</figcaption></figure>').join(''),
    tags.length ? '<p>' + tags.map((t) => '<a href="/?q=' + encodeURIComponent(t) + '">#' + esc(t) + '</a>').join(' ') + '</p>' : '',
    '</article>',
  ].join('\n');

  const article = { published: isoDate(k.tayang), modified: isoDate(Math.max(k.tayang || 0, k.ditinjau || 0)), author: k.author_name };
  return { status: 200, head: headHtml({ title, description, canonical, ogType: 'article', image, ld, article }), body };
}

/** Ganti blok penanda di HTML. Bila penanda tidak ada, HTML dibiarkan. */
export function inject(html, { head, body }) {
  let out = html;
  if (head != null) out = out.replace(/<!--seo-->[\s\S]*?<!--\/seo-->/, () => '<!--seo-->\n' + head + '\n<!--/seo-->');
  if (body != null) out = out.replace(/<!--isi-->[\s\S]*?<!--\/isi-->/, () => '<!--isi-->' + body + '<!--/isi-->');
  return out;
}

/** Pilih renderer menurut path. null = halaman tanpa SEO dinamis. */
export function seoRoute(pathname) {
  if (pathname === '/' || pathname === '/index.html' || pathname === '/index') return seoBeranda;
  if (pathname === '/karya' || pathname === '/karya.html' || pathname === '/karya/') return seoKarya;
  return null;
}

/** Peta situs: beranda, kategori yang berisi, dan semua karya yang tayang (dengan gambarnya). */
export async function sitemapXml(env) {
  const urls = [];
  const xe = (s) => esc(s).replace(/'/g, '&apos;');
  let rows = [], gs = [];
  if (env && env.GALERI_DB && isPublic(env)) {
    const db = env.GALERI_DB;
    await ensureSchema(db);
    rows = (await db.prepare("SELECT id, judul, kategori, tayang, ditinjau FROM karya WHERE status = 'approved' ORDER BY tayang DESC LIMIT 5000").all()).results || [];
    if (rows.length) gs = (await db.prepare("SELECT g.karya_id, g.idx FROM gambar g JOIN karya k ON k.id = g.karya_id WHERE k.status = 'approved' ORDER BY g.karya_id, g.idx").all()).results || [];
  }
  const last = (r) => new Date(Math.max(r.tayang || 0, r.ditinjau || 0) || Date.now()).toISOString().slice(0, 10);
  const newest = rows[0] ? last(rows[0]) : null;
  urls.push({ loc: SITE + '/', lastmod: newest });
  const kats = [...new Set(rows.map((r) => r.kategori))].filter((k) => KATEGORI[k]);
  for (const k of kats) urls.push({ loc: SITE + '/?kategori=' + k, lastmod: last(rows.find((r) => r.kategori === k)) });
  const byK = new Map();
  for (const g of gs) { if (!byK.has(g.karya_id)) byK.set(g.karya_id, []); byK.get(g.karya_id).push(g.idx); }
  for (const r of rows) urls.push({ loc: karyaUrl(r.id), lastmod: last(r), images: (byK.get(r.id) || []).map((i) => gambarUrl(r.id, i)) });
  const body = urls.map((u) => '<url><loc>' + xe(u.loc) + '</loc>' + (u.lastmod ? '<lastmod>' + u.lastmod + '</lastmod>' : '') +
    (u.images || []).map((i) => '<image:image><image:loc>' + xe(i) + '</image:loc></image:image>').join('') + '</url>').join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' + body + '\n</urlset>\n';
}

/** /llms.txt: ringkasan galeri dalam Markdown untuk asisten AI (ChatGPT, Gemini, Claude, Perplexity). */
export async function llmsTxt(env) {
  const satu = (x) => String(x == null ? '' : x).replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  let rows = [];
  if (env && env.GALERI_DB && isPublic(env)) {
    const db = env.GALERI_DB;
    await ensureSchema(db);
    rows = (await db.prepare("SELECT id, judul, kategori, lantai, luas, author_name, tayang FROM karya WHERE status = 'approved' ORDER BY tayang DESC LIMIT 200").all()).results || [];
  }
  const t = [
    '# ' + NAMA,
    '',
    '> ' + BERANDA.description,
    '',
    BERANDA.intro + ' Karya dikirim dari LiteBIM (https://litebim.octonaut.id), aplikasi desain bangunan dari Octonaut (https://octonaut.id), dan tampil setelah ditinjau moderator.',
    '',
    '## Halaman utama',
    '',
    '- [Kumpulan Denah Rumah Tinggal](' + SITE + '/): semua karya terbaru',
    '- [Denah Rumah Tinggal](' + SITE + '/?kategori=rumah): desain rumah tinggal 1 dan 2 lantai',
    '- [Peta situs](' + SITE + '/sitemap.xml): daftar lengkap halaman karya',
    '',
  ];
  if (rows.length) {
    t.push('## Karya terbaru', '');
    for (const r of rows) {
      const info = [KATEGORI[r.kategori] || '', r.lantai ? r.lantai + ' lantai' : '', r.luas ? angka(r.luas) + ' m²' : '', 'karya ' + satu(r.author_name), r.tayang ? 'diposting ' + isoDate(r.tayang).slice(0, 10) : ''].filter(Boolean).join(', ');
      t.push('- [' + satu(r.judul).replace(/[\[\]]/g, '') + '](' + karyaUrl(r.id) + '): ' + info);
    }
    t.push('');
  }
  t.push('## Tanya jawab', '');
  for (const f of FAQ) t.push('### ' + f[0], '', f[1], '');
  return t.join('\n');
}
