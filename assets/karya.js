/* Halaman detail karya: penampil 3D / denah tiap lantai / tampak, info, like jempol, unduh model. */
(function () {
  'use strict';
  var h = G.h, main = document.getElementById('main');
  var id = G.param('id') || '';
  G.header('jelajah');

  function show(k, me) {
    var judulDenah = /denah/i.test(k.judul) ? k.judul : 'Denah ' + k.judul;
    document.title = judulDenah + ' | Galeri Octopus';
    // Teks alt: "Denah Lantai 1 Rumah Tipe 36", "Model 3D Rumah Tipe 36" (sama dengan versi server)
    function alt(g) { var l = g.jenis === '3d' ? 'Model 3D' : (g.label || G.JENIS[g.jenis] || ''); return (l ? l + ' ' : '') + k.judul; }
    var gambar = k.gambar || [];
    var groups = ['3d', 'foto', 'denah', 'tampak', 'potongan'].filter(function (j) { return gambar.some(function (g) { return g.jenis === j; }); });
    var cur = 0, in3d = false, nav = null;
    var stageImg = h('img', { alt: '' });
    // penampil 3D interaktif (hanya bila LiteBIM mengirim jaring 3D-nya)
    var box3d = k.model3d ? h('div', { class: 'nav3dbox', hidden: true }) : null;
    var stage = h('div', { class: 'stage', title: 'Klik untuk memperbesar', onclick: function () { if (in3d) return; var g = gambar[cur]; if (g) G.lightbox(g.url, g.label); } }, box3d ? [stageImg, box3d] : [stageImg]);
    var go3d = null;
    function open3d() {
      in3d = true;
      stage.classList.add('is3d'); stage.removeAttribute('title');
      stageImg.hidden = true; box3d.hidden = false;
      if (go3d) go3d.hidden = true;
      cap.textContent = '3D interaktif: jelajahi model dengan bebas';
      tabs.querySelectorAll('button').forEach(function (b) { var on = b.dataset.j === 'nav3d'; b.className = 'btn sm' + (on ? ' on' : ''); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
      thumbs.querySelectorAll('button').forEach(function (b) { b.className = b.dataset.i === 'nav3d' ? 'on' : ''; });
      if (!nav) nav = Nav3D.mount(box3d, k.model3d); else nav.resume();
    }
    function close3d() {
      if (!in3d) return;
      in3d = false; stage.classList.remove('is3d'); stage.title = 'Klik untuk memperbesar';
      stageImg.hidden = false; box3d.hidden = true; if (go3d) go3d.hidden = false;
      if (nav) nav.pause();
    }
    var cap = h('div', { class: 'stagecap' });
    var tabs = h('div', { class: 'tabs', role: 'tablist' });
    var thumbs = h('div', { class: 'thumbs' });

    function pick(i) {
      if (box3d) close3d();
      cur = i;
      var g = gambar[i];
      stageImg.src = g.url;
      stageImg.alt = alt(g);
      if (g.w && g.h) { stageImg.width = g.w; stageImg.height = g.h; }
      cap.textContent = g.label || G.JENIS[g.jenis];
      tabs.querySelectorAll('button').forEach(function (b) { var on = b.dataset.j === g.jenis; b.className = 'btn sm' + (on ? ' on' : ''); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
      thumbs.querySelectorAll('button').forEach(function (b) { b.className = b.dataset.i === String(i) ? 'on' : ''; });
    }
    if (box3d) {
      tabs.appendChild(h('button', { type: 'button', role: 'tab', class: 'btn sm', 'data-j': 'nav3d', onclick: open3d }, ['3D interaktif']));
      thumbs.appendChild(h('button', { type: 'button', 'data-i': 'nav3d', class: '', title: '3D interaktif', onclick: open3d }, [h('span', { class: 'thumb3d', text: '3D' })]));
      go3d = h('button', { type: 'button', class: 'btn primary go3d', text: 'Jelajahi 3D', onclick: function (e) { e.stopPropagation(); open3d(); } });
      stage.appendChild(go3d);
    }
    groups.forEach(function (j) {
      var n = gambar.filter(function (g) { return g.jenis === j; }).length;
      tabs.appendChild(h('button', { type: 'button', role: 'tab', class: 'btn sm', 'data-j': j, onclick: function () { pick(gambar.findIndex(function (g) { return g.jenis === j; })); } }, [G.JENIS[j] + (n > 1 ? ' (' + n + ')' : '')]));
    });
    gambar.forEach(function (g, i) {
      thumbs.appendChild(h('button', { type: 'button', 'data-i': i, title: g.label || G.JENIS[g.jenis], onclick: function () { pick(i); } }, [h('img', { src: g.url, alt: alt(g), loading: 'lazy' })]));
    });
    document.addEventListener('keydown', function (e) {
      if (in3d || document.querySelector('.lightbox') || /input|textarea|select/i.test((e.target && e.target.tagName) || '')) return;
      if (e.key === 'ArrowRight' && cur < gambar.length - 1) pick(cur + 1);
      if (e.key === 'ArrowLeft' && cur > 0) pick(cur - 1);
    });

    var like = G.likeBtn(k, me, 'besar');
    var share = h('button', { type: 'button', class: 'btn sm', text: 'Salin tautan', onclick: function () {
      var u = location.origin + '/karya?id=' + encodeURIComponent(k.id);
      (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { share.textContent = 'Tautan disalin'; }).catch(function () { prompt('Salin tautan ini:', u); });
    } });
    var actions = h('div', { class: 'actions' }, [like, share]);
    if (k.unduh) {
      actions.appendChild(me
        ? h('a', { class: 'btn sm', href: '/api/karya/' + encodeURIComponent(k.id) + '/model', text: 'Unduh model LiteBIM' })
        : h('span', { class: 'muted', style: 'font-size:13px', text: 'Masuk untuk mengunduh model LiteBIM.' }));
    }
    // status hanya terisi untuk pemilik dan admin; pengunjung biasa hanya melihat karya yang tayang
    var kontak = k.milik || (k.status && k.status !== 'approved') ? null : hubungi(k, me);
    var ubah = null;
    if ((k.milik && k.status !== 'removed') || (me && me.admin)) {
      ubah = h('div', {});
      ubah.appendChild(h('button', { type: 'button', class: 'btn sm', text: k.milik ? 'Ubah karya & izin unduh' : 'Ubah judul & keterangan', onclick: bukaUbah }));
    }
    function bukaUbah() {
      var f = formUbah(k, me, function () { ubah.replaceChild(tombol, f); });
      var tombol = ubah.firstChild;
      ubah.replaceChild(f, tombol);
      f.querySelector('input').focus();
    }
    var side = h('aside', { class: 'side' }, [
      k.status && k.status !== 'approved' ? h('div', { class: 'notice ' + k.status }, [h('b', { text: G.STATUS[k.status] }), k.alasan ? ': ' + k.alasan : '', k.status === 'pending' ? '. Hanya Anda dan moderator yang bisa melihat halaman ini.' : '']) : null,
      h('h1', { text: k.judul }),
      h('a', { class: 'author', href: '/?penulis=' + encodeURIComponent(k.penulis.id) }, [h('span', { class: 'avatar', text: G.initial(k.penulis.nama) }), h('span', { text: k.penulis.nama })]),
      actions,
      kontak,
      h('div', { class: 'facts' }, [
        h('div', {}, [h('small', { text: 'Kategori' }), G.KATEGORI[k.kategori] || '-']),
        h('div', {}, [h('small', { text: 'Jumlah lantai' }), k.lantai ? String(k.lantai) : '-']),
        h('div', {}, [h('small', { text: 'Luas ruang' }), k.luas ? G.angka(k.luas) + ' m²' : '-']),
        h('div', {}, [h('small', { text: k.tayang || !k.dibuat ? 'Tanggal tayang' : 'Tanggal kirim' }), (k.tayang || k.dibuat) ? h('time', { datetime: new Date(k.tayang || k.dibuat).toISOString().slice(0, 10), text: G.tanggal(k.tayang || k.dibuat) }) : '-']),
      ]),
      k.deskripsi ? h('p', { class: 'desc', text: k.deskripsi }) : null,
      k.tags.length ? h('div', { class: 'tags' }, k.tags.map(function (t) { return h('a', { href: '/?q=' + encodeURIComponent(t), text: '#' + t }); })) : null,
      h('p', { class: 'muted', style: 'font-size:13px;margin:0' }, ['Dibuat dengan ', h('a', { href: 'https://litebim.octonaut.id', text: 'LiteBIM' }), '.']),
      ubah,
      k.milik || (me && me.admin) ? h('button', { class: 'btn sm danger', type: 'button', text: k.milik ? 'Hapus karya saya' : 'Hapus (admin)', onclick: function (ev) {
        var b = ev.currentTarget;
        if (b.dataset.yakin !== '1') { b.dataset.yakin = '1'; b.textContent = 'Klik lagi untuk menghapus permanen'; return; }
        b.disabled = true;
        G.api('karya/' + encodeURIComponent(k.id) + '/hapus', { json: {} }).then(function () { location.href = k.milik ? '/saya' : '/moderasi'; }).catch(function (e) { alert(e.message); b.disabled = false; });
      } }) : null,
    ]);
    var rumah = k.kategori === 'rumah';
    var crumbs = h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, [
      h('a', { href: '/', text: 'Kumpulan Denah Rumah Tinggal' }), ' › ',
      h('a', { href: '/?kategori=' + encodeURIComponent(k.kategori), text: rumah ? 'Denah Rumah Tinggal' : 'Desain ' + (G.KATEGORI[k.kategori] || 'Lainnya') }),
    ]);
    main.textContent = '';
    main.appendChild(crumbs);
    main.appendChild(h('div', { class: 'detail' }, [h('section', { class: 'viewer', 'aria-label': 'Gambar karya' }, [tabs, stage, cap, thumbs]), side]));
    if (gambar.length) pick(0);
    if (ubah && location.hash === '#ubah') bukaUbah();
  }

  /** Tombol "Hubungi pemilik" beserta formulir pesannya. Email kedua pihak tidak ditampilkan. */
  function hubungi(k, me) {
    var box = h('div', { class: 'kontak' });
    var tombol = h('button', { type: 'button', class: 'btn primary', text: 'Hubungi pemilik', onclick: buka });
    box.appendChild(tombol);
    function tutup() { box.textContent = ''; box.appendChild(tombol); tombol.focus(); }
    function buka() {
      box.textContent = '';
      if (!me) {
        var lb = h('div', { class: 'loginbox' }, [h('p', { style: 'margin:0', text: 'Masuk dulu untuk mengirim pesan ke ' + k.penulis.nama + '.' })]);
        box.appendChild(lb);
        G.loginButton(lb, function () { location.hash = 'hubungi'; location.reload(); });
        return;
      }
      var isi = h('textarea', { id: 'p-isi', maxlength: 2000, rows: 4, placeholder: 'Contoh: Halo, saya tertarik dengan denah ini. Apakah bisa disesuaikan untuk lahan 8x12?' });
      var err = h('div', { class: 'err', role: 'alert' });
      var kirim = h('button', { type: 'submit', class: 'btn sm primary', text: 'Kirim pesan' });
      var f = h('form', { novalidate: true }, [
        h('div', { class: 'field' }, [h('label', { for: 'p-isi', text: 'Pesan untuk ' + k.penulis.nama }), isi, h('small', { text: 'Pemilik melihat nama akun Google Anda, bukan alamat email. Balasan masuk ke halaman Pesan.' })]),
        h('div', { class: 'actions' }, [kirim, h('button', { type: 'button', class: 'btn sm', text: 'Batal', onclick: tutup })]),
        err,
      ]);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        err.textContent = '';
        if (!isi.value.trim()) { err.textContent = 'Tulis pesan dulu.'; isi.focus(); return; }
        kirim.disabled = true;
        G.api('karya/' + encodeURIComponent(k.id) + '/hubungi', { json: { isi: isi.value.trim() } })
          .then(function (j) { location.href = '/pesan?id=' + encodeURIComponent(j.percakapan); })
          .catch(function (e) { err.textContent = e.message; kirim.disabled = false; });
      });
      box.appendChild(f);
      isi.focus();
    }
    if (me && location.hash === '#hubungi') { history.replaceState(null, '', location.pathname + location.search); setTimeout(buka, 0); }
    return box;
  }

  /** Formulir ubah karya (pemilik atau admin). Izin unduh model hanya untuk pemilik. */
  function formUbah(k, me, batal) {
    var judul = h('input', { type: 'text', id: 'u-judul', maxlength: 80, required: true, value: k.judul });
    var desk = h('textarea', { id: 'u-desk', maxlength: 1000, rows: 6 });
    desk.value = k.deskripsi || '';
    var kat = h('select', { id: 'u-kat' }, Object.keys(G.KATEGORI).map(function (x) { return h('option', { value: x, text: G.KATEGORI[x] }); }));
    kat.value = k.kategori;
    var lantai = h('input', { type: 'number', id: 'u-lantai', min: 0, max: 200, step: 1, value: String(k.lantai || 0) });
    var tags = h('input', { type: 'text', id: 'u-tags', value: k.tags.join(', ') });
    var unduh = k.milik ? h('input', { type: 'checkbox', id: 'u-unduh', checked: k.unduh, disabled: !k.ada_model }) : null;
    var err = h('div', { class: 'err', role: 'alert' });
    var simpan = h('button', { type: 'submit', class: 'btn sm primary', text: 'Simpan' });
    function field(id, label, el, ket) { return h('div', { class: 'field' }, [h('label', { for: id, text: label }), el, ket ? h('small', { text: ket }) : null]); }
    var f = h('form', { novalidate: true }, [
      field('u-judul', 'Judul karya', judul, 'Sebutkan tipe, jumlah kamar, atau ukuran. Contoh: Rumah 2 Lantai 4 Kamar 8x12.'),
      field('u-desk', 'Keterangan', desk),
      field('u-kat', 'Kategori', kat),
      field('u-lantai', 'Jumlah lantai', lantai, 'Mezanin dan loteng tidak dihitung sebagai lantai.'),
      field('u-tags', 'Tag', tags, 'Pisahkan dengan koma, maksimal 6.'),
      unduh ? h('label', { class: 'check' }, [unduh, h('span', {}, ['Izinkan pengguna lain yang sudah masuk mengunduh model LiteBIM ini.',
        h('small', { class: 'muted', style: 'display:block', text: k.ada_model ? 'Bila dimatikan, hanya Anda yang bisa mengunduh berkasnya.' : 'Berkas model tidak tersimpan karena karya dikirim tanpa izin unduh. Kirim ulang dari LiteBIM bila ingin membagikannya.' })])]) : null,
      me && me.admin ? null : h('p', { class: 'muted', style: 'font-size:13px;margin:0 0 10px', text: 'Setelah isinya diubah, karya ditinjau moderator lagi sebelum tampil. Mengubah izin unduh saja langsung berlaku.' }),
      h('div', { class: 'actions' }, [simpan, h('button', { type: 'button', class: 'btn sm', text: 'Batal', onclick: batal })]),
      err,
    ]);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      err.textContent = '';
      if (judul.value.trim().length < 3) { err.textContent = 'Judul minimal 3 huruf.'; judul.focus(); return; }
      simpan.disabled = true;
      var isi = {
        judul: judul.value.trim(), deskripsi: desk.value.trim(), kategori: kat.value, lantai: +lantai.value || 0,
        tags: tags.value.split(/[,#]/).map(function (t) { return t.trim(); }).filter(Boolean),
      };
      if (unduh && k.ada_model) isi.boleh_unduh = unduh.checked;
      G.api('karya/' + encodeURIComponent(k.id) + '/ubah', { json: isi }).then(function () { history.replaceState(null, '', location.pathname + location.search); location.reload(); })
        .catch(function (e) { err.textContent = e.message; simpan.disabled = false; });
    });
    return f;
  }

  Promise.all([G.me(), G.api('karya/' + encodeURIComponent(id)).catch(function (e) { return { error: e }; })]).then(function (x) {
    var me = x[0], j = x[1];
    if (j.error) {
      main.textContent = '';
      main.appendChild(h('div', { class: 'empty' }, [h('p', { text: 'Karya tidak ditemukan, belum tayang, atau sudah diturunkan.' }), h('a', { class: 'btn', href: '/', text: 'Kembali ke galeri' })]));
      return;
    }
    show(j.karya, me);
  });
})();
