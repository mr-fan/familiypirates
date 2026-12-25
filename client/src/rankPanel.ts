// Die Rangliste nach Ruhm und der Hinweis auf den bösen Piraten am oberen
// Bildrand. Beides zeigt nur an, was der Server meldet.

import { playerColorName } from './shipArt.ts';
import type { Session } from './session.ts';
import { element, make } from './ui.ts';

const FLAGS = 'assets/piratenspiel/einzeln/PNG/oberflaeche';

export class RankPanel {
  private readonly session: Session;
  private readonly panel = element<HTMLDivElement>('ranking');
  private readonly rows = element<HTMLTableSectionElement>('rank-rows');
  private readonly threat = element<HTMLParagraphElement>('rank-threat');
  private readonly openButton = element<HTMLButtonElement>('rank-button');
  private readonly banner = element<HTMLDivElement>('boss-banner');
  private open = false;

  constructor(session: Session) {
    this.session = session;
    this.openButton.addEventListener('click', () => this.toggle());
    element<HTMLButtonElement>('rank-close').addEventListener('click', () => this.close());
    session.onRanking(() => this.render());
    session.onBoss(() => {
      this.render();
      this.renderBanner();
    });
    // Beim Beschuss zählt die Zeit herunter, auch zwischen zwei Meldungen des Servers.
    window.setInterval(() => this.renderBanner(), 500);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Erst sichtbar, wenn das Spiel läuft. */
  start(): void {
    this.openButton.hidden = false;
    this.renderBanner();
  }

  /** Taste R oder Klick auf den Knopf am Bildrand. */
  toggle(): void {
    if (this.open) {
      this.close();
      return;
    }
    if (this.session.phase !== 'playing') return;
    this.open = true;
    this.panel.hidden = false;
    this.render();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
  }

  /** Der Streifen oben: wohin der böse Pirat gerade will und wie viel Zeit bleibt. */
  private renderBanner(): void {
    const boss = this.session.boss;
    const active = this.session.phase === 'playing' && boss.target !== null && (boss.state === 'sailing' || boss.state === 'raiding');
    this.banner.hidden = !active;
    if (!active || !boss.target) return;
    if (boss.state === 'sailing') {
      this.banner.textContent = `${boss.name} segelt auf ${boss.target.name} zu!`;
      return;
    }
    const passed = (performance.now() - this.session.bossAt) / 1000;
    const left = Math.max(0, Math.ceil(boss.secondsLeft - passed));
    this.banner.textContent =
      boss.target.kind === 'island'
        ? `${boss.name} beschießt ${boss.target.name}! Die Festung hält noch ${left} Sekunden. Versenkt ihn!`
        : `${boss.name} beschießt ${boss.target.name}! Noch ${left} Sekunden, dann plündert er. Versenkt ihn!`;
  }

  private render(): void {
    if (!this.open) return;
    const session = this.session;
    const boss = session.boss;
    this.threat.textContent =
      boss.state === 'defeated'
        ? `${boss.name} ist besiegt. Die Karibik gehört der Piratenbande!`
        : boss.waitsFor === 'castle'
          ? `${boss.name} wartet ab. Er kommt erst, wenn ein Kapitän an Bord seine Bucht zur Burg ausgebaut hat: mit Mauer und Turm.`
          : boss.waitsFor === 'fortress'
            ? `${boss.name} ist bereit für den großen Angriff. Er wartet, bis die Festung auf der Pirateninsel steht. Bis dahin überfällt er weiter Burgen und Häfen.`
            : boss.level >= boss.maxLevel
              ? `${boss.name} sammelt seine Flotte für den großen Angriff auf die Pirateninsel. Baut die Festung aus!`
              : `${boss.name} hat ${boss.level} von ${boss.maxLevel} Überfällen hinter sich. Danach greift er die Pirateninsel an.`;

    const rows = session.ranking.map((entry, index) => {
      const row = make('tr', '', entry.id === session.selfId ? 'self' : '');
      const name = make('td', '', 'rank-name');
      const flag = make('img');
      flag.src = `${FLAGS}/spielerflagge_${playerColorName(entry.look)}.png`;
      flag.alt = '';
      name.append(flag, entry.online ? entry.name : `${entry.name} (nicht an Bord)`);
      const deeds = [
        entry.pirates > 0 ? `${entry.pirates} Piraten` : '',
        entry.treasures > 0 ? `${entry.treasures} Schätze` : '',
        entry.relatives > 0 ? `${entry.relatives} Verwandte` : '',
        entry.galleons > 0 ? `${entry.galleons} Galeonen` : '',
        entry.boss > 0 ? `${entry.boss} mal ${boss.name}` : '',
      ].filter((text) => text !== '');
      row.append(
        make('td', `${index + 1}.`),
        name,
        make('td', String(entry.fame), 'rank-fame'),
        make('td', String(entry.loot)),
        make('td', String(entry.deeds)),
        make('td', String(entry.base)),
        make('td', String(entry.island)),
        make('td', deeds.join(', ') || 'noch keine', 'rank-deeds'),
      );
      return row;
    });
    this.rows.replaceChildren(...rows);
  }
}
