// Kleine Helfer für die Fenster über dem Spiel (Hafenansicht, eigene Bucht).

import type { BuildOption, Cost, GoodInfo, YouState } from '../../shared/protocol.ts';

export function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Element #${id} fehlt in index.html.`);
  return found as T;
}

export function amountOf(record: Record<string, number>, key: string): number {
  return Object.hasOwn(record, key) ? (record[key] ?? 0) : 0;
}

/** "80 Gold, 6 Holz" */
export function costText(cost: Cost, goods: GoodInfo[]): string {
  const parts: string[] = [];
  if (cost.gold > 0) parts.push(`${cost.gold} Gold`);
  for (const good of goods) {
    const amount = amountOf(cost.goods, good.id);
    if (amount > 0) parts.push(`${amount} ${good.name}`);
  }
  return parts.length > 0 ? parts.join(', ') : 'kostenlos';
}

/** Reichen Gold und Ladung? Nur für die Anzeige: Am Ende entscheidet der Server. */
export function canPay(you: YouState, cost: Cost): boolean {
  if (you.gold < cost.gold) return false;
  return Object.entries(cost.goods).every(([good, amount]) => amountOf(you.cargo, good) >= amount);
}

export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
  className = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function button(label: string, enabled: boolean, onClick: () => void): HTMLButtonElement {
  const node = make('button', label);
  node.type = 'button';
  node.disabled = !enabled;
  node.addEventListener('click', onClick);
  return node;
}

const EXTRA = 'assets/piratenspiel/einzeln/PNG';
const KENNEY = 'assets/kenney_pirate_pack/PNG/Default%20size';

/** Bild je Gebäude und Ausbaustufe (Zuordnung wie in ausbau.json des Zusatzpakets). */
const BUILDING_PICTURES: Record<string, string[]> = {
  haupthaus: [1, 2, 3].map((n) => `${EXTRA}/gebaeude/haupthaus_${n}.png`),
  steg: [`${EXTRA}/basis_hafen/steg_senkrecht.png`, `${EXTRA}/gebaeude/kai_senkrecht.png`],
  lager: [1, 2, 3].map((n) => `${EXTRA}/gebaeude/lagerhaus_${n}.png`),
  werft: [1, 2, 3].map((n) => `${EXTRA}/gebaeude/werft_${n}.png`),
  taverne: [1, 2, 3].map((n) => `${EXTRA}/gebaeude/taverne_${n}.png`),
  tuerme: [1, 2, 3].map((n) => `${EXTRA}/gebaeude/turm_${n}.png`),
  // Mauerstufe 2 ist die Steinmauer aus dem Kenney-Paket.
  mauer: [`${EXTRA}/gebaeude/mauer_holz_tor.png`, `${KENNEY}/Tiles/tile_76.png`, `${EXTRA}/gebaeude/mauer_eisen_tor.png`],
};

/** Bild eines Gebäudes: die gebaute Stufe oder, wenn noch nichts steht, die erste. */
export function buildingPicture(id: string, level: number): string {
  const pictures = BUILDING_PICTURES[id] ?? [];
  return pictures[Math.max(0, Math.min(pictures.length, level) - 1)] ?? '';
}

/** Bild eines Schiffs zum Kaufen, in der Farbe des Spielers. */
export function shipPicture(model: string, colorName: string, kenneyNumber: number): string {
  if (model === 'brigg') return `${KENNEY}/Ships/ship%20(${kenneyNumber}).png`;
  if (model === 'schaluppe' || model === 'fregatte') return `${EXTRA}/schiffe/${model}_${colorName}.png`;
  return `${EXTRA}/schiffe/${model}.png`;
}

/** Kleines Symbol für eine Ware, Gold oder Crew. name z. B. "zucker". */
export function symbol(name: string): HTMLImageElement | null {
  if (!name) return null;
  const image = make('img', '', 'symbol');
  image.src = `${EXTRA}/symbole/symbol_${name}.png`;
  image.alt = '';
  return image;
}

/**
 * Eine Zeile für einen Ausbau oder ein Gebäude: Bild, Name, Stufe, Wirkung,
 * Kosten und ein Knopf. blocked ist ein Grund, warum es gerade nicht geht
 * (oder leer). picture ist die Adresse eines Bildes (oder leer).
 */
export function buildRow(
  option: BuildOption,
  level: number,
  you: YouState,
  goods: GoodInfo[],
  blocked: string,
  onBuild: () => void,
  picture = '',
): HTMLElement {
  const row = make('div', '', 'build-row');
  row.dataset.id = option.id;
  if (picture) {
    const image = make('img', '', level > 0 ? 'build-picture' : 'build-picture unbuilt');
    image.src = picture;
    image.alt = '';
    row.append(image);
  }
  const body = make('div', '', 'build-body');
  const head = make('div', '', 'build-head');
  head.append(make('strong', option.name), make('span', `Stufe ${level} von ${option.levels.length}`, 'build-level'));
  body.append(head, make('p', option.text, 'build-text'));

  const next = option.levels[level];
  const foot = make('div', '', 'build-foot');
  if (!next) {
    foot.append(make('span', 'Fertig ausgebaut', 'build-done'));
  } else {
    const affordable = canPay(you, next);
    foot.append(make('span', blocked || costText(next, goods), blocked || !affordable ? 'build-cost missing' : 'build-cost'));
    foot.append(button(level === 0 ? 'Bauen' : 'Ausbauen', !blocked && affordable, onBuild));
  }
  body.append(foot);
  row.append(body);
  return row;
}

/** Ein Schild in einem Szenenbild. x und y sind Prozent der Bildbreite und Bildhöhe. */
export interface Spot {
  id: string;
  label: string;
  /** Name eines Symbols aus dem Zusatzpaket, z. B. "anker". */
  symbol: string;
  x: number;
  y: number;
}

/** Baut das Schild als Knopf: Symbol im Kreis, darunter der Name. */
export function spotButton(spot: Spot, onClick: () => void): HTMLButtonElement {
  const node = make('button', '', 'spot');
  node.type = 'button';
  node.id = spot.id;
  node.style.left = `${spot.x}%`;
  node.style.top = `${spot.y}%`;
  const circle = make('span', '', 'spot-circle');
  const icon = symbol(spot.symbol);
  if (icon) circle.append(icon);
  node.append(circle, make('span', spot.label, 'spot-label'));
  node.addEventListener('click', onClick);
  return node;
}
