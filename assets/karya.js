/* Halaman detail karya: penampil 3D / denah tiap lantai / tampak, info, like jempol, unduh model. */
(function () {
  'use strict';
  var h = G.h, main = document.getElementById('main');
  var id = G.param('id') || '';
  G.header('jelajah');

  function show(k, me) {
    var judulDenah = /denah/i.test(k.judul) ? k.judul : 'Denah ' + k.judul;
    document.title = judulDenah + ': 3D & Tampak | Galeri Octopus';
    // Teks alt: "Denah Lantai 1 Rumah Tipe 36", "Model 3D Rumah Tipe 36" (sama dengan versi server)
    function alt(g) { var l = g.jenis === '3d' ? 'Model 3D' : (g.label || G.JENIS[g.jenis] || ''); return (l ? l + ' ' : '') + k.judul; }
    var gambar = k.gambar || [];
    var groups = ['3d', 'denah', 'tampak', 'potongan'].filter(function (j) { return gambar.some(function (g) { return g.jenis === j; }); });
    var cur = 0;
    var stageImg = h('img', { alt: '' });
    var stage = h('div', { class: 'stage', title: 'Klik untuk memperbesar', onclick: function () { var g = gambar[cur]; if (g) G.lightbox(g.url, g.label); } }, [stageImg]);
    var cap = h('div', { class: 'stagecap' });
    var tabs = h('div', { class: 'tabs', role: 'tablist' });
    var thumbs = h('div', { class: 'thumbs' });

    function pick(i) {
      cur = i;
      var g = gambar[i];
      stageImg.src = g.url;
      stageImg.alt = alt(g);
      if (g.w && g.h) { stageImg.width = g.w; stageImg.height = g.h; }
      cap.textContent = g.label || G.JENIS[g.jenis];
      tabs.querySelectorAll('button').forEach(function (b) { var on = b.dataset.j === g.jenis; b.className = 'btn sm' + (on ? ' on' : ''); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
      thumbs.querySelectorAll('button').forEach(function (b) { b.className = +b.dataset.i === i ? 'on' : ''; });
    }
    groups.forEach(function (j) {
      var n = gambar.filter(function (g) { return g.jenis === j; }).length;
      tabs.appendChild(h('button', { type: 'button', role: 'tab', class: 'btn sm', 'data-j': j, onclick: function () { pick(gambar.findIndex(function (g) { return g.jenis === j; })); } }, [G.JENIS[j] + (n > 1 ? ' (' + n + ')' : '')]));
    });
    gambar.forEach(function (g, i) {
      thumbs.appendChild(h('button', { type: 'button', 'data-i': i, title: g.label || G.JENIS[g.jenis], onclick: function () { pick(i); } }, [h('img', { src: g.url, alt: alt(g), loading: 'lazy' })]));
    });
    document.addEventListener('keydown', function (e) {
      if (document.querySelector('.lightbox') || /input|textarea/i.test((e.target && e.target.tagName) || '')) return;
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
    var side = h('aside', { class: 'side' }, [
      k.status && k.status !== 'approved' ? h('div', { class: 'notice ' + k.status }, [h('b', { text: G.STATUS[k.status] }), k.alasan ? ': ' + k.alasan : '', k.status === 'pending' ? '. Hanya Anda dan moderator yang bisa melihat halaman ini.' : '']) : null,
      h('h1', { text: k.judul }),
      h('a', { class: 'author', href: '/?penulis=' + encodeURIComponent(k.penulis.id) }, [h('span', { class: 'avatar', text: G.initial(k.penulis.nama) }), h('span', { text: k.penulis.nama })]),
      actions,
      h('div', { class: 'facts' }, [
        h('div', {}, [h('small', { text: 'Kategori' }), G.KATEGORI[k.kategori] || '-']),
        h('div', {}, [h('small', { text: 'Jumlah lantai' }), k.lantai ? String(k.lantai) : '-']),
        h('div', {}, [h('small', { text: 'Luas ruang' }), k.luas ? G.angka(k.luas) + ' m²' : '-']),
        h('div', {}, [h('small', { text: 'Diposting' }), k.tayang ? G.waktu(k.tayang) : '-']),
      ]),
      k.deskripsi ? h('p', { class: 'desc', text: k.deskripsi }) : null,
      k.tags.length ? h('div', { class: 'tags' }, k.tags.map(function (t) { return h('a', { href: '/?q=' + encodeURIComponent(t), text: '#' + t }); })) : null,
      h('p', { class: 'muted', style: 'font-size:13px;margin:0' }, ['Dibuat dengan ', h('a', { href: 'https://litebim.octonaut.id', text: 'LiteBIM' }), '.']),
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
