/* Galeri Octonaut – bagian bersama: API, login Google, header, pembantu DOM. */
(function () {
  'use strict';
  var G = (window.G = {});
  var cfgP = null, meP = null, gisP = null;

  G.KATEGORI = { rumah: 'Rumah tinggal', villa: 'Villa', ruko: 'Ruko', kantor: 'Kantor', sekolah: 'Sekolah', ibadah: 'Tempat ibadah', interior: 'Interior', lainnya: 'Lainnya' };
  G.JENIS = { '3d': '3D', denah: 'Denah', tampak: 'Tampak', potongan: 'Potongan', foto: 'Gambar' };
  G.STATUS = { pending: 'Menunggu moderasi', approved: 'Tayang', rejected: 'Ditolak', removed: 'Diturunkan' };

  /** Membuat elemen: G.h('a', {href:'#', class:'x', onclick:fn}, ['teks', anak]) */
  G.h = function (tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'style') el.style.cssText = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null && c !== false) el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); });
    return el;
  };

  G.api = function (path, opt) {
    opt = opt || {};
    var init = { method: opt.method || (opt.json || opt.form ? 'POST' : 'GET'), credentials: 'same-origin', headers: {} };
    if (init.method === 'POST') init.headers['X-Requested-With'] = 'galeri';
    if (opt.json) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opt.json); }
    if (opt.form) init.body = opt.form;
    return fetch('/api/' + path, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.error || ('Gagal (' + r.status + ')')); e.status = r.status; throw e; }
        return j;
      });
    });
  };

  G.config = function () { return cfgP || (cfgP = G.api('config')); };
  G.me = function (fresh) {
    if (fresh) meP = null;
    return meP || (meP = G.api('me').catch(function () { return null; }));
  };

  G.param = function (k) { return new URLSearchParams(location.search).get(k); };
  G.initial = function (n) { return (String(n || '?').trim()[0] || '?').toUpperCase(); };
  G.tanggal = function (ms) { try { return new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }); } catch (e) { return ''; } };
  G.waktu = function (ms) { try { return new Date(ms).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }); } catch (e) { return ''; } };
  G.angka = function (x) { return Number(x || 0).toLocaleString('id-ID'); };

  function loadGis() {
    if (gisP) return gisP;
    gisP = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = function () { res(window.google); };
      s.onerror = function () { gisP = null; rej(new Error('Layanan login Google tidak bisa dimuat. Periksa koneksi internet.')); };
      document.head.appendChild(s);
    });
    return gisP;
  }

  /** Pasang tombol "Masuk dengan Google" di `box`. onDone(me) dipanggil setelah sesi dibuat. */
  G.loginButton = function (box, onDone, opts) {
    opts = opts || {};
    var err = G.h('div', { class: 'err', role: 'alert' });
    var slot = G.h('div');
    box.appendChild(slot); box.appendChild(err);
    Promise.all([G.config(), loadGis()]).then(function (x) {
      var cfg = x[0], google = x[1];
      google.accounts.id.initialize({
        client_id: cfg.clientId, auto_select: false,
        callback: function (resp) {
          err.textContent = '';
          G.api('login', { json: { credential: resp.credential } }).then(function () {
            return G.me(true);
          }).then(function (me) { onDone(me); }).catch(function (e) { err.textContent = e.message || 'Login gagal.'; });
        },
      });
      google.accounts.id.renderButton(slot, { theme: 'outline', size: opts.size || 'large', text: 'signin_with', shape: 'pill', locale: 'id' });
    }).catch(function (e) { err.textContent = e.message; });
  };

  G.logout = function () {
    return G.api('logout', { json: {} }).catch(function () {}).then(function () {
      try { window.google && google.accounts.id.disableAutoSelect(); } catch (e) {}
      location.reload();
    });
  };

  /** Header situs. active: 'jelajah' | 'saya' | 'pesan' | 'moderasi' | 'kirim'. */
  G.header = function (active, opts) {
    opts = opts || {};
    var who = G.h('div', { class: 'who' });
    var nav = G.h('nav', { class: 'nav', 'aria-label': 'Menu' }, [
      G.h('a', { href: '/', class: active === 'jelajah' ? 'on' : '', text: 'Jelajah' }),
      G.h('a', { href: '/saya', class: active === 'saya' ? 'on' : '', text: 'Karya saya' }),
    ]);
    var pesan = G.h('a', { href: '/pesan', class: active === 'pesan' ? 'on' : '' }, ['Pesan']);
    var search = G.h('form', { class: 'search', role: 'search', action: '/' }, [
      G.h('label', { class: 'sr', for: 'q', text: 'Cari karya' }),
      G.h('input', { id: 'q', name: 'q', type: 'search', placeholder: 'Cari rumah, villa, nama desainer…', value: G.param('q') || '' }),
    ]);
    var top = G.h('header', { class: 'top' }, [G.h('div', { class: 'wrap' }, [
      G.h('a', { class: 'logo', href: '/' }, [
        G.h('img', { src: '/assets/logo-mark.svg', width: 40, height: 39, alt: '' }),
        G.h('div', {}, [G.h('b', { text: 'OCTOPUS' }), G.h('span', { text: 'Galeri Desain' })]),
      ]),
      opts.noSearch ? null : search, nav, who,
    ])]);
    document.body.insertBefore(top, document.body.firstChild);
    G.me().then(function (me) {
      if (me) {
        nav.appendChild(pesan);
        G.tandaPesan = function () {
          return G.api('pesan/jumlah').then(function (j) {
            var lama = pesan.querySelector('.badge'); if (lama) lama.remove();
            if (j.belum) pesan.appendChild(G.h('span', { class: 'badge', title: j.belum + ' pesan belum dibaca', text: j.belum > 99 ? '99+' : j.belum }));
          }).catch(function () {});
        };
        G.tandaPesan();
        if (me.admin) {
          var mod = G.h('a', { href: '/moderasi', class: active === 'moderasi' ? 'on' : '' }, ['Moderasi']);
          nav.appendChild(mod);
          G.api('moderasi?status=pending').then(function (j) { var n = ((j.jumlah && j.jumlah.pending) || 0) + (j.laporan || 0); if (n) mod.appendChild(G.h('span', { class: 'badge', text: n })); }).catch(function () {});
        }
        who.appendChild(G.h('span', { class: 'avatar', title: me.email, text: G.initial(me.name || me.email) }));
        who.appendChild(G.h('button', { class: 'btn sm', type: 'button', onclick: G.logout, text: 'Keluar' }));
      } else if (!opts.noLogin) {
        G.loginButton(who, function () { location.reload(); }, { size: 'medium' });
      }
    });
    var foot = G.h('footer', { class: 'foot' }, [G.h('div', { class: 'wrap' }, [
      'Galeri Desain Octopus · Karya dikirim dari ', G.h('a', { href: 'https://litebim.octonaut.id', text: 'LiteBIM' }), ' dan tampil setelah ditinjau moderator · ',
      G.h('a', { href: '/privasi', text: 'Privasi' }),
    ])]);
    document.body.appendChild(foot);
  };

  /** Kartu karya bergaya pin. */
  G.pin = function (k, me) {
    var img = k.sampul
      ? G.h('img', { src: k.sampul.url, alt: (k.sampul.jenis === '3d' ? 'Model 3D ' : '') + k.judul, loading: 'lazy', decoding: 'async', width: k.sampul.w || 400, height: k.sampul.h || 300 })
      : G.h('div', { style: 'aspect-ratio:4/3' });
    var like = G.likeBtn(k, me);
    return G.h('a', { class: 'pin', href: '/karya?id=' + encodeURIComponent(k.id) }, [
      G.h('div', { class: 'ph' }, [img, like]),
      G.h('div', { class: 'cap' }, [
        G.h('div', { class: 't', text: k.judul }),
        G.h('div', { class: 'm' }, [G.h('span', { text: k.penulis.nama }), G.h('span', { text: G.KATEGORI[k.kategori] || '' })]),
        // tanggal tayang (atau tanggal kirim untuk karya milik sendiri yang belum tayang)
        (k.tayang || k.dibuat) ? G.h('div', { class: 'd' }, [G.h('time', { datetime: new Date(k.tayang || k.dibuat).toISOString().slice(0, 10), text: G.tanggal(k.tayang || k.dibuat) })]) : null,
      ]),
    ]);
  };

  // Ikon jempol (SVG statis). Terisi saat karya sudah di-like akun ini.
  var SVGNS = 'http://www.w3.org/2000/svg';
  function jempol() {
    var svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '16'); svg.setAttribute('height', '16');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'jempol');
    var p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('d', 'M7 10v11H3V10h4Zm2 11V10.4l4.6-7.1c.4-.6 1.1-.8 1.7-.5 1 .4 1.6 1.5 1.3 2.6L15.7 9H20a2 2 0 0 1 2 2.3l-1.3 8A2 2 0 0 1 18.7 21H9Z');
    p.setAttribute('stroke-linejoin', 'round'); p.setAttribute('stroke-width', '1.8');
    svg.appendChild(p); return svg;
  }
  function likeLabel(k) { return (k.disukai ? 'Batalkan like' : 'Like') + ' · ' + G.angka(k.suka || 0) + ' like'; }

  /** Tombol like jempol + jumlah like. Satu like per akun; klik lagi untuk membatalkan. */
  G.likeBtn = function (k, me, cls) {
    var n = G.h('span', { class: 'n', text: G.angka(k.suka || 0) });
    var btn = G.h('button', { type: 'button', class: 'like' + (cls ? ' ' + cls : '') + (k.disukai ? ' on' : ''), 'aria-pressed': k.disukai ? 'true' : 'false', title: likeLabel(k), 'aria-label': likeLabel(k) }, [jempol(), n]);
    btn.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      G.toggleLike(k, btn, me);
    });
    return btn;
  };

  G.toggleLike = function (k, btn, me) {
    if (!me) { alert('Masuk dulu (tombol "Masuk dengan Google" di atas) untuk memberi like.'); return; }
    btn.disabled = true;
    G.api('karya/' + encodeURIComponent(k.id) + '/suka', { json: {} }).then(function (j) {
      k.disukai = j.disukai; k.suka = j.suka;
      btn.classList.toggle('on', !!j.disukai);
      btn.setAttribute('aria-pressed', j.disukai ? 'true' : 'false');
      btn.title = likeLabel(k); btn.setAttribute('aria-label', likeLabel(k));
      var n = btn.querySelector('.n'); if (n) n.textContent = G.angka(j.suka);
      if (j.disukai) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
    }).catch(function (e) { alert(e.message); }).then(function () { btn.disabled = false; });
  };

  G.lightbox = function (src, alt) {
    var box = G.h('div', { class: 'lightbox', role: 'dialog', 'aria-label': alt || 'Gambar' }, [G.h('img', { src: src, alt: alt || '' })]);
    function close() { box.remove(); document.removeEventListener('keydown', key); }
    function key(e) { if (e.key === 'Escape') close(); }
    box.addEventListener('click', close);
    document.addEventListener('keydown', key);
    document.body.appendChild(box);
  };
})();
