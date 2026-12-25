/* Karya saya: semua kiriman milik pengguna beserta status moderasinya. */
(function () {
  'use strict';
  var h = G.h, main = document.getElementById('main');
  G.header('saya');
  var page = h('div', { class: 'page' }, [h('h1', { text: 'Karya saya' }), h('p', { class: 'lead' }, ['Kirim karya baru dari ', h('a', { href: 'https://litebim.octonaut.id', text: 'LiteBIM' }), ' lewat tombol "🖼 Kirim ke Galeri".'])]);
  var list = h('div', { class: 'list' });
  page.appendChild(list);
  main.appendChild(page);

  G.me().then(function (me) {
    if (!me) {
      var lb = h('div', { class: 'panel loginbox' }, [h('p', { style: 'margin:0', text: 'Masuk untuk melihat karya yang pernah Anda kirim.' })]);
      list.appendChild(lb);
      G.loginButton(lb, function () { location.reload(); });
      return;
    }
    G.api('saya').then(function (j) {
      if (!j.karya.length) { list.appendChild(h('div', { class: 'panel muted', text: 'Belum ada karya yang Anda kirim.' })); return; }
      j.karya.forEach(function (k) {
        var del = h('button', { class: 'btn sm danger', type: 'button', text: 'Hapus', onclick: function () {
          if (del.dataset.yakin !== '1') { del.dataset.yakin = '1'; del.textContent = 'Klik lagi untuk menghapus permanen'; return; }
          del.disabled = true;
          G.api('karya/' + encodeURIComponent(k.id) + '/hapus', { json: {} }).then(function () { row.remove(); }).catch(function (e) { alert(e.message); del.disabled = false; });
        } });
        var row = h('div', { class: 'item' }, [
          h('a', { href: '/karya?id=' + encodeURIComponent(k.id) }, [k.sampul ? h('img', { src: k.sampul.url, alt: '' }) : h('div')]),
          h('div', {}, [
            h('h3', {}, [h('a', { href: '/karya?id=' + encodeURIComponent(k.id), text: k.judul })]),
            h('div', { class: 'meta' }, [h('span', { class: 'status ' + k.status, text: G.STATUS[k.status] || k.status }), ' · dikirim ' + G.tanggal(k.dibuat), k.status === 'approved' ? ' · 👍 ' + G.angka(k.suka) + ' like' : '']),
            k.alasan ? h('p', { class: 'meta', style: 'margin:6px 0 0' }, ['Catatan moderator: ', k.alasan]) : null,
            h('div', { class: 'actions', style: 'margin-top:8px' }, [k.status === 'removed' ? null : h('a', { class: 'btn sm', href: '/karya?id=' + encodeURIComponent(k.id) + '#ubah', text: 'Ubah' }), del]),
          ]),
        ]);
        list.appendChild(row);
      });
    }).catch(function (e) { list.appendChild(h('div', { class: 'panel err', text: e.message })); });
  });
})();
