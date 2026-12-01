/* split_cross_section — the map keeps its anchor in the top 40% (left 40% for 16:9) while an
 * illustrated side cut fills the rest. Answers what the top view cannot show: level, slope, layers, mechanism.
 * params: { sky:[top,bottom], water:{level, colors:[shallow,deep], dashed_level, level_label},
 *   ground:{profile:[[x,y]..] (0–1 of panel), colors:[sand, shadow], layers:[{offset, color, label}]},
 *   items:[{kind:'object'|'icon'|'rock'|'check'|'cross'|'value'|'dim'|'text', x, y?, on:'ground'|'water'|'free', at:s, ...}],
 *   disclaimer:'ภาพจำลอง ไม่ตรงสัดส่วน', anchor_marker:true }
 */
(function () {
  const A = window.AMS, E = A.ease, clamp = A.clamp, lerp = A.lerp;
  A.draw.split_cross_section = () => {}; // layout handled by engine + this module
  A.cross = {
    draw(t, split) {
      const S = A.S, C = S.ctxC, div = document.getElementById('divider');
      if (!split.ev || split.p <= 0) { div.style.display = 'none'; return; }
      const pr = split.ev.params || {}, pal = S.cfg.palette, portrait = S.H >= S.W;
      const W = S.W, H = S.H;
      // panel rect slides in from the bottom/right edge
      const r = portrait ? { x: 0, y: H * (1 - 0.6 * split.p), w: W, h: H * 0.6 } : { x: W * (1 - 0.6 * split.p), y: 0, w: W * 0.6, h: H };
      Object.assign(div.style, portrait ? { display: 'block', left: '0px', top: (r.y - 2) + 'px', width: W + 'px', height: '4px' } : { display: 'block', top: '0px', left: (r.x - 2) + 'px', height: H + 'px', width: '4px' });
      C.save(); C.beginPath(); C.rect(r.x, r.y, r.w, r.h); C.clip();
      C.translate(r.x, r.y);
      const w = r.w, h = r.h, lt = split.lt;
      // sky
      const sky = pr.sky || ['#cfe9f7', '#eef8fd'];
      let g = C.createLinearGradient(0, 0, 0, h * 0.5); g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]); C.fillStyle = g; C.fillRect(0, 0, w, h);
      // ground profile (sloping left→right by default)
      const prof = (pr.ground?.profile || [[0, 0.62], [0.35, 0.58], [0.7, 0.42], [1, 0.30]]).map(([x, y]) => [x * w, y * h]);
      const groundAt = x => { for (let i = 1; i < prof.length; i++) if (x <= prof[i][0]) { const u = (x - prof[i - 1][0]) / (prof[i][0] - prof[i - 1][0] || 1); return lerp(prof[i - 1][1], prof[i][1], u); } return prof.at(-1)[1]; };
      // water body
      const wl = pr.water ? (pr.water.level ?? 0.45) * h : null;
      if (wl != null) {
        const wc = pr.water.colors || [pal.shallow, pal.deep];
        g = C.createLinearGradient(0, wl, 0, h); g.addColorStop(0, wc[0]); g.addColorStop(1, wc[1]); C.fillStyle = g;
        C.beginPath(); C.moveTo(0, wl); for (let x = 0; x <= w; x += 8) C.lineTo(x, wl + Math.sin(x / 40 + t * 2) * 3); C.lineTo(w, h); C.lineTo(0, h); C.fill();
      }
      // ground with sand → shadow gradient
      const gc = pr.ground?.colors || [pal.sand, pal.sand_shadow];
      g = C.createLinearGradient(0, Math.min(...prof.map(p => p[1])), 0, h); g.addColorStop(0, gc[0]); g.addColorStop(1, gc[1]);
      C.fillStyle = g; C.beginPath(); C.moveTo(0, h); prof.forEach(p => C.lineTo(p[0], p[1])); C.lineTo(w, h); C.closePath(); C.fill();
      C.strokeStyle = 'rgba(255,255,255,.45)'; C.lineWidth = 2; C.beginPath(); prof.forEach((p, i) => i ? C.lineTo(p[0], p[1]) : C.moveTo(p[0], p[1])); C.stroke();
      for (const L of pr.ground?.layers || []) {
        C.fillStyle = L.color || 'rgba(0,0,0,.12)'; C.beginPath(); prof.forEach((p, i) => i ? C.lineTo(p[0], p[1] + L.offset * h) : C.moveTo(p[0], p[1] + L.offset * h)); C.lineTo(w, h); C.lineTo(0, h); C.fill();
        if (L.label) { C.font = '500 26px Kanit'; C.fillStyle = '#fff'; C.fillText(L.label, (L.label_x ?? 0.08) * w, groundAt((L.label_x ?? 0.08) * w) + L.offset * h + 34); }
      }
      // dashed water level
      if (wl != null && pr.water.dashed_level !== false) {
        C.save(); C.setLineDash([16, 12]); C.strokeStyle = '#fff'; C.lineWidth = 3; C.beginPath(); C.moveTo(0, wl); C.lineTo(w, wl); C.stroke(); C.restore();
        if (pr.water.level_label) { C.font = '500 26px Kanit'; C.fillStyle = '#fff'; C.strokeStyle = 'rgba(0,0,0,.5)'; C.lineWidth = 4; C.strokeText(pr.water.level_label, 24, wl - 14); C.fillText(pr.water.level_label, 24, wl - 14); }
      }
      // items, staggered
      for (const it of pr.items || []) {
        const u = clamp((lt - (it.at ?? 0.5)) / 0.35, 0, 1); if (u <= 0) continue;
        const x = it.x * w, base = it.on === 'water' && wl != null ? wl : it.on === 'free' ? (it.y ?? 0.3) * h : groundAt(x);
        C.save(); C.globalAlpha = E.outCubic(u);
        drawItem(C, it, x, base, u, t, h);
        C.restore();
      }
      // anchor reminder on the map side
      C.restore();
      if (pr.disclaimer !== false) A.badgeAt(S.ctxH, portrait ? W / 2 : r.x + r.w / 2, portrait ? r.y + 40 : 140, pr.disclaimer || 'ภาพจำลอง ไม่ตรงสัดส่วน', split.p);
      S.layout.push({ kind: 'cross', rect: [r.x, r.y, r.x + r.w, r.y + r.h] });
    }
  };

  function drawItem(C, it, x, base, u, t, h) {
    const pal = A.S.cfg.palette;
    if (it.kind === 'object') {
      const im = A.img(`obj:${it.object}:side`); if (!im) return;
      const s = it.size_px || 260, hh = s * im.height / im.width;
      const y = (it.on === 'water' ? base - hh * (it.draft ?? 0.45) : base - hh * (it.sink ?? 0.1)) + Math.sin(t * 2.2) * (it.bob_px ?? 2);
      // shadow under (light from upper-left)
      C.save(); C.fillStyle = 'rgba(0,0,0,.25)'; C.filter = 'blur(6px)'; C.beginPath(); C.ellipse(x + 10, base + 4, s * 0.38, 9, 0, 0, 7); C.fill(); C.restore();
      // rig parts use the same definition as the map view (A.drawObject logic) — here simplified to body+parts
      const def = A.S.cfg.objects[it.object] || {}; const k = s / im.width;
      const parts = def.rig?.side || [];
      const drawPart = pt => { const pim = A.img(`part:${it.object}:${pt.id}`); if (!pim) return; const sw = Math.sin(t * 2 * Math.PI * (pt.hz || 0.8) + (pt.phase || 0) * Math.PI) * (pt.swing_deg || 0) * Math.PI / 180; C.save(); C.translate(x - s / 2 + pt.pos[0] * k, y + pt.pos[1] * k); C.rotate(sw); C.drawImage(pim, -pt.pivot[0] * k, -pt.pivot[1] * k, pim.width * k, pim.height * k); C.restore(); };
      C.save(); if (it.flip) { C.translate(x * 2, 0); C.scale(-1, 1); }
      parts.filter(p => p.z !== 'over').forEach(drawPart); C.drawImage(im, x - s / 2, y, s, hh); parts.filter(p => p.z === 'over').forEach(drawPart); C.restore();
    } else if (it.kind === 'icon') {
      const im = A.img('icon:' + it.icon); if (!im) return; const s = it.size || 44, n = it.count || 1, sp = it.spacing ?? s * 0.9;
      for (let i = 0; i < n; i++) { const xx = x + (i - (n - 1) / 2) * sp; C.save(); C.fillStyle = 'rgba(0,0,0,.22)'; C.filter = 'blur(3px)'; C.beginPath(); C.ellipse(xx + 3, base + (it.depth || 0) * h + 2, s * 0.4, s * 0.12, 0, 0, 7); C.fill(); C.restore(); C.drawImage(im, xx - s / 2, base + (it.depth || 0) * h - s * 0.85, s, s); }
    } else if (it.kind === 'rock') {
      const s = it.size || 60; const g = C.createRadialGradient(x - s * 0.2, base - s * 0.5, 4, x, base - s * 0.3, s * 0.7); g.addColorStop(0, '#c4d3e0'); g.addColorStop(1, '#6f8396');
      C.fillStyle = g; C.beginPath(); C.ellipse(x, base - s * 0.28, s * 0.55, s * 0.38, 0, 0, 7); C.fill();
    } else if (it.kind === 'check' || it.kind === 'cross') {
      const s = (it.size || 56) * E.outBack(u), y = base - (it.above || 70);
      C.fillStyle = it.kind === 'check' ? '#2fbf5b' : '#e5484d'; C.beginPath(); C.arc(x, y, s / 2, 0, 7); C.fill();
      C.strokeStyle = '#fff'; C.lineWidth = s * 0.12; C.lineCap = 'round'; C.beginPath();
      if (it.kind === 'check') { C.moveTo(x - s * .2, y); C.lineTo(x - s * .05, y + s * .16); C.lineTo(x + s * .22, y - s * .16); } else { C.moveTo(x - s * .18, y - s * .18); C.lineTo(x + s * .18, y + s * .18); C.moveTo(x + s * .18, y - s * .18); C.lineTo(x - s * .18, y + s * .18); }
      C.stroke();
    } else if (it.kind === 'value') {
      C.font = '600 34px Kanit'; const txt = `${it.text || ''}${it.value != null ? ' ' + it.value : ''}${it.unit ? ' ' + it.unit : ''}`; const tw = C.measureText(txt).width + 28; const y = base - (it.above || 120);
      C.fillStyle = pal.object_navy; A.roundRect(C, x - tw / 2, y - 26, tw, 52, 12); C.fill(); C.fillStyle = pal.accent_gold; C.textAlign = 'center'; C.textBaseline = 'middle'; C.fillText(txt, x, y + 1);
      C.strokeStyle = 'rgba(255,255,255,.8)'; C.lineWidth = 2; C.beginPath(); C.moveTo(x, y + 26); C.lineTo(x, base - 6); C.stroke();
    } else if (it.kind === 'dim') {
      const y0 = it.y0 * h, y1 = it.y1 * h; C.strokeStyle = '#fff'; C.lineWidth = 3; C.beginPath(); C.moveTo(x, y0); C.lineTo(x, lerp(y0, y1, u)); C.stroke();
      for (const yy of [y0, y1]) { C.beginPath(); C.moveTo(x - 12, yy); C.lineTo(x + 12, yy); C.stroke(); }
      C.font = '600 30px Kanit'; C.fillStyle = '#fff'; C.strokeStyle = 'rgba(0,0,0,.55)'; C.lineWidth = 4; C.strokeText(it.text, x + 18, (y0 + y1) / 2); C.fillText(it.text, x + 18, (y0 + y1) / 2);
    } else if (it.kind === 'text') {
      C.font = `600 ${it.size || 30}px Kanit`; C.fillStyle = it.color || '#fff'; C.strokeStyle = 'rgba(0,0,0,.55)'; C.lineWidth = 4; C.strokeText(it.text, x, base - (it.above || 40)); C.fillText(it.text, x, base - (it.above || 40));
    }
  }
})();
