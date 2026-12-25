/* Pesan: kotak masuk dan percakapan antara pengunjung dan pemilik karya. */
(function () {
  'use strict';
  var h = G.h, main = document.getElementById('main'), id = G.param('id') || '';
  G.header('pesan');
  var page = h('div', { class: 'page' }, [h('h1', { text: 'Pesan' }), h('p', { class: 'lead', text: 'Percakapan dengan pemilik karya dan pengunjung. Alamat email tidak ditampilkan ke siapa pun.' })]);
  main.appendChild(page);

  G.me().then(function (me) {
    if (!me) {
      var lb = h('div', { class: 'panel loginbox' }, [h('p', { style: 'margin:0', text: 'Masuk untuk membaca pesan Anda.' })]);
      page.appendChild(lb);
      G.loginButton(lb, function () { location.reload(); });
      return;
    }
    var daftar = h('nav', { class: 'daftar', 'aria-label': 'Daftar percakapan' });
    var kanan = h('div');
    var inbox = h('div', { class: 'inbox' + (id ? ' buka' : '') }, [daftar, kanan]);

    function muatDaftar() {
      return G.api('pesan').then(function (j) {
        daftar.textContent = '';
        j.percakapan.forEach(function (p) {
          daftar.appendChild(h('a', { href: '/pesan?id=' + encodeURIComponent(p.id), class: (p.id === id ? 'on' : '') + (p.belum ? ' baru' : ''), 'aria-current': p.id === id ? 'true' : null }, [
            h('span', { class: 'avatar', 'aria-hidden': 'true', text: G.initial(p.lawan) }),
            h('span', { style: 'min-width:0' }, [h('b', { text: p.lawan }), h('small', { text: p.karya.judul }), h('small', { class: 'cuplik', text: (p.dariSaya ? 'Anda: ' : '') + p.cuplikan })]),
            p.belum ? h('span', { class: 'n', title: p.belum + ' pesan belum dibaca', text: p.belum }) : h('small', { text: G.tanggal(p.terakhir) }),
          ]));
        });
        return j.percakapan.length;
      });
    }

    var awal = id ? percakapan(kanan, muatDaftar) : muatDaftar();
    awal.then(function (n) {
      if (!id && !n) { page.appendChild(h('div', { class: 'panel muted', text: 'Belum ada pesan. Buka sebuah karya lalu tekan "Hubungi pemilik" untuk memulai percakapan.' })); return; }
      if (!id) kanan.appendChild(h('div', { class: 'panel muted', text: 'Pilih percakapan untuk membacanya.' }));
      page.appendChild(inbox);
      var isi = kanan.querySelector('.isi'); if (isi) isi.scrollTop = isi.scrollHeight;
    }).catch(function (e) { page.appendChild(h('div', { class: 'panel err', text: e.message })); });
  });

  function percakapan(kanan, muatDaftar) {
    var url = 'pesan/' + encodeURIComponent(id);
    return G.api(url).then(function (p) {
      var akhir = 0, blokir = p.sayaBlokir;
      var obrolan = h('div', { class: 'obrolan', 'aria-live': 'polite' });
      var isi = h('div', { class: 'isi', tabindex: 0, 'aria-label': 'Isi percakapan' }, [obrolan]);
      var teks = h('textarea', { rows: 2, maxlength: 2000, 'aria-label': 'Tulis balasan', placeholder: 'Tulis balasan' });
      var kirim = h('button', { type: 'submit', class: 'btn sm primary', text: 'Kirim' });
      var err = h('div', { class: 'err', role: 'alert' });
      var info = h('p', { class: 'muted', style: 'margin:0;font-size:13px', role: 'status' });
      var form = h('form', { novalidate: true }, [teks, h('div', { class: 'actions' }, [kirim]), err]);
      var tBlokir = h('button', { type: 'button', class: 'btn sm', onclick: function () {
        if (!blokir && tBlokir.dataset.yakin !== '1') { tBlokir.dataset.yakin = '1'; tBlokir.textContent = 'Klik lagi untuk memblokir'; return; }
        tBlokir.disabled = true;
        G.api(url + '/blokir', { json: { blokir: !blokir } }).then(function (j) { blokir = j.sayaBlokir; tampilBlokir(); })
          .catch(function (e) { info.textContent = e.message; }).then(function () { tBlokir.disabled = false; });
      } });
      function tampilBlokir() {
        delete tBlokir.dataset.yakin;
        tBlokir.textContent = blokir ? 'Buka blokir' : 'Blokir';
        teks.disabled = kirim.disabled = blokir;
        info.textContent = blokir ? 'Anda memblokir ' + p.lawan + '. Kalian tidak bisa saling mengirim pesan.' : '';
      }
      var tLapor = h('button', { type: 'button', class: 'btn sm danger', text: 'Laporkan', onclick: function () { laporan.hidden = !laporan.hidden; if (!laporan.hidden) alasan.focus(); } });
      var alasan = h('textarea', { rows: 2, maxlength: 300, id: 'l-alasan' });
      var lErr = h('div', { class: 'err', role: 'alert' });
      var lKirim = h('button', { type: 'submit', class: 'btn sm danger', text: 'Kirim laporan' });
      var laporan = h('form', { novalidate: true, hidden: true }, [
        h('label', { for: 'l-alasan', text: 'Alasan melaporkan ' + p.lawan }), alasan,
        h('small', { class: 'muted', text: 'Salinan 20 pesan terakhir di percakapan ini ikut dikirim ke moderator.' }),
        h('div', { class: 'actions' }, [lKirim]), lErr,
      ]);
      laporan.addEventListener('submit', function (ev) {
        ev.preventDefault(); lErr.textContent = ''; lKirim.disabled = true;
        G.api(url + '/lapor', { json: { alasan: alasan.value.trim() } }).then(function () { laporan.hidden = true; tLapor.disabled = true; tLapor.textContent = 'Sudah dilaporkan'; })
          .catch(function (e) { lErr.textContent = e.message; lKirim.disabled = false; });
      });

      function tampil(pesan) {
        var baru = pesan.filter(function (m) { return m.id > akhir; });
        if (!baru.length) return Promise.resolve();
        var diBawah = !akhir || isi.scrollHeight - isi.scrollTop - isi.clientHeight < 80 || baru[baru.length - 1].saya;
        baru.forEach(function (m) { obrolan.appendChild(h('div', { class: 'gelembung' + (m.saya ? ' saya' : '') }, [h('p', { text: m.isi }), h('small', { text: G.waktu(m.dibuat) })])); });
        akhir = baru[baru.length - 1].id;
        if (diBawah) isi.scrollTop = isi.scrollHeight;
        var masuk = baru.some(function (m) { return !m.saya; });
        return masuk ? G.api(url + '/baca', { json: { sampai: akhir } }).then(function () { return G.tandaPesan && G.tandaPesan(); }).catch(function () {}) : Promise.resolve();
      }
      function segarkan() { return G.api(url).then(function (j) { return tampil(j.pesan); }).then(muatDaftar); }

      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var v = teks.value.trim();
        err.textContent = '';
        if (!v || kirim.disabled) return;
        kirim.disabled = true;
        G.api(url, { json: { isi: v } }).then(function () { teks.value = ''; return segarkan().catch(function () {}); })
          .catch(function (e) { err.textContent = e.message; }).then(function () { kirim.disabled = blokir; });
      });
      teks.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); form.requestSubmit(); } });

      kanan.appendChild(h('section', { class: 'chat', 'aria-label': 'Percakapan dengan ' + p.lawan }, [
        h('header', {}, [
          h('div', {}, [h('a', { class: 'btn sm kembali', href: '/pesan', text: '← Semua pesan' }), h('h2', { text: p.lawan }),
            h('small', { class: 'muted' }, ['Tentang ', p.karya.tayang ? h('a', { href: '/karya?id=' + encodeURIComponent(p.karya.id), text: p.karya.judul }) : p.karya.judul])]),
          h('div', { class: 'actions' }, [tBlokir, tLapor]),
        ]),
        laporan, isi, h('div', { style: 'padding:0 16px' }, [info]), form,
      ]));
      tampilBlokir();
      setInterval(function () { if (!document.hidden) segarkan().catch(function () {}); }, 20000);
      return tampil(p.pesan).then(muatDaftar);
    });
  }
})();
