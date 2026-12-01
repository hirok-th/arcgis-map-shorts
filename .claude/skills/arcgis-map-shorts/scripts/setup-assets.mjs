// One-time asset fetch from original upstream sources (no files from other skills are reused).
//   Kanit (SIL OFL) and Noto Sans (SIL OFL) from Google Fonts / Noto repositories
//   Natural Earth admin-0 countries (public domain) 50m + 110m
// Re-run safe: existing files with the recorded sha256 are kept.
import fs from 'node:fs';
import path from 'node:path';
import { ASSETS, ensureDir, sha256, writeJSON, exists, log } from './lib/util.mjs';
import { exportLibrary } from './sfx.mjs';

const SOURCES = [
  { file: 'fonts/Kanit-SemiBold.ttf', url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/kanit/Kanit-SemiBold.ttf', license: 'SIL OFL 1.1' },
  { file: 'fonts/Kanit-Medium.ttf', url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/kanit/Kanit-Medium.ttf', license: 'SIL OFL 1.1' },
  { file: 'fonts/Kanit-OFL.txt', url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/kanit/OFL.txt', license: 'SIL OFL 1.1' },
  { file: 'fonts/NotoSans-SemiBold.ttf', url: 'https://raw.githubusercontent.com/notofonts/notofonts.github.io/main/fonts/NotoSans/hinted/ttf/NotoSans-SemiBold.ttf', license: 'SIL OFL 1.1' },
  { file: 'fonts/NotoSans-Medium.ttf', url: 'https://raw.githubusercontent.com/notofonts/notofonts.github.io/main/fonts/NotoSans/hinted/ttf/NotoSans-Medium.ttf', license: 'SIL OFL 1.1' },
  { file: 'geodata/ne_50m_admin_0_countries.geojson', url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson', license: 'Public domain (Natural Earth)' },
  { file: 'geodata/ne_110m_admin_0_countries.geojson', url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson', license: 'Public domain (Natural Earth)' }
];

export async function setupAssets({ force = false } = {}) {
  const manifest = [];
  for (const s of SOURCES) {
    const dest = path.join(ASSETS, s.file);
    ensureDir(path.dirname(dest));
    if (!exists(dest) || force) {
      log('ดาวน์โหลด', s.url);
      const r = await fetch(s.url);
      if (!r.ok) throw new Error(`${s.url} → HTTP ${r.status}`);
      fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
    }
    manifest.push({ ...s, sha256: sha256(fs.readFileSync(dest)), bytes: fs.statSync(dest).size, fetched: new Date().toISOString().slice(0, 10) });
  }
  writeJSON(path.join(ASSETS, 'SOURCES.json'), manifest);
  exportLibrary(path.join(ASSETS, 'sfx'));
  log('พร้อม: ฟอนต์, ขอบเขตประเทศ, ไลบรารี SFX (สังเคราะห์เอง) → assets/');
  return manifest;
}

if (process.argv[1]?.endsWith('setup-assets.mjs')) setupAssets({ force: process.argv.includes('--force') }).catch(e => { console.error(e.message); process.exit(1); });
