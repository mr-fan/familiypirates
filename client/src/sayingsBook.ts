// Das Spruchbuch: alle Sprüche, mit denen der Kapitän beim Fechten schon getroffen hat.

import type { Session } from './session.ts';
import { make } from './ui.ts';

/** Von wem man die Sprüche einer Stufe hört. */
const LEVELS: Record<number, string> = {
  1: 'Sprüche von Kaufleuten und Piraten',
  2: 'Freche Sprüche von Piraten und Offizieren',
  3: 'Schwere Sprüche von Offizieren und Admiralen',
  4: 'Die frechsten Sprüche: Blackbeard',
};

export function renderSayings(box: HTMLElement, session: Session): void {
  const { sayings } = session.fencing;
  const known = new Set(session.you.sayings);
  const duels = session.you.duels;
  const won = duels === 0 ? 'noch keinen Fechtkampf' : duels === 1 ? 'einen Fechtkampf' : `${duels} Fechtkämpfe`;
  const nodes: HTMLElement[] = [
    make('p', `Du kennst ${known.size} von ${sayings.length} Sprüchen und hast ${won} gewonnen.`, 'sayings-count'),
    make('p', 'Neue Sprüche lernst du beim Entern: Beschädige ein Schiff, fahr nah heran und drück H. Findest du den richtigen Reim, kommt der Spruch in dieses Buch. Beim nächsten Mal zählt er doppelt.', 'sayings-help'),
  ];
  for (const level of [...new Set(sayings.map((one) => one.level))].sort((a, b) => a - b)) {
    const all = sayings.filter((one) => one.level === level);
    const mine = all.filter((one) => known.has(one.id));
    nodes.push(make('h3', `${LEVELS[level] ?? `Stufe ${level}`} (${mine.length} von ${all.length})`));
    if (mine.length === 0) {
      nodes.push(make('p', 'Hier ist noch alles leer.', 'later'));
      continue;
    }
    const list = make('div', '', 'sayings-list');
    for (const one of mine) {
      const row = make('div', '', 'saying');
      row.append(make('span', `„${one.taunt}“`), make('strong', `„${one.answer}“`));
      list.append(row);
    }
    nodes.push(list);
  }
  box.replaceChildren(...nodes);
}
