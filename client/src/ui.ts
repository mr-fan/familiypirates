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

/**
 * Eine Zeile für einen Ausbau oder ein Gebäude: Name, Stufe, Wirkung, Kosten
 * und ein Knopf. blocked ist ein Grund, warum es gerade nicht geht (oder leer).
 */
export function buildRow(
  option: BuildOption,
  level: number,
  you: YouState,
  goods: GoodInfo[],
  blocked: string,
  onBuild: () => void,
): HTMLElement {
  const row = make('div', '', 'build-row');
  row.dataset.id = option.id;
  const head = make('div', '', 'build-head');
  head.append(make('strong', option.name), make('span', `Stufe ${level} von ${option.levels.length}`, 'build-level'));
  row.append(head, make('p', option.text, 'build-text'));

  const next = option.levels[level];
  const foot = make('div', '', 'build-foot');
  if (!next) {
    foot.append(make('span', 'Fertig ausgebaut', 'build-done'));
  } else {
    const affordable = canPay(you, next);
    foot.append(make('span', blocked || costText(next, goods), blocked || !affordable ? 'build-cost missing' : 'build-cost'));
    foot.append(button(level === 0 ? 'Bauen' : 'Ausbauen', !blocked && affordable, onBuild));
  }
  row.append(foot);
  return row;
}
