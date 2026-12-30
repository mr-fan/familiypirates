// Szenenbilder: ein großes Bild mit kurzem Text, wenn etwas Besonderes
// passiert ist (Schatz gefunden, Schatzflotte gesichtet, Kaperbrief erhalten).
// Alles ist überspringbar. Das Spiel läuft auf dem Server weiter, deshalb
// schützt er das Schiff so lange.

import type { Say, ScenePicture } from '../../shared/protocol.ts';
import { wantsScene } from './prefs.ts';
import type { Session } from './session.ts';
import { element } from './ui.ts';

export interface Scene {
  picture: ScenePicture;
  title: string;
  text: string;
  /** Wer dazu etwas ruft. */
  say?: Say | undefined;
}

/**
 * Bilder, die schon ein eigenes Spruchband tragen. Dort entfällt die Tafel mit
 * der Überschrift, und der Text steht auf der anderen Seite des Bildes.
 */
const OWN_BANNER: Partial<Record<ScenePicture, 'top' | 'bottom'>> = {
  schatzflotte: 'top',
  piratenangriff: 'bottom',
  sieg: 'bottom',
};

export class ScenePanel {
  /** Wird aufgerufen, sobald eine Szene erscheint (für den Ton). */
  onShow: (scene: Scene) => void = () => {};
  /** Wird aufgerufen, wenn ein Bild zugeht, auch wenn gleich das nächste kommt. */
  onHide: () => void = () => {};
  private readonly panel = element<HTMLDivElement>('scene');
  private readonly card = element<HTMLDivElement>('scene-card');
  private readonly image = element<HTMLImageElement>('scene-image');
  private readonly title = element<HTMLHeadingElement>('scene-title');
  private readonly text = element<HTMLSpanElement>('scene-text');
  private readonly lead = element<HTMLElement>('scene-lead');
  /** Kommen mehrere Szenen kurz nacheinander, warten sie hier. */
  private readonly waiting: Scene[] = [];
  private open = false;
  /** Solange gefochten wird, warten neue Szenen, bis der Kampf vorbei ist. */
  private held = false;

  constructor(session: Session) {
    // Wer im Menü Szenenbilder abgewählt hat, bekommt den Text als gewöhnliche Meldung.
    session.onScene = (scene) => {
      if (wantsScene(scene.picture)) this.show(scene);
      else session.onToast(`${scene.title} ${scene.text}`, scene.say);
    };
    element<HTMLButtonElement>('scene-next').addEventListener('click', () => this.next());
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Zeigt eine Szene. Läuft schon eine, kommt sie danach. */
  show(scene: Scene): void {
    this.waiting.push(scene);
    if (!this.open && !this.held) this.next();
  }

  /** Szenen zurückhalten (true) oder die wartenden jetzt zeigen (false). Eine offene geht dabei zu. */
  hold(held: boolean): void {
    if (held === this.held) return;
    this.held = held;
    if (held ? this.open : this.waiting.length > 0) this.next();
  }

  /** Zeigt die nächste Szene oder schließt das Bild. */
  next(): void {
    const scene = this.held ? undefined : this.waiting.shift();
    if (this.open) this.onHide();
    this.open = scene !== undefined;
    this.panel.hidden = !scene;
    if (!scene) return;
    this.onShow(scene);
    const picture = `assets/szenen/${scene.picture}.jpg`;
    // Kaperbriefe und der Steckbrief sind hochkant: Das Bild steht links, der Text daneben.
    const portrait = scene.picture.startsWith('kaperbrief_') || scene.picture === 'blackbeard';
    this.card.classList.toggle('portrait', portrait);
    this.card.style.backgroundImage = portrait ? 'none' : `url("${picture}")`;
    this.image.hidden = !portrait;
    if (portrait) this.image.src = picture;
    const banner = OWN_BANNER[scene.picture];
    this.card.classList.toggle('own-banner', banner !== undefined);
    this.card.classList.toggle('text-on-top', banner === 'bottom');
    this.title.textContent = scene.title;
    // Ohne eigene Tafel steht die Überschrift fett vor dem Text.
    this.lead.textContent = banner ? `${scene.title} ` : '';
    this.text.textContent = scene.text;
  }
}
