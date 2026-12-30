// Texte und kleine Rechnungen für die Hilfen: Kapitänsprüfung, Preisbuch, Logbuch.
// Ohne Browser, damit sie sich testen lassen.

import type { ContractInfo, RescueInfo, ExamTask, PortInfo, PortPrice } from '../../shared/protocol.ts';

/** Wie eine Aufgabe der Kapitänsprüfung heißt und wie man sie schafft. */
export const EXAM_TEXT: Record<ExamTask, { name: string; how: string }> = {
  sea: { name: 'Stich in See', how: 'Setze die Segel mit dem Pfeil nach oben und fahr aus dem Hafenbecken hinaus.' },
  buy: { name: 'Kaufe eine Ware', how: 'Geh im Hafen mit der Taste H an Land und kaufe am Handelsposten etwas.' },
  sell: { name: 'Verkaufe in einem anderen Hafen', how: 'Fahr mit deiner Ware in einen anderen Hafen und verkaufe sie dort. Die große Seekarte (Taste M) zeigt dir den Weg.' },
  build: { name: 'Baue dein Haupthaus', how: 'Deine Bucht ist das gelbe Viereck auf der Seekarte. Fahr hin, geh mit H an Land und baue das Haupthaus.' },
  pirate: { name: 'Versenke einen Piraten', how: 'Piraten haben schwarze Segel. Leg dich quer zu ihnen und feuere mit Q, E oder der Leertaste. Entern zählt auch.' },
};

/** Welcher Preis in einem Hafen gilt. Ohne eigene Angabe zählt der feste Preis. */
export type PriceOf = (port: PortInfo, goodId: string) => PortPrice | undefined;
const fixedPrice: PriceOf = (port, goodId) => (Object.hasOwn(port.prices, goodId) ? port.prices[goodId] : undefined);

export interface PriceTip {
  /** Der Hafen, in dem es am günstigsten zu kaufen ist, wenn es dort billiger ist als hier. */
  buy: { port: string; price: number } | null;
  /** Der Hafen, der beim Verkauf am meisten zahlt, wenn er mehr zahlt als hier. */
  sell: { port: string; price: number } | null;
}

/**
 * Was das Preisbuch zu einer Ware sagt: Wo ist sie billiger als hier, wo bringt sie mehr?
 * Es zählen nur Häfen, in denen der Kapitän schon war.
 */
export function priceTip(ports: PortInfo[], visited: string[], here: PortInfo, goodId: string, priceOf: PriceOf = fixedPrice): PriceTip {
  const mine = priceOf(here, goodId);
  let buy: PriceTip['buy'] = null;
  let sell: PriceTip['sell'] = null;
  for (const port of ports) {
    if (port.id === here.id || !visited.includes(port.id)) continue;
    const price = priceOf(port, goodId);
    if (!price) continue;
    if ((!mine || price.buy < mine.buy) && (!buy || price.buy < buy.price)) buy = { port: port.name, price: price.buy };
    if ((!mine || price.sell > mine.sell) && (!sell || price.sell > sell.price)) sell = { port: port.name, price: price.sell };
  }
  return { buy, sell };
}

/** Für die Tabelle im Preisbuch: der niedrigste Kaufpreis und der höchste Verkaufspreis je Ware unter den besuchten Häfen. */
export function bestPrices(ports: PortInfo[], visited: string[], goodId: string, priceOf: PriceOf = fixedPrice): { buy: number; sell: number } {
  let buy = Infinity;
  let sell = -Infinity;
  for (const port of ports) {
    if (!visited.includes(port.id)) continue;
    const price = priceOf(port, goodId);
    if (!price) continue;
    buy = Math.min(buy, price.buy);
    sell = Math.max(sell, price.sell);
  }
  return { buy, sell };
}

/** "gerade eben", "vor 1 Minute", "vor 12 Minuten", "vor 2 Stunden" */
/** Wie die Segel stehen, in Worten. */
const SAIL_TEXT = ['eingeholt', 'halb gesetzt', 'voll gesetzt'];
/** Nur für die Anzeige: Pixel pro Sekunde je Knoten. */
const PIXELS_PER_KNOT = 24;

/** Die Zeilen der Statusanzeige: links was, rechts wie viel. */
export function statusRows(
  you: { gold: number; cargo: Record<string, number>; capacity: number; crew: number; maxCrew: number; wanted: boolean; guest: string; contract: ContractInfo | null; rescue?: RescueInfo | null },
  own: { hp: number; s: number; v: number } | undefined,
  maxHp: number,
): [string, string][] {
  const used = Object.values(you.cargo).reduce((sum, n) => sum + n, 0);
  const rows: [string, string][] = [
    ['Gold', String(you.gold)],
    ['Laderaum', `${used} von ${you.capacity}`],
    ['Crew', `${you.crew} von ${you.maxCrew}`],
  ];
  if (own) {
    rows.push(
      ['Rumpf', `${own.hp} von ${Math.max(maxHp, own.hp)}`],
      ['Segel', SAIL_TEXT[own.s] ?? ''],
      ['Fahrt', `${Math.round(own.v / PIXELS_PER_KNOT)} Knoten`],
    );
  } else {
    rows.push(['Schiff', 'gesunken, kommt gleich wieder']);
  }
  if (you.contract) {
    const { title, text, have, need } = you.contract;
    rows.push(['Auftrag', `${title}: ${text}${need > 1 ? ` (${have} von ${need})` : ''}`]);
  }
  if (you.rescue) rows.push(['Sonderauftrag', `${you.rescue.title} ${you.rescue.pirate} flieht mit seinem Schiff. Schieß es lahm und entere es.`]);
  if (you.guest) rows.push(['Gast an Bord', `${you.guest === 'frau' ? 'eine Schiffbrüchige' : 'ein Schiffbrüchiger'}, will in den nächsten Hafen`]);
  if (you.wanted) rows.push(['Gesucht', 'ja, die Patrouillen jagen dich']);
  return rows;
}

export function agoText(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'gerade eben';
  if (minutes === 1) return 'vor 1 Minute';
  if (minutes < 60) return `vor ${minutes} Minuten`;
  const hours = Math.floor(minutes / 60);
  return hours === 1 ? 'vor 1 Stunde' : `vor ${hours} Stunden`;
}
