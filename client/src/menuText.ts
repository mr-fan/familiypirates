// Texte und Zahlen fürs Einstellungsmenü. Reine Rechnungen ohne Browser,
// damit sie sich testen lassen.

import type { SettingKey } from '../../shared/protocol.ts';

/** So viele Pixel auf der Karte sind ungefähr eine Seemeile. */
export const PIXELS_PER_MILE = 10;

/** "unter 1 Minute", "12 Minuten", "2 Std. 5 Min." */
export function durationText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return 'unter 1 Minute';
  if (minutes < 60) return minutes === 1 ? '1 Minute' : `${minutes} Minuten`;
  return `${Math.floor(minutes / 60)} Std. ${minutes % 60} Min.`;
}

export function milesText(pixels: number): string {
  const miles = Math.round(pixels / PIXELS_PER_MILE);
  return miles === 1 ? '1 Seemeile' : `${miles} Seemeilen`;
}

/** "120, davon 45 Treffer (38 %)" */
export function shotsText(shots: number, hits: number): string {
  if (shots < 1) return 'noch keine';
  const rate = Math.min(100, Math.round((hits / shots) * 100));
  return `${shots}, davon ${hits} Treffer (${rate} %)`;
}

/** Wie ein Regler heißt und was er bewirkt. */
export const SETTING_LABELS: Record<SettingKey, { name: string; text: string }> = {
  pirates: { name: 'Piraten auf See', text: 'Wie viele Piratenschiffe unterwegs sind.' },
  patrols: { name: 'Patrouillen', text: 'Wie viele Kriegsschiffe der Nationen vor den Häfen kreuzen.' },
  enemyDamage: { name: 'Schaden durch Gegner', text: 'Wie hart die Kugeln der Computerschiffe treffen.' },
  sinkLoss: { name: 'Verlust beim Versenken', text: 'Wie viel Ladung und Crew verloren geht, wenn das eigene Schiff sinkt. Gold geht nie verloren.' },
  bossHull: { name: 'Blackbeards Schiff', text: 'Wie viel sein Schiff aushält.' },
  bossPace: { name: 'Blackbeards Eile', text: 'Wie oft er kommt.' },
  hazards: { name: 'Gefahren auf See', text: 'Wie oft Strudel und die Krake auftauchen. Treibgut gibt es immer.' },
  puzzles: { name: 'Rätsel und Kartenspiel', text: 'Wie knifflig Labyrinth, Graben und Schlösser sind und wie gut die Gäste beim Schwarzen Piraten flunkern. Im Schonmodus sind Rätsel immer leicht.' },
};

const COUNT_WORDS: Record<string, string> = { '0': 'keine', '0.5': 'wenige', '1': 'normal', '1.5': 'viele', '2': 'sehr viele' };

/** Was ein Regler gerade bedeutet, in Worten: "wenige", "150 %", "nichts". */
export function settingValueText(key: SettingKey, value: number): string {
  if (key === 'pirates' || key === 'patrols' || key === 'hazards') return COUNT_WORDS[String(value)] ?? `${Math.round(value * 100)} %`;
  if (key === 'puzzles') return value < 1 ? 'leicht' : value > 1 ? 'knifflig' : 'mittel';
  if (key === 'sinkLoss' && value === 0) return 'nichts';
  if (value === 1) return 'normal';
  const percent = `${Math.round(value * 100)} %`;
  if (key === 'bossPace') return value < 1 ? `seltener (${percent})` : `öfter (${percent})`;
  if (key === 'bossHull') return value < 1 ? `schwächer (${percent})` : `stärker (${percent})`;
  return value < 1 ? `weniger (${percent})` : `mehr (${percent})`;
}

/** "25.12.2026, 21:40" */
export function dateText(ms: number): string {
  if (ms <= 0) return 'unbekannt';
  const d = new Date(ms);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`;
}
