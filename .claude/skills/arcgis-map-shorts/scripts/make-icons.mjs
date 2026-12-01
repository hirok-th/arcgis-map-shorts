// Generates the original icon set (assets/icons/*.svg). Style: navy disc #202C3E, gold ring #FFD46F,
// light glyph with soft top-left light; "plain" icons have no disc (for icon_chain / cross-section).
import fs from 'node:fs';
import path from 'node:path';
import { ASSETS, ensureDir } from './lib/util.mjs';

const G = '#FFD46F', N = '#202C3E', RIM = '#B6CBDE', W = '#F4F8FC';
const defs = `<defs><radialGradient id="d" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#34465f"/><stop offset="1" stop-color="${N}"/></radialGradient>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="${RIM}"/></linearGradient>
<radialGradient id="gold" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#ffe7a8"/><stop offset="1" stop-color="#d9a640"/></radialGradient>
<filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="2" dy="3" stdDeviation="2.5" flood-opacity=".35"/></filter></defs>`;
const disc = g => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">${defs}<g filter="url(#s)"><circle cx="64" cy="64" r="56" fill="url(#d)"/><circle cx="64" cy="64" r="56" fill="none" stroke="${G}" stroke-width="6"/><circle cx="64" cy="64" r="49" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="2"/></g><g fill="url(#g)" stroke="none">${g}</g></svg>`;
const plain = g => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">${defs}<g filter="url(#s)">${g}</g></svg>`;

const ICONS = {
  pin: disc(`<path d="M64 26c-15 0-26 11-26 25 0 19 26 47 26 47s26-28 26-47c0-14-11-25-26-25z"/><circle cx="64" cy="51" r="9" fill="${N}"/>`),
  question: disc(`<path d="M50 50c0-9 6-15 15-15 8 0 14 5 14 13 0 11-13 12-13 23v4h-9v-5c0-13 12-14 12-22 0-3-2-5-5-5-4 0-6 3-6 7z"/><circle cx="61" cy="90" r="6"/>`),
  check: disc(`<path d="M38 66l17 17 35-37" fill="none" stroke="#7CE08F" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`),
  cross: disc(`<path d="M44 44l40 40M84 44L44 84" stroke="#ff7a7a" stroke-width="12" stroke-linecap="round"/>`),
  ship: disc(`<path d="M30 74h68l-10 18H40z"/><path d="M44 74V58h40v16z" opacity=".85"/><rect x="58" y="42" width="10" height="16"/><path d="M28 98c6 4 12 4 18 0 6 4 12 4 18 0 6 4 12 4 18 0 6 4 12 4 18 0" fill="none" stroke="#8fd6e0" stroke-width="4"/>`),
  train: disc(`<rect x="40" y="30" width="48" height="56" rx="12"/><rect x="47" y="38" width="34" height="18" rx="4" fill="${N}"/><circle cx="51" cy="72" r="5" fill="${G}"/><circle cx="77" cy="72" r="5" fill="${G}"/><path d="M46 88l-8 12M82 88l8 12M40 100h48" stroke="${RIM}" stroke-width="5" stroke-linecap="round"/>`),
  plane: disc(`<path d="M64 24c4 0 6 6 6 12v18l30 16v8l-30-8v16l9 7v7l-15-4-15 4v-7l9-7V70l-30 8v-8l30-16V36c0-6 2-12 6-12z"/>`),
  dam: disc(`<path d="M30 40h68v8H30z"/><path d="M38 48h52l-8 50H46z"/><path d="M50 60h28M48 74h32M46 88h36" stroke="${N}" stroke-width="3"/><path d="M26 100h76" stroke="#8fd6e0" stroke-width="5"/>`),
  building: disc(`<rect x="42" y="30" width="30" height="70"/><rect x="72" y="52" width="18" height="48" opacity=".8"/><g fill="${N}"><rect x="48" y="38" width="7" height="8"/><rect x="59" y="38" width="7" height="8"/><rect x="48" y="54" width="7" height="8"/><rect x="59" y="54" width="7" height="8"/><rect x="48" y="70" width="7" height="8"/><rect x="59" y="70" width="7" height="8"/></g>`),
  factory: disc(`<path d="M30 98V60l18 10V60l18 10V60l18 10V40h12v58z"/><path d="M90 38c0-8 8-8 8-14" fill="none" stroke="${RIM}" stroke-width="4" stroke-linecap="round"/>`),
  mountain: disc(`<path d="M22 96l30-46 14 20 12-16 28 42z"/><path d="M52 50l8 12-8-3-7 5z" fill="#fff"/>`),
  wave: disc(`<path d="M26 60c8-10 16-10 24 0s16 10 24 0 16-10 24 0M26 80c8-10 16-10 24 0s16 10 24 0 16-10 24 0" fill="none" stroke="#9fe6ee" stroke-width="8" stroke-linecap="round"/>`),
  rain_cloud: disc(`<path d="M40 70c-8 0-14-6-14-13s6-13 14-13c2-10 11-16 21-16 12 0 20 8 22 18 8 0 15 6 15 12s-7 12-15 12z"/><path d="M46 80l-5 12M62 80l-5 12M78 80l-5 12" stroke="#8fd6e0" stroke-width="5" stroke-linecap="round"/>`),
  sun: disc(`<circle cx="64" cy="64" r="18" fill="url(#gold)"/><g stroke="${G}" stroke-width="5" stroke-linecap="round"><path d="M64 30v-8M64 106v-8M30 64h-8M106 64h-8M40 40l-6-6M94 94l-6-6M40 88l-6 6M94 34l-6 6"/></g>`),
  anchor: disc(`<circle cx="64" cy="36" r="8" fill="none" stroke="#fff" stroke-width="6"/><path d="M64 44v52M48 56h32M36 76c4 14 16 20 28 20s24-6 28-20" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>`),
  house: disc(`<path d="M30 66l34-30 34 30h-10v32H40V66z"/><rect x="56" y="76" width="16" height="22" fill="${N}"/>`),
  car: disc(`<path d="M30 80l6-20c2-6 6-8 12-8h32c6 0 10 2 12 8l6 20v10H30z"/><path d="M44 60h40l4 12H40z" fill="${N}"/><circle cx="44" cy="90" r="8" fill="${N}" stroke="#fff" stroke-width="3"/><circle cx="84" cy="90" r="8" fill="${N}" stroke="#fff" stroke-width="3"/>`),
  person: disc(`<circle cx="64" cy="42" r="12"/><path d="M42 98c0-20 10-32 22-32s22 12 22 32z"/>`),
  calendar: disc(`<rect x="34" y="38" width="60" height="54" rx="6"/><rect x="34" y="38" width="60" height="14" fill="${G}"/><g fill="${N}"><rect x="42" y="60" width="9" height="8"/><rect x="56" y="60" width="9" height="8"/><rect x="70" y="60" width="9" height="8"/><rect x="42" y="74" width="9" height="8"/><rect x="56" y="74" width="9" height="8"/></g>`),
  money: disc(`<circle cx="64" cy="64" r="26" fill="url(#gold)"/><text x="64" y="76" text-anchor="middle" font-family="Arial" font-weight="700" font-size="34" fill="${N}">$</text>`),
  // plain (no disc) — small chain/cross-section items
  egg: plain(`<ellipse cx="64" cy="70" rx="30" ry="38" fill="#fbf3df"/><ellipse cx="54" cy="56" rx="9" ry="13" fill="#fff" opacity=".8"/><ellipse cx="72" cy="86" rx="16" ry="12" fill="#e9d9b6" opacity=".6"/>`),
  fish: plain(`<path d="M24 64c14-20 46-26 66-8l16-12v40L90 72c-20 18-52 12-66-8z" fill="#7fb7d6"/><path d="M28 64c16-14 40-18 58-4" fill="none" stroke="#dff2fb" stroke-width="3" opacity=".8"/><circle cx="40" cy="60" r="4" fill="${N}"/>`),
  jellyfish: plain(`<path d="M30 62c0-22 16-36 34-36s34 14 34 36c-6 4-12 2-17 0-6 4-12 4-17 0-5 4-11 4-17 0-5 2-11 4-17 0z" fill="#b9c8f5"/><path d="M36 40c6-8 16-12 26-12" fill="none" stroke="#fff" stroke-width="4" opacity=".7"/><g fill="none" stroke="#c6a8ef" stroke-width="4" stroke-linecap="round"><path d="M44 66c-4 10 4 18 0 30"/><path d="M58 66c-4 12 4 20 0 34"/><path d="M72 66c4 12-4 20 0 34"/><path d="M86 66c4 10-4 18 0 30"/></g>`),
  tree: plain(`<rect x="58" y="78" width="12" height="28" rx="3" fill="#825C3D"/><circle cx="64" cy="56" r="30" fill="#4d7a3a"/><circle cx="54" cy="46" r="12" fill="#6e9c53" opacity=".8"/>`),
  person_small: plain(`<circle cx="64" cy="34" r="16" fill="${RIM}"/><path d="M36 108c0-30 12-50 28-50s28 20 28 50z" fill="${RIM}"/><circle cx="58" cy="28" r="6" fill="#fff" opacity=".6"/>`),
  rock: plain(`<path d="M22 96l12-34 26-16 30 8 18 30-6 12z" fill="#8a9bb0"/><path d="M34 62l26-16 12 4-26 14z" fill="#c4d3e0" opacity=".8"/>`),
  dot_gold: plain(`<circle cx="64" cy="64" r="22" fill="url(#gold)" stroke="#fff" stroke-width="5"/>`)
};

export function makeIcons(dir = path.join(ASSETS, 'icons')) {
  ensureDir(dir);
  for (const [k, svg] of Object.entries(ICONS)) fs.writeFileSync(path.join(dir, `${k}.svg`), svg, 'utf8');
  // skill icon
  fs.writeFileSync(path.join(ASSETS, 'icon.svg'), disc(`<path d="M30 78c10-6 20-6 30 0s20 6 30 0" fill="none" stroke="#9fe6ee" stroke-width="6" stroke-linecap="round"/><path d="M64 26c-12 0-21 9-21 20 0 15 21 36 21 36s21-21 21-36c0-11-9-20-21-20z" fill="url(#gold)"/><circle cx="64" cy="46" r="7" fill="${N}"/>`), 'utf8');
  return Object.keys(ICONS);
}
if (process.argv[1]?.endsWith('make-icons.mjs')) console.log(makeIcons().join(', '));
