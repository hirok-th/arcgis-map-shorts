/* country_flag_wave — cloth simulation-lite.
 * Hoist edge is pinned to the pole; the cloth is cut into thin vertical strips (a surface mesh in 1-D),
 * each displaced by a travelling wave whose amplitude grows toward the fly end. Pattern, colours and
 * emblems ride on the cloth (texture is sampled per strip) and folds get light/shadow from the wave slope.
 * Anchored to a map coordinate every frame; optional fill-inside-country mode clips a waving texture
 * to the country polygon. Works with focus_lift (lift raises pole + flag together). */
(function () {
  const A = window.AMS, E = A.ease, clamp = A.clamp;

  function cloth(H, im, x, y, w, h, t, opt = {}) {
    const n = opt.strips || 56, amp = opt.amp ?? h * 0.11, k = opt.waves ?? 1.35, spd = opt.speed ?? 6.2;
    const unfurl = opt.unfurl ?? 1;
    // rasterize the (SVG) flag once so strip slicing never samples transparent SVG edges
    if (!im._ras) { const c = document.createElement('canvas'); c.width = 1200; c.height = Math.round(1200 * im.height / im.width); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); im._ras = c; }
    const src = im._ras;
    const span = w * (0.97 + 0.03 * unfurl) - (1 - unfurl) * w * 0.6;
    const X = i => Math.round(x + span * i / n);                      // pixel-exact tiling: no gaps, no double shading
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const env = Math.pow(u, 1.25) * unfurl;                      // hoist stays still, fly end swings most
      const ph = 2 * Math.PI * k * u - spd * t;
      const dy = Math.sin(ph) * amp * env + Math.sin(ph * 0.5 + 1.3) * amp * 0.25 * env;
      const slope = Math.cos(ph) * env;                               // fold normal → light/shadow
      const squeeze = 1 - 0.06 * env * (0.5 + 0.5 * Math.sin(ph + 0.8)); // fabric bunching
      const dx = X(i), dw = X(i + 1) - dx;
      if (dw <= 0) continue;
      const hh = h * squeeze, yy = y + dy + (h - hh) / 2;
      const sx = (i / n) * src.width, sW = src.width / n;
      H.drawImage(src, sx, 0, sW, src.height, dx, yy, dw + 1, hh);   // +1 px overlap hides seams (opaque cloth)
      const l = slope * (opt.shade ?? 0.33);
      H.fillStyle = l > 0 ? `rgba(255,255,255,${l * 0.55})` : `rgba(0,0,0,${-l * 0.8})`;
      H.fillRect(dx, yy, dw, hh);
    }
  }
  A.cloth = cloth;

  A.draw.country_flag_wave = (e, f) => {
    const S = A.S, pr = e.params || {}, H = f.H, pal = S.cfg.palette;
    const im = A.img('flag:' + (pr.flag_key || pr.iso2)); if (!im) return;
    const appear = E.outCubic(clamp(f.lt / 0.3, 0, 1)), a = f.outP;
    const mode = pr.mode || 'fill_country'; // default: flag waves inside the country on the map (no pole)
    // waving flag INSIDE the country's real boundary on the map (Natural Earth / period geometry)
    if ((mode === 'fill_country' || mode === 'both') && e.geom) {
      const O = f.O, bb = boxOf(e.geom);
      // when the camera is so close that the country is much larger than the frame, fade the fill so
      // the satellite view and the current focus stay readable
      const cover = Math.max(0, Math.min(bb[2], S.W) - Math.max(bb[0], 0)) * Math.max(0, Math.min(bb[3], S.H) - Math.max(bb[1], 0)) / (S.W * S.H);
      const big = ((bb[2] - bb[0]) * (bb[3] - bb[1])) / (S.W * S.H);
      const zoomFade = big > 1.6 && cover > 0.6 ? clamp(1.6 / big, 0.22, 1) : 1;
      const fa = a * appear * (pr.fill_alpha ?? 0.8) * zoomFade;
      const lift = pr.lift ? (pr.lift_px || 16) * appear : 0;
      if (lift) { O.save(); O.globalAlpha = fa * 0.6; O.beginPath(); A.pathGeom(O, e.geom); O.fillStyle = 'rgba(0,0,0,.5)'; O.filter = `blur(${4 + lift * 0.4}px)`; O.translate(lift * 0.25, lift * 0.35); O.fill('evenodd'); O.restore(); }
      const w = bb[2] - bb[0], h = bb[3] - bb[1], fw = Math.max(w, h * im.width / im.height) * 1.12, fh = fw * im.height / im.width;
      // cloth wave flows across the whole country (hoist on the west edge), folds shaded.
      // Painted opaque offscreen first, then composited ONCE with alpha → no seams between strips.
      const off = S._clothCanvas || (S._clothCanvas = document.createElement('canvas'));
      if (off.width !== S.W || off.height !== S.H) { off.width = S.W; off.height = S.H; }
      const oc = off.getContext('2d'); oc.clearRect(0, 0, S.W, S.H);
      cloth(oc, im, bb[0] - (fw - w) / 2, bb[1] - (fh - h) / 2, fw, fh, f.t, { amp: fh * 0.035, waves: 2.2, strips: Math.round(clamp(fw / 3, 80, 320)), shade: 0.3, speed: 5 });
      O.save(); O.translate(0, -lift); O.globalAlpha = fa; O.beginPath(); A.pathGeom(O, e.geom); O.clip('evenodd');
      O.drawImage(off, 0, 0);
      O.restore();
      // bright restrained border with soft glow
      O.save(); O.translate(0, -lift); O.globalAlpha = a * appear; O.beginPath(); A.pathGeom(O, e.geom);
      O.lineJoin = 'round'; O.strokeStyle = 'rgba(255,255,255,.55)'; O.lineWidth = 9; O.filter = 'blur(4px)'; O.stroke(); O.filter = 'none';
      O.strokeStyle = '#fff'; O.lineWidth = 3; O.stroke(); O.restore();
      S.layout.push({ kind: 'flag_fill', id: e.id, iso2: pr.iso2, rect: bb });
      if (mode === 'fill_country') {
        if (pr.show_label !== false && e.anchor) { const [x, y] = A.screenPt(...e.anchor); A.label(H, x, y - lift, pr.name_th, { alpha: a * appear, leader: 30, id: e.id }); }
        return;
      }
    }
    // pole mode — slot offsets keep simultaneous flags apart
    let [x, y] = A.screenPt(...e.anchor);
    const slot = pr.slot || 0; x += slot * 70; y -= slot * 40;
    const lift = pr.lift ? (pr.lift_px || 16) * appear : 0;
    const poleH = pr.pole_px || 210, fw = pr.width_px || 170, fh = fw * im.height / im.width;
    H.save(); H.globalAlpha = a;
    // ground shadow + base
    H.fillStyle = 'rgba(0,0,0,.35)'; H.beginPath(); H.ellipse(x + 4, y + 3, 16, 6, 0, 0, 7); H.fill();
    const top = y - lift - poleH * appear;
    const pg = H.createLinearGradient(x - 4, 0, x + 4, 0); pg.addColorStop(0, '#e8eef5'); pg.addColorStop(0.5, pal.rim); pg.addColorStop(1, '#6b7c90');
    H.fillStyle = pg; H.fillRect(x - 3.5, top, 7, y - lift - top);
    H.fillStyle = pal.accent_gold; H.beginPath(); H.arc(x, top - 5, 7, 0, 7); H.fill();
    // cloth (pinned at pole: hoist x = pole x)
    H.save(); H.shadowColor = 'rgba(0,0,0,.35)'; H.shadowBlur = 10; H.shadowOffsetX = 5; H.shadowOffsetY = 6;
    cloth(H, im, x + 3, top + 2, fw, fh, f.t + (slot * 0.37), { unfurl: appear, amp: fh * 0.12 });
    H.restore();
    // name tag under the flag
    if (pr.show_label !== false) {
      H.font = '600 30px Kanit'; const tw = H.measureText(pr.name_th).width + 26;
      H.globalAlpha = a * clamp((f.lt - 0.15) / 0.25, 0, 1);
      H.fillStyle = pal.object_navy; A.roundRect(H, x + 10, top + fh + 14, tw, 42, 10); H.fill();
      H.fillStyle = '#fff'; H.textBaseline = 'middle'; H.textAlign = 'left'; H.fillText(pr.name_th, x + 23, top + fh + 36);
    }
    H.restore();
    S.layout.push({ kind: 'flag', id: e.id, iso2: pr.iso2, rect: [x - 10, top - 12, x + fw + 20, y + 6], pole: [x, y - lift] });
  };
  function boxOf(geom) { const b = [1e9, 1e9, -1e9, -1e9]; const v = c => { if (typeof c[0] === 'number') { const p = A.planePt(c[0], c[1]); b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } else c.forEach(v); }; v(geom.coordinates); return b; }
})();
