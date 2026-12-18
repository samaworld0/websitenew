/*!
 * envelope-intro.js  v1.0
 * 3D-style "open the envelope and fly into the video" intro for e-invitations.
 * Dependency-free (plain Canvas 2D). Works as <script> tag, CommonJS or AMD-less global.
 *
 * Usage:   var intro = EnvelopeIntro.create({ container: el, assetsBase: 'assets/', ... });
 * See README.md for all options.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.EnvelopeIntro = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Virtual stage: everything is laid out on a 1080 x 1920 canvas ("comp"),
  // then scaled to the container.  Pieces of the envelope live on the z=0 plane,
  // the video "world" lives far behind it, a virtual camera dollies into the opening.
  // ---------------------------------------------------------------------------
  var COMP_W = 1080, COMP_H = 1920;
  var Z0 = 1500;            // camera "zoom" (px)
  var ZL = 4750;            // depth of the video world
  var ZB = 9000;            // depth of the background picture
  var S  = 1.12;            // envelope scale on the stage
  var END_Z = -120;         // camera stops just before the envelope plane
  var WIN_CY = 692;         // stage-y of the centre of the opening
  var VID_APPARENT = 1040;  // on-screen width of the video at the start
  var VW0 = VID_APPARENT * (Z0 + ZL) / Z0;
  var MAXM = Z0 / -END_Z;   // final zoom factor of the envelope plane (12.5x)
  var SKIP_ENVELOPE_M = 9;  // from this zoom on the opening covers the whole screen

  // ---- default envelope (ivory lace).  All numbers are pixels of the ORIGINAL artwork ("G" space) ----
  var DEFAULT_ENVELOPE = {
    files: { front: 'env_front.png', lace: 'env_flap_open_lace.png', seal: 'seal_front.png', plug: 'plug.png', flap: 'env_flap_closed.png' },
    boxes: { front: [949, 352, 770, 501], lace: [950, 15, 769, 351], seal: [1259, 590, 145, 145], plug: [951, 356, 760, 242], flap: [90, 353, 748, 399] },   // [x, y, w, h] of each PNG in G space
    hinge: [1333.5, 362],          // hinge of the flap (top edge of the envelope body)
    flapAnchor: [463, 356],           // hinge position inside the closed-flap artwork (G space of the closed envelope)
    flapScale: 761 / 742,             // closed envelope is slightly narrower than the open one
    polyV: [[958.0,359.0],[1710.0,359.0],[1710.0,603.0],[958.0,603.0]],                 // opening seen through the V of the pocket (G space)
    polyF: [[1665.0,348.0],[1651.0,343.0],[1635.0,329.0],[1623.0,302.0],[1603.0,300.0],[1587.0,292.0],[1573.0,276.0],[1565.0,255.0],[1544.0,253.0],[1528.0,245.0],[1514.0,229.0],[1506.0,206.0],[1488.0,205.0],[1470.0,196.0],[1456.0,180.0],[1451.0,161.0],[1435.0,160.0],[1419.0,152.0],[1403.0,134.0],[1399.0,121.0],[1381.0,121.0],[1361.0,112.0],[1350.0,101.0],[1343.0,86.0],[1335.0,78.0],[1329.0,84.0],[1320.0,101.0],[1309.0,112.0],[1293.0,120.0],[1274.0,121.0],[1269.0,135.0],[1255.0,151.0],[1239.0,159.0],[1221.0,161.0],[1215.0,179.0],[1200.0,196.0],[1184.0,204.0],[1166.0,206.0],[1157.0,228.0],[1143.0,244.0],[1127.0,252.0],[1105.0,255.0],[1097.0,275.0],[1082.0,292.0],[1066.0,300.0],[1046.0,301.0],[1034.0,327.0],[1017.0,342.0],[1002.0,347.0],[1002.0,363.0],[1665.0,363.0]]                  // opening inside the open flap / lace frame (G space)
  };

  // ---- default timeline, seconds after the tap ----
  var DEFAULT_TIMING = {
    flapFold:  [0.0, 1.0],   // closed flap folds up
    plugFade:  [0.05, 0.7],
    laceOpen:  [1.0, 2.2],   // open flap unfolds
    sealIn:    [0.9, 1.7],   // seal on the pocket appears
    dolly:     [2.4, 6.4],   // the ONE zoom into the envelope
    videoStart: 5.6,         // inside video starts playing (frozen on frame 1 before)
    nameIn:    [6.8, 8.0],
    dateIn:    [7.3, 8.5]
  };

  // ---- small math helpers ----
  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function seg(t, a, b) { return clamp01((t - a) / (b - a)); }
  function easeInOutCubic(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function smootherstep(x) { return x * x * x * (x * (x * 6 - 15) + 10); }
  function smooth(x) { return x * x * (3 - 2 * x); }
  // size of an image of w x h that COVERS a 9:16 box of width boxW (any aspect ratio is centre-cropped)
  function cover916(w, h, boxW) { var boxH = boxW * 16 / 9, asp = w / h; return asp > 9 / 16 ? { w: boxH * asp, h: boxH } : { w: boxW, h: boxW / asp }; }

  // ---------------------------------------------------------------------------
  // State of the animation at time t (seconds after the tap)
  // ---------------------------------------------------------------------------
  function computeState(t, T) {
    var s = {};
    s.flapY = 1 - easeInOutCubic(seg(t, T.flapFold[0], T.flapFold[1]));   // closed flap: scale Y 1 -> 0
    s.plugA = 1 - easeInOutCubic(seg(t, T.plugFade[0], T.plugFade[1]));
    s.laceY = easeInOutCubic(seg(t, T.laceOpen[0], T.laceOpen[1]));       // open flap: scale Y 0 -> 1
    s.sealA = easeInOutCubic(seg(t, T.sealIn[0], T.sealIn[1]));
    s.u = smootherstep(seg(t, T.dolly[0], T.dolly[1]));                   // eased progress of the zoom
    s.m = Math.exp(Math.log(MAXM) * s.u);                                  // zoom of the envelope plane (constant perceived speed)
    s.zc = -Z0 / s.m;                                                      // camera z
    var q = (s.zc + Z0) / (Z0 + END_Z);                                    // 0 -> 1 along the dolly line
    s.camY = 960 - (960 - WIN_CY) * q;                                     // camera drifts up to the opening
    s.sv = Z0 / (ZL - s.zc);                                               // apparent scale of the video world
    s.sb = Z0 / (ZB - s.zc);                                               // apparent scale of the background
    s.darkA = 0.35 * smooth(seg(t, T.dolly[1], T.dolly[1] + 1.0));
    s.nameA = smooth(seg(t, T.nameIn[0], T.nameIn[1]));
    s.dateA = smooth(seg(t, T.dateIn[0], T.dateIn[1]));
    s.playVideo = t >= T.videoStart;
    return s;
  }

  // ---------------------------------------------------------------------------
  // Renderer (pure function of ctx + state, so it can also be tested in node-canvas)
  // assets: { bg:{el,w,h}, video:{el,w,h}, front,lace,seal,plug,flap: <image> }
  // view:   { cw, ch, k, ox, oy }  (canvas size, stage scale and offset)
  // ---------------------------------------------------------------------------
  function render(ctx, view, st, A, env, background) {
    var k = view.k, ox = view.ox, oy = view.oy, m = st.m, camY = st.camY;
    var HX = env.hinge[0], HY = env.hinge[1];
    var OXc = 540 - HX * S, OYc = 1000 - 605 * S;
    function gx(x) { return OXc + S * x; }
    function gy(y) { return OYc + S * y; }
    var HXC = gx(HX), HYC = gy(HY);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = background || '#0b0708';
    ctx.fillRect(0, 0, view.cw, view.ch);
    ctx.save();
    ctx.beginPath(); ctx.rect(ox, oy, COMP_W * k, COMP_H * k); ctx.clip();
    ctx.imageSmoothingEnabled = true;
    try { ctx.imageSmoothingQuality = 'high'; } catch (e) {}

    // ---- 1) background picture, far behind (slight parallax) ----
    if (A.bg) {
      var bd = cover916(A.bg.w, A.bg.h, COMP_W * (Z0 + ZB) / Z0 * st.sb);
      var bcy = 960 + (960 - camY) * st.sb;
      ctx.drawImage(A.bg.el, ox + k * (540 - bd.w / 2), oy + k * (bcy - bd.h / 2), k * bd.w, k * bd.h);
    }

    // ---- 2) the video "world" ----
    function drawVideo() {
      var v = A.video; if (!v || !v.el) return;
      var vd = cover916(v.w, v.h, VW0 * st.sv);
      var vcy = 960 + (WIN_CY - camY) * st.sv;
      ctx.drawImage(v.el, ox + k * (540 - vd.w / 2), oy + k * (vcy - vd.h / 2), k * vd.w, k * vd.h);
    }
    // the opening covers the whole screen: only the video is visible
    if (m >= SKIP_ENVELOPE_M) {
      drawVideo();
      if (st.darkA > 0.001) { ctx.globalAlpha = st.darkA; ctx.fillStyle = '#000'; ctx.fillRect(ox, oy, COMP_W * k, COMP_H * k); ctx.globalAlpha = 1; }
      ctx.restore();
      return;
    }
    function toCanvas(p) { return [ox + k * (540 + (p[0] - 540) * m), oy + k * (960 + (p[1] - camY) * m)]; }
    function clipPoly(pts) {
      ctx.beginPath();
      for (var i = 0; i < pts.length; i++) { var c = toCanvas(pts[i]); if (i) ctx.lineTo(c[0], c[1]); else ctx.moveTo(c[0], c[1]); }
      ctx.closePath(); ctx.clip();
    }
    var polyV = env.polyV.map(function (p) { return [gx(p[0]), gy(p[1])]; });
    ctx.save(); clipPoly(polyV); drawVideo(); ctx.restore();                // V window (static)
    if (st.laceY > 0.002) {                                                  // flap window (turns with the flap)
      var polyF = env.polyF.map(function (p) { return [HXC + (p[0] - HX) * S, HYC + (p[1] - HY) * S * st.laceY]; });
      ctx.save(); clipPoly(polyF); drawVideo(); ctx.restore();
    }

    // ---- 3) envelope pieces, all on the z=0 plane, seen through the camera ----
    ctx.setTransform(k * m, 0, 0, k * m, ox + k * (540 - 540 * m), oy + k * (960 - camY * m));
    var B = env.boxes;
    function piece(img, b) { ctx.drawImage(img, gx(b[0]), gy(b[1]), S * b[2], S * b[3]); }
    if (st.plugA > 0.002) { ctx.globalAlpha = st.plugA; piece(A.plug, B.plug); ctx.globalAlpha = 1; }
    if (st.laceY > 0.002) {                                                  // open flap lace, hinged at HX,HY
      ctx.save(); ctx.translate(HXC, HYC); ctx.scale(S, S * st.laceY);
      ctx.drawImage(A.lace, -(HX - B.lace[0]), -(HY - B.lace[1]), B.lace[2], B.lace[3]); ctx.restore();
    }
    piece(A.front, B.front);
    if (st.sealA > 0.002) { ctx.globalAlpha = st.sealA; piece(A.seal, B.seal); ctx.globalAlpha = 1; }
    if (st.flapY > 0.002) {                                                  // closed flap (with lace + seal)
      var kf = env.flapScale;
      ctx.save(); ctx.translate(HXC, HYC); ctx.scale(S * kf, S * kf * st.flapY);
      ctx.drawImage(A.flap, -(env.flapAnchor[0] - B.flap[0]), -(env.flapAnchor[1] - B.flap[1]), B.flap[2], B.flap[3]); ctx.restore();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (st.darkA > 0.001) { ctx.globalAlpha = st.darkA; ctx.fillStyle = '#000'; ctx.fillRect(ox, oy, COMP_W * k, COMP_H * k); ctx.globalAlpha = 1; }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Browser component
  // ---------------------------------------------------------------------------
  function isAbs(u) { return /^(https?:)?\/\/|^\/|^data:|^blob:/.test(u); }
  function join(base, f) { return isAbs(f) ? f : (base || '') + f; }
  function merge(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) if (b[k] !== undefined) o[k] = b[k]; return o; }
  function loadImage(src) {
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () { res(im); }; im.onerror = function () { rej(new Error('EnvelopeIntro: cannot load ' + src)); };
      im.src = src;
    });
  }

  function create(options) {
    var o = merge({
      container: null, assetsBase: '', background: 'background.jpg', video: 'inside_video.mp4', poster: 'inside_poster.jpg',
      envelope: null, timing: null, speed: 1, fit: 'contain', pageBackground: '#0b0708', maxPixelRatio: 2,
      names: null, date: null, hint: '\u0627\u0636\u063a\u0637\u0648\u0627 \u0644\u0641\u062a\u062d \u0627\u0644\u062f\u0639\u0648\u0629',
      fontFamily: 'inherit', ariaLabel: 'Open the invitation', music: null, videoMuted: true, autoStart: false,
      onReady: null, onStart: null, onComplete: null
    }, options || {});
    if (!o.container) throw new Error('EnvelopeIntro: "container" is required');

    var env = merge(DEFAULT_ENVELOPE, o.envelope || {});
    var T = merge(DEFAULT_TIMING, o.timing || {});
    var reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var speed = (o.speed || 1) * (reduce ? 2.5 : 1);
    var completeAt = Math.max(T.dolly[1], T.nameIn[1], T.dateIn[1]);

    var box = o.container;
    if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
    box.style.overflow = 'hidden';
    var canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:manipulation;cursor:pointer';
    var overlay = document.createElement('div');
    overlay.style.cssText = 'position:absolute;pointer-events:none;overflow:hidden;font-family:' + o.fontFamily + ';color:#fff;text-align:center';
    canvas.setAttribute('role', 'button'); canvas.setAttribute('tabindex', '0'); canvas.setAttribute('aria-label', o.ariaLabel);
    box.appendChild(canvas); box.appendChild(overlay);
    var ctx = canvas.getContext('2d');

    var hintEl = null, nameEl = null, dateEl = null;
    function mk(css, txt) { var d = document.createElement('div'); d.style.cssText = 'position:absolute;left:0;width:100%;text-shadow:0 2px 24px rgba(0,0,0,.55);white-space:pre-line;' + css; d.setAttribute('dir', 'auto'); d.textContent = txt; overlay.appendChild(d); return d; }
    var namesTxt = Array.isArray(o.names) ? o.names.join('\n') : o.names;
    if (o.hint) hintEl = mk('', o.hint);
    if (namesTxt) { nameEl = mk('opacity:0;line-height:1.15;', namesTxt); }
    if (o.date) { dateEl = mk('opacity:0;', o.date); }

    var A = {}, view = { cw: 1, ch: 1, k: 1, ox: 0, oy: 0 };
    var videoEl = document.createElement('video');
    videoEl.setAttribute('playsinline', ''); videoEl.setAttribute('webkit-playsinline', '');
    videoEl.muted = true; videoEl.loop = true; videoEl.preload = 'auto';
    videoEl.style.cssText = 'position:absolute;width:2px;height:2px;opacity:0;pointer-events:none;left:0;top:0';
    box.appendChild(videoEl);
    var audio = null;
    var state = 'loading', t0 = 0, raf = 0, destroyed = false, videoStarted = false, completed = false, lastT = 0;
    var poster = null;

    function layout() {
      var r = box.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, o.maxPixelRatio);
      var cw = Math.max(2, Math.round(r.width * dpr)), ch = Math.max(2, Math.round(r.height * dpr));
      var maxPx = 4.5e6; if (cw * ch > maxPx) { var f = Math.sqrt(maxPx / (cw * ch)); cw = Math.round(cw * f); ch = Math.round(ch * f); }
      canvas.width = cw; canvas.height = ch;
      var k = (o.fit === 'cover' ? Math.max : Math.min)(cw / COMP_W, ch / COMP_H);
      view = { cw: cw, ch: ch, k: k, ox: (cw - COMP_W * k) / 2, oy: (ch - COMP_H * k) / 2 };
      // overlay = stage rectangle in CSS px
      var kc = k / (cw / r.width);   // stage px -> css px
      overlay.style.left = (view.ox / (cw / r.width)) + 'px'; overlay.style.top = (view.oy / (ch / r.height)) + 'px';
      overlay.style.width = (COMP_W * kc) + 'px'; overlay.style.height = (COMP_H * kc) + 'px';
      if (hintEl) { hintEl.style.top = (1560 * kc) + 'px'; hintEl.style.fontSize = (54 * kc) + 'px'; hintEl.style.transform = 'translateY(-50%)'; }
      if (nameEl) { nameEl.style.top = (880 * kc) + 'px'; nameEl.style.fontSize = (170 * kc) + 'px'; nameEl.dataset.y = 880 * kc; }
      if (dateEl) { dateEl.style.top = (1500 * kc) + 'px'; dateEl.style.fontSize = (60 * kc) + 'px'; dateEl.dataset.y = 1500 * kc; }
      overlay._kc = kc;
      draw(lastT);
    }

    function currentVideo() {
      if (videoEl.readyState >= 2 && videoEl.videoWidth) return { el: videoEl, w: videoEl.videoWidth, h: videoEl.videoHeight };
      return poster ? { el: poster, w: poster.naturalWidth, h: poster.naturalHeight } : null;   // frozen first frame until the video is decoded
    }

    function draw(t) {
      if (!A.front) return;
      lastT = t;
      var st = computeState(t, T);
      A.video = currentVideo();
      render(ctx, view, st, A, env, o.pageBackground);
      var kc = overlay._kc || 1;
      if (nameEl) { nameEl.style.opacity = st.nameA; nameEl.style.transform = 'translate(0,' + (-50 + (1 - st.nameA) * 3) + '%)'; }
      if (dateEl) { dateEl.style.opacity = st.dateA; dateEl.style.transform = 'translate(0,' + (-50 + (1 - st.dateA) * 3) + '%)'; }
      return st;
    }

    function frame(now) {
      if (destroyed) return;
      var t = ((now - t0) / 1000) * speed;
      var st = draw(t);
      if (st && st.playVideo && !videoStarted) {
        videoStarted = true;
        try { videoEl.currentTime = 0; videoEl.muted = o.videoMuted; var p = videoEl.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      }
      if (!completed && t >= completeAt) { completed = true; state = 'done'; if (o.onComplete) o.onComplete(api); }
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (state !== 'idle') return;
      state = 'playing';
      if (hintEl) { hintEl.style.transition = 'opacity .35s'; hintEl.style.opacity = 0; }
      if (o.music) { try { audio = new Audio(join(o.assetsBase, o.music)); audio.loop = true; audio.play().catch(function () {}); } catch (e) {} }
      // unlock video playback inside the user gesture (needed on iOS when unmuted)
      try { var p = videoEl.play(); if (p && p.then) p.then(function () { videoEl.pause(); videoEl.currentTime = 0; }).catch(function () {}); } catch (e) {}
      t0 = performance.now();
      if (o.onStart) o.onStart(api);
      raf = requestAnimationFrame(frame);
    }

    function seek(t) {   // debugging / previews: draw the frame at time t (seconds) without running the timeline
      cancelAnimationFrame(raf); state = 'scrub'; return draw(t);
    }
    function destroy() {
      destroyed = true; cancelAnimationFrame(raf);
      try { videoEl.pause(); videoEl.removeAttribute('src'); videoEl.load(); } catch (e) {}
      if (audio) { try { audio.pause(); } catch (e) {} }
      if (ro) ro.disconnect(); window.removeEventListener('resize', layout);
      canvas.removeEventListener('pointerup', onTap); canvas.removeEventListener('keydown', onKey);
      [canvas, overlay, videoEl].forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    }
    function onTap() { start(); }
    function onKey(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(); } }
    function setMuted(muted) { videoEl.muted = muted; if (audio) audio.muted = muted; }

    var api = { start: start, seek: seek, destroy: destroy, setMuted: setMuted, video: videoEl, canvas: canvas, get state() { return state; } };
    var ro = null;
    if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(layout); ro.observe(box); } else { window.addEventListener('resize', layout); }
    canvas.addEventListener('pointerup', onTap);
    canvas.addEventListener('keydown', onKey);

    var base = o.assetsBase, jobs = [
      loadImage(join(base, env.files.front)), loadImage(join(base, env.files.lace)), loadImage(join(base, env.files.seal)),
      loadImage(join(base, env.files.plug)), loadImage(join(base, env.files.flap)), loadImage(join(base, o.background)),
      o.poster ? loadImage(join(base, o.poster)).catch(function () { return null; }) : Promise.resolve(null)
    ];
    videoEl.src = join(base, o.video);
    Promise.all(jobs).then(function (r) {
      if (destroyed) return;
      A.front = r[0]; A.lace = r[1]; A.seal = r[2]; A.plug = r[3]; A.flap = r[4];
      A.bg = { el: r[5], w: r[5].naturalWidth, h: r[5].naturalHeight }; poster = r[6];
      state = 'idle'; layout();
      if (o.onReady) o.onReady(api);
      if (o.autoStart) start();
    }).catch(function (e) { if (window.console) console.error(e); });
    return api;
  }

  return { create: create, version: '1.0.0', defaults: { envelope: DEFAULT_ENVELOPE, timing: DEFAULT_TIMING }, _internal: { computeState: computeState, render: render } };
}));
