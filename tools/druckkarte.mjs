// Zeichnet die Karte des Spiels als Plakat zum Ausdrucken (DIN A3 quer, PDF).
// Küste, Häfen, Namen und Wege kommen aus data/, deshalb passt sie immer zum Spiel.
// Nach Änderungen an der Karte neu erzeugen:
//
//   node tools/druckkarte.mjs            (schreibt client/public/druck/piratenkarte_a3.pdf)
//   node tools/druckkarte.mjs bild.png   (dazu ein Bild zum Nachsehen)
//
// Braucht Playwright mit Chromium, wie die Durchläufe in tests/browser/.
// Nicht auf die Karte gehören die Hinweistexte und die Namen der Schatzorte: Die sollen
// die Kinder selbst herausfinden und dazuschreiben.

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = join(ROOT, 'client/public/assets');
const OUT = join(ROOT, 'client/public/druck/piratenkarte_a3.pdf');
const data = (name) => JSON.parse(readFileSync(join(ROOT, 'data', `${name}.json`), 'utf8'));
const world = data('world');
const ports = data('ports');
const events = data('events');
const island = data('island');

// --- Maße in Millimetern -----------------------------------------------------------------
const W = 420;
const H = 297;
const COLS = world.rows[0].length;
const ROWS = world.rows.length;
const MAP = { x: 15, y: 13, w: 390 };
const BLOCK = MAP.w / COLS;
MAP.h = BLOCK * ROWS;
const TILE = BLOCK / world.blockTiles;
const tx = (x) => MAP.x + x * TILE;
const ty = (y) => MAP.y + y * TILE;

const INK = '#3d2a18';
const SEPIA = '#7a5230';
const n = (value) => Number(value.toFixed(2));
const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// --- Bilder und Schriften einbetten ------------------------------------------------------
const TYPES = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const embed = (path) => `data:${TYPES[path.split('.').pop()]};base64,${readFileSync(path).toString('base64')}`;
const defs = [];
const known = new Map();
/** Ein Bild, in der Mitte bei (x, y), h Millimeter hoch. Jede Datei steckt nur einmal im PDF. */
function picture(path, x, y, h, extra = '') {
  let one = known.get(path);
  if (!one) {
    const file = join(ASSETS, path);
    let ratio = 1;
    if (path.endsWith('.svg')) {
      const [, w0, h0] = readFileSync(file, 'utf8').match(/width="([\d.]+)" height="([\d.]+)"/) ?? [0, 1, 1];
      ratio = w0 / h0;
    }
    one = { id: `bild${known.size}`, ratio };
    known.set(path, one);
    defs.push(`<image id="${one.id}" width="${n(ratio * 100)}" height="100" x="${n(-ratio * 50)}" y="-50" href="${embed(file)}"/>`);
  }
  return `<use href="#${one.id}" transform="translate(${n(x)} ${n(y)}) scale(${n(h) / 100})" ${extra}/>`;
}
const PACK = 'piratenspiel/einzeln/SVG';
const font = (name, file, style = 'normal') =>
  `@font-face{font-family:"${name}";font-style:${style};src:url(data:font/woff2;base64,${readFileSync(join(ROOT, 'tools/schriften', file)).toString('base64')})}`;

// --- Fester "Zufall", damit die Karte jedes Mal gleich aussieht ----------------------------
function hash(x, y) {
  let h = (Math.round(x * 97) * 374761393 + Math.round(y * 89) * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// --- Aus dem Raster werden runde Küsten ----------------------------------------------------
/** Umrisse aller Flächen, für die has(bx, by) gilt. Außerhalb der Karte geht das Land weiter. */
function outlines(has, pad = 3) {
  const inside = (x, y) => (x < -pad || y < -pad || x >= COLS + pad || y >= ROWS + pad ? false : has(Math.min(COLS - 1, Math.max(0, x)), Math.min(ROWS - 1, Math.max(0, y))));
  const edges = new Map();
  const add = (x0, y0, x1, y1) => {
    const key = `${x0},${y0}`;
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push([x1, y1]);
  };
  for (let y = -pad; y < ROWS + pad; y++) {
    for (let x = -pad; x < COLS + pad; x++) {
      if (!inside(x, y)) continue;
      if (!inside(x, y - 1)) add(x, y, x + 1, y);
      if (!inside(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!inside(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!inside(x - 1, y)) add(x, y + 1, x, y);
    }
  }
  const rings = [];
  for (const [start, ends] of edges) {
    while (ends.length > 0) {
      const ring = [];
      let [x, y] = start.split(',').map(Number);
      let dir = null;
      for (;;) {
        const next = edges.get(`${x},${y}`);
        if (!next || next.length === 0) break;
        // Berühren sich zwei Flächen nur an der Ecke, bleiben sie getrennt: immer rechts herum.
        let pick = 0;
        if (next.length > 1 && dir) pick = next.findIndex(([ex, ey]) => ex - x === -dir[1] && ey - y === dir[0]);
        const [ex, ey] = next.splice(Math.max(0, pick), 1)[0];
        ring.push([x, y]);
        dir = [ex - x, ey - y];
        x = ex;
        y = ey;
      }
      if (ring.length > 2) rings.push(ring);
    }
  }
  return rings;
}

const chaikin = (ring) => ring.flatMap(([x, y], i) => {
  const [a, b] = ring[(i + 1) % ring.length];
  return [[x * 0.75 + a * 0.25, y * 0.75 + b * 0.25], [x * 0.25 + a * 0.75, y * 0.25 + b * 0.75]];
});

/** Rundet einen Umriss und macht ihn ein wenig unruhig, wie von Hand gezeichnet. */
function shape(rings, rough) {
  return rings
    .map((ring) => {
      const soft = chaikin(ring).map(([x, y]) => [x + (hash(x, y) - 0.5) * rough, y + (hash(y + 7, x - 3) - 0.5) * rough]);
      const line = chaikin(chaikin(soft));
      return `M${line.map(([x, y]) => `${n(MAP.x + x * BLOCK)} ${n(MAP.y + y * BLOCK)}`).join('L')}Z`;
    })
    .join('');
}
const isLand = (x, y) => world.rows[y]?.[x] === '#';
const landPath = shape(outlines(isLand), 0.42);
const zone = (letter) => shape(outlines((x, y) => world.landscape[y][x] === letter && isLand(x, y)), 0.6);

// --- Kleine Zeichnungen, die es im Spiel nicht gibt ------------------------------------------
defs.push(
  // Berg von der Seite, mit Schatten
  `<g id="berg"><path d="M-3.4 1.6 L-1.5 -1.4 L-.8 -.7 L.5 -3 L1.5 -1.3 L2 -1.7 L3.6 1.6 Q0 2.2 -3.4 1.6Z" fill="#c9b184" stroke="${INK}" stroke-width=".22" stroke-linejoin="round"/><path d="M.5 -3 L1.5 -1.3 L2 -1.7 L3.6 1.6 Q2 1.9 .9 1.8 L.4 .3 L.9 -1Z" fill="#8d6d43"/><path d="M-1.5 -1.4 L-1.1 .2 L-1.7 1.5" fill="none" stroke="${SEPIA}" stroke-width=".16"/></g>`,
  `<g id="vulkan"><use href="#berg"/><path d="M-.2 -2.3 Q.5 -1.8 1 -2.2 L.5 -3Z" fill="#c8452f"/><path d="M.4 -3.2 Q-.9 -4.2 .3 -4.9 Q1.5 -5.6 .5 -6.4" fill="none" stroke="#8b7a68" stroke-width=".5" stroke-linecap="round" opacity=".7"/></g>`,
  // Palme und Laubbaum
  `<g id="palme" fill="none" stroke-linecap="round"><path d="M0 1.4 Q.3 0 -.1 -1" stroke="${SEPIA}" stroke-width=".3"/><path d="M-.1 -1 Q-1.1 -1.7 -1.5 -.7 M-.1 -1 Q.9 -1.8 1.3 -.7 M-.1 -1 Q-.8 -2.2 -1.3 -1.9 M-.1 -1 Q.6 -2.3 1.1 -1.9 M-.1 -1 Q0 -.4 .5 -.1" stroke="#4d7a3a" stroke-width=".32"/></g>`,
  `<g id="baum"><path d="M0 1.2V.2" stroke="${SEPIA}" stroke-width=".3"/><path d="M-1 .3 Q-1.4 -.7 -.5 -1 Q0 -1.8 .6 -1 Q1.4 -.6 .9 .3 Q0 .7 -1 .3Z" fill="#7f9a52" stroke="#4f6b33" stroke-width=".18"/></g>`,
  `<path id="gras" d="M-.7 .5 L-.4 -.4 M-.1 .5 V-.7 M.5 .5 L.4 -.4" stroke="#93803f" stroke-width=".2" stroke-linecap="round"/>`,
  `<path id="welle" d="M-1.6 0 Q-.8 -.9 0 0 Q.8 -.9 1.6 0" fill="none" stroke="#4f8894" stroke-width=".2" stroke-linecap="round"/>`,
  // Festung eines Hafens
  `<g id="burg" stroke="${INK}" stroke-width=".2" stroke-linejoin="round"><path d="M-2.1 1.5 V-.7 H-1.7 V-.3 H-1.3 V-.7 H-.9 V.1 H.9 V-.7 H1.3 V-.3 H1.7 V-.7 H2.1 V1.5Z" fill="#efe0bd"/><path d="M-.5 1.5 V.9 Q0 .4 .5 .9 V1.5Z" fill="${INK}"/></g>`,
  // Segelschiff von der Seite
  `<g id="segler" stroke="${INK}" stroke-linejoin="round" stroke-linecap="round"><path d="M-9 3 L-9.6 -.4 L-6.8 0 L-6.4 1.2 H6 L10.6 -.6 Q9.6 4.6 6.6 6 H-6.4 Q-8.6 5.4 -9 3Z" fill="#a9763f" stroke-width=".35"/><path d="M-8.9 2.5 Q0 3.9 9.6 1.6 M-8.4 4.1 Q0 5.3 8.4 3.8" fill="none" stroke-width=".22"/><path d="M-5.4 1.2 V-11 M.2 1.2 V-13.6 M5.6 1 V-10.4 M9.8 -.2 L14.6 -3.8" stroke-width=".45"/><g fill="#fbf1d8" stroke-width=".25"><path d="M-8.2 -.6 Q-6.2 -2.4 -7.8 -5 H-3 Q-1.4 -2.4 -2.8 -.6 Q-5.4 .2 -8.2 -.6Z"/><path d="M-7.4 -5.8 Q-6 -7.4 -7 -9.4 H-3.6 Q-2.4 -7.4 -3.4 -5.8 Q-5.4 -5.2 -7.4 -5.8Z"/><path d="M-2.8 -.8 Q-.6 -3 -2.4 -6 H3 Q4.8 -3 3.2 -.8 Q.2 .2 -2.8 -.8Z"/><path d="M-2 -6.8 Q-.4 -8.8 -1.6 -11.4 H2.4 Q3.8 -8.8 2.6 -6.8 Q.2 -6.2 -2 -6.8Z"/><path d="M3.6 -1 Q5.4 -2.8 4 -5 H7.6 Q9 -2.8 7.8 -1 Q5.8 -.4 3.6 -1Z"/><path d="M4.2 -5.8 Q5.4 -7.2 4.6 -9 H7.2 Q8.2 -7.2 7.4 -5.8 Q5.8 -5.4 4.2 -5.8Z"/><path d="M14.2 -3.5 L6 -9.4 Q8.6 -4.4 10.4 -.9Z"/></g><path d="M.2 -13.6 H-3.6 L-2.8 -14.7 L-3.6 -15.8 H.2Z" fill="#33302e" stroke-width=".2"/><circle cx="-1.5" cy="-14.8" r=".55" fill="#fff" stroke="none"/><path d="M-12 6.4 Q-10 5.2 -8 6.4 Q-6 7.4 -4 6.4 Q-2 5.4 0 6.4 Q2 7.4 4 6.4 Q6 5.4 8 6.4 Q10 7.4 12 6.2" fill="none" stroke="#3f7886" stroke-width=".4"/></g>`,
  // Seeschlange
  `<g id="schlange" stroke="${INK}" stroke-width=".3" stroke-linejoin="round" stroke-linecap="round"><g fill="#6f9a6a"><path d="M-13 3 Q-12.6 -1.6 -10.4 -1.6 Q-8.2 -1.6 -7.8 3 H-9.8 Q-10 .6 -10.4 .6 Q-10.8 .6 -11 3Z"/><path d="M-6.4 3 Q-6 -3.6 -3 -3.6 Q0 -3.6 .4 3 H-1.9 Q-2.1 -1 -3 -1 Q-3.9 -1 -4.1 3Z"/><path d="M2 3 Q1.8 -2 3.4 -5 Q4.8 -7.8 7.8 -7.6 Q10.4 -7.4 12 -5.6 Q12.4 -4.8 11.4 -4.6 L8.8 -4.4 Q6.6 -4.4 5.6 -2 Q4.8 0 4.9 3Z"/><path d="M-13 3 Q-15 1.6 -14.6 -.8 L-15.8 -2.2 L-13.4 -1.8 L-12.4 -3.2 L-12.6 -.4Z"/></g><path d="M4 -6 L3.2 -8 L5 -7.2 L5.2 -9.2 L6.6 -7.6Z" fill="#c8452f"/><circle cx="8.6" cy="-6.2" r=".5" fill="#fff"/><circle cx="8.8" cy="-6.2" r=".2" fill="${INK}" stroke="none"/><path d="M11.6 -4.7 L13.4 -4 M13.4 -4 L14.2 -4.6 M13.4 -4 L14 -3.2" stroke="#c8452f" fill="none"/><path d="M-15 3.4 Q-13 2.4 -11 3.4 Q-9 4.4 -7 3.4 Q-5 2.4 -3 3.4 Q-1 4.4 1 3.4 Q3 2.4 5 3.4 Q7 4.4 9 3.2" fill="none" stroke="#3f7886" stroke-width=".4"/></g>`,
  // Wal
  `<g id="walfisch" stroke="${INK}" stroke-width=".3" stroke-linejoin="round" stroke-linecap="round"><path d="M-9 2 Q-9.4 -3.6 -3 -4 Q3.4 -4.2 6.4 -.4 Q7.8 1 9 -1 L8 -3.4 L10.4 -2.6 L12.6 -3.8 L11.4 -.8 Q9.6 2.6 6 2.6 H-8Z" fill="#6d8794"/><path d="M-9 1 Q-6 1.8 -3.6 .6" fill="none"/><circle cx="-5.2" cy="-.8" r=".45" fill="${INK}" stroke="none"/><path d="M-4 -4.2 V-6.4 M-4 -6.4 Q-6.4 -8.6 -7.2 -6.2 M-4 -6.4 Q-1.6 -8.6 -.8 -6.2" fill="none" stroke="#3f7886" stroke-width=".5"/><path d="M-12 2.8 Q-10 1.8 -8 2.8 Q-6 3.8 -4 2.8 Q-2 1.8 0 2.8 Q2 3.8 4 2.8 Q6 1.8 8 2.8" fill="none" stroke="#3f7886" stroke-width=".4"/></g>`,
);

/** Große Windrose mit 16 Strahlen, r = Halbmesser. */
function compass(x, y, r) {
  const at = (deg, d) => `${n(Math.sin((deg * Math.PI) / 180) * d)} ${n(-Math.cos((deg * Math.PI) / 180) * d)}`;
  const ray = (deg, long, wide, light, dark) =>
    `<path d="M0 0L${at(deg - 180 / wide, r * 0.2)}L${at(deg, long)}Z" fill="${light}"/><path d="M0 0L${at(deg + 180 / wide, r * 0.2)}L${at(deg, long)}Z" fill="${dark}"/>`;
  const parts = [];
  for (let i = 0; i < 8; i++) parts.push(ray(22.5 + i * 45, r * 0.6, 12, '#f0dfb6', '#b48a52'));
  for (let i = 0; i < 4; i++) parts.push(ray(45 + i * 90, r * 0.78, 8, '#f0dfb6', '#5d8a92'));
  for (let i = 0; i < 4; i++) parts.push(ray(i * 90, r, 6, '#fbf1d8', '#a8392b'));
  const marks = Array.from({ length: 72 }, (_, i) => `M${at(i * 5, r * 0.68)}L${at(i * 5, r * (i % 9 === 0 ? 0.75 : 0.715))}`).join('');
  const letters = ['N', 'O', 'S', 'W'].map((letter, i) => `<text x="${n(Math.sin((i * Math.PI) / 2) * r * 1.17)}" y="${n(-Math.cos((i * Math.PI) / 2) * r * 1.17 + 1.9)}" class="titel" font-size="6" text-anchor="middle" fill="${INK}" stroke="none">${letter}</text>`);
  return `<g transform="translate(${n(x)} ${n(y)})" stroke="${INK}" stroke-width=".18" stroke-linejoin="round"><circle r="${n(r * 0.76)}" fill="#f4e6c4" fill-opacity=".75"/><circle r="${n(r * 0.68)}" fill="none"/><path d="${marks}"/>${parts.join('')}<circle r="${n(r * 0.1)}" fill="#e2b33c"/>${letters.join('')}</g>`;
}

/** Ein Tau als Rahmen. */
function rope(x, y, w, h, thick) {
  const step = thick * 0.8;
  const strand = (cx, cy, angle) => `<ellipse rx="${n(thick * 0.62)}" ry="${n(thick * 0.3)}" transform="translate(${n(cx)} ${n(cy)}) rotate(${angle})"/>`;
  const parts = [];
  const nx = Math.round(w / step);
  const ny = Math.round(h / step);
  for (let i = 0; i <= nx; i++) for (const cy of [y, y + h]) parts.push(strand(x + (w * i) / nx, cy, -48));
  for (let i = 1; i < ny; i++) for (const cx of [x, x + w]) parts.push(strand(cx, y + (h * i) / ny, 42));
  const knots = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]
    .map(([cx, cy]) => `<g transform="translate(${n(cx)} ${n(cy)})"><circle r="${n(thick * 1.15)}"/><path d="M${-thick * 0.8} 0 Q0 ${-thick} ${thick * 0.8} 0 M${-thick * 0.8} 0 Q0 ${thick} ${thick * 0.8} 0" fill="none"/></g>`);
  return `<g fill="#c99a5b" stroke="#6b4420" stroke-width="${n(thick * 0.09)}">${parts.join('')}${knots.join('')}</g>`;
}

// --- Das Meer ---------------------------------------------------------------------------------
const sea = [];
const ROSE = { x: tx(96), y: ty(103), r: 21 };
// Kurslinien, wie auf alten Seekarten, von der Windrose aus.
for (let i = 0; i < 32; i++) {
  const a = (i * Math.PI) / 16;
  sea.push(`<path d="M${n(ROSE.x)} ${n(ROSE.y)}l${n(Math.cos(a) * 480)} ${n(Math.sin(a) * 480)}" stroke="${i % 4 === 0 ? '#a8392b' : SEPIA}" stroke-width=".14" opacity="${i % 4 === 0 ? 0.45 : 0.28}"/>`);
}
for (let by = 1; by < ROWS; by += 3) {
  for (let bx = 1; bx < COLS; bx += 4) {
    const x = bx + hash(bx, by) * 3;
    const y = by + hash(by, bx) * 2;
    let near = false;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (isLand(Math.floor(x) + dx, Math.floor(y) + dy)) near = true;
    if (!near && hash(x, y) < 0.6) sea.push(`<use href="#welle" x="${n(MAP.x + x * BLOCK)}" y="${n(MAP.y + y * BLOCK)}" opacity=".55"/>`);
  }
}
// Linien rund um die Küsten: abwechselnd breite und etwas schmalere Striche.
const shore = [[7.2, 0.18], [5.2, 0.3], [3.4, 0.45], [1.9, 0.7]]
  .map(([width, o], i) => `<path d="${landPath}" fill="none" stroke="#5c8f99" stroke-width="${width}" stroke-opacity="${o}"/><path d="${landPath}" fill="none" stroke="${['#c5dcd3', '#bdd8d0', '#b3d3cc', '#a9cdc7'][i]}" stroke-width="${n(width - 0.26)}"/>`)
  .join('');

// --- Das Land -----------------------------------------------------------------------------------
const plants = [];
const portList = Object.entries(ports).map(([id, port]) => ({ id, ...port }));
/** Stellen, an denen nichts wachsen soll: [x, y, Halbmesser] in Kacheln. */
const keep = [
  ...portList.map((port) => [port.fort[0] + 1, port.fort[1] + 1, 4.5]),
  ...world.landmarks.map((one) => [one.x, one.y, 2.4]),
  ...world.features.map((one) => [one.x, one.y, 3]),
];
const labelBoxes = [];
const freeAt = (x, y, r) =>
  keep.every(([kx, ky, kr]) => Math.hypot(kx - x, ky - y) > kr + r) && labelBoxes.every((b) => tx(x) < b.x0 - 1 || tx(x) > b.x1 + 1 || ty(y) < b.y0 - 1.4 || ty(y) > b.y1 + 1);

// --- Schrift auf der Karte ------------------------------------------------------------------------
/** Eigene Plätze und Größen für Namen, bei denen die Stelle aus dem Spiel im Druck nicht passt: [x, y, Größe, Drehung]. */
const LABELS = {
  Kuba: [84, 41, 7.5, 20], Jamaika: [89.4, 78, 4.6], Hispaniola: [147.5, 54.4, 5.6], 'Karibisches Meer': [152, 93, 13], 'Atlantischer Ozean': [198, 55.4, 9.5],
  'Windward-Passage': [119.6, 60, 2.9, -52], 'Golf von Gonâve': [122.4, 65.4, 2.4], 'Sierra Maestra': [111, 49.2, 2.4], 'Blue Mountains': null, 'Cordillera Central': null,
  'Enriquillo-See': null, 'Golf von Mexiko': [25, 14, 9.5], 'Floridastraße': [67, 21.5, 3.6, 12], 'Yucatán-Straße': [24.5, 41, 3.4, -38], 'Golf von Honduras': [22, 80, 3.8],
  'Mona-Passage': [171, 63.6, 2.8, -76], 'Kleine Antillen': [212, 104, 4.8, -84], Florida: [62.4, 4, 5.6], Yucatán: [6.2, 62, 5.2, -78], Honduras: [22, 110, 6.5],
  Moskitoküste: [36.5, 116, 4.2, 82], Panama: [64, 143.2, 0], Südamerika: [150, 142.4, 8.5], Bahamas: [108, 24, 6], Andros: [81.6, 18, 3], 'Puerto Rico': [182.6, 78.4, 4.4], 'Isla de Pinos': [42, 45.4, 2.8],
  Curaçao: [161.6, 112, 3.4], Martinique: [231, 95.4, 3.4], Barbados: [237.4, 107.6, 3.4], Trinidad: [231, 133, 3.6], 'Sint Eustatius': [207, 85.6, 3.4], Guajira: [133.6, 123.6, 3], Venezuela: [156, 134.4, 6.5], Guadeloupe: [228.6, 86.6, 3.4],
};
/** Seite, auf der der Name eines Hafens steht: rechts, links, oben oder unten. */
const PORT_SIDE = {
  port_royal: 'r', santiago_de_cuba: 'l', tortuga: 'o', havanna: 'o', nassau: 'l', santo_domingo: 'u', san_juan: 'r', cartagena: 'l', portobelo: 'o',
  willemstad: 'u', fort_royal: 'r', bridgetown: 'u', trujillo: 'u', oranjestad: 'l', cumana: 'u',
};
/** Kleine Inseln, die auf der Seekarte im Spiel keinen eigenen Namen haben. */
const SMALL_ISLANDS = [['Dominica', 228, 91], ['St. Lucia', 230.6, 104.2], ['Grenada', 224.6, 119.6], ['Isla Margarita', 206.4, 124.2], ['Great Inagua', 118.4, 46], ['Grand Bahama', 92.6, 3.4]];
const names = [];
for (const [name, x, y] of SMALL_ISLANDS) names.push(`<text x="${n(tx(x))}" y="${n(ty(y))}" text-anchor="middle" font-size="2.7" class="land" fill="#5b3517">${name}</text>`);
for (const label of world.labels) {
  const own = LABELS[label.name];
  if (own === null) continue;
  const isSea = label.kind === 'sea';
  const [x, y, size, turn] = own ?? [label.x, label.y, 3.2];
  if (size === 0) continue;
  const big = size >= 9;
  const half = label.name.length * size * (big ? 0.32 : 0.23);
  if (!turn) labelBoxes.push({ x0: tx(x) - half, x1: tx(x) + half, y0: ty(y) - size * 0.7, y1: ty(y) + size * 0.3 });
  else for (let i = -3; i <= 3; i++) {
    const a = (turn * Math.PI) / 180;
    labelBoxes.push({ x0: tx(x) + (Math.cos(a) * half * i) / 3 - 2, x1: tx(x) + (Math.cos(a) * half * i) / 3 + 2, y0: ty(y) + (Math.sin(a) * half * i) / 3 - 2, y1: ty(y) + (Math.sin(a) * half * i) / 3 + 2 });
  }
  names.push(
    `<text transform="translate(${n(tx(x))} ${n(ty(y))}) rotate(${turn ?? 0})" text-anchor="middle" font-size="${size}" ${big ? 'letter-spacing="1.1"' : isSea ? 'letter-spacing=".25"' : 'letter-spacing=".15"'} class="${isSea ? 'meer' : 'land'}" fill="${isSea ? '#2c6070' : '#5b3517'}">${esc(label.name)}</text>`,
  );
}

// Wege und Zeichen auf dem Land
for (let by = 0; by < ROWS; by++) {
  for (let bx = 0; bx < COLS; bx++) {
    if (!isLand(bx, by)) continue;
    const kind = world.landscape[by][bx];
    const x = (bx + 0.2 + hash(bx, by) * 0.6) * 2;
    const y = (by + 0.2 + hash(by + 50, bx) * 0.6) * 2;
    const luck = hash(bx + 0.3, by + 0.7);
    const inner = isLand(bx - 1, by) && isLand(bx + 1, by) && isLand(bx, by - 1) && isLand(bx, by + 1);
    if (!inner || !freeAt(x, y, 0.6)) continue;
    const id = kind === 'D' ? (luck < 0.62 ? 'baum' : luck < 0.8 ? 'palme' : '') : kind === 'S' ? (luck < 0.3 ? 'gras' : '') : kind === 'U' ? (luck < 0.55 ? 'gras' : '') : kind === 'T' ? '' : luck < 0.1 ? 'palme' : luck < 0.2 ? 'baum' : luck < 0.26 ? 'gras' : '';
    if (id) plants.push([y, `<use href="#${id}" transform="translate(${n(tx(x))} ${n(ty(y))}) scale(1.15)"/>`]);
  }
}
for (const one of world.features) {
  const volcano = one.sprite === 'vulkan';
  plants.push([one.y, `<use href="#${volcano ? 'vulkan' : 'berg'}" transform="translate(${n(tx(one.x))} ${n(ty(one.y))}) scale(${volcano ? 1 : n(0.95 + hash(one.x, one.y) * 0.3)})"/>`]);
}
plants.sort((a, b) => a[0] - b[0]);

// --- Häfen, Verstecke, Schatzorte, Schatzflotte ------------------------------------------------------
const marks = [];
const route = events.fleet.route.map(([x, y]) => [tx(x), ty(y)]);
// Zum Schluss um Florida herum und oben aus der Karte hinaus.
route.splice(route.length - 1, 1, [tx(74), ty(17)], [tx(79), MAP.y - 4]);
let curve = `M${n(route[0][0])} ${n(route[0][1])}`;
for (let i = 0; i < route.length - 1; i++) {
  const [p0, p1, p2, p3] = [route[i - 1] ?? route[i], route[i], route[i + 1], route[i + 2] ?? route[i + 1]];
  curve += `C${n(p1[0] + (p2[0] - p0[0]) / 9)} ${n(p1[1] + (p2[1] - p0[1]) / 9)} ${n(p2[0] - (p3[0] - p1[0]) / 9)} ${n(p2[1] - (p3[1] - p1[1]) / 9)} ${n(p2[0])} ${n(p2[1])}`;
}
marks.push(`<path id="flottenweg" d="${curve}" fill="none" stroke="#a8392b" stroke-width=".55" stroke-dasharray="2.2 1.5" stroke-linecap="round" opacity=".85"/>`);
marks.push(`<text class="meer" font-size="3.3" fill="#a8392b" transform="translate(${n(tx(52))} ${n(ty(84))}) rotate(66)" text-anchor="middle">Weg der Schatzflotte</text>`);
marks.push(picture(`${PACK}/schiffe/schatzgaleone.svg`, tx(59), ty(108), 11, ''));

const cross = (x, y, s) => `<path d="M${n(x - s)} ${n(y - s)}L${n(x + s)} ${n(y + s)}M${n(x + s)} ${n(y - s)}L${n(x - s)} ${n(y + s)}" stroke="#a8392b" stroke-width="${n(s * 0.55)}" stroke-linecap="round"/>`;
const cove = (x, y, s = 1) => `<g transform="translate(${n(x)} ${n(y)}) scale(${s})"><circle r="1.35" fill="#f4e6c4" stroke="${INK}" stroke-width=".22"/><path d="M0 -.85V.8M-.4 -.45H.4M-.75 .15Q-.6 .85 0 .85Q.6 .85 .75 .15" fill="none" stroke="${INK}" stroke-width=".24" stroke-linecap="round"/></g>`;
for (const one of world.hideouts) marks.push(cove(tx(one.dock[0]), ty(one.dock[1])));
const bayMark = (x, y) => `<rect x="${n(x - 1.2)}" y="${n(y - 1.2)}" width="2.4" height="2.4" rx=".3" fill="#ffd94d" stroke="${INK}" stroke-width=".25"/>`;
for (const one of world.bays) marks.push(bayMark(tx(one.dock[0]), ty(one.dock[1])));

// Die Flaggen der vier Nationen stehen als Bildpunkte im Atlas: ausgeschnitten und eingebettet.
const atlas = JSON.parse(readFileSync(join(ASSETS, 'piratenspiel/nationen/2x/nationen.json'), 'utf8')).frames;
const NATIONS = { england: 'England', spanien: 'Spanien', frankreich: 'Frankreich', holland: 'Holland' };
const flagAt = (nation, x, y, h) => `<use href="#flagge_${nation}" transform="translate(${n(x)} ${n(y)}) scale(${n(h / 128) || 0.01})"/>`.replace(/scale\([\d.]+\)/, `scale(${(h / 128).toFixed(4)})`);
for (const port of portList) {
  const x = tx(port.fort[0] + 1);
  const y = ty(port.fort[1] + 1);
  const home = port.id === island.port;
  marks.push(flagAt(port.flag, x - 0.5, y - 6.2, 5.4), `<use href="#burg" transform="translate(${n(x)} ${n(y)}) scale(1.05)"/>`);
  const side = PORT_SIDE[port.id] ?? 'r';
  const [lx, ly, anchor] = side === 'r' ? [x + 3.2, y + 1.2, 'start'] : side === 'l' ? [x - 3.2, y + 1.2, 'end'] : side === 'o' ? [x, y - 6.8, 'middle'] : [x, y + 5, 'middle'];
  marks.push(`<text class="hafen" x="${n(lx)}" y="${n(ly)}" text-anchor="${anchor}" font-size="4.1">${esc(port.name)}</text>`);
  if (home) marks.push(`<text class="hafen" x="${n(lx + 13)}" y="${n(ly - 4.2)}" text-anchor="middle" font-size="2.9" fill="#a8392b">Insel der Piratenbande</text>`);
}

// Die Kreuze liegen über den Burgen, sonst verdeckt eine Flagge den Schatzort.
for (const one of world.landmarks) marks.push(cross(tx(one.x), ty(one.y), 1));

// Tiere, Schiffe und Gefahren auf dem Meer
marks.push(
  `<use href="#schlange" transform="translate(${n(tx(25))} ${n(ty(27))}) scale(1.4)"/>`,
  `<use href="#segler" transform="translate(${n(tx(186))} ${n(ty(108))}) scale(1.25)"/>`,
  `<use href="#walfisch" transform="translate(${n(tx(233))} ${n(ty(67))}) scale(1.1)"/>`,
  picture(`${PACK}/ereignisse_see/krakenarme.svg`, tx(62), ty(66), 13),
  picture(`${PACK}/ereignisse_see/strudel.svg`, tx(129), ty(112), 10),
  picture(`${PACK}/ereignisse_see/haiflosse.svg`, tx(196), ty(92), 5.5),
  picture(`${PACK}/schiffe/piratenkoenig.svg`, tx(116), ty(80), 15, ''),
  picture(`${PACK}/schatz/flaschenpost.svg`, tx(205), ty(116), 4.8),
  picture(`${PACK}/landschaft/korallenriff.svg`, tx(112), ty(33), 4.6),
);

// --- Titelbild und Tafel der Kapitäne ---------------------------------------------------------------
const TITLE = { w: 122, h: 122 * (756 / 1344) };
TITLE.x = MAP.x + MAP.w - TITLE.w - 4;
TITLE.y = MAP.y + 4;
const CREW = { x: TITLE.x - 60, y: TITLE.y + 1, w: 54, h: 55 };
const CLOTH = 'M8 5 Q18 1 24 6 T38 6 V25 Q30 29 24 25 T8 25Z';
const blankFlag = (x, y, s) => `<g transform="translate(${n(x)} ${n(y)}) scale(${s})"><path d="${CLOTH}" fill="#fffaf0" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/><path d="M8 4V44" stroke="${SEPIA}" stroke-width="3.4" stroke-linecap="round"/></g>`;
const crew = [`<rect x="${n(CREW.x)}" y="${CREW.y}" width="${CREW.w}" height="${CREW.h}" rx="2" fill="#f7eacb" stroke="${INK}" stroke-width=".5"/><rect x="${n(CREW.x + 1.2)}" y="${CREW.y + 1.2}" width="${CREW.w - 2.4}" height="${CREW.h - 2.4}" rx="1.4" fill="none" stroke="${SEPIA}" stroke-width=".25"/><text class="titel" x="${n(CREW.x + CREW.w / 2)}" y="${CREW.y + 7.6}" font-size="6.2" text-anchor="middle">Unsere Bande</text>`];
for (let i = 0; i < 4; i++) {
  const y = CREW.y + 10.4 + i * 10.6;
  crew.push(blankFlag(CREW.x + 2.4, y, 0.235));
  for (const [k, word] of ['Name', 'Schiff'].entries()) {
    const ly = y + 4.2 + k * 4.9;
    crew.push(`<text class="text" x="${n(CREW.x + 13.6)}" y="${n(ly)}" font-size="2.6" fill="${SEPIA}">${word}</text><path d="M${n(CREW.x + 23.4)} ${n(ly + 0.3)}H${n(CREW.x + CREW.w - 3.4)}" stroke="${SEPIA}" stroke-width=".18"/>`);
  }
}

// --- Gradleiste rund um die Karte -------------------------------------------------------------------
const { west, north, degreesPerBlock } = world.region;
const scale = [];
const BAR = 2.6;
const perDegree = BLOCK / degreesPerBlock;
const edge = (x, y, w, h, dark) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${dark ? INK : '#f7eacb'}" stroke="${INK}" stroke-width=".15"/>`;
for (let i = 0; i < COLS * degreesPerBlock; i++) {
  const x = MAP.x + i * perDegree;
  scale.push(edge(x, MAP.y - BAR, perDegree, BAR, i % 2 === 0), edge(x, MAP.y + MAP.h, perDegree, BAR, i % 2 === 0));
  if ((west + i) % 5 === 0) scale.push(`<text class="text" x="${n(x)}" y="${n(MAP.y - BAR - 0.8)}" font-size="2.3" text-anchor="middle">${Math.abs(west + i)}° W</text>`);
}
for (let i = 0; i < ROWS * degreesPerBlock; i++) {
  const y = MAP.y + i * perDegree;
  scale.push(edge(MAP.x - BAR, y, BAR, perDegree, i % 2 === 0), edge(MAP.x + MAP.w, y, BAR, perDegree, i % 2 === 0));
  if ((north - i) % 5 === 0 && i > 0) scale.push(`<text class="text" transform="translate(${n(MAP.x - BAR - 0.8)} ${n(y)}) rotate(-90)" font-size="2.3" text-anchor="middle">${north - i}° N</text>`);
}

// --- Tafeln unter der Karte ----------------------------------------------------------------------------
const PANEL_Y = MAP.y + MAP.h + BAR + 2.4;
const PANEL_H = H - 8.6 - PANEL_Y;
const panel = (x, w, title, body) =>
  `<g transform="translate(${n(x)} ${n(PANEL_Y)})"><rect width="${w}" height="${n(PANEL_H)}" rx="1.6" fill="#f7eacb" stroke="${INK}" stroke-width=".35"/><text class="titel" x="${n(w / 2)}" y="5.6" font-size="5.2" text-anchor="middle">${esc(title)}</text>${body}</g>`;
const line = (x, y, text, size = 2.9, extra = '') => `<text class="text" x="${n(x)}" y="${n(y)}" font-size="${size}" ${extra}>${text}</text>`;
const strong = (text) => `<tspan class="fett">${esc(text)}</tspan>`;

const EXAM = ['Stich in See', 'Kaufe eine Ware', 'Verkaufe sie in einem anderen Hafen', 'Baue dein Haupthaus', 'Versenke einen Piraten'];
const examBody = EXAM.map((text, i) => {
  const y = 12 + i * 5.7;
  return `<rect x="3" y="${n(y - 2.7)}" width="3.2" height="3.2" rx=".4" fill="#fffaf0" stroke="${INK}" stroke-width=".25"/>${line(8, y, esc(text), 3.4)}`;
}).join('') + line(31, 40.4, 'Geschafft? Dann male ein Häkchen!', 3, `text-anchor="middle" font-style="italic" fill="${SEPIA}"`);

const KEYS = [['Pfeile', 'lenken und Segel setzen'], ['Q  E', 'links oder rechts feuern'], ['Leertaste', 'beide Seiten feuern'], ['H', 'an Land gehen und handeln'], ['M', 'große Seekarte'], ['L', 'Logbuch'], ['F', 'Fracht und Schatzkarte']];
const keyBody = KEYS.map(([key, text], i) => `<g>${line(3, 11.6 + i * 4.8, strong(key), 3.4)}${line(18.5, 11.6 + i * 4.8, esc(text), 3.4)}</g>`).join('');

const LEGEND = [
  [(x, y) => `<use href="#burg" transform="translate(${x} ${n(y - 0.9)}) scale(.85)"/>`, 'Hafen'],
  [(x, y) => bayMark(x, y - 0.9), 'Hier baut ihr eure eigene Bucht'],
  [(x, y) => cove(x, n(y - 0.9)), 'Versteck'],
  [(x, y) => cross(x, y - 0.9, 0.95), 'Hier könnte ein Schatz liegen'],
];
const legendBody =
  LEGEND.map(([draw, text], i) => `${draw(5.6, 11.6 + i * 5.4)}${line(10.5, 11.6 + i * 5.4, esc(text), 3.4)}`).join('') +
  line(3, 32.9, 'Entdeckt? Schreibt den Namen daneben!', 3, `font-style="italic" fill="${SEPIA}"`) +
  Object.entries(NATIONS).map(([id, name], i) => `${flagAt(id, 3 + [0, 17, 34, 54.5][i], 35.4, 5.4)}${line(8 + [0, 17, 34, 54.5][i], 39.4, name, 2.9)}`).join('');

const MEET = [
  [`${PACK}/ereignisse_see/krakenarme.svg`, 'Krake', 'Triff ihre Arme, dann taucht sie ab.'],
  [`${PACK}/ereignisse_see/strudel.svg`, 'Strudel', 'Segel setzen und hinausfahren!'],
  [`${PACK}/ereignisse_see/treibgut_kiste.svg`, 'Treibgut', 'Fahr hin und fisch es heraus.'],
  [null, 'Delfine', 'Mit ihnen fährst du schneller.'],
  ['floss', 'Floß', 'Da ruft jemand um Hilfe. Fahr hin!'],
];
const dolphin = (x, y) => `<path transform="translate(${n(x)} ${n(y)}) scale(.36)" d="M-6 2 Q-4 -4 2 -3.4 Q5 -3 6.4 -.6 L8.6 .4 L6 1 Q3 .4 0 1 Q-3 1.8 -4.6 4.4 L-6 3.6 L-8 4.4 Q-7.4 2.8 -6 2Z M-.6 -3.6 L.6 -5.6 L2.4 -3.4Z" fill="#6d8fa3" stroke="${INK}" stroke-width=".6" stroke-linejoin="round"/>`;
const raft = (x, y) => `<g transform="translate(${n(x)} ${n(y)}) scale(.9)" stroke="${INK}" stroke-width=".2" stroke-linecap="round" stroke-linejoin="round"><path d="M-3 1.2H3L2.4 2.2H-2.4Z" fill="#b67b3f"/><path d="M-1 1.2V-2.4" stroke-width=".35"/><path d="M-1 -2.4L-2.8 -.2H-1Z" fill="#fbf1d8"/><circle cx=".9" cy="-1.4" r=".55" fill="#e8b98d"/><path d="M.4 1.2L.6 -.8H1.2L1.5 1.2Z" fill="#a8392b"/><path d="M1.2 -.6L2.3 -2.1" stroke-width=".35"/></g>`;
const meetBody = MEET.map(([path, name, text], i) => {
  const y = 12 + i * 6.5;
  return `${path === 'floss' ? raft(5.6, y - 1) : path ? picture(path, 5.6, y - 1, 5) : dolphin(5.6, y - 1)}${line(10.8, y, `${strong(name)}: ${esc(text)}`, 3.25)}`;
}).join('');

const posterH = PANEL_H - 3;
const posterW = posterH * (864 / 1152);
const bossBody = `<image href="${embed(join(ASSETS, 'szenen/blackbeard.jpg'))}" x="1.5" y="1.5" width="${n(posterW)}" height="${n(posterH)}"/>`;
const bossText = ['Er kommt, wenn eure', 'Festung auf Tortuga', 'steht. Nur gemeinsam', 'könnt ihr ihn besiegen!'];

const widths = [62, 71, 76, 74, 83];
const gap = (MAP.w + 2 * BAR - widths.reduce((sum, w) => sum + w, 0)) / (widths.length - 1);
let px = MAP.x - BAR;
const panels = [];
for (const [i, [title, body]] of [['Deine Kapitänsprüfung', examBody], ['Tasten', keyBody], ['Zeichen auf der Karte', legendBody], ['Das triffst du auf See', meetBody], ['', bossBody]].entries()) {
  const w = widths[i];
  if (i < 4) panels.push(panel(px, w, title, body));
  else {
    const mid = posterW + (w - posterW) / 2 + 0.8;
    panels.push(
      panel(px, w, '', body + `<text class="titel" x="${n(mid)}" y="9" font-size="5.8" text-anchor="middle">Hütet euch vor</text><text class="titel" x="${n(mid)}" y="16.4" font-size="8" text-anchor="middle" fill="#a8392b">Blackbeard!</text>${bossText.map((text, k) => line(mid, 23.4 + k * 4.8, esc(text), 3.4, 'text-anchor="middle"')).join('')}`),
    );
  }
  px += w + gap;
}

// --- Alles zusammensetzen ----------------------------------------------------------------------------------
const nationDefs = Object.keys(NATIONS).map((nation) => {
  const f = atlas[`flagge_${nation}_1`].frame;
  return `<svg id="flagge_${nation}" width="${f.w}" height="${f.h}" viewBox="0 0 ${f.w} ${f.h}"><image href="FLAGGE_${nation}" width="${f.w}" height="${f.h}"/></svg>`;
});

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm">
<defs>
<radialGradient id="papier" cx="50%" cy="48%" r="72%"><stop offset="0" stop-color="#f6e8c6"/><stop offset=".72" stop-color="#ecd7a6"/><stop offset="1" stop-color="#c99f62"/></radialGradient>
<radialGradient id="wasser" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#d8e6da"/><stop offset=".7" stop-color="#c3dbd3"/><stop offset="1" stop-color="#a9c9c4"/></radialGradient>
<linearGradient id="erde" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ecd9a4"/><stop offset="1" stop-color="#e2c88c"/></linearGradient>
<clipPath id="karte"><rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${n(MAP.h)}"/></clipPath>
<clipPath id="kueste"><path d="${landPath}"/></clipPath>
${nationDefs.join('')}
${defs.join('\n')}
</defs>
<rect width="${W}" height="${H}" fill="url(#papier)"/>
${rope(5.6, 5, W - 11.2, H - 10, 2)}
<g clip-path="url(#karte)">
  <rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${n(MAP.h)}" fill="url(#wasser)"/>
  ${shore}
  ${sea.join('')}
  <path d="${landPath}" fill="url(#erde)" stroke="${INK}" stroke-width=".42" stroke-linejoin="round"/>
  <g clip-path="url(#kueste)">
    <path d="${landPath}" fill="none" stroke="#c79a55" stroke-width="1.7" stroke-opacity=".45"/>
    <path d="${zone('D')}" fill="#a9bd78" fill-opacity=".75"/>
    <path d="${zone('S')}" fill="#e6bf6a" fill-opacity=".6"/>
    <path d="${zone('U')}" fill="#b3b98c" fill-opacity=".75"/>
    <path d="${zone('T')}" fill="#9cc6c4" stroke="#5c8f99" stroke-width=".25"/>
  </g>
  ${compass(ROSE.x, ROSE.y, ROSE.r)}
  ${plants.map(([, node]) => node).join('')}
  ${names.join('')}
  ${marks.join('')}
</g>
<rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${n(MAP.h)}" fill="none" stroke="${INK}" stroke-width=".4"/>
${scale.join('')}
<image href="${embed(join(ASSETS, 'szenen/titel.jpg'))}" x="${n(TITLE.x)}" y="${TITLE.y}" width="${TITLE.w}" height="${n(TITLE.h)}"/>
${rope(TITLE.x, TITLE.y, TITLE.w, TITLE.h, 1.5)}
${crew.join('')}
${panels.join('')}
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
// Die Flaggen aus dem Atlas schneiden.
const frames = Object.fromEntries(Object.keys(NATIONS).map((nation) => [nation, atlas[`flagge_${nation}_1`].frame]));
const flags = await page.evaluate(
  async ([url, list]) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    return Object.fromEntries(
      Object.entries(list).map(([name, f]) => {
        const canvas = document.createElement('canvas');
        canvas.width = f.w;
        canvas.height = f.h;
        canvas.getContext('2d').drawImage(image, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
        return [name, canvas.toDataURL('image/png')];
      }),
    );
  },
  [embed(join(ASSETS, 'piratenspiel/nationen/2x/nationen.png')), frames],
);
let html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Piratenbande der Karibik: die Seekarte</title><style>
${font('Pirata One', 'pirata-one-latin-400-normal.woff2')}
${font('Fell', 'im-fell-english-latin-400-normal.woff2')}
${font('Fell', 'im-fell-english-latin-400-italic.woff2', 'italic')}
@page{size:${W}mm ${H}mm;margin:0}
html,body{margin:0;padding:0}
svg{display:block}
.titel{font-family:"Pirata One";fill:${INK}}
.land,.hafen,.text,.meer{font-family:"Fell"}
.land,.meer,.hafen{paint-order:stroke;stroke-linejoin:round}
.land{stroke:#efdcaa;stroke-width:.7}
.meer{font-style:italic;stroke:#cbdfd6;stroke-width:.7}
.hafen{fill:${INK};stroke:#fbf1d8;stroke-width:.95;font-weight:700}
.text{fill:${INK}}
.fett{font-weight:700}
</style></head><body>${svg}</body></html>`;
for (const [nation, url] of Object.entries(flags)) html = html.replace(`FLAGGE_${nation}`, url);
await page.setContent(html, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
// Regeln im Stylesheet gehen vor fill="…": Wo eine Farbe am Text steht, gilt sie.
if (!existsSync(dirname(OUT))) mkdirSync(dirname(OUT), { recursive: true });
await page.evaluate(() => document.querySelectorAll('text[fill]').forEach((node) => (node.style.fill = node.getAttribute('fill'))));
await page.pdf({ path: OUT, width: `${W}mm`, height: `${H}mm`, printBackground: true, pageRanges: '1' });
if (process.argv[2]) {
  await page.setViewportSize({ width: 1588, height: 1123 });
  await page.screenshot({ path: process.argv[2], clip: { x: 0, y: 0, width: 1587, height: 1122 } });
}
await browser.close();
console.log(`Fertig: ${OUT} (${Math.round(readFileSync(OUT).length / 1024)} KB)`);
