// Zeichnet die Flaggen der Kapitäne (siehe shared/flag.ts) als Vektorbild: für die Fenster
// als Bildadresse, für die See als Textur. Säbel, Knochen und Pferd stammen aus dem Paket
// Piratenspiel-Assets, die übrigen Zeichen sind für dieses Spiel gezeichnet.

import type * as Phaser from 'phaser';
import { firstFlag, parseFlag, type Flag, type FlagColor, type FlagPattern, type FlagSign } from '../../shared/flag.ts';
import { make } from './ui.ts';

export const COLOR_NAMES: Record<FlagColor, string> = {
  rot: 'Rot',
  blau: 'Blau',
  gelb: 'Gelb',
  gruen: 'Grün',
  schwarz: 'Schwarz',
  weiss: 'Weiß',
  lila: 'Lila',
  rosa: 'Rosa',
  tuerkis: 'Türkis',
  orange: 'Orange',
};
export const PATTERN_NAMES: Record<FlagPattern, string> = { glatt: 'Einfarbig', halb: 'Geteilt', quer: 'Zweifarbig', streifen: 'Streifen' };
export const SIGN_NAMES: Record<FlagSign, string> = {
  totenkopf: '<g transform="translate(.4 -.2) scale(.95)">Totenkopf</g>',
  saebel: 'Säbel',
  knochen: 'Knochen',
  pferd: 'Pferd',
  anker: 'Anker',
  stern: 'Stern',
  windrose: '<g transform="translate(0 -.5) scale(.9)">Windrose</g>',
  herz: 'Herz',
  krone: 'Krone',
  mond: 'Mond',
  fisch: 'Fisch',
  krake: '<g transform="translate(.4 -1.1) scale(.82)">Krake</g>',
};

export const CLOTH_COLORS: Record<FlagColor, string> = {
  rot: '#db6358',
  blau: '#5d8fc9',
  gelb: '#e8bd31',
  gruen: '#6fbf4b',
  schwarz: '#3f464c',
  weiss: '#fbf0da',
  lila: '#8e63b8',
  rosa: '#ea88b4',
  tuerkis: '#3bb0ab',
  orange: '#ee8d3c',
};
const LIGHT = '#fffaf0';
const DARK = '#22272c';

/** Die Zeichen, gezeichnet um den Nullpunkt, etwa 20 Punkte groß, damit sie ganz auf dem Tuch bleiben. INK ist ihre Farbe, CLOTH die des Tuchs. */
const SIGNS: Record<FlagSign, string> = {
  totenkopf: '<g transform="translate(.4 -.2) scale(.95)"><path d="M-7.4 2.8 L7.4 8 M7.4 2.8 L-7.4 8" stroke="INK" stroke-width="2.3" stroke-linecap="round"/><circle cy="-3.6" r="6.5" fill="INK"/><rect x="-3.7" y="0" width="7.4" height="4.6" rx="1" fill="INK"/><path d="M-1.3 4.6V2.9M1.3 4.6V2.9" stroke="CLOTH" stroke-width=".7"/><circle cx="-2.5" cy="-3.3" r="1.8" fill="CLOTH"/><circle cx="2.5" cy="-3.3" r="1.8" fill="CLOTH"/><polygon points="0,-1 1.1,1 -1.1,1" fill="CLOTH"/></g>',
  saebel: '<path transform="translate(1 .3) scale(.86) translate(-899.65 -370.6)" fill="INK" d=" M 890.05 361.2 Q 890 361.4 890.05 361.5 L 891.7 365.95 Q 891.8 366 891.8 366.05 L 897.1 370.7 895.45 372.55 894.05 371.15 Q 893.95 371.05 893.75 371.05 893.6 371.05 893.5 371.15 L 892.1 372.6 Q 891.95 372.7 891.95 372.85 892 373.05 892.1 373.15 L 893.25 374.25 891.55 375.95 Q 891.4 375.85 891.25 375.85 891.1 375.85 891 375.95 L 890.1 376.8 Q 890 376.9 890 377.05 890 377.25 890.1 377.35 L 892.9 380.15 Q 893 380.25 893.15 380.25 893.35 380.25 893.45 380.15 L 894.25 379.25 Q 894.35 379.15 894.35 378.95 894.35 378.8 894.25 378.7 L 895.95 377.05 897.1 378.15 Q 897.25 378.25 897.4 378.25 897.55 378.25 897.65 378.15 L 899.05 376.7 Q 899.2 376.6 899.2 376.45 899.2 376.3 899.05 376.15 L 897.65 374.8 899.65 373.05 901.65 374.8 900.2 376.2 Q 900.1 376.3 900.1 376.5 900.1 376.65 900.2 376.75 L 901.65 378.15 Q 901.8 378.3 901.9 378.3 902.1 378.25 902.2 378.15 L 903.35 377.05 905 378.7 Q 904.9 378.8 904.9 379 904.9 379.15 905 379.25 L 905.9 380.15 Q 906 380.25 906.15 380.25 906.3 380.25 906.45 380.15 L 909.2 377.35 Q 909.3 377.25 909.3 377.1 909.3 376.9 909.2 376.8 L 908.35 376 Q 908.25 375.9 908.05 375.85 907.9 375.85 907.8 376 L 906.1 374.25 907.2 373.15 Q 907.3 373.05 907.3 372.85 907.3 372.7 907.2 372.6 L 905.8 371.15 Q 905.7 371.05 905.5 371.05 905.35 371.05 905.2 371.15 L 903.9 372.6 902.2 370.7 907.45 366.05 Q 907.5 366 907.55 365.95 L 909.25 361.5 Q 909.3 361.35 909.25 361.2 909.2 361.05 909.05 361 908.85 360.95 908.75 361 L 904.35 362.6 Q 904.2 362.7 904.2 362.75 L 899.65 367.85 895.15 362.75 Q 895.1 362.7 895 362.65 L 890.55 361 Q 890.4 360.95 890.25 361 890.1 361.05 890.05 361.2 Z"/>',
  knochen: '<path transform="translate(0 0) scale(.92) translate(-1060.2 -370.5)" fill="INK" d=" M 1051 365.5 Q 1050.85 365.7 1050.85 365.95 1050.85 366.2 1051 366.35 L 1052.65 368 Q 1052.85 368.2 1053.1 368.2 1053.35 368.2 1053.5 368 L 1054.1 367.4 1057.25 370.55 1054.1 373.7 1053.5 373.1 Q 1053.3 372.9 1053.1 372.9 1052.85 372.9 1052.65 373.1 L 1051 374.7 Q 1050.85 374.9 1050.85 375.15 1050.85 375.4 1051 375.6 L 1055.2 379.75 Q 1055.4 379.95 1055.6 379.95 1055.9 379.95 1056.05 379.75 L 1057.7 378.15 Q 1057.9 377.95 1057.9 377.7 1057.9 377.45 1057.7 377.25 L 1057.1 376.7 1060.25 373.55 1063.35 376.65 1062.75 377.25 Q 1062.6 377.45 1062.6 377.7 1062.6 377.95 1062.75 378.15 L 1064.4 379.75 Q 1064.6 379.95 1064.85 379.95 1065.1 379.95 1065.25 379.75 L 1069.45 375.6 Q 1069.65 375.4 1069.65 375.15 1069.65 374.9 1069.45 374.7 L 1067.8 373.1 Q 1067.65 372.9 1067.35 372.9 1067.15 372.9 1066.95 373.1 L 1066.35 373.7 1063.25 370.55 1066.35 367.45 1066.95 368 Q 1067.15 368.2 1067.35 368.2 1067.65 368.2 1067.8 368 L 1069.45 366.35 Q 1069.65 366.2 1069.6 365.95 1069.65 365.7 1069.45 365.5 L 1065.25 361.35 Q 1065.1 361.15 1064.85 361.15 1064.6 361.15 1064.4 361.35 L 1062.75 362.95 Q 1062.6 363.15 1062.6 363.4 1062.55 363.65 1062.75 363.85 L 1063.35 364.45 1060.25 367.55 1057.1 364.45 1057.7 363.85 Q 1057.9 363.65 1057.9 363.4 1057.9 363.15 1057.7 362.95 L 1056.05 361.35 Q 1055.9 361.15 1055.65 361.15 1055.4 361.15 1055.2 361.35 L 1051 365.5 Z"/>',
  pferd: '<path transform="translate(0 0) scale(1) translate(-980 -370.6)" fill="INK" d=" M 978.25 362.4 Q 978.1 362.3 977.9 362.4 L 973 363.6 Q 972.75 363.65 972.65 363.85 972.5 364.05 972.6 364.3 L 972.9 365.65 970.4 367.4 Q 970.2 367.6 970.2 367.8 970.15 368 970.25 368.2 L 971.3 369.9 969.45 372.9 Q 969.35 373.05 969.4 373.25 969.45 373.45 969.55 373.6 L 970.45 374.35 969.6 377.75 Q 969.55 377.95 969.65 378.15 969.7 378.4 969.95 378.45 970.1 378.5 970.3 378.45 L 972.4 377.75 Q 972.6 377.7 972.7 377.6 972.8 377.45 972.8 377.25 973.6 367.4 978.45 363.4 978.55 363.25 978.65 363 978.65 362.8 978.55 362.65 978.45 362.5 978.25 362.4 M 979.65 363.55 L 979.7 363.55 Q 975.35 366.65 974.05 374.95 973.85 376.4 973.65 378.05 973.65 378.15 973.75 378.35 973.85 378.5 973.95 378.55 974.05 378.65 974.25 378.65 979.25 378.6 984.4 379.65 984.65 379.65 984.85 379.55 985 379.4 985.1 379.2 985.15 379 985.05 378.8 983.85 376.4 983.85 373.6 L 983.85 373.55 Q 983.95 372.75 984.4 372.45 985 372.15 986.15 372.45 987.55 372.95 988.3 372.85 988.5 372.85 988.65 372.75 988.75 372.75 988.8 372.7 989.5 372.25 989.95 371.7 990.4 371.05 990.45 370.25 990.6 369.1 989.3 368.05 987.9 366.15 985.95 364.6 L 985.35 362.15 Q 985.3 361.95 985.1 361.85 984.9 361.65 984.7 361.7 981.8 362 979.65 363.55 Z"/>',
  anker: '<g transform="translate(.4 0) scale(.84)" fill="none" stroke="INK" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cy="-8.6" r="2.4"/><path d="M0 -6 V10 M-5 -2.6 H5 M-9 3 Q-8 10 0 10 Q8 10 9 3"/></g>',
  stern: '<polygon points="0.00,-11.00 2.70,-3.72 10.46,-3.40 4.37,1.42 6.47,8.90 0.00,4.60 -6.47,8.90 -4.37,1.42 -10.46,-3.40 -2.70,-3.72" fill="INK"/>',
  windrose: '<g transform="translate(0 -.5) scale(.9)"><polygon points="0.00,-12.00 2.12,-2.12 12.00,0.00 2.12,2.12 0.00,12.00 -2.12,2.12 -12.00,0.00 -2.12,-2.12" fill="INK"/><g transform="rotate(45)"><polygon points="0.00,-7.50 1.84,-1.84 7.50,0.00 1.84,1.84 0.00,7.50 -1.84,1.84 -7.50,0.00 -1.84,-1.84" fill="INK"/></g><circle r="1.7" fill="CLOTH"/></g>',
  herz: '<path transform="translate(0 .2) scale(.94)" d="M0 10 C-14 0 -10 -10 -4.6 -9 Q-1 -8.4 0 -5 Q1 -8.4 4.6 -9 C10 -10 14 0 0 10Z" fill="INK"/>',
  krone: '<path d="M-10 8 L-11 -6 L-5 0 L0 -9 L5 0 L11 -6 L10 8Z" fill="INK" stroke="INK" stroke-linejoin="round" stroke-width="1.4"/><path d="M-8.5 4.6H8.5" stroke="CLOTH" stroke-width="1.6"/>',
  mond: '<path transform="translate(.4 0) scale(.92)" d="M4 -10 A10.5 10.5 0 1 0 9 6 A9 9 0 0 1 4 -10Z" fill="INK"/>',
  fisch: '<path d="M-11 0 Q-3 -9 5 0 L11 -6 V6 L5 0 Q-3 9 -11 0Z" fill="INK" stroke="INK" stroke-linejoin="round"/><circle cx="-6" cy="-1.2" r="1.3" fill="CLOTH"/>',
  krake: '<g transform="translate(.4 -1.1) scale(.82)"><path d="M-7 1 C-10 -14 10 -14 7 1Z" fill="INK"/><path d="M-6 0 Q-6 7 -11 7 M-2.4 0 Q-1.6 8 -5 11 M2.4 0 Q1.6 8 5 11 M6 0 Q6 7 11 7" fill="none" stroke="INK" stroke-width="2.6" stroke-linecap="round"/><circle cx="-2.6" cy="-3.6" r="1.5" fill="CLOTH"/><circle cx="2.6" cy="-3.6" r="1.5" fill="CLOTH"/></g>',
};

/** Umriss des wehenden Tuchs. Die Flagge ist 40 breit und 48 hoch, der Mast steht links. */
const CLOTH_SHAPE = 'M8 5 Q18 1 24 6 T38 6 V25 Q30 29 24 25 T8 25Z';

/** Mischt eine Farbe (#rrggbb) mit Schwarz (to = 0) oder Weiß (to = 255). */
function mix(color: string, to: number, part: number): string {
  return `#${[1, 3, 5]
    .map((at) => Math.round(parseInt(color.slice(at, at + 2), 16) * (1 - part) + to * part).toString(16).padStart(2, '0'))
    .join('')}`;
}

function patternOf(flag: Flag): string {
  const second = CLOTH_COLORS[flag.second];
  switch (flag.pattern) {
    case 'halb':
      return `<rect x="23" width="20" height="30" fill="${second}"/>`;
    case 'quer':
      return `<rect y="15.5" width="40" height="15" fill="${second}"/>`;
    case 'streifen':
      return [6.6, 15.8, 25].map((y) => `<rect y="${y}" width="40" height="4.6" fill="${second}"/>`).join('');
    default:
      return '';
  }
}

export function flagSvg(code: string): string {
  const flag = parseFlag(code) ?? (parseFlag(firstFlag(0)) as Flag);
  const cloth = CLOTH_COLORS[flag.cloth];
  const light = flag.ink === 'hell';
  // Ein feiner Rand um das Zeichen: So bleibt auch Hell auf Weiß zu erkennen.
  const edge = light ? mix(cloth, 0, 0.5) : mix(cloth, 255, 0.55);
  const sign = SIGNS[flag.sign].replaceAll('CLOTH', cloth);
  const place = '<g transform="translate(23 15.5) scale(.75)"';
  const rim = mix(cloth, 0, 0.34);
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="192" viewBox="0 0 40 48">' +
    `<clipPath id="tuch"><path d="${CLOTH_SHAPE}"/></clipPath>` +
    `<path d="${CLOTH_SHAPE}" fill="${rim}" stroke="${rim}" stroke-width="3" stroke-linejoin="round"/>` +
    `<g clip-path="url(#tuch)"><rect width="40" height="30" fill="${cloth}"/>${patternOf(flag)}</g>` +
    `${place} filter="url(#rand)">${sign.replaceAll('INK', light ? LIGHT : DARK)}</g>` +
    `<filter id="rand" x="-30%" y="-30%" width="160%" height="160%"><feMorphology in="SourceAlpha" operator="dilate" radius=".9"/><feComposite in2="SourceAlpha" operator="over" result="breit"/><feFlood flood-color="${edge}"/><feComposite in2="breit" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
    '<path d="M8 4V44" stroke="#6b4823" stroke-width="6" stroke-linecap="round"/><path d="M8 4V44" stroke="#b67b3f" stroke-width="3.4" stroke-linecap="round"/></svg>'
  );
}

const urls = new Map<string, string>();

/** Adresse des Bildes für ein <img>. */
export function flagUrl(code: string): string {
  let url = urls.get(code);
  if (!url) {
    // Beim Ausprobieren im Menü kommen viele Flaggen zusammen: Dann von vorn beginnen.
    if (urls.size > 300) urls.clear();
    url = `data:image/svg+xml,${encodeURIComponent(flagSvg(code))}`;
    urls.set(code, url);
  }
  return url;
}

export function flagImage(code: string): HTMLImageElement {
  const image = make('img', '', 'flag');
  image.src = flagUrl(code);
  image.alt = '';
  return image;
}

/** Höhe der Textur in Bildpunkten: genug für die größte Darstellung auf See. */
const TEXTURE_HEIGHT = 96;

/**
 * Eine Flagge auf See, height Pixel hoch. Der Browser braucht für das erste Bild einen
 * Augenblick: So lange bleibt sie unsichtbar.
 */
export function placeFlag(scene: Phaser.Scene, x: number, y: number, code: string, height: number): Phaser.GameObjects.Image {
  const key = `flagge:${code}`;
  const image = scene.add.image(x, y, scene.textures.exists(key) ? key : '__DEFAULT');
  const show = (): void => {
    if (!image.scene) return; // inzwischen schon wieder weggeräumt
    image.setTexture(key).setDisplaySize((height * 40) / 48, height).setVisible(true);
  };
  if (scene.textures.exists(key)) {
    show();
    return image;
  }
  image.setVisible(false);
  const picture = new Image();
  picture.onload = () => {
    if (!scene.textures.exists(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = (TEXTURE_HEIGHT * 40) / 48;
      canvas.height = TEXTURE_HEIGHT;
      canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height);
      scene.textures.addCanvas(key, canvas);
    }
    show();
  };
  picture.src = flagUrl(code);
  return image;
}
