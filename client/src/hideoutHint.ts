// Der Hinweis vor einem Versteck: Wem es gehört, und ob man es beanspruchen kann.
// Ob es klappt, entscheidet der Server. Hier wird nur passend beschriftet.

import type { HideoutInfo } from '../../shared/protocol.ts';
import type { Session } from './session.ts';
import { canPay, costText, element } from './ui.ts';

export class HideoutHint {
  private readonly session: Session;
  private readonly hint = element<HTMLDivElement>('hideout-hint');
  private readonly button = element<HTMLButtonElement>('hideout-hint-button');
  private nearby: HideoutInfo | null = null;
  private shown = '';

  constructor(session: Session) {
    this.session = session;
    this.button.addEventListener('click', () => this.claim());
    session.onYou(() => this.render());
  }

  /** Von der Szene in jedem Bild gemeldet: Liegt das Schiff im Becken eines Verstecks? */
  setNearby(hideout: HideoutInfo | null): void {
    this.nearby = hideout;
    this.render();
  }

  /** Taste H im Becken eines freien Verstecks. Gibt zurück, ob es hier etwas zu beanspruchen gab. */
  claim(): boolean {
    if (!this.nearby || this.nearby.ownerId !== 0) return false;
    this.session.claim();
    return true;
  }

  private render(): void {
    const hideout = this.nearby;
    const session = this.session;
    let text = '';
    let enabled = false;
    if (hideout) {
      const you = session.you;
      const rules = session.hideoutRules;
      if (hideout.ownerId === session.selfId) text = `Dein Versteck ${hideout.name}: Hier bist du sicher, und dein Schiff wird repariert.`;
      else if (hideout.ownerId !== 0) text = `${hideout.name}, das Versteck von ${hideout.ownerName}: Hier bist du sicher.`;
      else if (you.maxHideouts < 1) text = `Versteck ${hideout.name}: Zum Beanspruchen brauchst du in deiner Bucht ein Haupthaus der Stufe ${rules.minMainHouse}.`;
      else if (you.hideouts.length >= you.maxHideouts) text = `Versteck ${hideout.name}: Für ein weiteres Versteck musst du dein Haupthaus ausbauen.`;
      else {
        enabled = canPay(you, rules.cost);
        text = enabled
          ? `Versteck ${hideout.name}: beanspruchen mit Taste H (${costText(rules.cost, session.goods)})`
          : `Versteck ${hideout.name}: Zum Beanspruchen brauchst du ${costText(rules.cost, session.goods)} an Bord.`;
      }
    }
    const key = `${text}|${enabled}`;
    if (key === this.shown) return;
    this.shown = key;
    this.hint.hidden = text === '';
    this.button.textContent = text;
    this.button.disabled = !enabled;
  }
}
