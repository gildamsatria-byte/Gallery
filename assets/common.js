/* Galeri Octonaut – bagian bersama: API, login Google, header, pembantu DOM. */
(function () {
  'use strict';
  var G = (window.G = {});
  var cfgP = null, meP = null, gisP = null;

  G.KATEGORI = { rumah: 'Rumah tinggal', villa: 'Villa', ruko: 'Ruko', kantor: 'Kantor', sekolah: 'Sekolah', ibadah: 'Tempat ibadah', interior: 'Interior', lainnya: 'Lainnya' };
  G.JENIS = { '3d': '3D', denah: 'Denah', tampak: 'Tampak', potongan: 'Potongan' };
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
  G.tanggal = function (ms) { try { return new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; } };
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

  /** Header situs. active: 'jelajah' | 'saya' | 'moderasi' | 'kirim'. */
  G.header = function (active, opts) {
    opts = opts || {};
    var who = G.h('div', { class: 'who' });
    var nav = G.h('nav', { class: 'nav', 'aria-label': 'Menu' }, [
      G.h('a', { href: '/', class: active === 'jelajah' ? 'on' : '', text: 'Jelajah' }),
      G.h('a', { href: '/saya', class: active === 'saya' ? 'on' : '', text: 'Karya saya' }),
    ]);
    var search = G.h('form', { class: 'search', role: 'search', action: '/' }, [
      G.h('label', { class: 'sr', for: 'q', text: 'Cari karya' }),
      G.h('input', { id: 'q', name: 'q', type: 'search', placeholder: 'Cari rumah, villa, nama desainer…', value: G.param('q') || '' }),
    ]);
    var top = G.h('header', { class: 'top' }, [G.h('div', { class: 'wrap' }, [
      G.h('a', { class: 'logo', href: '/' }, [G.h('b', { text: 'OCTOPUS' }), G.h('span', { text: 'Galeri Desain' })]),
      opts.noSearch ? null : search, nav, who,
    ])]);
    document.body.insertBefore(top, document.body.firstChild);
    G.me().then(function (me) {
      if (me) {
        if (me.admin) {
          var mod = G.h('a', { href: '/moderasi', class: active === 'moderasi' ? 'on' : '' }, ['Moderasi']);
          nav.appendChild(mod);
          G.api('moderasi?status=pending').then(function (j) { var n = (j.jumlah && j.jumlah.pending) || 0; if (n) mod.appendChild(G.h('span', { class: 'badge', text: n })); }).catch(function () {});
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
      ? G.h('img', { src: k.sampul.url, alt: k.judul, loading: 'lazy', decoding: 'async', width: k.sampul.w || 400, height: k.sampul.h || 300 })
      : G.h('div', { style: 'aspect-ratio:4/3' });
    var like = G.h('button', { type: 'button', class: 'like' + (k.disukai ? ' on' : ''), 'aria-pressed': k.disukai ? 'true' : 'false', title: 'Suka' }, ['♥ ', G.angka(k.suka)]);
    like.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      G.toggleLike(k, like, me);
    });
    return G.h('a', { class: 'pin', href: '/karya?id=' + encodeURIComponent(k.id) }, [
      G.h('div', { class: 'ph' }, [img, like]),
      G.h('div', { class: 'cap' }, [
        G.h('div', { class: 't', text: k.judul }),
        G.h('div', { class: 'm' }, [G.h('span', { text: k.penulis.nama }), G.h('span', { text: G.KATEGORI[k.kategori] || '' })]),
      ]),
    ]);
  };

  G.toggleLike = function (k, btn, me) {
    if (!me) { alert('Masuk dulu (tombol "Masuk dengan Google" di atas) untuk menyukai karya.'); return; }
    btn.disabled = true;
    G.api('karya/' + encodeURIComponent(k.id) + '/suka', { json: {} }).then(function (j) {
      k.disukai = j.disukai; k.suka = j.suka;
      btn.className = btn.className.replace(/\s*\bon\b/, '') + (j.disukai ? ' on' : '');
      btn.setAttribute('aria-pressed', j.disukai ? 'true' : 'false');
      btn.lastChild.textContent = G.angka(j.suka);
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
