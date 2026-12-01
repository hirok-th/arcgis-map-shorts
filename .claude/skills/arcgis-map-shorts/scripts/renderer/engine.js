/* arcgis-map-shorts — frame engine.
 * Deterministic: renderFrame(t) sets the camera, waits for ArcGIS tiles to finish, then paints overlays.
 * Projection: WGS84 [lon,lat] → Web Mercator (EPSG:3857, same as World Imagery tiles) → screen,
 * recomputed EVERY frame from the camera state; checked against view.toScreen() in tests.
 */
(function () {
  const AMS = window.AMS = { S: null };
  const R = Math.PI / 180;
  const TILE = 256;

  /* ---------- easing ---------- */
  const E = AMS.ease = {
    linear: t => t,
    inOutCubic: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
    inOutSine: t => -(Math.cos(Math.PI * t) - 1) / 2,
    outCubic: t => 1 - Math.pow(1 - t, 3),
    inCubic: t => t * t * t,
    outBack: t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    inOutQuint: t => t < .5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2
  };
  const clamp = AMS.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = AMS.lerp = (a, b, t) => a + (b - a) * t;

  /* ---------- Web Mercator ---------- */
  function merc(lon, lat) {
    lat = clamp(lat, -85.0511, 85.0511);
    return [(lon + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + lat * R / 2)) / Math.PI) / 2];
  }
  function unmerc(mx, my) { return [mx * 360 - 180, (2 * Math.atan(Math.exp(Math.PI * (1 - 2 * my))) - Math.PI / 2) / R]; }
  AMS.merc = merc; AMS.unmerc = unmerc;
  AMS.zoomToScale = z => 591657527.591555 / Math.pow(2, z); // World Imagery LOD0 scale @96 dpi

  /* camera interpolation in Mercator space; zoom interpolated linearly (log-scale) */
  function cameraAt(t) {
    const ks = AMS.S.tl.camera;
    if (!ks.length) return { lon: 0, lat: 0, zoom: 2, rotation: 0, tilt: 0 };
    const st = k => ({ lon: k.center[0], lat: k.center[1], zoom: k.zoom, rotation: k.rotation || 0, tilt: k.tilt || 0 });
    if (t <= ks[0].t) return st(ks[0]);
    for (let i = 1; i < ks.length; i++) {
      const a = ks[i - 1], b = ks[i];
      const t0 = a.t + (a.hold || 0);
      if (t < t0) return st(a);
      if (t <= b.t) {
        const u = (E[b.ease || 'inOutCubic'] || E.inOutCubic)(clamp((t - t0) / Math.max(1e-6, b.t - t0), 0, 1));
        const A = st(a), B = st(b);
        const ma = merc(A.lon, A.lat), mb = merc(B.lon, B.lat);
        // "fly" arc: optional zoom-out bump between far points
        const bump = b.arc_zoom ? Math.sin(Math.PI * u) * b.arc_zoom : 0;
        const ll = unmerc(lerp(ma[0], mb[0], u), lerp(ma[1], mb[1], u));
        return { lon: ll[0], lat: ll[1], zoom: lerp(A.zoom, B.zoom, u) - bump, rotation: lerp(A.rotation, B.rotation, u), tilt: lerp(A.tilt, B.tilt, u) };
      }
    }
    return st(ks[ks.length - 1]);
  }
  AMS.cameraAt = cameraAt;

  /* ---------- projection pipeline ----------
   * planePt(): lon/lat → px in the (untilted) map plane, same as ArcGIS MapView.toScreen
   * screenPt(): planePt → after perspective tilt + split offset (for upright HUD items) */
  function planePt(lon, lat, cam = AMS.S.cam) {
    const W = AMS.S.W, H = AMS.S.H;
    const world = TILE * Math.pow(2, cam.zoom);
    const c = merc(cam.lon, cam.lat), p = merc(lon, lat);
    let dx = (p[0] - c[0]); dx -= Math.round(dx); // shortest way around the antimeridian
    dx *= world; const dy = (p[1] - c[1]) * world;
    const r = (cam.rotation || 0) * R;
    return [W / 2 + dx * Math.cos(r) - dy * Math.sin(r), H / 2 + dx * Math.sin(r) + dy * Math.cos(r)];
  }
  function tiltPt(x, y, cam = AMS.S.cam) {
    const S = AMS.S, cx = S.W / 2, cy = S.H / 2;
    const bs = S.blurScale || 1;          // edge-cover scale while motion blur is on
    let X = (x - cx) * bs, Y = (y - cy) * bs, sc = 1;
    if (cam.tilt) {
      const a = cam.tilt * R, P = S.perspective, k = AMS.tiltScale(cam.tilt);
      X *= k; Y *= k;                       // same order as CSS: scale → rotateX → perspective
      const y2 = Y * Math.cos(a), z = Y * Math.sin(a);
      sc = P / (P - z); X *= sc; Y = y2 * sc;
    }
    return [cx + X + S.offX, cy + Y + S.offY, sc];
  }
  /* scale that keeps the tilted plane covering the whole frame (no empty band at the top) */
  const _ts = {};
  AMS.tiltScale = function (tilt) {
    const key = tilt.toFixed(2); if (_ts[key]) return _ts[key];
    const S = AMS.S, a = tilt * R, P = S.perspective, hw = S.W / 2, hh = S.H / 2;
    let s = 1;
    for (; s < 3; s += 0.01) { const Y = -hh * s, z = Y * Math.sin(a), sc = P / (P - z); if (-Y * Math.cos(a) * sc >= hh && hw * s * sc >= hw) break; }
    return (_ts[key] = s);
  };
  AMS.planePt = planePt;
  AMS.screenPt = (lon, lat) => { const p = planePt(lon, lat); return tiltPt(p[0], p[1]); };
  AMS.tiltPt = tiltPt;
  AMS.metersPerPx = (lat, cam = AMS.S.cam) => 156543.03392804097 * Math.cos(lat * R) / Math.pow(2, cam.zoom);

  /* ---------- resources ---------- */
  function loadImage(url) {
    return new Promise((res) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => { console.warn('image failed', url); res(null); }; im.src = url; });
  }
  AMS.img = name => AMS.S.images[name];

  async function loadArcGIS(cfg) {
    const ver = cfg.imagery.arcgis_js_version || '4.34';
    document.getElementById('esriCss').href = `https://js.arcgis.com/${ver}/esri/themes/light/main.css`;
    await new Promise((res, rej) => { const s = document.createElement('script'); s.src = `https://js.arcgis.com/${ver}/init.js`; s.onload = res; s.onerror = () => rej(new Error('โหลด ArcGIS Maps SDK ไม่ได้')); document.head.appendChild(s); });
    const mods = await new Promise((res, rej) => window.require(['esri/Map', 'esri/views/MapView', 'esri/layers/TileLayer', 'esri/core/reactiveUtils', 'esri/config'], (...m) => res(m), rej));
    const [Map, MapView, TileLayer, reactiveUtils, esriConfig] = mods;
    if (cfg.imagery.api_key) esriConfig.apiKey = cfg.imagery.api_key;
    let layer = new TileLayer({ portalItem: { id: cfg.imagery.item_id } });
    try { await withTimeout(layer.load(), 20000, 'portal item'); }
    catch (e) { console.warn('portal item failed, using MapServer url', e.message); layer = new TileLayer({ url: cfg.imagery.mapserver }); await withTimeout(layer.load(), 20000, 'MapServer'); }
    const cam = cameraAt(0);
    const view = new MapView({
      container: 'map', map: new Map({ layers: [layer] }), center: [cam.lon, cam.lat], scale: AMS.zoomToScale(cam.zoom), rotation: cam.rotation,
      constraints: { snapToZoom: false, rotationEnabled: true, minZoom: 0, maxZoom: 23, lods: null }, ui: { components: [] },
      background: { color: [0, 0, 0, 1] }
    });
    view.navigation && (view.navigation.mouseWheelZoomEnabled = false, view.navigation.browserTouchPanEnabled = false);
    view.popupEnabled = false;
    await withTimeout(view.when(), 30000, 'MapView');
    const credit = layer.copyright || cfg.imagery.access_information || '';
    return { view, layer, reactiveUtils, credit: credit.replace(/^Source:\s*/i, '') };
  }
  function withTimeout(p, ms, what) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout: ${what}`)), ms))]); }

  /* ---------- init ---------- */
  AMS.init = async function (cfg) {
    const W = cfg.W, H = cfg.H;
    const S = AMS.S = { cfg, W, H, tl: cfg.timeline, images: {}, geo: cfg.geo || {}, cam: null, offX: 0, offY: 0, perspective: cfg.perspective || 2200, layout: [], status: {} };
    for (const id of ['stage', 'worldClip', 'world']) Object.assign(document.getElementById(id).style, { width: W + 'px', height: H + 'px' });
    for (const id of ['mock', 'overlay', 'cross', 'hud']) { const c = document.getElementById(id); c.width = W; c.height = H; }
    S.ctxO = document.getElementById('overlay').getContext('2d');
    S.ctxH = document.getElementById('hud').getContext('2d');
    S.ctxC = document.getElementById('cross').getContext('2d');
    S.world = document.getElementById('world'); S.worldClip = document.getElementById('worldClip');
    const imgs = Object.entries(cfg.images || {});
    await Promise.all(imgs.map(async ([k, url]) => { S.images[k] = await loadImage(url); }));
    await document.fonts.load('600 40px Kanit'); await document.fonts.load('500 40px Kanit'); await document.fonts.load('600 40px NotoSansAMS').catch(() => {});
    S.cam = cameraAt(0);
    if (cfg.imagery.mock_preview) { S.mode = 'mock'; S.status.mockReason = 'mock_preview=true (ตั้งใจใช้ภาพจำลอง)'; }
    else {
      try { Object.assign(S, await loadArcGIS(cfg)); S.mode = 'arcgis'; document.getElementById('mock').style.display = 'none'; }
      catch (e) { S.mode = 'mock'; S.status.mockReason = `ArcGIS โหลดไม่ได้: ${e.message}`; console.error(e); }
    }
    if (S.mode === 'mock') { document.getElementById('map').style.display = 'none'; AMS.mock.init(); S.credit = 'ภาพจำลองเพื่อพรีวิว (ไม่ใช่ ArcGIS World Imagery)'; }
    return { mode: S.mode, credit: S.credit, status: S.status };
  };

  async function waitMap() {
    const S = AMS.S;
    if (S.mode !== 'arcgis') return;
    const t0 = performance.now();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    while (S.view.updating && performance.now() - t0 < (S.cfg.tile_timeout_ms || 25000)) await new Promise(r => setTimeout(r, 30));
    if (S.view.updating) S.status.tileTimeouts = (S.status.tileTimeouts || 0) + 1;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  }

  /* ---------- per-frame ---------- */
  AMS.renderFrame = async function (t) {
    const S = AMS.S; S.t = t; S.layout = [];
    const cam = S.cam = cameraAt(t);
    const fps = S.cfg.fps;
    // split-screen layout (top map 40% / bottom cross-section 60%, or left/right for 16:9)
    const split = AMS.splitState(t);
    S.split = split;
    const portrait = S.H >= S.W;
    S.offX = portrait ? 0 : -split.p * S.W * 0.30;
    S.offY = portrait ? -split.p * S.H * 0.30 : 0;
    S.worldClip.style.clipPath = split.p > 0 ? (portrait ? `inset(0 0 ${split.p * 60}% 0)` : `inset(0 ${split.p * 60}% 0 0)`) : 'none';
    // directional motion blur from camera velocity (short, only during fast scale/position changes)
    const c0 = cameraAt(t - 0.5 / fps), c1 = cameraAt(t + 0.5 / fps);
    const p0 = planePt(c1.lon, c1.lat, c0); // where the next center lands in the previous frame
    let vx = Math.abs(p0[0] - S.W / 2), vy = Math.abs(p0[1] - S.H / 2);
    const vz = Math.abs(c1.zoom - c0.zoom) * 240;
    const k = S.cfg.motion_blur ?? 0.35;
    const bx = Math.min(14, (vx + vz * 0.5) * k * 0.25), by = Math.min(14, (vy + vz * 0.5) * k * 0.25);
    const blurOn = bx + by > 0.4;
    // a Gaussian blur pulls transparent pixels in from outside the map box → dark fringe at the frame edge.
    // Enlarge the map plane by 3σ on every side while blurring so the frame always stays full.
    S.blurScale = blurOn ? 1 + 2 * 4 * Math.max(bx / S.W, by / S.H) + 0.006 : 1;
    const ts = cam.tilt ? AMS.tiltScale(cam.tilt) : 1;
    S.world.style.transform = `translate(${S.offX}px, ${S.offY}px)` + (cam.tilt ? ` perspective(${S.perspective}px) rotateX(${cam.tilt}deg)` : '') + ` scale(${(ts * S.blurScale).toFixed(5)})`;
    if (blurOn) { document.getElementById('dirblurG').setAttribute('stdDeviation', `${bx.toFixed(2)} ${by.toFixed(2)}`); S.world.style.filter = 'url(#dirblur)'; }
    else S.world.style.filter = 'none';
    S.blur = [bx, by];
    if (S.mode === 'arcgis') {
      // pass an exact scale: ArcGIS interpolates scale *linearly* between LODs for fractional `zoom`,
      // which would drift from true Web Mercator 2^z (up to ~6%). scale = LOD0 / 2^zoom keeps overlays exact.
      await S.view.goTo({ center: [cam.lon, cam.lat], scale: AMS.zoomToScale(cam.zoom), rotation: cam.rotation }, { animate: false });
      await waitMap();
    } else AMS.mock.draw(cam);
    // overlays
    const O = S.ctxO, Hc = S.ctxH;
    O.clearRect(0, 0, S.W, S.H); Hc.clearRect(0, 0, S.W, S.H); S.ctxC.clearRect(0, 0, S.W, S.H);
    const active = S.tl.events.filter(e => t >= e.t - (e.pre || 0) && t <= e.t + e.dur + (e.post ?? 0.35));
    active.sort((a, b) => (AMS.Z[a.type] || 5) - (AMS.Z[b.type] || 5));
    for (const e of active) {
      const fn = AMS.draw[e.type];
      if (!fn) continue;
      const lt = t - e.t;
      const inP = clamp(lt / (e.in_s ?? 0.35), 0, 1), outP = clamp((e.t + e.dur - t) / (e.out_s ?? 0.35) + 1, 0, 1);
      try { await fn(e, { t, lt, p: clamp(lt / e.dur, 0, 1), inP, outP: clamp((e.t + e.dur + (e.post ?? 0.35) - t) / (e.post ?? 0.35), 0, 1), O, H: Hc }); }
      catch (err) { console.error('draw', e.id, err); S.status.drawErrors = (S.status.drawErrors || 0) + 1; }
    }
    AMS.cross.draw(t, split);
    AMS.hudChrome(t);
    return { cam, mode: S.mode, layout: S.layout, blur: S.blur, status: S.status };
  };

  AMS.splitState = function (t) {
    const ev = AMS.S.tl.events.find(e => e.type === 'split_cross_section' && t >= e.t - 0.01 && t <= e.t + e.dur + 0.5);
    if (!ev) return { p: 0, ev: null };
    const tin = ev.in_s ?? 0.45, tout = ev.out_s ?? 0.45;
    const p = t < ev.t + tin ? E.inOutCubic(clamp((t - ev.t) / tin, 0, 1)) : t > ev.t + ev.dur ? 1 - E.inOutCubic(clamp((t - ev.t - ev.dur) / tout, 0, 1)) : 1;
    return { p, ev, lt: t - ev.t };
  };

  /* screen-locked chrome: imagery credit, preview stamp */
  AMS.hudChrome = function (t) {
    const S = AMS.S, H = S.ctxH, cr = S.cfg.credit_box;
    const text = (S.mode === 'arcgis' ? 'ภาพดาวเทียม: ' : '') + (S.cfg.imagery.credit_override || S.credit || '');
    H.save();
    H.font = `500 ${cr.size}px Kanit`; H.textBaseline = 'top'; H.textAlign = cr.align;
    H.lineWidth = 4; H.strokeStyle = 'rgba(0,0,0,.65)'; H.fillStyle = 'rgba(255,255,255,.92)';
    const lines = wrap(H, text, cr.max_w);
    lines.forEach((ln, i) => { H.strokeText(ln, cr.x, cr.y + i * cr.size * 1.25); H.fillText(ln, cr.x, cr.y + i * cr.size * 1.25); });
    S.layout.push({ kind: 'credit', rect: [cr.align === 'left' ? cr.x : cr.x - cr.max_w, cr.y, cr.align === 'left' ? cr.x + cr.max_w : cr.x, cr.y + lines.length * cr.size * 1.25] });
    if (S.mode === 'mock' || S.cfg.preview_stamp) {
      const msg = S.mode === 'mock' ? `PREVIEW · ภาพจำลองแผนที่ — ${S.status.mockReason || ''}` : S.cfg.preview_stamp;
      H.font = '600 26px Kanit'; H.textAlign = 'center';
      const w = Math.min(S.W - 60, H.measureText(msg).width + 40);
      H.fillStyle = 'rgba(200,30,30,.85)'; AMS.roundRect(H, S.W / 2 - w / 2, 60, w, 44, 10); H.fill();
      H.fillStyle = '#fff'; H.fillText(fit(H, msg, w - 30), S.W / 2, 68);
    }
    H.restore();
  };
  function wrap(ctx, text, maxW) { const words = text.split(/(?<=,)\s*|\s+/); const out = []; let cur = ''; for (const w of words) { const n = cur ? cur + ' ' + w : w; if (ctx.measureText(n).width > maxW && cur) { out.push(cur); cur = w; } else cur = n; } if (cur) out.push(cur); return out; }
  function fit(ctx, s, w) { while (ctx.measureText(s).width > w && s.length > 4) s = s.slice(0, -2); return s; }
  AMS.roundRect = function (c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };

  /* map texture for focus_lift (the satellite image stays on its plane; we copy the pixels for the lifted top face) */
  AMS.mapSnapshot = async function () {
    const S = AMS.S;
    if (S.mode === 'mock') return document.getElementById('mock');
    if (S._snapT === S.t && S._snap) return S._snap;
    const shot = await S.view.takeScreenshot({ format: 'png', ignorePadding: true });
    const c = S._snap || document.createElement('canvas'); c.width = S.W; c.height = S.H;
    c.getContext('2d').putImageData(shot.data, 0, 0);
    S._snap = c; S._snapT = S.t; return c;
  };

  /* ---------- mock satellite (preview only, never final) ---------- */
  AMS.mock = {
    init() { this.c = document.getElementById('mock'); this.x = this.c.getContext('2d'); this.noise = makeNoise(); },
    draw(cam) {
      const S = AMS.S, x = this.x, W = S.W, H = S.H;
      const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#145468'); g.addColorStop(1, '#0f3f52');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      const polys = (S.geo.countries?.features || []);
      // shallow water halo
      x.save(); x.filter = 'blur(18px)'; x.fillStyle = '#61C3CB'; x.globalAlpha = .55; x.beginPath(); for (const f of polys) AMS.pathGeom(x, f.geometry, planePt); x.fill('evenodd'); x.restore();
      x.save(); x.fillStyle = '#344D29'; x.beginPath(); for (const f of polys) AMS.pathGeom(x, f.geometry, planePt); x.fill('evenodd');
      x.globalCompositeOperation = 'overlay'; x.globalAlpha = .35; x.fillStyle = x.createPattern(this.noise, 'repeat'); x.fillRect(0, 0, W, H); x.restore();
      x.save(); x.strokeStyle = 'rgba(230,189,120,.55)'; x.lineWidth = 2; x.beginPath(); for (const f of polys) AMS.pathGeom(x, f.geometry, planePt); x.stroke(); x.restore();
    }
  };
  function makeNoise() { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); const d = x.createImageData(256, 256); let s = 7; for (let i = 0; i < d.data.length; i += 4) { s = (s * 1664525 + 1013904223) >>> 0; const v = 90 + (s >>> 24) % 120; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); return c; }

  /* geometry path helper (GeoJSON Polygon / MultiPolygon / LineString) using a projector */
  AMS.pathGeom = function (ctx, geom, proj = planePt, close = true) {
    if (!geom) return;
    const ring = r => { r.forEach((c, i) => { const p = proj(c[0], c[1]); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); if (close) ctx.closePath(); };
    if (geom.type === 'Polygon') geom.coordinates.forEach(ring);
    else if (geom.type === 'MultiPolygon') geom.coordinates.forEach(pl => pl.forEach(ring));
    else if (geom.type === 'LineString') ring(geom.coordinates);
    else if (geom.type === 'MultiLineString') geom.coordinates.forEach(ring);
  };
})();
