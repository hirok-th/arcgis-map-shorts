// Frame renderer: local static server + headless Chrome/Edge (puppeteer-core) + FFmpeg.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { SKILL_DIR, ASSETS, readJSON, writeJSON, ensureDir, exists, findBrowser, run, log, warn } from './lib/util.mjs';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2', '.geojson': 'application/json', '.css': 'text/css' };

/** SVGs without width/height load as 300×150 in <img>; give them their viewBox size. */
function sizedSvg(buf) {
  let s = buf.toString('utf8');
  const tag = s.match(/<svg\b[^>]*>/); if (!tag) return buf;
  if (/\swidth=/.test(tag[0]) && /\sheight=/.test(tag[0])) return buf;
  const vb = tag[0].match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  if (!vb) return buf;
  return Buffer.from(s.replace(/<svg\b/, `<svg width="${vb[1]}" height="${vb[2]}"`), 'utf8');
}

export function startServer(projectDir) {
  const roots = { '/renderer/': path.join(SKILL_DIR, 'scripts', 'renderer'), '/skill/': SKILL_DIR, '/project/': projectDir, '/flag/': path.join(SKILL_DIR, 'node_modules', 'flag-icons', 'flags', '4x3') };
  const srv = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/' || url === '/index.html') return send(res, path.join(roots['/renderer/'], 'index.html'));
    for (const [pre, root] of Object.entries(roots)) if (url.startsWith(pre)) {
      const f = path.resolve(root, '.' + url.slice(pre.length - 1));
      if (!f.startsWith(path.resolve(root))) break;
      return send(res, f);
    }
    res.writeHead(404); res.end();
  });
  function send(res, f) {
    if (!exists(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    let b = fs.readFileSync(f); const ext = path.extname(f).toLowerCase();
    if (ext === '.svg') b = sizedSvg(b);
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'access-control-allow-origin': '*', 'cache-control': 'no-store' });
    res.end(b);
  }
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, port: srv.address().port })));
}

/* ------------ resolve references into concrete geometry for the browser ------------ */
let _countries = null;
export function countries() {
  if (_countries) return _countries;
  const f = path.join(ASSETS, 'geodata', 'ne_50m_admin_0_countries.geojson');
  _countries = exists(f) ? readJSON(f) : { features: [] };
  return _countries;
}
export function countryFeature(iso2) {
  iso2 = iso2.toUpperCase();
  return countries().features.find(f => f.properties.ISO_A2_EH === iso2 || f.properties.ISO_A2 === iso2);
}
function countryAnchor(iso2) { const f = countryFeature(iso2); if (!f) throw new Error(`ไม่พบประเทศ ${iso2} ใน Natural Earth`); return [f.properties.LABEL_X, f.properties.LABEL_Y]; }

export function makeResolver(ctx) {
  const geo = {};
  for (const g of ctx.project.geodata || []) {
    let geom = g.geometry;
    if (!geom && g.file) { const j = readJSON(path.resolve(ctx.dir, g.file)); geom = j.type === 'FeatureCollection' ? (g.feature_index != null ? j.features[g.feature_index].geometry : j.features[0].geometry) : j.type === 'Feature' ? j.geometry : j; }
    if (!geom && g.coordinates) geom = { type: g.type === 'line' ? 'LineString' : g.type === 'point' ? 'Point' : 'Polygon', coordinates: g.coordinates };
    geo[g.id] = { ...g, geom };
  }
  const places = Object.fromEntries((ctx.project.places || []).map(p => [p.id, p]));
  const pt = ref => {
    if (Array.isArray(ref)) return ref;
    if (typeof ref !== 'string') throw new Error(`anchor ไม่ถูกต้อง: ${JSON.stringify(ref)}`);
    const [kind, id] = ref.includes(':') ? ref.split(':') : ['place', ref];
    if (kind === 'place') { if (!places[id]) throw new Error(`ไม่มี place ${id}`); return places[id].coord; }
    if (kind === 'country') return countryAnchor(id);
    if (kind === 'geodata') { const g = geo[id]; if (!g) throw new Error(`ไม่มี geodata ${id}`); if (g.anchor) return g.anchor; return centroid(g.geom); }
    throw new Error(`anchor ไม่รู้จัก ${ref}`);
  };
  const geomOf = ref => {
    if (!ref) return null;
    if (typeof ref === 'object' && ref.type) return ref;
    const [kind, id] = String(ref).split(':');
    if (kind === 'country') { const f = countryFeature(id); if (!f) throw new Error(`ไม่พบประเทศ ${id}`); return f.geometry; }
    if (kind === 'geodata' || !id) { const g = geo[id || kind]; if (!g) throw new Error(`ไม่มี geodata ${ref}`); return g.geom; }
    throw new Error(`geometry ไม่รู้จัก ${ref}`);
  };
  const lineOf = ref => {
    if (Array.isArray(ref)) return ref.map(pt);
    const g = geomOf(ref.startsWith('geodata:') ? ref : 'geodata:' + ref);
    if (g.type === 'LineString') return g.coordinates;
    if (g.type === 'MultiLineString') return g.coordinates.flat();
    throw new Error(`${ref} ไม่ใช่เส้น`);
  };
  return { pt, geomOf, lineOf, geo };
}
function centroid(g) {
  if (!g) return [0, 0];
  if (g.type === 'Point') return g.coordinates;
  const ring = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates.sort((a, b) => b[0].length - a[0].length)[0][0] : g.coordinates;
  let x = 0, y = 0; for (const c of ring) { x += c[0]; y += c[1]; } return [x / ring.length, y / ring.length];
}

export function resolveRefs(ctx, tl) {
  const R = makeResolver(ctx);
  for (const k of tl.camera) { if (typeof k.center === 'string') k.center = R.pt(k.center); }
  const routes = {};
  for (const e of tl.events) {
    const p = e.params = e.params || {};
    if (e.anchor !== undefined) e.anchor = R.pt(e.anchor);
    if (p.area) e.geom = R.geomOf(p.area);
    if (p.country && !e.geom) e.geom = R.geomOf('country:' + p.country);
    if (p.path) e.path = R.lineOf(p.path);
    if (p.route) e.path = routes[p.route] || R.lineOf(p.route);
    if (p.lines) e.paths = p.lines.map(R.lineOf);
    if (typeof p.from === 'string') p.from = R.pt(p.from);   // counter uses numeric from/to — untouched
    if (p.to && typeof p.to === 'string') p.to = R.pt(p.to);
    if (p.origin) p.origin = R.pt(p.origin);
    if (p.targets) p.targets = p.targets.map(t => typeof t === 'object' && !Array.isArray(t) ? { ...t, coord: R.pt(t.coord) } : R.pt(t));
    if (e.type === 'route_draw' && e.path) routes[e.id] = e.path;
    if (e.type === 'country_flag_wave') {
      if (!e.anchor) e.anchor = countryAnchor(p.iso2);
      if ((p.mode || 'fill_country') !== 'pole') { try { e.geom = p.geometry ? R.geomOf(p.geometry) : R.geomOf('country:' + p.iso2); } catch (err) { throw new Error(`ธง ${p.iso2}: ไม่มีขอบเขตประเทศ — ใส่ countries[].geometry (geodata:<id>) ของประเทศ/ยุคนั้น (${err.message})`); } }
    }
    if (['area_highlight', 'scan', 'focus_lift'].includes(e.type) && !e.anchor && e.geom) e.anchor = centroid(e.geom);
    if (e.type === 'route_draw' && !e.path) throw new Error(`route_draw ${e.id}: ไม่มี path`);
  }
  return tl;
}

/* ------------ image manifest ------------ */
export function imageManifest(ctx, tl) {
  const img = {};
  const icDir = path.join(ASSETS, 'icons');
  for (const f of fs.readdirSync(icDir)) if (/\.(svg|png)$/.test(f)) img['icon:' + f.replace(/\.\w+$/, '')] = `/skill/assets/icons/${f}`;
  const pIc = path.join(ctx.dir, 'assets', 'icons');
  if (exists(pIc)) for (const f of fs.readdirSync(pIc)) if (/\.(svg|png)$/.test(f)) img['icon:' + f.replace(/\.\w+$/, '')] = `/project/assets/icons/${f}`;
  for (const [id, o] of Object.entries(ctx.project.objects || {})) {
    for (const v of ['top', 'side']) if (o[v]) img[`obj:${id}:${v}`] = '/project/' + o[v].replace(/\\/g, '/');
    for (const view of ['top', 'side']) for (const pt of o.rig?.[view] || []) img[`part:${id}:${pt.id}`] = '/project/' + pt.img.replace(/\\/g, '/');
  }
  const flags = new Set();
  for (const e of tl.events) if (e.type === 'country_flag_wave') {
    const p = e.params; const key = p.flag ? `custom_${p.iso2}_${path.basename(p.flag)}` : p.iso2.toLowerCase(); p.flag_key = key;
    if (!flags.has(key)) { flags.add(key); img['flag:' + key] = p.flag ? '/project/' + p.flag.replace(/\\/g, '/') : `/flag/${p.iso2.toLowerCase()}.svg`; }
  }
  return img;
}

export function browserConfig(ctx, tl, extra = {}) {
  const m = ctx.project.meta, st = extra.captionStyle;
  const portrait = m.height >= m.width;
  const pal = { deep: '#145468', shallow: '#61C3CB', land: '#344D29', accent_gold: '#FFD46F', object_navy: '#202C3E', rim: '#B6CBDE', sand: '#E6BD78', sand_shadow: '#825C3D', ...(ctx.project.style?.palette || {}) };
  const credit = { size: portrait ? 22 : 20, x: portrait ? 44 : 40, y: portrait ? 128 : 34, max_w: portrait ? 620 : 720, align: 'left', ...(ctx.project.style?.credit || {}) };
  const avoid = [];
  if (extra.captionRect) avoid.push(extra.captionRect);
  avoid.push([credit.x, credit.y, credit.x + credit.max_w, credit.y + credit.size * 2.6]);
  if (portrait) avoid.push([m.width - 150, m.height * 0.45, m.width, m.height * 0.88]); // Shorts/Reels action buttons
  const mock = extra.mock || ctx.project.imagery?.mock_preview;
  return {
    W: m.width, H: m.height, fps: m.fps || 30, timeline: tl, palette: pal, objects: ctx.project.objects || {},
    imagery: { ...ctx.project.imagery, mock_preview: !!mock, api_key: process.env.ARCGIS_API_KEY || undefined },
    images: imageManifest(ctx, tl), credit_box: credit, avoid_rects: avoid, motion_blur: ctx.project.style?.motion_blur ?? 0.35,
    perspective: ctx.project.style?.perspective_px || 2200, preview_stamp: extra.previewStamp || null,
    geo: mock ? { countries: (() => { const f = path.join(ASSETS, 'geodata', 'ne_110m_admin_0_countries.geojson'); return exists(f) ? readJSON(f) : null; })() } : {}
  };
}

/* ------------ browser session ------------ */
export async function openRenderer(ctx, cfg) {
  const { default: puppeteer } = await import('puppeteer-core');
  const exe = findBrowser(); if (!exe) throw new Error('ไม่พบ Chrome/Edge — ตั้ง AMS_BROWSER=<path>');
  const { srv, port } = await startServer(ctx.dir);
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, protocolTimeout: 180000,
    args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=default', '--hide-scrollbars', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--font-render-hinting=none'] });
  const page = await browser.newPage();
  const logs = [];
  page.on('console', m => { const t = m.text(); if (/error|warn|failed/i.test(m.type() + t)) logs.push(`[${m.type()}] ${t}`); });
  page.on('pageerror', e => logs.push('[pageerror] ' + e.message));
  await page.setViewport({ width: cfg.W, height: cfg.H, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
  const info = await page.evaluate(c => window.AMS.init(c), cfg);
  return { browser, page, srv, info, logs, close: async () => { await browser.close(); srv.close(); } };
}

export async function renderStills(R, times, outDir, prefix = 'still') {
  ensureDir(outDir); const res = [];
  for (const t of times) {
    const r = await R.page.evaluate(tt => window.AMS.renderFrame(tt), t);
    const f = path.join(outDir, `${prefix}_${t.toFixed(2).replace('.', '_')}s.png`);
    await R.page.screenshot({ path: f, type: 'png' });
    res.push({ t, file: f, ...r });
  }
  return res;
}

/** Render [from,to) to an H.264 file with no audio, frame-exact. Writes per-frame layout log. */
export async function renderVideo(R, cfg, outFile, { from = 0, to, layoutLog } = {}) {
  const fps = cfg.fps; const n0 = Math.round(from * fps), n1 = Math.round(to * fps);
  ensureDir(path.dirname(outFile));
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p', '-color_range', 'tv', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-r', String(fps), outFile], { stdio: ['pipe', 'inherit', 'pipe'] });
  let ferr = ''; ff.stderr.on('data', d => ferr += d);
  const done = new Promise((res, rej) => ff.on('close', c => c === 0 ? res() : rej(new Error('ffmpeg encode failed: ' + ferr.slice(-2000)))));
  const lay = layoutLog ? fs.openSync(layoutLog, 'w') : null;
  const t0 = Date.now();
  for (let n = n0; n < n1; n++) {
    const t = n / fps;
    const r = await R.page.evaluate(tt => window.AMS.renderFrame(tt), t);
    const buf = await R.page.screenshot({ type: 'jpeg', quality: 93, optimizeForSpeed: true });
    if (!ff.stdin.write(buf)) await new Promise(r2 => ff.stdin.once('drain', r2));
    if (lay) fs.writeSync(lay, JSON.stringify({ n, t: +t.toFixed(3), cam: r.cam, layout: r.layout, blur: r.blur }) + '\n');
    if ((n - n0) % (fps * 5) === 0) { const el = (Date.now() - t0) / 1000; const rate = (n - n0 + 1) / el; log(`frame ${n}/${n1} (${t.toFixed(1)}s) ${rate.toFixed(1)} fps, เหลือ ~${((n1 - n) / rate / 60).toFixed(1)} นาที`); }
  }
  ff.stdin.end(); if (lay) fs.closeSync(lay);
  await done;
  return { frames: n1 - n0 };
}

/** Burn bilingual ASS + mix narration/SFX/music → final MP4 (H.264/AAC). */
export function mux(ctx, { video, narration, sfx, music, ass, out, preview }) {
  const outDir = path.dirname(out);
  const fontsDir = ensureDir(path.join(ctx.dir, 'build', 'fonts'));
  for (const f of fs.readdirSync(path.join(ASSETS, 'fonts'))) if (/\.(ttf|otf)$/i.test(f)) fs.copyFileSync(path.join(ASSETS, 'fonts', f), path.join(fontsDir, f));
  const rel = p => path.relative(outDir, p).replace(/\\/g, '/');
  const args = ['-y', '-v', 'error', '-i', rel(video)];
  let ai = 1; const fc = []; let mixIn = [];
  if (narration) { args.push('-i', rel(narration)); fc.push(`[${ai}:a]aresample=48000,loudnorm=I=-16:TP=-1.5:LRA=11,asplit=2[nar][key]`); ai++; }
  if (sfx) { args.push('-i', rel(sfx)); fc.push(`[${ai}:a]aresample=48000,volume=1[sfxr]`); ai++; }
  if (music) { args.push('-i', rel(music.file)); fc.push(`[${ai}:a]aresample=48000,volume=${music.gain_db ?? -20}dB[mus]`); ai++; }
  let bed = null;
  if (sfx && music) { fc.push('[sfxr][mus]amix=inputs=2:normalize=0[bed0]'); bed = 'bed0'; } else if (sfx) bed = 'sfxr'; else if (music) bed = 'mus';
  if (narration && bed) { fc.push(`[${bed}][key]sidechaincompress=threshold=0.04:ratio=5:attack=12:release=280:makeup=1[duck]`, '[nar][duck]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[aout]'); }
  else if (narration) fc.push('[key]anullsink', '[nar]alimiter=limit=0.95[aout]');
  else if (bed) fc.push(`[${bed}]alimiter=limit=0.95[aout]`);
  const vf = `[0:v]ass=${rel(ass)}:fontsdir=${rel(fontsDir)},format=yuv420p[vout]`;
  fc.push(vf);
  args.push('-filter_complex', fc.join(';'), '-map', '[vout]');
  if (narration || bed) args.push('-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000');
  args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', '-shortest');
  if (preview) args.push('-metadata', 'comment=PREVIEW — not final');
  args.push(path.basename(out));
  run('ffmpeg', args, { cwd: outDir });
  log(`ส่งออก ${path.relative(ctx.dir, out)}`);
}
