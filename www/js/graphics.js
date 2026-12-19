// Gráficos vectoriales: cartas (SVG), reversos, iconos y avatares.
// Los palos se dibujan con trazados propios para que se vean igual en todos los dispositivos.
import { RANK_LABEL, isJoker } from './rules.js';

const RED = '#c8102e';
const BLACK = '#17181c';
export const suitColor = (s) => (s === 'H' || s === 'D' ? RED : BLACK);

const SUIT_PATHS = {
  H: '<path d="M50 92C22 70 4 54 4 32 4 16 16 5 30 5c9 0 16 5 20 13 4-8 11-13 20-13 14 0 26 11 26 27 0 22-18 38-46 60z"/>',
  D: '<path d="M50 2C62 20 76 36 92 50 76 64 62 80 50 98 38 80 24 64 8 50 24 36 38 20 50 2z"/>',
  S: '<path d="M50 3C38 22 6 38 6 62c0 14 11 23 23 23 9 0 15-4 18-10-1 10-5 17-13 23h32c-8-6-12-13-13-23 3 6 9 10 18 10 12 0 23-9 23-23C94 38 62 22 50 3z"/>',
  C: '<circle cx="50" cy="27" r="20"/><circle cx="26" cy="57" r="20"/><circle cx="74" cy="57" r="20"/><circle cx="50" cy="52" r="12"/><path d="M45 55c0 20-5 31-13 42h36c-8-11-13-22-13-42z"/>',
};

function starPath(cx, cy, r1, r2, n = 5) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1;
    const a = (Math.PI * i) / n - Math.PI / 2;
    d += `${i ? 'L' : 'M'}${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  }
  return `${d}Z`;
}

const ICONS = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5c0 2.5 1.5 4 3 4M16 6h3c0 2.5-1.5 4-3 4M12 13v4M8.5 20h7M10 17h4"/>',
  robot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M2.5 13v2M21.5 13v2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17" cy="9" r="2.7"/><path d="M16.5 14.2c3 .2 5 2.2 5 5.3"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.2"/><path d="M11 18h2"/>',
  phoneOff: '<rect x="7" y="3" width="10" height="18" rx="2.2"/><path d="M3 3l18 18"/>',
  cart: '<path d="M3 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19"/>',
  exit: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10"/>',
  flag: '<path d="M5 21V4M5 4h12l-2.5 4L17 12H5"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.7 16a5 5 0 0 1 6.6 0"/><circle cx="12" cy="19.3" r=".9"/>',
  login: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M14 16l4-4-4-4M18 12H8"/>',
  play: '<path d="M8 5l11 7-11 7z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  wand: '<path d="M4 20L15 9M13 5l1-2 1 2 2 1-2 1-1 2-1-2-2-1zM18 11l.7-1.3L20 9l-1.3-.7L18 7l-.7 1.3L16 9l1.3.7z"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  down: '<path d="M12 4v12M6 11l6 6 6-6M5 20h14"/>',
  discard: '<path d="M7 7l10 10M17 7L7 17"/><rect x="3" y="3" width="18" height="18" rx="3"/>',
  deck: '<rect x="6" y="3" width="12" height="16" rx="2"/><path d="M3.5 7v12a2 2 0 0 0 2 2H15"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7h-.5a6 6 0 0 1-4.7-2.3L3 15.6a1.5 1.5 0 0 1 2.3-1.9L8 16"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  sortRank: '<path d="M4 18l3-12 3 12M5 14h4M14 6h5l-5 12h5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
};

// Definiciones compartidas (palos, degradados y tramas). Se insertan una sola vez en el documento.
export function installSprite() {
  if (document.getElementById('gfx-sprite')) return;
  const suits = Object.entries(SUIT_PATHS).map(([s, p]) => `<symbol id="suit-${s}" viewBox="0 0 100 100">${p}</symbol>`).join('');
  const icons = Object.entries(ICONS).map(([n, p]) => `<symbol id="i-${n}" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</g></symbol>`).join('');
  const svg = `<svg id="gfx-sprite" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">
  <defs>
    <linearGradient id="g-face" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f3eee2"/></linearGradient>
    <linearGradient id="g-back" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a31f37"/><stop offset="1" stop-color="#5a0e1c"/></linearGradient>
    <linearGradient id="g-back2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#46546a"/><stop offset="1" stop-color="#1c232e"/></linearGradient>
    <linearGradient id="g-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbe9a3"/><stop offset=".5" stop-color="#d4af37"/><stop offset="1" stop-color="#8f6d17"/></linearGradient>
    <linearGradient id="g-joker" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#ece2fb"/></linearGradient>
    <linearGradient id="g-tint-r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4f2"/><stop offset="1" stop-color="#f9e1df"/></linearGradient>
    <linearGradient id="g-tint-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6fa"/><stop offset="1" stop-color="#e2e7f0"/></linearGradient>
    <pattern id="p-back" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M0 4.5L4.5 0 9 4.5 4.5 9z" fill="none" stroke="rgba(255,214,150,.28)" stroke-width=".8"/></pattern>
    <pattern id="p-face" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 5L5 0" stroke="rgba(185,145,40,.22)" stroke-width=".7"/></pattern>
  </defs>${suits}${icons}</svg>`;
  document.body.insertAdjacentHTML('afterbegin', svg);
}

export const icon = (name, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;

const suitUse = (s, x, y, size, rot = false) => `<use href="#suit-${s}" x="${x}" y="${y}" width="${size}" height="${size}"${
  rot ? ` transform="rotate(180 ${x + size / 2} ${y + size / 2})"` : ''}/>`;

// Posiciones de los símbolos (cartas 2-10) en un lienzo de 100x140.
const L = 33;
const C = 50;
const R = 67;
const PIPS = {
  2: [[C, 30], [C, 110]],
  3: [[C, 30], [C, 70], [C, 110]],
  4: [[L, 30], [R, 30], [L, 110], [R, 110]],
  5: [[L, 30], [R, 30], [C, 70], [L, 110], [R, 110]],
  6: [[L, 30], [R, 30], [L, 70], [R, 70], [L, 110], [R, 110]],
  7: [[L, 30], [R, 30], [C, 50], [L, 70], [R, 70], [L, 110], [R, 110]],
  8: [[L, 30], [R, 30], [C, 50], [L, 70], [R, 70], [C, 90], [L, 110], [R, 110]],
  9: [[L, 30], [R, 30], [L, 56.7], [R, 56.7], [C, 70], [L, 83.3], [R, 83.3], [L, 110], [R, 110]],
  10: [[L, 30], [R, 30], [C, 43], [L, 56.7], [R, 56.7], [L, 83.3], [R, 83.3], [C, 97], [L, 110], [R, 110]],
};

function indexSVG(rank, suit, big) {
  const label = RANK_LABEL[rank];
  const ten = label.length > 1;
  if (big) {
    return `<text x="20" y="37" text-anchor="middle" class="ci" font-size="38"${ten ? ' textLength="34" lengthAdjust="spacingAndGlyphs"' : ''}>${label}</text>${suitUse(suit, 7, 44, 26)}`;
  }
  return `<text x="14" y="27" text-anchor="middle" class="ci" font-size="25"${ten ? ' textLength="22" lengthAdjust="spacingAndGlyphs"' : ''}>${label}</text>${suitUse(suit, 6.5, 32, 15)}`;
}

const CROWN_K = '<path d="M2 24L5 6l9 9 6-13 6 13 9-9 3 18z" fill="url(#g-gold)" stroke="#6b4f0e" stroke-width="1.2" stroke-linejoin="round"/><rect x="2" y="24" width="36" height="5" rx="1" fill="url(#g-gold)" stroke="#6b4f0e" stroke-width="1.2"/><circle cx="20" cy="18" r="2.4" fill="#c8102e"/>';
const CROWN_Q = '<path d="M3 25L5 9q8 9 15-5 7 14 15 5l2 16z" fill="url(#g-gold)" stroke="#6b4f0e" stroke-width="1.2" stroke-linejoin="round"/><circle cx="5" cy="8" r="2.2" fill="#fbe9a3" stroke="#6b4f0e"/><circle cx="20" cy="3.5" r="2.2" fill="#fbe9a3" stroke="#6b4f0e"/><circle cx="35" cy="8" r="2.2" fill="#fbe9a3" stroke="#6b4f0e"/><rect x="3" y="25" width="34" height="4" rx="1" fill="url(#g-gold)" stroke="#6b4f0e" stroke-width="1.2"/>';
const CREST_J = '<path d="M20 1l17 5-2 12q-3 10-15 14Q8 28 5 18L3 6z" fill="url(#g-gold)" stroke="#6b4f0e" stroke-width="1.2" stroke-linejoin="round"/><path d="M20 7v19M12 14h16" stroke="#6b4f0e" stroke-width="1.6"/>';

function faceArt(rank, suit, col) {
  const tint = col === RED ? 'url(#g-tint-r)' : 'url(#g-tint-b)';
  const emblem = rank === 13 ? CROWN_K : rank === 12 ? CROWN_Q : CREST_J;
  const letter = RANK_LABEL[rank];
  return `<rect x="25" y="15" width="50" height="110" rx="4" fill="${tint}" stroke="${col}" stroke-width="1.4"/>
    <rect x="28.5" y="18.5" width="43" height="103" rx="2.5" fill="url(#p-face)" stroke="#c9a227" stroke-width=".9"/>
    <g transform="translate(30 27)">${emblem}</g>
    <text x="50" y="95" text-anchor="middle" class="cf" font-size="44">${letter}</text>
    ${suitUse(suit, 42, 101, 16)}`;
}

function centerArt(rank, suit, col) {
  if (rank === 1) {
    const size = suit === 'S' ? 52 : 44;
    return `${suitUse(suit, 50 - size / 2, 70 - size / 2, size)}
      ${suit === 'S' ? '<circle cx="50" cy="70" r="31" fill="none" stroke="#c9a227" stroke-width="1" stroke-dasharray="2 2.5"/>' : ''}`;
  }
  if (rank >= 11) return faceArt(rank, suit, col);
  return PIPS[rank].map(([x, y]) => suitUse(suit, x - 8.5, y - 8.5, 17, y > 70)).join('');
}

function jokerSVG(big) {
  const letters = 'JOKER'.split('');
  const col = '#5b2a86';
  const index = (x, y0, step, fs) => letters.map((ch, i) => `<text x="${x}" y="${y0 + i * step}" text-anchor="middle" class="ci" font-size="${fs}" fill="${col}">${ch}</text>`).join('');
  if (big) {
    return `<rect x="1" y="1" width="98" height="138" rx="9" fill="url(#g-joker)" stroke="#bdb0d6" stroke-width="1.4"/>
      ${index(17, 27, 21, 21)}
      <circle cx="64" cy="96" r="22" fill="url(#g-gold)" stroke="#6b4f0e" stroke-width="1.2"/>
      <path d="${starPath(64, 97, 15, 6.5)}" fill="${col}"/>`;
  }
  return `<rect x="1" y="1" width="98" height="138" rx="9" fill="url(#g-joker)" stroke="#bdb0d6" stroke-width="1.2"/>
    ${index(13, 21, 14, 13)}
    <g transform="rotate(180 50 70)">${index(13, 21, 14, 13)}</g>
    <circle cx="50" cy="70" r="25" fill="url(#g-gold)" stroke="#6b4f0e" stroke-width="1.2"/>
    <path d="${starPath(50, 71, 17, 7.5)}" fill="${col}"/>
    <circle cx="50" cy="70" r="30" fill="none" stroke="#c9a227" stroke-width=".8" stroke-dasharray="2 2"/>`;
}

// SVG de la cara de una carta. compact = solo índice grande (para cartas pequeñas en la mesa).
export function cardFaceSVG(c, compact = false) {
  if (isJoker(c)) return `<svg class="cardsvg" viewBox="0 0 100 140">${jokerSVG(compact)}</svg>`;
  const col = suitColor(c.suit);
  const base = '<rect x="1" y="1" width="98" height="138" rx="9" fill="url(#g-face)" stroke="#cfc6b2" stroke-width="1.2"/>';
  if (compact) {
    const art = c.rank >= 11
      ? `<g transform="translate(46 80)">${c.rank === 13 ? CROWN_K : c.rank === 12 ? CROWN_Q : CREST_J}</g>`
      : suitUse(c.suit, 50, 86, 40);
    return `<svg class="cardsvg" viewBox="0 0 100 140" fill="${col}">${base}${indexSVG(c.rank, c.suit, true)}${art}</svg>`;
  }
  return `<svg class="cardsvg" viewBox="0 0 100 140" fill="${col}">${base}
    ${indexSVG(c.rank, c.suit, false)}
    <g transform="rotate(180 50 70)">${indexSVG(c.rank, c.suit, false)}</g>
    ${centerArt(c.rank, c.suit, col)}</svg>`;
}

export function cardBackSVG(alt = false) {
  return `<svg class="cardsvg" viewBox="0 0 100 140">
    <rect x="1" y="1" width="98" height="138" rx="9" fill="#fbf8f1" stroke="#cfc6b2" stroke-width="1.2"/>
    <rect x="6" y="6" width="88" height="128" rx="6" fill="url(#${alt ? 'g-back2' : 'g-back'})"/>
    <rect x="6" y="6" width="88" height="128" rx="6" fill="url(#p-back)"/>
    <rect x="10.5" y="10.5" width="79" height="119" rx="4" fill="none" stroke="rgba(255,214,150,.6)" stroke-width="1"/>
    <g transform="translate(50 70)">
      <path d="M0-24L17 0 0 24-17 0z" fill="url(#g-gold)" stroke="#4a0a15" stroke-width="1.2"/>
      <text y="7" text-anchor="middle" class="cf" font-size="19" fill="${alt ? '#1c232e' : '#5a0e1c'}">C</text>
    </g></svg>`;
}

// Etiqueta de carta en HTML (valor + palo dibujado), para botones y textos.
export function cardTag(c) {
  if (!c) return '';
  if (isJoker(c)) return '<span class="ctag joker">Comodín</span>';
  return `<span class="ctag" style="color:${suitColor(c.suit)}">${RANK_LABEL[c.rank]}<svg viewBox="0 0 100 100" fill="currentColor"><use href="#suit-${c.suit}"/></svg></span>`;
}

export const suitIcon = (s) => `<svg class="suit-ico" viewBox="0 0 100 100" fill="${suitColor(s)}"><use href="#suit-${s}"/></svg>`;

const AVATAR_COLORS = ['#e07a5f', '#3d9a8b', '#d9a441', '#7b9e5a', '#8e6cc9', '#d0638f', '#3a8fc4', '#e3874a'];
export const avatarColor = (i) => AVATAR_COLORS[i % AVATAR_COLORS.length];

export function avatarHTML(name, i, kind = 'human', connected = true, cls = '') {
  const initial = (String(name || '?').trim()[0] || '?').toUpperCase();
  const badge = kind === 'bot' ? icon('robot') : kind === 'remote' ? icon(connected ? 'phone' : 'phoneOff') : '';
  return `<div class="avatar ${cls}" style="--av:${avatarColor(i)}"><span>${initial}</span>${badge ? `<i class="av-badge ${connected ? '' : 'off'}">${badge}</i>` : ''}</div>`;
}

// Pequeño hash estable para variar la inclinación de las cartas.
export function tilt(id, max = 6) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return ((Math.abs(h) % (max * 20 + 1)) / 10) - max;
}
