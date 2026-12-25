/* Halaman kirim karya. Dibuka oleh LiteBIM (tombol "Kirim ke Galeri") sebagai jendela baru.
 *
 * Alur:
 *  1. Halaman ini memberi tahu jendela pembuka (LiteBIM) bahwa ia siap: postMessage {type:'galeri-siap'}.
 *  2. LiteBIM membalas {type:'litebim-karya', gambar:[{jenis,label,blob}], model, model3d, nama, lantai, luas}.
 *     model3d = jaring 3D ringkas (gzip "LBM3") untuk penampil 3D interaktif di halaman karya.
 *     Pesan HANYA diterima dari asal yang terdaftar (config.asalKirim, bawaan https://litebim.octonaut.id).
 *  3. Pengguna masuk (bila belum), mengisi judul dan keterangan, memilih gambar, lalu mengirim.
 *     Karya berstatus "Menunggu moderasi" dan baru tampil publik setelah disetujui admin.
 */
(function () {
  'use strict';
  var h = G.h, main = document.getElementById('main');
  var data = null, me = null, cfg = null, opener = window.opener, asalData = '';
  G.header('kirim', { noSearch: true, noLogin: true });

  var box = h('div', { class: 'page' }, [
    h('h1', { text: 'Kirim karya ke galeri' }),
    h('p', { class: 'lead', text: 'Karya Anda ditinjau moderator dulu sebelum tampil di galeri.' }),
  ]);
  var waitMsg = h('div', { class: 'panel' }, [h('p', { style: 'margin:0', text: 'Menunggu gambar dari LiteBIM…' })]);
  box.appendChild(waitMsg);
  main.appendChild(box);

  function noOpener() {
    waitMsg.textContent = '';
    waitMsg.appendChild(h('p', { style: 'margin:0 0 8px', text: 'Halaman ini dibuka dari LiteBIM.' }));
    waitMsg.appendChild(h('p', { class: 'muted', style: 'margin:0' }, ['Buka model Anda di ', h('a', { href: 'https://litebim.octonaut.id', text: 'LiteBIM' }), ', lalu klik tombol "🖼 Kirim ke Galeri". Gambar 3D, denah tiap lantai, dan tampak akan dibuat otomatis.']));
  }

  function valid(d) {
    if (!d || d.type !== 'litebim-karya' || !Array.isArray(d.gambar) || !d.gambar.length) return false;
    return d.gambar.every(function (g) { return g && g.blob instanceof Blob && /^image\/(png|jpeg|webp)$/.test(g.blob.type); });
  }

  G.config().then(function (c) {
    cfg = c;
    var asal = c.asalKirim || [];
    window.addEventListener('message', function (ev) {
      if (asal.indexOf(ev.origin) < 0) return; // pesan dari situs lain diabaikan
      if (data || !valid(ev.data)) return;
      data = ev.data;
      asalData = ev.origin;
      try { ev.source.postMessage({ type: 'galeri-terima' }, ev.origin); } catch (e) {}
      G.me().then(function (m) { me = m; form(); });
    });
    if (!opener) { noOpener(); return; }
    var tries = 0;
    (function ping() {
      if (data) return;
      asal.forEach(function (o) { try { opener.postMessage({ type: 'galeri-siap' }, o); } catch (e) {} });
      if (++tries < 60) setTimeout(ping, 1000); else noOpener();
    })();
  }).catch(function (e) { waitMsg.textContent = e.message; });

  function form() {
    box.removeChild(waitMsg);
    var gambar = data.gambar.slice(0, cfg.maksGambar || 16).map(function (g, i) {
      return { jenis: g.jenis, label: String(g.label || '').slice(0, 60), blob: g.blob, url: URL.createObjectURL(g.blob), on: g.blob.size <= cfg.batasGambar, i: i };
    });
    var sampul = Math.max(0, gambar.findIndex(function (g) { return g.jenis === '3d'; }));

    var picks = h('div', { class: 'picks' });
    var maks = cfg.maksGambar || 16, addErr = h('small', { class: 'err', style: 'display:block' });
    // Gambar tambahan dari perangkat (render, foto maket, sketsa): diperkecil & dikompres di browser agar ≤ batas unggah.
    function kecilkan(file) {
      return new Promise(function (res, rej) {
        var url = URL.createObjectURL(file), img = new Image();
        img.onload = function () {
          var s = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * s)), hh = Math.max(1, Math.round(img.naturalHeight * s));
          var c = document.createElement('canvas'); c.width = w; c.height = hh;
          var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, hh); x.drawImage(img, 0, 0, w, hh); URL.revokeObjectURL(url);
          (function coba(q, k) {
            c.toBlob(function (b) {
              if (!b) return rej(new Error('Gambar tidak bisa dibaca.'));
              if (b.size <= cfg.batasGambar || q < 0.45) return b.size <= cfg.batasGambar ? res(b) : rej(new Error('Gambar terlalu besar setelah dikompres.'));
              if (k % 2) { var c2 = document.createElement('canvas'); c2.width = Math.round(c.width * 0.8); c2.height = Math.round(c.height * 0.8); c2.getContext('2d').drawImage(c, 0, 0, c2.width, c2.height); c = c2; }
              coba(q - 0.08, k + 1);
            }, 'image/jpeg', q);
          })(0.86, 0);
        };
        img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('Berkas "' + file.name + '" bukan gambar yang bisa dibuka.')); };
        img.src = url;
      });
    }
    var fileIn = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, style: 'display:none', onchange: function () {
      addErr.textContent = '';
      var list = Array.prototype.slice.call(fileIn.files || []);
      fileIn.value = '';
      var sisa = maks - gambar.length;
      if (list.length > sisa) { addErr.textContent = 'Maksimal ' + maks + ' gambar per karya; ' + (list.length - Math.max(0, sisa)) + ' gambar tidak ditambahkan.'; list = list.slice(0, Math.max(0, sisa)); }
      list.reduce(function (p, file) {
        return p.then(function () { return kecilkan(file); }).then(function (b) {
          gambar.push({ jenis: 'foto', label: String(file.name || 'Gambar').replace(/\.[a-z0-9]+$/i, '').slice(0, 60), blob: b, url: URL.createObjectURL(b), on: true, i: gambar.length, tambahan: true });
          drawPicks();
        }).catch(function (e) { addErr.textContent = e.message; });
      }, Promise.resolve());
    } });
    var addBtn = h('button', { type: 'button', class: 'btn sm', text: '＋ Tambah gambar (render / foto)', onclick: function () { fileIn.click(); } });
    function drawPicks() {
      picks.textContent = '';
      gambar.forEach(function (g, i) {
        var cb = h('input', { type: 'checkbox', checked: g.on, disabled: g.blob.size > cfg.batasGambar, onchange: function () { g.on = cb.checked; if (!g.on && sampul === i) sampul = gambar.findIndex(function (x) { return x.on; }); drawPicks(); } });
        var rb = h('input', { type: 'radio', name: 'sampul', checked: sampul === i, disabled: !g.on, onchange: function () { sampul = i; } });
        var lbl = g.tambahan
          ? h('input', { type: 'text', class: 'lbl', maxlength: 60, value: g.label, 'aria-label': 'Keterangan gambar', oninput: function (e) { g.label = e.target.value.slice(0, 60); } })
          : (g.label || G.JENIS[g.jenis]);
        var hapus = g.tambahan ? h('button', { type: 'button', class: 'btn sm', title: 'Hapus gambar ini', text: '✕', onclick: function () {
          var cur = gambar[sampul]; URL.revokeObjectURL(g.url); gambar.splice(i, 1);
          sampul = gambar.indexOf(cur); if (sampul < 0) sampul = Math.max(0, gambar.findIndex(function (x) { return x.on; }));
          drawPicks(); } }) : null;
        picks.appendChild(h('div', { class: 'pick' + (g.on ? '' : ' off') + (g.tambahan ? ' extra' : '') }, [
          h('img', { src: g.url, alt: g.label }),
          h('div', { class: 'row' }, [h('label', {}, [cb, lbl]), hapus]),
          h('div', { class: 'row', style: 'padding-top:0' }, [h('label', { title: 'Gambar yang tampil sebagai thumbnail di galeri' }, [rb, 'Sampul'])]),
        ]));
      });
    }
    drawPicks();

    var judul = h('input', { type: 'text', id: 'judul', maxlength: 80, required: true, value: (data.nama || '').slice(0, 80) });
    var desk = h('textarea', { id: 'desk', maxlength: 1000, placeholder: 'Konsep, kebutuhan ruang, lokasi, material…' });
    var kat = h('select', { id: 'kat' }, (cfg.kategori || Object.keys(G.KATEGORI)).map(function (k) { return h('option', { value: k, text: G.KATEGORI[k] || k }); }));
    var tags = h('input', { type: 'text', id: 'tags', placeholder: 'contoh: tropis, minimalis, lahan sempit' });
    var nama = h('input', { type: 'text', id: 'nama', maxlength: 60 });
    var modelOk = data.model instanceof Blob && data.model.size <= cfg.batasModel;
    var unduh = h('input', { type: 'checkbox', id: 'unduh', disabled: !modelOk });
    var m3Ok = data.model3d instanceof Blob && data.model3d.size > 0 && data.model3d.size <= cfg.batasGambar;
    var nav3d = h('input', { type: 'checkbox', id: 'nav3d', checked: m3Ok, disabled: !m3Ok });
    var setuju = h('input', { type: 'checkbox', id: 'setuju' });
    var err = h('div', { class: 'err', role: 'alert' });
    var send = h('button', { class: 'btn primary', type: 'submit', text: 'Kirim untuk ditinjau' });
    var loginArea = h('div', { class: 'loginbox' });

    function refreshLogin() {
      loginArea.textContent = '';
      if (me) {
        if (!nama.value) nama.value = me.name || '';
        loginArea.appendChild(h('p', { class: 'muted', style: 'margin:0;font-size:14px' }, ['Masuk sebagai ', h('b', { text: me.email }), '. Email tidak ditampilkan di galeri.']));
        send.disabled = false;
      } else {
        loginArea.appendChild(h('p', { style: 'margin:0;font-size:14px', text: 'Masuk dengan Google dulu supaya karya tercatat atas nama Anda.' }));
        G.loginButton(loginArea, function (m) { me = m; refreshLogin(); });
        send.disabled = true;
      }
    }

    var f = h('form', { class: 'grid2', novalidate: true }, [
      h('div', { class: 'panel' }, [
        h('h2', { style: 'margin:0 0 4px;font-size:18px', text: 'Gambar yang dikirim' }),
        h('p', { class: 'muted', style: 'margin:0 0 12px;font-size:14px', text: 'Dibuat otomatis dari model LiteBIM Anda. Hilangkan centang pada gambar yang tidak ingin ditampilkan, lalu pilih satu sampul. Anda juga bisa menambah gambar sendiri (render, foto maket, sketsa) dan menjadikannya sampul.' }),
        picks,
        h('div', { class: 'actions', style: 'margin-top:10px' }, [addBtn, fileIn]),
        addErr,
      ]),
      h('div', { class: 'panel' }, [
        h('div', { class: 'field' }, [h('label', { for: 'judul', text: 'Judul karya' }), judul]),
        h('div', { class: 'field' }, [h('label', { for: 'desk', text: 'Keterangan (opsional)' }), desk]),
        h('div', { class: 'field' }, [h('label', { for: 'kat', text: 'Kategori' }), kat]),
        h('div', { class: 'field' }, [h('label', { for: 'tags', text: 'Tag (opsional)' }), tags, h('small', { text: 'Pisahkan dengan koma, maksimal 6.' })]),
        h('div', { class: 'field' }, [h('label', { for: 'nama', text: 'Nama yang ditampilkan' }), nama]),
        h('label', { class: 'check' }, [unduh, h('span', {}, ['Izinkan pengguna lain yang sudah masuk mengunduh model LiteBIM ini.',
          modelOk ? '' : h('small', { class: 'muted', style: 'display:block', text: data.model ? 'Model terlalu besar untuk diunggah, jadi hanya gambar yang dikirim.' : 'Model tidak ikut dikirim dari LiteBIM.' })])]),
        h('label', { class: 'check' }, [nav3d, h('span', {}, ['Tampilkan model 3D interaktif (pengunjung bisa memutar, berjalan di dalam, dan memotong model).',
          m3Ok ? '' : h('small', { class: 'muted', style: 'display:block', text: data.model3d ? 'Model 3D terlalu besar untuk ditampilkan interaktif.' : 'Model 3D tidak ikut dikirim dari LiteBIM. Perbarui LiteBIM lalu kirim ulang.' })])]),
        h('label', { class: 'check' }, [setuju, h('span', { text: 'Karya ini buatan saya sendiri, dan saya setuju karya ini ditampilkan publik di Galeri Desain Octopus setelah disetujui moderator.' })]),
        loginArea,
        h('div', { style: 'height:12px' }),
        h('div', { class: 'actions' }, [send]),
        err,
      ]),
    ]);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      err.textContent = '';
      var pilih = gambar.filter(function (g) { return g.on; });
      if (judul.value.trim().length < 3) { err.textContent = 'Judul minimal 3 huruf.'; judul.focus(); return; }
      if (!pilih.length) { err.textContent = 'Pilih minimal satu gambar.'; return; }
      if (!setuju.checked) { err.textContent = 'Centang pernyataan bahwa karya ini milik Anda.'; return; }
      var fd = new FormData();
      var meta = {
        judul: judul.value.trim(), deskripsi: desk.value.trim(), kategori: kat.value,
        tags: tags.value.split(/[,#]/).map(function (t) { return t.trim(); }).filter(Boolean),
        nama_tampil: nama.value.trim(), lantai: +data.lantai || 0, luas: +data.luas || 0,
        setuju: true, boleh_unduh: !!(unduh.checked && modelOk),
        sampul: Math.max(0, pilih.indexOf(gambar[sampul])),
        gambar: pilih.map(function (g) { return { jenis: g.jenis, label: g.label }; }),
      };
      fd.set('meta', JSON.stringify(meta));
      pilih.forEach(function (g, i) { fd.set('g' + i, g.blob, 'g' + i); });
      if (meta.boleh_unduh) fd.set('model', data.model, 'model.litebim.gz');
      if (m3Ok && nav3d.checked) fd.set('model3d', data.model3d, 'model3d.lbm3.gz');
      send.disabled = true; send.textContent = 'Mengirim…';
      G.api('kirim', { form: fd }).then(function (j) {
        try { opener && opener.postMessage({ type: 'galeri-terkirim', id: j.id }, asalData); } catch (e) {}
        main.textContent = '';
        main.appendChild(h('div', { class: 'page' }, [h('div', { class: 'panel' }, [
          h('h1', { text: 'Terkirim, terima kasih!' }),
          h('p', { class: 'lead', text: '"' + meta.judul + '" sedang menunggu moderasi. Statusnya bisa dilihat di Karya saya.' }),
          h('div', { class: 'actions' }, [h('a', { class: 'btn primary', href: '/saya', text: 'Lihat Karya saya' }), h('a', { class: 'btn', href: '/', text: 'Jelajahi galeri' })]),
        ])]));
      }).catch(function (e) {
        err.textContent = e.message;
        send.disabled = false; send.textContent = 'Kirim untuk ditinjau';
        if (e.status === 401) { me = null; refreshLogin(); }
      });
    });
    box.appendChild(f);
    refreshLogin();
  }
})();
