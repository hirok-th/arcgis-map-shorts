/* arcgis-map-shorts — event drawers. Coordinates arrive resolved by Node:
 *   e.anchor [lon,lat] · e.path [[lon,lat]..] · e.geom GeoJSON geometry · e.paths [[..],[..]]
 * Map-plane graphics (routes, areas, rings, flows, scans) → overlay canvas O (tilts with the map)
 * Upright graphics (pins, labels, flags, objects, gauges, counters) → HUD canvas H at screenPt()
 */
(function () {
  const A = window.AMS, E = A.ease, clamp = A.clamp, lerp = A.lerp;
  const P = () => A.S.cfg.palette;
  A.Z = { area_highlight: 1, scan: 2, flow: 2, route_draw: 3, world_arcs: 3, pulse_ring: 3, focus_lift: 4, measure: 5, arrow: 5, rain: 6, object: 6, pin: 7, question_ring: 7, check_mark: 7, label: 8, country_flag_wave: 8, icon_chain: 9, gauge: 9, counter: 9, badge: 10, period_label: 10, split_cross_section: 0 };
  const D = A.draw = {};

  /* ---------- helpers ---------- */
  const font = (w, px, fam = 'Kanit') => `${w} ${px}px ${fam}`;
  function glowStroke(ctx, color, width, glow, alpha = 1) {
    ctx.save(); ctx.globalAlpha = alpha * 0.55; ctx.strokeStyle = color; ctx.lineWidth = width + glow; ctx.filter = `blur(${glow * 0.45}px)`; ctx.stroke(); ctx.restore();
    ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); ctx.restore();
  }
  function projPath(coords, proj = A.planePt) { return coords.map(c => proj(c[0], c[1])); }
  function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
  function pointAt(pts, d) { // distance along polyline → [x,y,angle]
    for (let i = 1; i < pts.length; i++) {
      const s = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (d <= s || i === pts.length - 1) { const u = s ? clamp(d / s, 0, 1) : 0; return [lerp(pts[i - 1][0], pts[i][0], u), lerp(pts[i - 1][1], pts[i][1], u), Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0])]; }
      d -= s;
    }
    return [...pts[0], 0];
  }
  function partial(pts, frac) { const L = polyLen(pts) * frac; const out = [pts[0]]; let acc = 0; for (let i = 1; i < pts.length; i++) { const s = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (acc + s >= L) { const u = s ? (L - acc) / s : 0; out.push([lerp(pts[i - 1][0], pts[i][0], u), lerp(pts[i - 1][1], pts[i][1], u)]); return out; } acc += s; out.push(pts[i]); } return out; }
  function strokePts(ctx, pts) { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); }
  A.geo = { projPath, polyLen, pointAt, partial, strokePts };
  const life = (f) => Math.min(f.inP, f.outP);
  const M = 10; // breathing room between labels
  const rectsHit = (a, b) => a[0] - M < b[2] && a[2] + M > b[0] && a[1] - M < b[3] && a[3] + M > b[1];

  /* navy label with leader line; avoids caption/credit safe areas */
  A.label = function (H, x, y, text, opt = {}) {
    const S = A.S, pal = P();
    const size = opt.size || 34, pad = 14;
    H.save(); H.font = font(600, size);
    const num = opt.value != null ? String(opt.value) : '';
    const unit = opt.unit ? ' ' + opt.unit : '';
    const tw = H.measureText(text).width;
    H.font = font(600, size * 1.15); const nw = num ? H.measureText(num + unit).width + 12 : 0;
    const w = tw + nw + pad * 2, h = size * 1.55;
    const dirs = opt.dir ? [opt.dir, 'up', 'down', 'left', 'right'] : ['upright', 'up', 'upleft', 'downright', 'down'];
    const L = opt.leader ?? 90;
    const place = d => ({ upright: [x + L * .6, y - L], up: [x - w / 2, y - L - h], upleft: [x - L * .6 - w, y - L], downright: [x + L * .6, y + L * .6], down: [x - w / 2, y + L * .6], left: [x - L - w, y - h / 2], right: [x + L, y - h / 2] }[d] || [x + L * .6, y - L]);
    let bx, by, rect;
    for (const d of dirs) {
      [bx, by] = place(d); bx = clamp(bx, 40, S.W - w - 40); by = clamp(by, 140, S.H - h - 40);
      rect = [bx, by, bx + w, by + h];
      if (!S.cfg.avoid_rects.some(r => rectsHit(rect, r)) && !S.layout.some(l => l.kind === 'label' && rectsHit(rect, l.rect))) break;
    }
    const a = opt.alpha ?? 1;
    H.globalAlpha = a;
    // leader
    H.strokeStyle = 'rgba(255,255,255,.9)'; H.lineWidth = 2.5; H.beginPath(); H.moveTo(x, y);
    const lx = clamp(x, bx, bx + w), ly = y < by ? by : by + h; H.lineTo(lx, ly); H.stroke();
    // box
    H.shadowColor = 'rgba(0,0,0,.35)'; H.shadowBlur = 14; H.shadowOffsetY = 4;
    H.fillStyle = pal.object_navy; A.roundRect(H, bx, by, w, h, 12); H.fill();
    H.shadowColor = 'transparent'; H.strokeStyle = pal.rim; H.lineWidth = 1.5; H.stroke();
    H.textBaseline = 'middle'; H.textAlign = 'left';
    H.font = font(600, size); H.fillStyle = '#fff'; H.fillText(text, bx + pad, by + h / 2 + 1);
    if (num) { H.font = font(600, size * 1.15); H.fillStyle = pal.accent_gold; H.fillText(num + unit, bx + pad + tw + 12, by + h / 2 + 1); }
    H.restore();
    S.layout.push({ kind: 'label', id: opt.id, rect });
    return rect;
  };

  /* ---------- pin ---------- */
  D.pin = (e, f) => {
    const H = f.H, [x, y] = A.screenPt(...e.anchor), pal = P(), pr = e.params || {};
    const drop = E.outBack(clamp(f.lt / 0.45, 0, 1)), a = f.outP;
    H.save(); H.globalAlpha = a;
    const r = (pr.radius || 13) * drop;
    // glow + dot + white rim
    H.fillStyle = 'rgba(255,212,111,.35)'; H.beginPath(); H.arc(x, y, r * 2.2, 0, 7); H.fill();
    H.fillStyle = pr.color || pal.accent_gold; H.strokeStyle = '#fff'; H.lineWidth = 3; H.beginPath(); H.arc(x, y, r, 0, 7); H.fill(); H.stroke();
    if (pr.icon && A.img('icon:' + pr.icon)) { const s = 64 * drop; H.drawImage(A.img('icon:' + pr.icon), x - s / 2, y - s - r - 6, s, s); }
    // single ripple at drop
    const rp = clamp(f.lt / 0.9, 0, 1); if (rp < 1) { H.strokeStyle = `rgba(255,212,111,${1 - rp})`; H.lineWidth = 3; H.beginPath(); H.arc(x, y, r + rp * 50, 0, 7); H.stroke(); }
    H.restore();
    if (pr.label && f.lt > 0.2) A.label(H, x, y, pr.label, { value: pr.value, unit: pr.unit, dir: pr.label_dir, alpha: a * clamp((f.lt - 0.2) / 0.25, 0, 1), id: e.id });
  };
  D.label = (e, f) => { const [x, y] = A.screenPt(...e.anchor); const pr = e.params || {}; A.label(f.H, x, y, pr.text, { value: pr.value, unit: pr.unit, dir: pr.dir, alpha: life(f), id: e.id, leader: pr.leader }); };

  /* ---------- pulse ring ---------- */
  D.pulse_ring = (e, f) => {
    const O = f.O, [x, y] = A.planePt(...e.anchor), pr = e.params || {}, col = pr.color || P().accent_gold;
    const n = pr.rings || 3, period = pr.period || 1.1, maxR = pr.radius || 90;
    O.save(); O.globalAlpha = f.outP;
    for (let i = 0; i < n; i++) { const u = ((f.lt / period) + i / n) % 1; O.strokeStyle = col; O.globalAlpha = f.outP * (1 - u); O.lineWidth = 4 * (1 - u) + 1; O.beginPath(); O.arc(x, y, 10 + u * maxR, 0, 7); O.stroke(); }
    O.globalAlpha = f.outP; O.fillStyle = col; O.beginPath(); O.arc(x, y, 8, 0, 7); O.fill(); O.restore();
  };

  /* ---------- route draw (solid/dashed, glow, arrowhead, optional rider) ---------- */
  D.route_draw = (e, f) => {
    const O = f.O, pr = e.params || {}, pal = P();
    const pts = projPath(e.path);
    const drawDur = pr.draw_s ?? Math.min(e.dur * 0.75, 3.5);
    const prog = (E[pr.ease || 'inOutSine'])(clamp(f.lt / drawDur, 0, 1));
    const part = partial(pts, prog);
    O.save(); O.globalAlpha = f.outP; O.lineCap = 'round'; O.lineJoin = 'round';
    strokePts(O, part);
    if (pr.dashed) { O.setLineDash(pr.dash || [20, 16]); O.lineDashOffset = pr.march === false ? 0 : -f.lt * (pr.march_speed || 40); }
    glowStroke(O, pr.color || pal.accent_gold, pr.width || 7, pr.glow ?? 16);
    O.setLineDash([]);
    if (pr.arrow !== false && part.length > 1) { const tip = pointAt(part, polyLen(part)); arrowHead(O, tip[0], tip[1], tip[2], (pr.width || 7) * 3.2, pr.color || pal.accent_gold); }
    O.restore();
    if (pr.approx_label && f.lt > drawDur * 0.6) { const mid = pointAt(pts, polyLen(pts) * 0.5); const s = A.tiltPt(mid[0], mid[1]); badgeAt(f.H, s[0], s[1] + 34, typeof pr.approx_label === 'string' ? pr.approx_label : 'แนวโดยประมาณ', f.outP); }
    if (pr.rider) A.drawObject(f.H, { ...pr.rider, along: { pts, d: polyLen(part) } }, f);
  };
  function arrowHead(c, x, y, ang, s, col) { c.save(); c.translate(x, y); c.rotate(ang); c.fillStyle = col; c.beginPath(); c.moveTo(s * 0.6, 0); c.lineTo(-s * 0.5, -s * 0.55); c.lineTo(-s * 0.25, 0); c.lineTo(-s * 0.5, s * 0.55); c.closePath(); c.fill(); c.restore(); }
  function badgeAt(H, x, y, text, a = 1) { H.save(); H.globalAlpha = a; H.font = font(500, 24); const w = H.measureText(text).width + 24; H.fillStyle = 'rgba(32,44,62,.85)'; A.roundRect(H, x - w / 2, y - 17, w, 34, 17); H.fill(); H.fillStyle = '#fff'; H.textAlign = 'center'; H.textBaseline = 'middle'; H.fillText(text, x, y + 1); H.restore(); }
  A.badgeAt = badgeAt;

  /* ---------- area highlight ---------- */
  D.area_highlight = (e, f) => {
    const O = f.O, pr = e.params || {}, pal = P(), a = life(f);
    O.save(); O.beginPath(); A.pathGeom(O, e.geom);
    O.globalAlpha = a * (pr.fill_alpha ?? 0.28) * (pr.pulse ? 0.75 + 0.25 * Math.sin(f.lt * 4) : 1);
    O.fillStyle = pr.fill || pal.accent_gold; O.fill('evenodd');
    O.globalAlpha = a; O.lineJoin = 'round';
    if (pr.dashed) O.setLineDash([16, 12]);
    glowStroke(O, pr.stroke || pal.accent_gold, pr.width || 4, pr.glow ?? 12, a);
    O.restore();
    if (pr.label && e.anchor) { const [x, y] = A.screenPt(...e.anchor); A.label(f.H, x, y, pr.label, { value: pr.value, unit: pr.unit, alpha: a, id: e.id, leader: 50 }); }
  };

  /* ---------- focus_lift: 2.5D lift of the highlighted thing only; the satellite plane stays put ---------- */
  D.focus_lift = async (e, f) => {
    const O = f.O, pr = e.params || {}, pal = P();
    const rise = pr.rise_s ?? 0.35, lift = (pr.lift_px ?? 18) * E.outCubic(clamp(f.lt / rise, 0, 1)) * f.outP;
    if (e.geom) {
      const snap = await A.mapSnapshot();
      // shadow on the plane
      O.save(); O.beginPath(); A.pathGeom(O, e.geom); O.fillStyle = 'rgba(0,0,0,.45)'; O.filter = `blur(${4 + lift * 0.5}px)`; O.translate(lift * 0.25, lift * 0.35); O.fill('evenodd'); O.restore();
      // side walls: stacked thin slices give a crisp edge band
      O.save();
      for (let k = 0; k < lift; k += 1.5) { O.save(); O.translate(0, -k); O.beginPath(); A.pathGeom(O, e.geom); O.fillStyle = shade(pr.side || '#20324a', k / Math.max(1, lift)); O.fill('evenodd'); O.restore(); }
      O.restore();
      // top face = the same imagery, lifted
      O.save(); O.translate(0, -lift); O.beginPath(); A.pathGeom(O, e.geom); O.clip('evenodd'); O.drawImage(snap, 0, 0); // same imagery pixels, shifted up by `lift`
      O.fillStyle = 'rgba(255,255,255,.06)'; O.fillRect(0, 0, A.S.W, A.S.H); O.restore();
      O.save(); O.translate(0, -lift); O.beginPath(); A.pathGeom(O, e.geom); O.strokeStyle = pr.edge || pal.accent_gold; O.lineWidth = 2.5; O.stroke(); O.restore();
      A.S.layout.push({ kind: 'focus_lift', id: e.id, lift });
    }
    if (pr.object) A.drawObject(f.H, { ...pr.object, anchor: e.anchor, lift }, f);
  };
  function shade(hex, u) { const n = parseInt(hex.slice(1), 16); const k = 0.7 + 0.3 * u; return `rgb(${(n >> 16 & 255) * k | 0},${(n >> 8 & 255) * k | 0},${(n & 255) * k | 0})`; }

  /* ---------- gauge ---------- */
  D.gauge = (e, f) => {
    const H = f.H, pr = e.params || {}, pal = P(), a = life(f);
    const [x, y] = pr.pos || A.screenPt(...e.anchor).slice(0, 2);
    const r = pr.radius || 110, v = clamp((pr.value - (pr.min || 0)) / ((pr.max || 100) - (pr.min || 0)), 0, 1);
    const u = E.outBack(clamp(f.lt / (pr.sweep_s || 1.2), 0, 1)) * v;
    H.save(); H.globalAlpha = a; H.translate(x, y);
    const panelB = pr.label ? 112 : 78;
    H.fillStyle = 'rgba(32,44,62,.9)'; H.beginPath(); H.arc(0, 0, r + 22, Math.PI, 0); H.lineTo(r + 22, panelB); H.lineTo(-r - 22, panelB); H.closePath(); H.fill();
    H.strokeStyle = pal.rim; H.lineWidth = 1.5; H.stroke();
    H.lineCap = 'round'; H.lineWidth = 16; H.strokeStyle = 'rgba(182,203,222,.35)'; H.beginPath(); H.arc(0, 0, r, Math.PI, 0); H.stroke();
    const grd = H.createLinearGradient(-r, 0, r, 0); (pr.colors || ['#61C3CB', pal.accent_gold, '#ff6b4a']).forEach((c, i, arr) => grd.addColorStop(i / (arr.length - 1), c));
    H.strokeStyle = grd; H.beginPath(); H.arc(0, 0, r, Math.PI, Math.PI + Math.PI * u); H.stroke();
    for (let i = 0; i <= 10; i++) { const ang = Math.PI + Math.PI * i / 10; H.strokeStyle = '#fff'; H.lineWidth = i % 5 ? 2 : 4; H.beginPath(); H.moveTo(Math.cos(ang) * (r - 26), Math.sin(ang) * (r - 26)); H.lineTo(Math.cos(ang) * (r - 38), Math.sin(ang) * (r - 38)); H.stroke(); }
    const ang = Math.PI + Math.PI * u; H.strokeStyle = pal.accent_gold; H.lineWidth = 6; H.beginPath(); H.moveTo(0, 0); H.lineTo(Math.cos(ang) * (r - 44), Math.sin(ang) * (r - 44)); H.stroke();
    H.fillStyle = '#fff'; H.beginPath(); H.arc(0, 0, 10, 0, 7); H.fill();
    // readout never overshoots: needle may bounce (outBack) but the number eases straight to the true value
    const val = (pr.min || 0) + E.outCubic(clamp(f.lt / (pr.sweep_s || 1.2), 0, 1)) * v * ((pr.max || 100) - (pr.min || 0));
    H.textAlign = 'center'; H.textBaseline = 'middle'; H.fillStyle = pal.accent_gold; H.font = font(600, 46);
    H.fillText(`${val.toFixed(pr.decimals || 0)}${pr.unit ? ' ' + pr.unit : ''}`, 0, 44);
    if (pr.label) { H.fillStyle = '#fff'; H.font = font(500, 27); H.fillText(pr.label, 0, 88); }
    H.restore();
    A.S.layout.push({ kind: 'label', id: e.id, rect: [x - r - 22, y - r - 22, x + r + 22, y + (pr.label ? 112 : 78)] });
  };

  /* ---------- counter ---------- */
  D.counter = (e, f) => {
    const H = f.H, pr = e.params || {}, pal = P(), a = life(f);
    const [x, y] = pr.pos || (e.anchor ? A.screenPt(...e.anchor).slice(0, 2) : [A.S.W / 2, A.S.H * 0.22]);
    const u = E.outCubic(clamp(f.lt / (pr.count_s ?? Math.min(1.8, e.dur * 0.6)), 0, 1));
    const v = lerp(pr.from || 0, pr.to, u);
    const txt = v.toLocaleString('en-US', { minimumFractionDigits: pr.decimals || 0, maximumFractionDigits: pr.decimals || 0 });
    H.save(); H.globalAlpha = a; H.textAlign = 'center'; H.textBaseline = 'middle';
    H.font = font(600, pr.size || 92); const w1 = H.measureText(txt).width; H.font = font(600, (pr.size || 92) * 0.42); const w2 = pr.unit ? H.measureText(pr.unit).width + 16 : 0;
    const w = Math.max(w1 + w2, pr.label ? H.measureText(pr.label).width : 0) + 64, h = (pr.size || 92) * (pr.label ? 1.85 : 1.35);
    const sc = 0.85 + 0.15 * E.outBack(clamp(f.lt / 0.35, 0, 1));
    H.translate(x, y); H.scale(sc, sc);
    H.shadowColor = 'rgba(0,0,0,.4)'; H.shadowBlur = 18; H.fillStyle = pal.object_navy; A.roundRect(H, -w / 2, -h / 2, w, h, 18); H.fill(); H.shadowColor = 'transparent';
    H.strokeStyle = pal.rim; H.lineWidth = 2; H.stroke();
    const cy = pr.label ? -h * 0.14 : 0;
    H.fillStyle = pal.accent_gold; H.font = font(600, pr.size || 92); H.textAlign = 'right'; H.fillText(txt, -(w1 + w2) / 2 + w1, cy);
    if (pr.unit) { H.textAlign = 'left'; H.fillStyle = '#fff'; H.font = font(600, (pr.size || 92) * 0.42); H.fillText(pr.unit, -(w1 + w2) / 2 + w1 + 16, cy + (pr.size || 92) * 0.12); }
    if (pr.label) { H.textAlign = 'center'; H.fillStyle = '#fff'; H.font = font(500, (pr.size || 92) * 0.36); H.fillText(pr.label, 0, h * 0.28); }
    H.restore();
    A.S.layout.push({ kind: 'label', id: e.id, rect: [x - w / 2, y - h / 2, x + w / 2, y + h / 2] });
  };

  /* ---------- scan (sweeping band clipped to area) ---------- */
  D.scan = (e, f) => {
    const O = f.O, pr = e.params || {}, a = life(f);
    O.save(); O.beginPath(); A.pathGeom(O, e.geom); O.clip('evenodd');
    const pts = e.geom ? gbox(e.geom) : [0, 0, A.S.W, A.S.H];
    const per = pr.period || 1.6, u = (f.lt / per) % 1;
    const y = lerp(pts[1], pts[3], pr.direction === 'up' ? 1 - u : u);
    const g = O.createLinearGradient(0, y - 80, 0, y + 6); g.addColorStop(0, 'rgba(34,230,240,0)'); g.addColorStop(1, pr.color || 'rgba(34,230,240,.55)');
    O.globalAlpha = a; O.fillStyle = g; O.fillRect(pts[0], y - 80, pts[2] - pts[0], 86);
    O.strokeStyle = '#bffcff'; O.lineWidth = 3; O.beginPath(); O.moveTo(pts[0], y); O.lineTo(pts[2], y); O.stroke();
    O.globalAlpha = a * 0.25; O.strokeStyle = '#bffcff'; O.lineWidth = 1; for (let gx = pts[0]; gx < pts[2]; gx += 36) { O.beginPath(); O.moveTo(gx, pts[1]); O.lineTo(gx, pts[3]); O.stroke(); }
    O.restore();
  };
  function gbox(geom) { const b = [1e9, 1e9, -1e9, -1e9]; const visit = c => { if (typeof c[0] === 'number') { const p = A.planePt(c[0], c[1]); b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } else c.forEach(visit); }; visit(geom.coordinates); return b; }

  /* ---------- rain (screen streaks, optionally clipped to area) ---------- */
  D.rain = (e, f) => {
    const H = f.H, pr = e.params || {}, a = life(f);
    H.save();
    if (e.geom) { H.beginPath(); A.pathGeom(H, e.geom, (lo, la) => A.screenPt(lo, la)); H.clip('evenodd'); }
    else if (e.anchor) { const [x, y] = A.screenPt(...e.anchor); H.beginPath(); H.arc(x, y, pr.radius || 260, 0, 7); H.clip(); }
    const n = pr.drops || 260, len = pr.length || 46, ang = (pr.angle ?? 12) * Math.PI / 180, sp = pr.speed || 1600;
    H.strokeStyle = pr.color || 'rgba(200,230,255,.65)'; H.lineWidth = 2; H.globalAlpha = a * (pr.intensity ?? 0.8);
    let s = 12345;
    for (let i = 0; i < n; i++) {
      s = (s * 1664525 + 1013904223) >>> 0; const x0 = (s % 10000) / 10000 * (A.S.W + 300) - 150; s = (s * 1664525 + 1013904223) >>> 0; const ph = (s % 10000) / 10000;
      const y = ((ph * A.S.H + f.lt * sp) % (A.S.H + 200)) - 100; const x = x0 + Math.tan(ang) * y;
      H.beginPath(); H.moveTo(x, y); H.lineTo(x + Math.sin(ang) * len, y + Math.cos(ang) * len); H.stroke();
    }
    H.restore();
  };

  /* ---------- flow (animated dashes along lines, e.g. currents/wind/traffic) ---------- */
  D.flow = (e, f) => {
    const O = f.O, pr = e.params || {}, a = life(f);
    for (const path of e.paths || [e.path]) {
      const pts = projPath(path); const L = polyLen(pts);
      O.save(); O.globalAlpha = a * 0.35; strokePts(O, pts); O.strokeStyle = pr.color || '#7fe3ff'; O.lineWidth = pr.width || 5; O.stroke();
      O.globalAlpha = a; O.setLineDash([pr.dash || 26, pr.gap || 34]); O.lineDashOffset = -f.lt * (pr.speed || 90); strokePts(O, pts); O.lineCap = 'round';
      glowStroke(O, pr.color || '#7fe3ff', (pr.width || 5) + 1, 10, a); O.setLineDash([]);
      const n = pr.heads || 3; for (let i = 0; i < n; i++) { const d = ((f.lt * (pr.speed || 90)) + i * L / n) % L; const p = pointAt(pts, d); arrowHead(O, p[0], p[1], p[2], 20, pr.color || '#7fe3ff'); }
      O.restore();
    }
  };

  /* ---------- icon chain (row of small icons + dashed circles) ---------- */
  D.icon_chain = (e, f) => {
    const H = f.H, pr = e.params || {}, a = f.outP, im = A.img('icon:' + pr.icon);
    const n = pr.count || 5, per = pr.per_row || Math.min(n, 8), s = pr.size || 72, gap = pr.gap || 14, step = pr.step || 0.12;
    const [cx, cy] = pr.pos || (e.anchor ? A.screenPt(...e.anchor).slice(0, 2) : [A.S.W / 2, A.S.H * 0.25]);
    const rows = Math.ceil(n / per), totalW = per * s + (per - 1) * gap;
    H.save();
    for (let i = 0; i < n; i++) {
      const u = E.outBack(clamp((f.lt - i * step) / 0.3, 0, 1)); if (u <= 0) continue;
      const r = Math.floor(i / per), c = i % per;
      const x = cx - totalW / 2 + c * (s + gap) + s / 2, y = cy - (rows - 1) * (s + gap) / 2 + r * (s + gap);
      H.globalAlpha = a * clamp(u, 0, 1);
      const dim = pr.dim_after != null && i >= pr.dim_after;
      if (im) { H.save(); if (dim) H.globalAlpha *= 0.35; H.drawImage(im, x - s * u / 2, y - s * u / 2, s * u, s * u); H.restore(); }
      if ((pr.circle || []).includes(i)) { H.save(); H.setLineDash([8, 7]); H.lineDashOffset = -f.lt * 20; H.strokeStyle = pr.circle_color || P().accent_gold; H.lineWidth = 3.5; H.beginPath(); H.arc(x, y, s * 0.68, 0, 7); H.stroke(); H.restore(); }
    }
    if (pr.label) { H.globalAlpha = a; A.badgeAt(H, cx, cy + rows * (s + gap) / 2 + 30, pr.label, a); }
    H.restore();
    A.S.layout.push({ kind: 'label', id: e.id, rect: [cx - totalW / 2, cy - rows * (s + gap) / 2, cx + totalW / 2, cy + rows * (s + gap) / 2] });
  };

  /* ---------- world arcs (great-circle, lifted, progressive) ---------- */
  D.world_arcs = (e, f) => {
    const O = f.O, pr = e.params || {}, pal = P(), a = f.outP;
    const targets = pr.targets || [];
    targets.forEach((tg, i) => {
      const st = i * (pr.stagger ?? 0.18), u = (E.inOutSine)(clamp((f.lt - st) / (pr.draw_s || 1.2), 0, 1)); if (u <= 0) return;
      const gc = greatCircle(pr.origin || e.anchor, tg.coord || tg, 64);
      const flat = projPath(gc); const L = polyLen(flat);
      const lifted = flat.map((p, k) => { const s = Math.sin(Math.PI * k / (flat.length - 1)); return [p[0], p[1] - s * L * (pr.height ?? 0.18)]; });
      const part = partial(lifted, u);
      O.save(); O.globalAlpha = a; O.lineCap = 'round'; strokePts(O, part); if (pr.dashed) O.setLineDash([14, 10]);
      glowStroke(O, tg.color || pr.color || pal.accent_gold, pr.width || 4, 12, a); O.restore();
      if (u >= 1) { const p = flat.at(-1); O.save(); O.globalAlpha = a; O.fillStyle = tg.color || pr.color || pal.accent_gold; O.beginPath(); O.arc(p[0], p[1], 7, 0, 7); O.fill(); O.restore(); }
    });
    const o = A.planePt(...(pr.origin || e.anchor)); O.save(); O.globalAlpha = a; O.fillStyle = '#fff'; O.beginPath(); O.arc(o[0], o[1], 9, 0, 7); O.fill(); O.restore();
  };
  function greatCircle(a, b, n) {
    const R = Math.PI / 180, toV = ([lo, la]) => [Math.cos(la * R) * Math.cos(lo * R), Math.cos(la * R) * Math.sin(lo * R), Math.sin(la * R)];
    const va = toV(a), vb = toV(b), d = Math.acos(clamp(va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2], -1, 1));
    const out = []; let prevLon = a[0];
    for (let i = 0; i <= n; i++) {
      const t = i / n, s = Math.sin(d) || 1, k1 = Math.sin((1 - t) * d) / s, k2 = Math.sin(t * d) / s;
      const v = d ? [k1 * va[0] + k2 * vb[0], k1 * va[1] + k2 * vb[1], k1 * va[2] + k2 * vb[2]] : va;
      let lon = Math.atan2(v[1], v[0]) / R; const lat = Math.asin(clamp(v[2], -1, 1)) / R;
      while (lon - prevLon > 180) lon -= 360; while (lon - prevLon < -180) lon += 360; prevLon = lon; out.push([lon, lat]);
    }
    return out;
  }
  A.greatCircle = greatCircle;

  /* ---------- arrow (big blue directional arrow on the map plane) ---------- */
  D.arrow = (e, f) => {
    const O = f.O, pr = e.params || {}, a = life(f);
    const p0 = A.planePt(...pr.from), p1 = A.planePt(...pr.to);
    const bend = pr.bend ?? 0.15, mx = (p0[0] + p1[0]) / 2 - (p1[1] - p0[1]) * bend, my = (p0[1] + p1[1]) / 2 + (p1[0] - p0[0]) * bend;
    const pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push([(1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * mx + t * t * p1[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * my + t * t * p1[1]]); }
    const part = partial(pts, E.outCubic(clamp(f.lt / (pr.grow_s || 0.6), 0, 1)));
    const w = pr.width || 26, col = pr.color || '#3fa9f5';
    O.save(); O.globalAlpha = a; O.lineCap = 'round'; strokePts(O, part);
    O.shadowColor = 'rgba(0,0,0,.35)'; O.shadowBlur = 12; O.strokeStyle = col; O.lineWidth = w; O.stroke(); O.shadowColor = 'transparent';
    O.strokeStyle = 'rgba(255,255,255,.35)'; O.lineWidth = w * 0.25; O.stroke();
    const tip = pointAt(part, polyLen(part)); arrowHead(O, tip[0], tip[1], tip[2], w * 2.6, col); O.restore();
  };

  /* ---------- measure (dimension line with end ticks + value label) ---------- */
  D.measure = (e, f) => {
    const H = f.H, pr = e.params || {}, pal = P(), a = life(f);
    const p0 = A.screenPt(...pr.from), p1 = A.screenPt(...pr.to);
    const u = E.outCubic(clamp(f.lt / 0.5, 0, 1)), mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
    const q0 = [lerp(mx, p0[0], u), lerp(my, p0[1], u)], q1 = [lerp(mx, p1[0], u), lerp(my, p1[1], u)];
    const ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), nx = -Math.sin(ang) * 14, ny = Math.cos(ang) * 14;
    H.save(); H.globalAlpha = a; H.strokeStyle = pr.color || '#fff'; H.lineWidth = 3; H.shadowColor = 'rgba(0,0,0,.6)'; H.shadowBlur = 6;
    H.beginPath(); H.moveTo(...q0); H.lineTo(...q1); H.stroke();
    for (const q of [q0, q1]) { H.beginPath(); H.moveTo(q[0] - nx, q[1] - ny); H.lineTo(q[0] + nx, q[1] + ny); H.stroke(); }
    H.restore();
    if (u > 0.6) A.label(H, mx, my, pr.text || '', { value: pr.value, unit: pr.unit, alpha: a, dir: pr.dir || 'up', leader: 40, id: e.id });
  };

  /* ---------- question ring / check mark / badge / period label ---------- */
  D.question_ring = (e, f) => {
    const H = f.H, [x, y] = A.screenPt(...e.anchor), a = life(f), pal = P(), r = (e.params?.radius || 70) * E.outBack(clamp(f.lt / 0.4, 0, 1));
    H.save(); H.globalAlpha = a; H.strokeStyle = pal.accent_gold; H.lineWidth = 5; H.setLineDash([12, 9]); H.lineDashOffset = -f.lt * 30; H.beginPath(); H.arc(x, y, r, 0, 7); H.stroke(); H.setLineDash([]);
    H.fillStyle = pal.object_navy; H.beginPath(); H.arc(x + r * 0.75, y - r * 0.75, 30, 0, 7); H.fill(); H.strokeStyle = '#fff'; H.lineWidth = 2.5; H.stroke();
    H.fillStyle = pal.accent_gold; H.font = font(600, 40); H.textAlign = 'center'; H.textBaseline = 'middle'; H.fillText('?', x + r * 0.75, y - r * 0.75 + 2); H.restore();
  };
  D.check_mark = (e, f) => {
    const H = f.H, pr = e.params || {}, a = life(f);
    const [x, y] = pr.pos || A.screenPt(...e.anchor).slice(0, 2); const s = (pr.size || 56) * E.outBack(clamp(f.lt / 0.35, 0, 1));
    H.save(); H.globalAlpha = a; H.fillStyle = pr.ok === false ? '#e5484d' : '#2fbf5b'; H.shadowColor = 'rgba(0,0,0,.35)'; H.shadowBlur = 10; H.beginPath(); H.arc(x, y, s / 2, 0, 7); H.fill(); H.shadowColor = 'transparent';
    H.strokeStyle = '#fff'; H.lineWidth = s * 0.12; H.lineCap = 'round'; H.lineJoin = 'round'; H.beginPath();
    if (pr.ok === false) { H.moveTo(x - s * .18, y - s * .18); H.lineTo(x + s * .18, y + s * .18); H.moveTo(x + s * .18, y - s * .18); H.lineTo(x - s * .18, y + s * .18); }
    else { H.moveTo(x - s * .2, y); H.lineTo(x - s * .05, y + s * .16); H.lineTo(x + s * .22, y - s * .16); }
    H.stroke(); H.restore();
  };
  D.badge = (e, f) => { const pr = e.params || {}; const [x, y] = pr.pos || [A.S.W / 2, 175]; A.badgeAt(f.H, x, y, pr.text || 'ภาพจำลอง ไม่ตรงสัดส่วน', life(f)); };
  D.period_label = (e, f) => {
    const H = f.H, pr = e.params || {}, a = life(f), pal = P(); const [x, y] = pr.pos || [A.S.W / 2, 220];
    H.save(); H.globalAlpha = a; H.font = font(600, pr.size || 46); const w = H.measureText(pr.text).width + 56;
    H.fillStyle = pal.object_navy; A.roundRect(H, x - w / 2, y - 38, w, 76, 38); H.fill(); H.strokeStyle = pal.accent_gold; H.lineWidth = 3; H.stroke();
    H.fillStyle = pal.accent_gold; H.textAlign = 'center'; H.textBaseline = 'middle'; H.fillText(pr.text, x, y + 2); H.restore();
    A.S.layout.push({ kind: 'label', id: e.id, rect: [x - w / 2, y - 38, x + w / 2, y + 38] });
  };

  /* ---------- objects: hand-drawn top/side art, anchored to map or path, physical motion ---------- */
  D.object = (e, f) => {
    const pr = e.params || {};
    let along = null;
    if (e.path) { const pts = projPath(e.path); const L = polyLen(pts); const u = (E[pr.ease || 'inOutSine'])(clamp(f.lt / (pr.travel_s ?? e.dur), 0, 1)); along = { pts, d: lerp(pr.from ?? 0, pr.to ?? 1, u) * L }; }
    A.drawObject(f.H, { ...pr, anchor: e.anchor, along, alpha: life(f) }, f);
  };

  /* obj: {object:id, view:'top'|'side', size_px, anchor|along, heading, lift, alpha} */
  A.drawObject = function (H, obj, f) {
    const S = A.S, def = S.cfg.objects[obj.object]; if (!def) return;
    const view = obj.view || 'top', im = A.img(`obj:${obj.object}:${view}`); if (!im) return;
    let x, y, ang = (obj.heading || 0) * Math.PI / 180, sc = 1;
    if (obj.along) { const p = pointAt(obj.along.pts, obj.along.d); const s = A.tiltPt(p[0], p[1]); x = s[0]; y = s[1]; sc = s[2]; if (def.motion?.heading !== false) ang = p[2] + (def.heading_offset_deg || 90) * Math.PI / 180; }
    else { const s = A.screenPt(...obj.anchor); x = s[0]; y = s[1]; sc = s[2]; ang += (S.cam.rotation || 0) * Math.PI / 180; }
    const size = (obj.size_px || def.size_px || 140) * sc;
    const ratio = im.height / im.width, w = size, h = size * ratio;
    const t = f.t, m = def.motion || {};
    const lift = obj.lift || 0, bob = m.bob_px ? Math.sin(t * 2 * Math.PI * (m.bob_hz || 0.6)) * m.bob_px : 0;
    const roll = m.roll_deg ? Math.sin(t * 2 * Math.PI * (m.cycle_hz || 0.8)) * m.roll_deg * Math.PI / 180 : 0;
    const tiltK = Math.cos((S.cam.tilt || 0) * Math.PI / 180);
    H.save(); H.globalAlpha = obj.alpha ?? 1;
    // soft shadow (light from upper-left → shadow falls lower-right)
    if (view === 'top') { H.save(); H.translate(x + 6 + lift * 0.4, y + 8 + lift * 0.6); H.rotate(ang); H.scale(1, tiltK); H.fillStyle = 'rgba(0,0,0,.35)'; H.filter = `blur(${6 + lift * 0.3}px)`; H.beginPath(); H.ellipse(0, 0, w * 0.42, h * 0.45, 0, 0, 7); H.fill(); H.restore(); }
    H.translate(x, y - lift + bob); H.rotate(ang); if (view === 'top') H.scale(1 - Math.abs(Math.sin(roll)) * 0.12, tiltK);
    else H.rotate(roll * 0.25);
    const parts = (def.rig?.[view] || []);
    const drawPart = (pt) => { const pim = A.img(`part:${obj.object}:${pt.id}`); if (!pim) return; const k = w / im.width; const sw = Math.sin(t * 2 * Math.PI * (pt.hz || m.cycle_hz || 0.8) + (pt.phase || 0) * Math.PI) * (pt.swing_deg || 0) * Math.PI / 180; H.save(); H.translate((pt.pos[0] - im.width / 2) * k, (pt.pos[1] - im.height / 2) * k); H.rotate(sw + (pt.rest_deg || 0) * Math.PI / 180); H.drawImage(pim, -pt.pivot[0] * k, -pt.pivot[1] * k, pim.width * k, pim.height * k); H.restore(); };
    parts.filter(p => p.z !== 'over').forEach(drawPart);
    H.drawImage(im, -w / 2, -h / 2, w, h);
    parts.filter(p => p.z === 'over').forEach(drawPart);
    H.restore();
    S.layout.push({ kind: 'object', id: obj.object, view, rect: [x - w / 2, y - h / 2 - lift, x + w / 2, y + h / 2] });
  };
})();
