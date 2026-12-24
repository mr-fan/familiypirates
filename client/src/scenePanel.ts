// Szenenbilder: ein großes Bild mit kurzem Text, wenn etwas Besonderes
// passiert ist (Schatz gefunden, Verwandte gerettet). Alles ist überspringbar.
// Das Spiel läuft auf dem Server weiter, deshalb schützt er das Schiff so lange.

import type { SceneMsg } from '../../shared/protocol.ts';
import type { Session } from './session.ts';
import { element } from './ui.ts';

export class ScenePanel {
  private readonly panel = element<HTMLDivElement>('scene');
  private readonly card = element<HTMLDivElement>('scene-card');
  private readonly title = element<HTMLHeadingElement>('scene-title');
  private readonly text = element<HTMLParagraphElement>('scene-text');
  /** Kommen mehrere Szenen kurz nacheinander, warten sie hier. */
  private readonly waiting: SceneMsg[] = [];
  private open = false;

  constructor(session: Session) {
    session.onScene = (scene) => {
      this.waiting.push(scene);
      if (!this.open) this.next();
    };
    element<HTMLButtonElement>('scene-next').addEventListener('click', () => this.next());
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Zeigt die nächste Szene oder schließt das Bild. */
  next(): void {
    const scene = this.waiting.shift();
    this.open = scene !== undefined;
    this.panel.hidden = !scene;
    if (!scene) return;
    this.card.style.backgroundImage = `url("assets/szenen/${scene.picture}.jpg")`;
    this.title.textContent = scene.title;
    this.text.textContent = scene.text;
  }
}
