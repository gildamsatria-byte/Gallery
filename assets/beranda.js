/* Beranda galeri: daftar karya bergaya masonry, cari, filter kategori, urutan, halaman penulis. */
(function () {
  'use strict';
  var h = G.h, main = document.getElementById('main');
  // Daftar karya dari server (untuk mesin pencari) diganti daftar interaktif. Pengantar (.intro) tetap.
  Array.prototype.forEach.call(main.querySelectorAll('.ssr'), function (el) { el.remove(); });
  var q = G.param('q') || '', kat = G.param('kategori') || '', urut = G.param('urut'), penulis = G.param('penulis') || '';
  var hal = 0, me = null;
  var URUTAN = [['terbaru', 'Terbaru'], ['terlama', 'Terlama'], ['populer', 'Like terbanyak']];
  if (urut !== 'populer' && urut !== 'terlama') urut = 'terbaru';

  G.header('jelajah');

  function link(over) {
    var p = new URLSearchParams();
    var v = Object.assign({ q: q, kategori: kat, urut: urut === 'terbaru' ? '' : urut, penulis: penulis }, over);
    Object.keys(v).forEach(function (k) { if (v[k]) p.set(k, v[k]); });
    var s = p.toString();
    return '/' + (s ? '?' + s : '');
  }

  var title = h('div');
  var chips = h('div', { class: 'filters', role: 'list' }, [h('a', { class: 'chip' + (kat ? '' : ' on'), href: link({ kategori: '' }), role: 'listitem', text: 'Semua' })]
    .concat(Object.keys(G.KATEGORI).map(function (k) { return h('a', { class: 'chip' + (kat === k ? ' on' : ''), href: link({ kategori: k }), role: 'listitem', text: G.KATEGORI[k] }); })));
  var sort = h('div', { class: 'urut', role: 'group', 'aria-label': 'Urutkan karya' }, URUTAN.map(function (u) {
    var a = h('a', { href: link({ urut: u[0] === 'terbaru' ? '' : u[0] }), class: urut === u[0] ? 'on' : '', text: u[1] });
    if (urut === u[0]) a.setAttribute('aria-current', 'true');
    return a;
  }));
  var info = h('span');
  var grid = h('div', { class: 'masonry baris', 'aria-live': 'polite' });
  var moreBtn = h('button', { class: 'btn', type: 'button', text: 'Muat lebih banyak', onclick: function () { load(); } });
  var more = h('div', { class: 'more', hidden: true }, [moreBtn]);
  main.appendChild(title);
  main.appendChild(chips);
  main.appendChild(h('div', { class: 'bar' }, [info, sort]));
  main.appendChild(grid);
  main.appendChild(more);
  // Tanya jawab dari server dipindah ke bawah daftar karya.
  var faq = main.querySelector('.faq');
  if (faq) main.appendChild(faq);

  // Susun kartu dari atas ke bawah sesuai urutan: setiap kartu berikutnya masuk ke kolom yang paling pendek,
  // jadi karya pertama selalu di atas dan karya terakhir di bawah. Selisih kecil dianggap satu baris (kiri dulu).
  var SEBARIS = 40;
  function susun() {
    var pins = grid.querySelectorAll('.pin'), lebar = grid.clientWidth;
    if (!pins.length || !lebar) { grid.style.height = ''; return; }
    var hp = window.matchMedia('(max-width:640px)').matches, jarak = hp ? 10 : 16;
    var n = hp ? 2 : Math.max(1, Math.floor((lebar + jarak) / (250 + jarak)));
    var w = (lebar - jarak * (n - 1)) / n, tinggi = [], i;
    for (i = 0; i < n; i++) tinggi.push(0);
    for (i = 0; i < pins.length; i++) pins[i].style.width = w + 'px';
    var ukuran = Array.prototype.map.call(pins, function (p) { return p.offsetHeight; });
    for (i = 0; i < pins.length; i++) {
      var min = Math.min.apply(null, tinggi), c = 0;
      while (tinggi[c] > min + SEBARIS) c++;
      pins[i].style.left = c * (w + jarak) + 'px';
      pins[i].style.top = tinggi[c] + 'px';
      tinggi[c] += ukuran[i] + jarak;
    }
    grid.style.height = Math.max.apply(null, tinggi) + 'px';
  }
  // Susun ulang saat lebar layar berubah atau tinggi kartu berubah (misalnya setelah font dimuat).
  var pengamat = window.ResizeObserver ? new ResizeObserver(susun) : null;
  if (pengamat) pengamat.observe(grid); else window.addEventListener('resize', susun);

  function load() {
    moreBtn.disabled = true;
    var p = new URLSearchParams({ hal: String(hal), urut: urut });
    if (q) p.set('q', q);
    if (kat) p.set('kategori', kat);
    if (penulis) p.set('penulis', penulis);
    G.api('karya?' + p.toString()).then(function (j) {
      if (hal === 0) {
        grid.textContent = '';
        if (penulis) {
          title.appendChild(h('div', { class: 'page', style: 'padding-bottom:0' }, [
            h('div', { class: 'author' }, [h('span', { class: 'avatar', text: G.initial(j.penulis && j.penulis.nama) }), h('h1', { style: 'margin:0', text: j.penulis ? j.penulis.nama : 'Desainer' })]),
            h('p', { class: 'lead', style: 'margin-top:6px' }, [h('a', { href: link({ penulis: '' }), text: '← Semua karya' })]),
          ]));
        }
        if (!j.karya.length) {
          grid.appendChild(h('div', { class: 'empty' }, [
            h('p', { text: q || kat || penulis ? 'Belum ada karya yang cocok.' : 'Belum ada karya di galeri.' }),
            h('p', {}, ['Punya desain di LiteBIM? Buka ', h('a', { href: 'https://litebim.octonaut.id', text: 'LiteBIM' }), ', lalu klik "Kirim ke Galeri".']),
          ]));
        }
      }
      j.karya.forEach(function (k) {
        var p = G.pin(k, me);
        grid.appendChild(p);
        if (pengamat) pengamat.observe(p);
      });
      susun();
      info.textContent = q ? 'Hasil pencarian "' + q + '"' : (kat ? G.KATEGORI[kat] : (penulis ? '' : { terbaru: 'Karya terbaru', terlama: 'Karya terlama', populer: 'Karya dengan like terbanyak' }[urut] + ' dari pengguna LiteBIM'));
      more.hidden = !j.lagi;
      hal++;
    }).catch(function (e) {
      grid.textContent = '';
      grid.style.height = '';
      grid.appendChild(h('div', { class: 'empty' }, [h('p', { text: e.status === 401 ? 'Masuk dulu untuk melihat galeri.' : e.message })]));
    }).then(function () { moreBtn.disabled = false; });
  }

  G.me().then(function (m) { me = m; load(); });
})();
