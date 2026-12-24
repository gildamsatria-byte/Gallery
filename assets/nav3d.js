/* Galeri — penampil 3D interaktif untuk karya LiteBIM.
 *
 * Membaca jaring ringkas "LBM3" (gzip) yang dikirim LiteBIM bersama gambar:
 *   'LBM3' | uint32 panjang header | header JSON (dipad ke kelipatan 4) | Uint16 posisi segitiga (x,y,z × 3 per segitiga)
 *   header: { v, min:[x,y,z], max:[x,y,z], g:[{c:'#rrggbb', o:opasitas, n:jumlah segitiga}], lv:[{n:nama, e:elevasi}] }
 *
 * Navigasi:
 *   Orbit  — seret = putar, klik kanan / Shift+seret / dua jari = geser, roda / cubit = zoom, klik ganda = pusatkan ke titik.
 *   Jalan  — seret = lihat sekeliling, W A S D / panah = berjalan, Q / E = turun / naik, Shift = lebih cepat;
 *            di layar sentuh ada tombol arah. Pilih lantai untuk berpindah lantai.
 *   Potong — geser untuk memotong model dari atas dan melihat isi tiap lantai.
 * Memakai three.js r128 (assets/three.min.js) yang dimuat saat penampil pertama kali dibuka.
 */
(function () {
  'use strict';
  var THREE_SRC = '/assets/three.min.js?v=128';

  function loadThree() {
    if (window.THREE) return Promise.resolve();
    if (loadThree.p) return loadThree.p;
    loadThree.p = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = THREE_SRC; s.async = true;
      s.onload = function () { res(); };
      s.onerror = function () { loadThree.p = null; rej(new Error('Penampil 3D gagal dimuat.')); };
      document.head.appendChild(s);
    });
    return loadThree.p;
  }

  function gunzip(buf) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('Browser ini belum bisa membuka model 3D. Perbarui browser Anda.'));
    var s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(s).arrayBuffer();
  }

  function parse(buf) {
    var b = new Uint8Array(buf);
    if (b.length < 8 || b[0] !== 76 || b[1] !== 66 || b[2] !== 77 || b[3] !== 51) throw new Error('Berkas model 3D tidak dikenal.');
    var hl = new DataView(buf).getUint32(4, true);
    var head = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + hl)));
    var off = 8 + Math.ceil(hl / 4) * 4;
    var total = 0; head.g.forEach(function (g) { total += g.n; });
    if (buf.byteLength - off < total * 18) throw new Error('Berkas model 3D terpotong.');
    return { head: head, q: new Uint16Array(buf, off, total * 9) };
  }

  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  /** Pasang penampil di `box`. Mengembalikan { pause, resume, destroy }. */
  function mount(box, url) {
    box.textContent = '';
    box.classList.add('nav3d');
    var msg = el('div', 'n3-msg', 'Memuat model 3D…');
    box.appendChild(msg);
    var api = { pause: function () {}, resume: function () {}, destroy: function () {} };
    Promise.all([loadThree(), fetch(url, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('Model 3D tidak ditemukan.'); return r.arrayBuffer(); }).then(gunzip)])
      .then(function (x) { build(box, parse(x[1]), msg, api); })
      .catch(function (e) { msg.textContent = (e && e.message) || 'Model 3D gagal dimuat.'; msg.classList.add('err'); });
    return api;
  }

  function build(box, M, msg, api) {
    var T = window.THREE, H = M.head;
    var min = H.min, max = H.max, size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    var span = Math.max(size[0], size[1], size[2], 1);
    var ctr = new T.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    var levels = (H.lv || []).slice().sort(function (a, b) { return a.e - b.e; });

    var renderer;
    try { renderer = new T.WebGLRenderer({ antialias: true }); } catch (e) { msg.textContent = 'Perangkat ini tidak mendukung WebGL.'; msg.classList.add('err'); return; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.localClippingEnabled = true;
    var canvas = renderer.domElement; canvas.className = 'n3-canvas'; canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Model 3D interaktif. Seret untuk memutar, roda untuk zoom.');
    box.textContent = ''; box.appendChild(canvas);

    var scene = new T.Scene();
    var dark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
    scene.background = new T.Color(dark ? 0x1b2330 : 0xe9eef4);
    scene.add(new T.HemisphereLight(0xffffff, 0x8f8a80, 0.62));
    var sun = new T.DirectionalLight(0xffffff, 0.5); sun.position.set(ctr.x + span, ctr.y + span * 1.6, ctr.z + span * 0.7); scene.add(sun);
    var fill = new T.DirectionalLight(0xffffff, 0.18); fill.position.set(ctr.x - span, ctr.y + span * 0.5, ctr.z - span); scene.add(fill);
    var ground = new T.Mesh(new T.CircleGeometry(span * 6, 64), new T.MeshLambertMaterial({ color: dark ? 0x2a3340 : 0xbfc6b6 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(ctr.x, min[1] - 0.02, ctr.z); scene.add(ground);

    // potong dari atas: bidang klip y < h
    var clip = new T.Plane(new T.Vector3(0, -1, 0), max[1] + 1);
    var sc = [size[0] / 65535, size[1] / 65535, size[2] / 65535], q = M.q, ix = 0;
    var model = new T.Group();
    H.g.forEach(function (g) {
      var n = g.n * 9, pos = new Float32Array(n);
      for (var i = 0; i < n; i++, ix++) { var a = i % 3; pos[i] = min[a] + q[ix] * sc[a]; }
      var geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.computeVertexNormals();
      var mat = new T.MeshLambertMaterial({ color: new T.Color(g.c), side: T.DoubleSide, transparent: g.o < 1, opacity: g.o, depthWrite: g.o >= 1, clippingPlanes: [clip] });
      model.add(new T.Mesh(geo, mat));
    });
    scene.add(model);

    var cam = new T.PerspectiveCamera(50, 1, 0.05, span * 40);
    // ---- status navigasi ----
    var mode = 'orbit';
    var orb = { tgt: ctr.clone(), az: -0.75, el: 0.5, dist: span * 1.5 };
    var walk = { pos: new T.Vector3(), yaw: 0, pitch: 0, eye: 1.6 };
    var dirty = true, running = true, raf = 0, last = 0;
    var keys = {}, pad = { f: 0, s: 0, u: 0 };

    function applyCam() {
      if (mode === 'orbit') {
        var ce = Math.cos(orb.el);
        cam.position.set(orb.tgt.x + orb.dist * ce * Math.sin(orb.az), orb.tgt.y + orb.dist * Math.sin(orb.el), orb.tgt.z + orb.dist * ce * Math.cos(orb.az));
        cam.near = Math.max(0.02, orb.dist / 400); cam.up.set(0, 1, 0); cam.lookAt(orb.tgt);
      } else {
        cam.position.copy(walk.pos); cam.near = 0.05; cam.up.set(0, 1, 0);
        var cp = Math.cos(walk.pitch);
        cam.lookAt(walk.pos.x + Math.sin(walk.yaw) * cp, walk.pos.y + Math.sin(walk.pitch), walk.pos.z - Math.cos(walk.yaw) * cp);
      }
      cam.updateProjectionMatrix();
    }
    function resize() {
      var w = box.clientWidth || 600, h = box.clientHeight || 400;
      renderer.setSize(w, h, false); cam.aspect = w / h; dirty = true;
    }
    function frame(t) {
      raf = 0; if (!running) return;
      var dt = Math.min(0.1, last ? (t - last) / 1000 : 0); last = t;
      if (mode === 'walk') {
        var f = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0) + pad.f;
        var s = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + pad.s;
        var u = (keys.e ? 1 : 0) - (keys.q ? 1 : 0) + pad.u;
        if (f || s || u) {
          var sp = (keys.shift ? 3.2 : 1.4) * dt;
          walk.pos.x += (Math.sin(walk.yaw) * f + Math.cos(walk.yaw) * s) * sp;
          walk.pos.z += (-Math.cos(walk.yaw) * f + Math.sin(walk.yaw) * s) * sp;
          walk.pos.y += u * sp; dirty = true;
        }
      }
      if (dirty) { applyCam(); renderer.render(scene, cam); dirty = false; }
      raf = requestAnimationFrame(frame);
    }
    function kick() { if (running && !raf) { last = 0; raf = requestAnimationFrame(frame); } }

    // ---- tampilan siap pakai ----
    function view(name) {
      setMode('orbit');
      orb.tgt.copy(ctr);
      var d = span * 1.5;
      if (name === 'atas') { orb.az = 0; orb.el = 1.5; orb.dist = span * 1.35; }
      else if (name === 'depan') { orb.az = 0; orb.el = 0.12; orb.dist = d; }
      else if (name === 'samping') { orb.az = Math.PI / 2; orb.el = 0.12; orb.dist = d; }
      else { orb.az = -0.75; orb.el = 0.5; orb.dist = d; }
      dirty = true; kick();
    }
    function toLevel(i) {
      // pindah lantai: posisi denah tetap, tinggi mata = elevasi lantai + 1,6 m
      var lv = levels[i], y = lv ? lv.e : Math.max(min[1], 0);
      if (!walk.init) { walk.init = true; walk.pos.set(ctr.x, 0, max[2] + 3); walk.yaw = 0; walk.pitch = -0.05; }
      walk.pos.y = y + walk.eye;
      dirty = true;
    }

    // ---- UI ----
    var bar = el('div', 'n3-bar');
    var bOrbit = el('button', 'n3-b on', 'Orbit'), bWalk = el('button', 'n3-b', 'Jalan');
    bOrbit.type = bWalk.type = 'button';
    bOrbit.title = 'Putar mengelilingi model'; bWalk.title = 'Berjalan di dalam bangunan (W A S D / tombol arah)';
    var seg = el('div', 'n3-seg'); seg.appendChild(bOrbit); seg.appendChild(bWalk); bar.appendChild(seg);
    var views = el('div', 'n3-seg n3-views');
    [['iso', 'Perspektif'], ['atas', 'Atas'], ['depan', 'Depan'], ['samping', 'Samping']].forEach(function (v) {
      var b = el('button', 'n3-b', v[1]); b.type = 'button'; b.onclick = function () { view(v[0]); }; views.appendChild(b);
    });
    bar.appendChild(views);
    var lvSel = null;
    if (levels.length) {
      lvSel = el('select', 'n3-sel'); lvSel.setAttribute('aria-label', 'Lantai');
      levels.forEach(function (l, i) { var o = el('option', null, l.n); o.value = String(i); lvSel.appendChild(o); });
      lvSel.onchange = function () { setMode('walk'); toLevel(+lvSel.value); kick(); canvas.focus(); };
      bar.appendChild(lvSel);
    }
    var cutWrap = el('label', 'n3-cut'); cutWrap.appendChild(el('span', null, 'Potong'));
    var cut = el('input'); cut.type = 'range'; cut.min = '0'; cut.max = '1000'; cut.value = '1000';
    cut.setAttribute('aria-label', 'Potong model dari atas');
    cut.oninput = function () {
      var u = +cut.value / 1000;
      clip.constant = u >= 1 ? max[1] + 1 : min[1] + u * size[1];
      dirty = true; kick();
    };
    cutWrap.appendChild(cut); bar.appendChild(cutWrap);
    var bFull = el('button', 'n3-b', '⛶'); bFull.type = 'button'; bFull.title = 'Layar penuh';
    bFull.onclick = function () {
      var fs = document.fullscreenElement || document.webkitFullscreenElement;
      if (fs) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else if (box.requestFullscreen) box.requestFullscreen(); else if (box.webkitRequestFullscreen) box.webkitRequestFullscreen();
    };
    bar.appendChild(bFull);
    box.appendChild(bar);

    var hint = el('div', 'n3-hint');
    var touch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    function setHint() {
      hint.textContent = mode === 'orbit'
        ? (touch ? 'Satu jari: putar · dua jari: geser & zoom · ketuk ganda: pusatkan' : 'Seret: putar · klik kanan/Shift+seret: geser · roda: zoom · klik ganda: pusatkan')
        : (touch ? 'Seret: lihat sekeliling · tombol arah: berjalan' : 'Seret: lihat sekeliling · W A S D / panah: berjalan · Q/E: turun/naik · Shift: cepat');
    }
    box.appendChild(hint);

    // tombol arah untuk layar sentuh (mode jalan)
    var dpad = el('div', 'n3-pad');
    [['▲', 'f', 1, 'up'], ['◀', 's', -1, 'left'], ['▼', 'f', -1, 'down'], ['▶', 's', 1, 'right']].forEach(function (d) {
      var b = el('button', 'n3-p n3-' + d[3], d[0]); b.type = 'button'; b.setAttribute('aria-label', { up: 'Maju', down: 'Mundur', left: 'Geser kiri', right: 'Geser kanan' }[d[3]]);
      var on = function (e) { e.preventDefault(); pad[d[1]] = d[2]; kick(); }, off = function () { pad[d[1]] = 0; };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
      dpad.appendChild(b);
    });
    box.appendChild(dpad);

    function setMode(m) {
      if (m === mode) return;
      if (m === 'walk') {
        // pertama kali: berdiri 3 m di depan bangunan menghadap ke arahnya; berikutnya: lanjut dari posisi terakhir
        var li = lvSel ? +lvSel.value : 0; toLevel(li);
      } else {
        // kembali ke orbit memandang titik di depan pejalan
        orb.tgt.set(walk.pos.x + Math.sin(walk.yaw) * 2, walk.pos.y - walk.eye * 0.5, walk.pos.z - Math.cos(walk.yaw) * 2);
        orb.az = walk.yaw + Math.PI; orb.el = 0.45; orb.dist = Math.max(span * 0.6, 8);
      }
      mode = m;
      bOrbit.className = 'n3-b' + (m === 'orbit' ? ' on' : ''); bWalk.className = 'n3-b' + (m === 'walk' ? ' on' : '');
      box.classList.toggle('walk', m === 'walk');
      setHint(); dirty = true; kick();
    }
    bOrbit.onclick = function () { setMode('orbit'); };
    bWalk.onclick = function () { setMode('walk'); canvas.focus(); };

    // ---- input penunjuk ----
    var ptrs = new Map(), pinch = null, btn = 0;
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('pointerdown', function (e) {
      canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); btn = e.button; canvas.focus();
      if (ptrs.size === 2) { var p = Array.from(ptrs.values()); pinch = { d: Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), c: [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2] }; }
    });
    function panBy(dx, dy) {
      var k = orb.dist * 0.0016;
      var right = new T.Vector3(Math.cos(orb.az), 0, -Math.sin(orb.az));
      var up = new T.Vector3(-Math.sin(orb.el) * Math.sin(orb.az), Math.cos(orb.el), -Math.sin(orb.el) * Math.cos(orb.az));
      orb.tgt.addScaledVector(right, -dx * k).addScaledVector(up, dy * k);
    }
    canvas.addEventListener('pointermove', function (e) {
      if (!ptrs.has(e.pointerId)) return;
      var o = ptrs.get(e.pointerId), dx = e.clientX - o[0], dy = e.clientY - o[1];
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 2 && pinch) {
        var p = Array.from(ptrs.values()), d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), c = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
        if (mode === 'orbit') { orb.dist = Math.max(span * 0.05, Math.min(span * 8, orb.dist * pinch.d / Math.max(1, d))); panBy(c[0] - pinch.c[0], c[1] - pinch.c[1]); }
        else { var f = (d - pinch.d) * 0.01; walk.pos.x += Math.sin(walk.yaw) * f; walk.pos.z -= Math.cos(walk.yaw) * f; }
        pinch = { d: d, c: c }; dirty = true; kick(); return;
      }
      if (mode === 'orbit') {
        if (btn === 2 || e.shiftKey || btn === 1) panBy(dx, dy);
        else { orb.az -= dx * 0.008; orb.el = Math.max(-0.1, Math.min(1.55, orb.el + dy * 0.008)); }
      } else {
        walk.yaw += dx * 0.005; walk.pitch = Math.max(-1.2, Math.min(1.2, walk.pitch - dy * 0.005));
      }
      dirty = true; kick();
    });
    var up = function (e) { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (mode === 'orbit') orb.dist = Math.max(span * 0.05, Math.min(span * 8, orb.dist * (1 + Math.sign(e.deltaY) * Math.min(0.25, Math.abs(e.deltaY) * 0.0015))));
      else { var f = -Math.sign(e.deltaY) * 0.5; walk.pos.x += Math.sin(walk.yaw) * f; walk.pos.z -= Math.cos(walk.yaw) * f; }
      dirty = true; kick();
    }, { passive: false });
    // klik ganda: pusatkan orbit ke titik di model
    var ray = new T.Raycaster();
    canvas.addEventListener('dblclick', function (e) {
      if (mode !== 'orbit') return;
      var r = canvas.getBoundingClientRect();
      ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: -(e.clientY - r.top) / r.height * 2 + 1 }, cam);
      var hit = ray.intersectObjects(model.children, false).filter(function (h) { return h.point.y <= clip.constant; })[0];
      if (hit) { orb.tgt.copy(hit.point); orb.dist = Math.max(span * 0.12, orb.dist * 0.6); dirty = true; kick(); }
    });
    // ---- keyboard (saat penampil difokus) ----
    var keyName = function (e) { return (e.key || '').toLowerCase(); };
    canvas.addEventListener('keydown', function (e) {
      var k = keyName(e);
      if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].indexOf(k) < 0) return;
      if (mode !== 'walk' && k !== 'shift') { if (/^arrow/.test(k)) { e.preventDefault(); e.stopPropagation(); orb.az += k === 'arrowleft' ? 0.1 : k === 'arrowright' ? -0.1 : 0; orb.el = Math.max(-0.1, Math.min(1.55, orb.el + (k === 'arrowup' ? 0.06 : k === 'arrowdown' ? -0.06 : 0))); dirty = true; kick(); } return; }
      e.preventDefault(); e.stopPropagation(); keys[k] = true; kick();
    });
    canvas.addEventListener('keyup', function (e) { keys[keyName(e)] = false; });
    canvas.addEventListener('blur', function () { keys = {}; });

    var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function () { resize(); kick(); }) : null;
    if (ro) ro.observe(box); else window.addEventListener('resize', function () { resize(); kick(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) api.pause(); else api.resume(); });

    api.pause = function () { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; keys = {}; };
    api.resume = function () { running = true; resize(); dirty = true; kick(); };
    api.destroy = function () { api.pause(); if (ro) ro.disconnect(); renderer.dispose(); box.textContent = ''; };
    api._debug = { orb: orb, walk: walk, setMode: setMode, view: view, levels: levels, cut: cut };

    setHint(); resize(); view('iso');
  }

  window.Nav3D = { mount: mount };
})();
