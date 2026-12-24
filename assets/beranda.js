/* Beranda galeri: daftar karya bergaya masonry, cari, filter kategori, urutan, halaman penulis. */
(function () {
  'use strict';
  var h = G.h, main = document.getElementById('main');
  // Daftar karya dari server (untuk mesin pencari) diganti daftar interaktif. Pengantar (.intro) tetap.
  Array.prototype.forEach.call(main.querySelectorAll('.ssr'), function (el) { el.remove(); });
  var q = G.param('q') || '', kat = G.param('kategori') || '', urut = G.param('urut') === 'populer' ? 'populer' : 'terbaru', penulis = G.param('penulis') || '';
  var hal = 0, me = null;

  G.header('jelajah');

  function link(over) {
    var p = new URLSearchParams();
    var v = Object.assign({ q: q, kategori: kat, urut: urut === 'populer' ? 'populer' : '', penulis: penulis }, over);
    Object.keys(v).forEach(function (k) { if (v[k]) p.set(k, v[k]); });
    var s = p.toString();
    return '/' + (s ? '?' + s : '');
  }

  var title = h('div');
  var chips = h('div', { class: 'filters', role: 'list' }, [h('a', { class: 'chip' + (kat ? '' : ' on'), href: link({ kategori: '' }), role: 'listitem', text: 'Semua' })]
    .concat(Object.keys(G.KATEGORI).map(function (k) { return h('a', { class: 'chip' + (kat === k ? ' on' : ''), href: link({ kategori: k }), role: 'listitem', text: G.KATEGORI[k] }); })));
  var sort = h('select', { 'aria-label': 'Urutkan', onchange: function () { location.href = link({ urut: sort.value === 'populer' ? 'populer' : '' }); } }, [
    h('option', { value: 'terbaru', text: 'Terbaru' }), h('option', { value: 'populer', text: 'Paling banyak like' }),
  ]);
  sort.value = urut;
  var info = h('span');
  var grid = h('div', { class: 'masonry', 'aria-live': 'polite' });
  var moreBtn = h('button', { class: 'btn', type: 'button', text: 'Muat lebih banyak', onclick: function () { load(); } });
  var more = h('div', { class: 'more', hidden: true }, [moreBtn]);
  main.appendChild(title);
  main.appendChild(chips);
  main.appendChild(h('div', { class: 'bar' }, [info, h('label', {}, ['Urutkan ', sort])]));
  main.appendChild(grid);
  main.appendChild(more);
  // Tanya jawab dari server dipindah ke bawah daftar karya.
  var faq = main.querySelector('.faq');
  if (faq) main.appendChild(faq);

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
          grid.appendChild(h('div', { class: 'empty', style: 'column-span:all' }, [
            h('p', { text: q || kat || penulis ? 'Belum ada karya yang cocok.' : 'Belum ada karya di galeri.' }),
            h('p', {}, ['Punya desain di LiteBIM? Buka ', h('a', { href: 'https://litebim.octonaut.id', text: 'LiteBIM' }), ', lalu klik "Kirim ke Galeri".']),
          ]));
        }
      }
      j.karya.forEach(function (k) { grid.appendChild(G.pin(k, me)); });
      info.textContent = q ? 'Hasil pencarian "' + q + '"' : (kat ? G.KATEGORI[kat] : (penulis ? '' : 'Karya terbaru dari pengguna LiteBIM'));
      more.hidden = !j.lagi;
      hal++;
    }).catch(function (e) {
      grid.textContent = '';
      grid.appendChild(h('div', { class: 'empty', style: 'column-span:all' }, [h('p', { text: e.status === 401 ? 'Masuk dulu untuk melihat galeri.' : e.message })]));
    }).then(function () { moreBtn.disabled = false; });
  }

  G.me().then(function (m) { me = m; load(); });
})();
