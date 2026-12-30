// Fracht und Schatzkarte in einem Fenster. Oben steht, was an Bord ist:
// Gold, Crew, die Waren im Laderaum und das Lager der eigenen Bucht. So
// sieht man auf einen Blick, ob es für den nächsten Ausbau reicht.
// Darunter die Schatzkarte: drei Teile, die auf die Kapitäne verteilt sind. Das
// Fenster zeigt, wo jedes Teil gerade ist, die Hinweise auf den eigenen
// Teilen und, mit der ganzen Karte, das Ziel. Hier beginnt auch das Rätsel am Schatzort.
// Wie überall zeigt der Client nur an. Wo der Schatz liegt, weiß er erst,
// wenn der Server es mit der ganzen Karte verrät.

import { MAP_PIECES, type LandmarkInfo, type PieceInfo, type PuzzleKind } from '../../shared/protocol.ts';
import type { Session } from './session.ts';
import { amountOf, button, element, make, symbol } from './ui.ts';

const PICTURES = 'assets/piratenspiel/einzeln/PNG/schatz';

/** Was die Taste H am Schatzort tut, je Rätsel. */
const START_TEXT: Record<PuzzleKind, string> = { maze: 'Hineingehen', dig: 'Graben', lock: 'Schloss knacken' };

export class MapPanel {
  private readonly session: Session;
  private readonly panel = element<HTMLDivElement>('map');
  private readonly title = element<HTMLHeadingElement>('map-title');
  private readonly intro = element<HTMLParagraphElement>('map-intro');
  private readonly pieces = element<HTMLDivElement>('map-pieces');
  private readonly goal = element<HTMLParagraphElement>('map-goal');
  private readonly cargoStatus = element<HTMLParagraphElement>('cargo-status');
  private readonly cargoGoods = element<HTMLDivElement>('cargo-goods');
  private readonly cargoStorage = element<HTMLParagraphElement>('cargo-storage');
  private readonly message = element<HTMLParagraphElement>('map-message');
  private readonly openButton = element<HTMLButtonElement>('map-button');
  private readonly openLabel = element<HTMLSpanElement>('map-button-label');
  private readonly hint = element<HTMLDivElement>('dig-hint');
  private readonly hintButton = element<HTMLButtonElement>('dig-hint-button');

  private open = false;
  /** Schatzort, vor dem das eigene Schiff gerade liegt. */
  private nearby: LandmarkInfo | null = null;

  constructor(session: Session) {
    this.session = session;
    this.openButton.addEventListener('click', () => this.toggle());
    element<HTMLButtonElement>('map-close').addEventListener('click', () => this.close());
    this.hintButton.addEventListener('click', () => this.dig());
    session.onYou(() => this.render());
    session.onQuests(() => this.render());
    session.onFailed((text) => {
      if (this.open) this.showMessage(text);
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Erst sichtbar, wenn das Spiel läuft. */
  start(): void {
    this.render();
  }

  /** Taste F (oder K) oder Klick auf den Knopf am Bildrand. */
  toggle(): void {
    if (this.open) {
      this.close();
      return;
    }
    if (this.session.phase !== 'playing') return;
    this.open = true;
    this.panel.hidden = false;
    this.showMessage('');
    this.render();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
  }

  /** Von der Szene in jedem Bild gemeldet: Liegt das Schiff vor einem Schatzort? */
  setNearby(landmark: LandmarkInfo | null): void {
    if (landmark?.id === this.nearby?.id) return;
    this.nearby = landmark;
    this.renderHint();
  }

  /** Taste H vor einem Schatzort. Gibt zurück, ob es hier etwas zu holen gab. */
  dig(): boolean {
    if (!this.nearby || !this.session.you.map.target) return false;
    this.session.dig();
    return true;
  }

  private showMessage(text: string): void {
    this.message.textContent = text;
    this.message.hidden = text === '';
  }

  private mine(): number {
    return this.session.you.map.hints.filter((hint) => hint !== '').length;
  }

  private renderHint(): void {
    const landmark = this.nearby;
    this.hint.hidden = landmark === null;
    if (!landmark) return;
    const target = this.session.you.map.target;
    const complete = target !== null;
    this.hintButton.disabled = !complete;
    this.hintButton.textContent = complete
      ? `${landmark.name}: ${START_TEXT[target.puzzle]} mit Taste H`
      : `${landmark.name}: Hier könnte ein Schatz sein. Dafür brauchst du die ganze Karte.`;
  }

  /** Wo ein Teil gerade ist, in einem Satz. */
  private whereText(piece: PieceInfo): string {
    const session = this.session;
    if (piece.where === 'bottle') return 'Treibt als Flaschenpost im Meer.';
    if (piece.where === 'pirate') return 'Hat ein Pirat an Bord.';
    if (piece.where === 'tavern') {
      const port = session.ports.find((p) => p.id === piece.portId);
      return `Gibt es in der Taverne von ${port?.name ?? '?'} für ${port && session.respected(port.flag) ? session.quests.friendPiecePrice : session.quests.piecePrice} Gold.`;
    }
    return piece.holderId === session.selfId ? 'Hast du.' : `Hat ${piece.holderName ?? '?'}.`;
  }

  /** Was an Bord ist: Gold, Crew, jede Ware mit ihrer Menge, dazu das Lager der eigenen Bucht. */
  private renderCargo(): void {
    const session = this.session;
    const you = session.you;
    const used = Object.values(you.cargo).reduce((sum, amount) => sum + amount, 0);
    this.cargoStatus.textContent = `Gold: ${you.gold}   ·   Laderaum: ${used} von ${you.capacity} Plätzen belegt   ·   Crew: ${you.crew} von ${you.maxCrew}`;
    this.cargoGoods.replaceChildren(
      ...session.goods.map((good) => {
        const amount = amountOf(you.cargo, good.id);
        const box = make('div', '', amount > 0 ? 'cargo-good' : 'cargo-good none');
        box.dataset.good = good.id;
        const icon = symbol(good.symbol);
        if (icon) box.append(icon);
        box.append(make('strong', String(amount)), make('span', good.name));
        return box;
      }),
    );
    const stored = session.goods.map((good) => [amountOf(you.storage, good.id), good.name] as const).filter(([amount]) => amount > 0);
    const storedTotal = stored.reduce((sum, [amount]) => sum + amount, 0);
    this.cargoStorage.hidden = you.storageCapacity < 1;
    this.cargoStorage.textContent =
      stored.length > 0
        ? `Im Lager deiner Bucht: ${stored.map(([amount, name]) => `${amount} ${name}`).join(', ')} (${storedTotal} von ${you.storageCapacity} Plätzen).`
        : `Das Lager deiner Bucht ist leer (${you.storageCapacity} Plätze).`;
  }

  private render(): void {
    const session = this.session;
    const hunt = session.quests.hunt;
    const mine = this.mine();
    // Der Knopf zeigt nur ein Bild. Der Text steht für Vorleseprogramme da und als Hinweis beim Überfahren.
    this.openLabel.textContent = hunt ? `Fracht · Karte ${mine} von ${MAP_PIECES}` : 'Fracht';
    this.openButton.title = hunt ? `Fracht und Schatzkarte (Taste F): ${mine} von ${MAP_PIECES} Kartenteilen` : 'Fracht und Schatzkarte (Taste F)';
    this.openButton.classList.toggle('complete', hunt !== null && mine === MAP_PIECES);
    this.renderHint();
    if (!this.open) return;
    this.renderCargo();

    const family = hunt?.kind === 'family';
    this.title.textContent = family ? 'Hilferuf in drei Teilen' : 'Schatzkarte in drei Teilen';
    if (!hunt) {
      this.intro.textContent = 'Gerade ist keine Karte im Umlauf. Hör dich in den Tavernen um, bald gibt es Neues.';
      this.pieces.replaceChildren();
      this.goal.hidden = true;
      return;
    }
    this.intro.textContent = family
      ? 'Jemand ist gestrandet und hat seinen Hilferuf in drei Teilen losgeschickt. Erst alle drei zusammen zeigen den Ort. Wer ein Teil beisteuert, bekommt seinen Anteil vom Dank.'
      : 'Die Karte ist in drei Teile zerrissen. Erst alle drei zusammen zeigen den Ort. Piratenehre: Wer ein Teil beisteuert, bekommt seinen Anteil vom Schatz.';

    const you = session.you;
    const own = session.sampleShips().find((ship) => ship.id === session.selfId);
    const others = [...session.ships.values()].filter((ship) => ship.kind === 'player' && ship.id !== session.selfId);
    const cards = hunt.pieces.map((piece, index) => {
      const card = make('div', '', 'map-piece');
      card.dataset.piece = String(index);
      const hasIt = piece.where === 'player' && piece.holderId === session.selfId;
      const image = make('img', '', hasIt ? '' : 'missing');
      image.src = `${PICTURES}/kartenteil_${index + 1}.png`;
      image.alt = '';
      card.append(image, make('strong', `Teil ${index + 1}`), make('p', this.whereText(piece), 'map-where'));
      if (!hasIt) return card;

      card.classList.add('mine');
      card.append(make('p', you.map.hints[index] ?? '', 'map-hint'));
      // Weitergeben geht nur, wenn der andere Kapitän in der Nähe ist. Der Server prüft das noch einmal.
      for (const other of others) {
        const state = session.sampleShips().find((ship) => ship.id === other.id);
        const near = own && state ? Math.hypot(state.x - own.x, state.y - own.y) <= session.quests.giveRange : false;
        const give = button(near ? `An ${other.name} geben` : `${other.name} ist zu weit weg`, near, () => {
          this.showMessage('');
          session.givePiece(index, other.id);
        });
        give.dataset.to = String(other.id);
        card.append(give);
      }
      return card;
    });
    this.pieces.replaceChildren(...cards);

    const target = you.map.target;
    this.goal.hidden = false;
    this.goal.classList.toggle('complete', target !== null);
    this.goal.textContent = target
      ? `Die Karte ist vollständig! Das rote Kreuz auf der Seekarte zeigt den Ort: ${target.name}. Fahr hin, dort wartet ein Rätsel: ${START_TEXT[target.puzzle]} mit Taste H.`
      : mine > 0
        ? 'Dir fehlen noch Teile. Triff dich auf See mit den anderen Kapitänen: Liegen eure Schiffe nah beieinander, könnt ihr Teile weitergeben. Verkaufen kannst du ein Teil in jeder Taverne.'
        : 'Du hast noch kein Teil. In den Tavernen hört man, wo die Teile zu finden sind.';
  }
}
