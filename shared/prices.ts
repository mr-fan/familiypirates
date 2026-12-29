// Preise für Kapitäne, die bei der Nation eines Hafens geachtet sind.
// Server und Client rechnen damit gleich. Es gilt trotzdem immer der Preis des Servers.

import type { MarketKind, PortPrice } from './protocol.ts';

/**
 * Bessere Preise um so viele Prozent: billiger kaufen, teurer verkaufen. offer: ob die Ware hier gerade
 * gesucht oder billig ist. Der Verkaufspreis liegt nie über dem Kaufpreis, sonst könnte man im selben
 * Hafen endlos Gold machen: Treffen sich beide, gilt die Mitte.
 */
export function friendPrice(price: PortPrice, percent: number, offer: MarketKind | null): PortPrice {
  const buy = Math.max(1, Math.round(price.buy * (1 - percent / 100)));
  const sell = Math.round(price.sell * (1 + percent / 100));
  // Eine gesuchte Ware gibt es hier nicht zu kaufen, es zählt der Verkauf. Bei einer billigen zählt der Kauf.
  if (offer === 'wanted') return { buy: Math.max(price.buy, sell), sell };
  if (offer === 'cheap') return { buy, sell: Math.min(price.sell, buy) };
  if (sell <= buy) return { buy, sell };
  const middle = Math.round((price.buy + price.sell) / 2);
  return { buy: middle, sell: middle };
}
