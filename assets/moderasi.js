/* Antrean moderasi untuk admin (email di GALERI_ADMINS). */
(function () {
  'use strict';
  var h = G.h, main = document.getElementById('main');
  var lapor = G.param('status') === 'laporan';
  var st = ['pending', 'approved', 'rejected', 'removed'].indexOf(G.param('status')) >= 0 ? G.param('status') : 'pending';
  G.header('moderasi');
  var page = h('div', { class: 'page' }, [h('h1', { text: 'Moderasi' }), h('p', { class: 'lead', text: 'Karya baru tampil di galeri hanya setelah disetujui di sini.' })]);
  var tabs = h('div', { class: 'filters' });
  var list = h('div', { class: 'list' });
  page.appendChild(tabs); page.appendChild(list);
  main.appendChild(page);

  G.me().then(function (me) {
    if (!me) { var lb = h('div', { class: 'panel loginbox' }, [h('p', { style: 'margin:0', text: 'Masuk dengan akun admin.' })]); list.appendChild(lb); G.loginButton(lb, function () { location.reload(); }); return; }
    if (!me.admin) { list.appendChild(h('div', { class: 'panel', text: 'Akun ini bukan admin galeri.' })); return; }
    G.api('moderasi?status=' + st).then(function (j) {
      ['pending', 'approved', 'rejected', 'removed'].forEach(function (s) {
        var a = h('a', { class: 'chip' + (s === st && !lapor ? ' on' : ''), href: '/moderasi?status=' + s }, [G.STATUS[s] + ' (' + ((j.jumlah && j.jumlah[s]) || 0) + ')']);
        tabs.appendChild(a);
      });
      tabs.appendChild(h('a', { class: 'chip' + (lapor ? ' on' : ''), href: '/moderasi?status=laporan' }, ['Laporan pesan (' + (j.laporan || 0) + ')']));
      if (lapor) return G.api('laporan').then(function (x) {
        if (!x.laporan.length) list.appendChild(h('div', { class: 'panel muted', text: 'Belum ada laporan pesan.' }));
        x.laporan.forEach(function (l) { list.appendChild(kartuLaporan(l)); });
      });
      if (!j.karya.length) { list.appendChild(h('div', { class: 'panel muted', text: st === 'pending' ? 'Tidak ada karya yang menunggu moderasi.' : 'Kosong.' })); return; }
      j.karya.forEach(function (k) { list.appendChild(card(k)); });
    }).catch(function (e) { list.appendChild(h('div', { class: 'panel err', text: e.message })); });
  });

  /** Laporan percakapan: hanya salinan pesan yang dilampirkan pelapor yang terlihat di sini. */
  function kartuLaporan(l) {
    var msg = h('div', { class: 'err', role: 'status' });
    function b(label, cls, aksi) {
      var x = h('button', { type: 'button', class: 'btn sm ' + cls, text: label, onclick: function () {
        x.disabled = true; msg.textContent = '';
        G.api('laporan/' + encodeURIComponent(l.id), { json: { aksi: aksi } }).then(function () { location.reload(); }).catch(function (e) { msg.textContent = e.message; x.disabled = false; });
      } });
      return x;
    }
    return h('div', { class: 'mod' }, [
      h('div', {}, [
        h('h3', { style: 'margin:0 0 2px', text: l.pelapor + ' melaporkan ' + l.terlapor }),
        h('div', { class: 'muted', style: 'font-size:13px', text: 'Karya "' + l.judul + '" · ' + G.waktu(l.dibuat) + (l.status === 'baru' ? ' · belum ditinjau' : ' · selesai') + (l.dilarang ? ' · terlapor dilarang mengirim pesan' : '') }),
      ]),
      h('p', { style: 'margin:0' }, [h('b', { text: 'Alasan: ' }), l.alasan]),
      h('div', { class: 'obrolan' }, l.pesan.map(function (m) { return h('div', { class: 'gelembung' + (m.pelapor ? ' saya' : '') }, [h('p', { text: m.isi }), h('small', { text: (m.pelapor ? l.pelapor : l.terlapor) + ' · ' + G.waktu(m.dibuat) })]); })),
      h('div', { class: 'actions' }, [
        l.dilarang ? b('Izinkan mengirim pesan lagi', '', 'pulihkan') : b('Larang terlapor mengirim pesan', 'danger', 'larang'),
        l.status === 'baru' ? b('Tandai selesai', 'ok', 'selesai') : null,
      ]),
      msg,
    ]);
  }

  function card(k) {
    var alasan = h('textarea', { placeholder: 'Alasan (dikirim ke pemilik karya saat ditolak atau diturunkan)', maxlength: 300 });
    var msg = h('div', { class: 'err', role: 'status' });
    var el;
    function act(aksi, btn) {
      btn.disabled = true; msg.textContent = '';
      G.api('moderasi/' + encodeURIComponent(k.id), { json: { aksi: aksi, alasan: alasan.value.trim() } }).then(function (r) {
        el.replaceWith(h('div', { class: 'panel' }, ['"' + k.judul + '" → ', h('span', { class: 'status ' + r.status, text: G.STATUS[r.status] })]));
      }).catch(function (e) { msg.textContent = e.message; btn.disabled = false; });
    }
    function b(label, cls, aksi) { var x = h('button', { type: 'button', class: 'btn sm ' + cls, text: label }); x.onclick = function () { act(aksi, x); }; return x; }
    var del = h('button', { type: 'button', class: 'btn sm danger', text: 'Hapus permanen', onclick: function () {
      if (del.dataset.yakin !== '1') { del.dataset.yakin = '1'; del.textContent = 'Klik lagi untuk menghapus'; return; }
      del.disabled = true;
      G.api('karya/' + encodeURIComponent(k.id) + '/hapus', { json: {} }).then(function () { el.remove(); }).catch(function (e) { msg.textContent = e.message; del.disabled = false; });
    } });
    var buttons = [];
    if (k.status !== 'approved') buttons.push(b('Setujui & tayangkan', 'ok', 'setujui'));
    if (k.status === 'pending') buttons.push(b('Tolak', 'danger', 'tolak'));
    if (k.status === 'approved') buttons.push(b('Turunkan', 'danger', 'turunkan'));
    buttons.push(del);
    el = h('div', { class: 'mod' }, [
      h('div', {}, [
        h('h3', { style: 'margin:0 0 2px' }, [h('a', { href: '/karya?id=' + encodeURIComponent(k.id), text: k.judul })]),
        h('div', { class: 'muted', style: 'font-size:13px' }, [k.penulis.nama + ' · ' + k.email + ' · ' + (G.KATEGORI[k.kategori] || k.kategori) + ' · dikirim ' + G.tanggal(k.dibuat) + (k.lantai ? ' · ' + k.lantai + ' lantai' : '') + (k.luas ? ' · ' + G.angka(k.luas) + ' m²' : '') + (k.unduh ? ' · model boleh diunduh' : '')]),
        k.alasan ? h('div', { class: 'muted', style: 'font-size:13px' }, ['Alasan sebelumnya: ' + k.alasan]) : null,
      ]),
      h('div', { class: 'imgs' }, k.gambar.map(function (g) { return h('button', { type: 'button', title: g.label, onclick: function () { G.lightbox(g.url, g.label); } }, [h('img', { src: g.url, alt: g.label, loading: 'lazy' })]); })),
      k.deskripsi ? h('p', { class: 'desc', text: k.deskripsi }) : null,
      k.tags.length ? h('div', { class: 'tags' }, k.tags.map(function (t) { return h('span', { class: 'chip', text: '#' + t }); })) : null,
      k.status === 'pending' || k.status === 'approved' ? alasan : null,
      h('div', { class: 'actions' }, buttons),
      msg,
    ]);
    return el;
  }
})();
