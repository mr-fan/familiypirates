// Die Hafenansicht: Wer in einem Hafenbecken liegt, kann an Land gehen.
// Zuerst kommt das Bild der Stadt. Schilder im Bild führen zum Hafen, in die
// Taverne und zum Gouverneur. In jedem Raum klappt erst ein Klick auf das
// passende Schild die Tafel auf (Werft, Handelsposten, Crew ...). So bleibt
// das Bild frei, bis man etwas tun will.
// Das Fenster zeigt nur an und schickt Wünsche an den Server. Ob etwas
// klappt und was es kostet, entscheidet der Server.

import type { Ambience, Sound } from './sound.ts';
import { priceTip } from './helpText.ts';
import type { Nation, PortInfo, RescueOffer, ScenePicture, TradeAction } from '../../shared/protocol.ts';
import { renderContracts, renderRescue } from './contractBoard.ts';
import type { ScenePanel } from './scenePanel.ts';
import type { Session } from './session.ts';
import { rules, stakeButtons, stakeText } from './cardArt.ts';
import { colorOf } from './shipArt.ts';
import { amountOf, buildRow, button, canPay, costText, element, make, shipPicture, spotButton, symbol, type Spot } from './ui.ts';
import { currentTasks, landFile, LAND_LINES, storyLine, taskFile, taskTexts } from './voiceLines.ts';

const AMOUNTS = [1, 5, 10];
const SCENES = 'assets/szenen';

type Room = 'overview' | 'harbor' | 'tavern' | 'governor' | 'king';
/** Tafeln, die über dem Bild aufklappen. */
type Board = 'yard' | 'trade' | 'crew' | 'rumours' | 'audience' | 'contracts' | 'tasks' | 'island' | 'cards' | 'rescue';

/** Bild je Raum. Der Überblick nimmt das Stadtbild des Hafens. */
const ROOM_PICTURE: Partial<Record<Room, string>> = {
  harbor: `${SCENES}/hafen.jpg`,
  tavern: `${SCENES}/taverne.jpg`,
  governor: `${SCENES}/gouverneur.jpg`,
  king: `${SCENES}/piratenkoenig.jpg`,
};

/** Ein Schild führt entweder in einen Raum oder klappt eine Tafel auf. */
interface PortSpot extends Spot {
  room?: Room;
  board?: Board;
}

/**
 * Wo die Schilder im Stadtbild sitzen. Die Bilder der vier Nationen sind
 * gleich aufgebaut, das Piratennest sieht anders aus.
 */
const TOWN_SPOTS: Record<'nation' | 'piratennest', Record<'harbor' | 'tavern' | 'governor' | 'island', [number, number]>> = {
  nation: { harbor: [63, 55], tavern: [85, 62], governor: [34, 19], island: [22, 66] },
  piratennest: { harbor: [50, 62], tavern: [82, 67], governor: [18, 24], island: [15, 70] },
};

/** Schilder in den Räumen: Sie sitzen auf der passenden Stelle im Bild. */
const ROOM_SPOTS: Record<Exclude<Room, 'overview'>, PortSpot[]> = {
  harbor: [
    { id: 'open-yard', label: 'Werft', symbol: 'reparatur', x: 22, y: 46, board: 'yard' },
    { id: 'open-trade', label: 'Handelsposten', symbol: 'handel', x: 82, y: 36, board: 'trade' },
  ],
  tavern: [
    { id: 'open-crew', label: 'Crew anheuern', symbol: 'crew', x: 38, y: 44, board: 'crew' },
    { id: 'open-rumours', label: 'Gerüchte', symbol: 'fernrohr', x: 70, y: 76, board: 'rumours' },
    { id: 'open-cards', label: 'Kartentisch', symbol: 'piratenkoenig', x: 57, y: 88, board: 'cards' },
  ],
  governor: [
    { id: 'open-audience', label: 'Gouverneur', symbol: 'ruhm', x: 29, y: 40, board: 'audience' },
    { id: 'open-contracts', label: 'Aufträge', symbol: 'karte', x: 49, y: 60, board: 'contracts' },
  ],
  // Im Piratennest empfangen Piratenkönig und Piratenkönigin. Ein Gesandter
  // des französischen Gouverneurs stellt dort Kaperbriefe aus.
  king: [
    { id: 'open-tasks', label: 'Aufgaben der Bande', symbol: 'piratenkoenig', x: 37, y: 44, board: 'tasks' },
    { id: 'open-audience', label: 'Kaperbrief', symbol: 'angriff', x: 67, y: 58, board: 'audience' },
    { id: 'open-contracts', label: 'Aufträge', symbol: 'karte', x: 16, y: 72, board: 'contracts' },
  ],
};

/** Wo das Schild „Sonderauftrag!“ sitzt, wenn dort gerade jemand Hilfe braucht. */
const RESCUE_SPOTS: Partial<Record<Room, [number, number]>> = { harbor: [58, 60], governor: [68, 40], king: [50, 24] };

export class PortPanel {
  private readonly session: Session;
  private readonly scenes: ScenePanel;
  private readonly hint = element<HTMLDivElement>('port-hint');
  private readonly hintButton = element<HTMLButtonElement>('port-hint-button');
  private readonly panel = element<HTMLDivElement>('port');
  private readonly card = element<HTMLDivElement>('port-card');
  private readonly title = element<HTMLHeadingElement>('port-title');
  private readonly nation = element<HTMLParagraphElement>('port-nation');
  private readonly info = element<HTMLParagraphElement>('port-info');
  private readonly spots = element<HTMLDivElement>('port-spots');
  private readonly boards: Record<Board, HTMLElement> = {
    yard: element('port-yard'),
    trade: element('port-harbor'),
    crew: element('port-tavern'),
    rumours: element('port-rumours'),
    audience: element('port-governor'),
    contracts: element('port-contracts'),
    tasks: element('port-tasks'),
    island: element('port-island'),
    cards: element('port-cards'),
    rescue: element('port-rescue'),
  };
  private readonly backButton = element<HTMLButtonElement>('port-back');
  private readonly message = element<HTMLParagraphElement>('port-message');
  private readonly status = element<HTMLParagraphElement>('trade-status');
  private readonly amounts = element<HTMLSpanElement>('trade-amounts');
  private readonly rows = element<HTMLTableSectionElement>('trade-rows');
  private readonly yard = element<HTMLDivElement>('yard-rows');
  private readonly crew = element<HTMLDivElement>('tavern-crew');
  private readonly rumourList = element<HTMLDivElement>('rumour-list');
  private readonly taskList = element<HTMLDivElement>('task-list');
  private readonly governorText = element<HTMLParagraphElement>('governor-text');
  private readonly governorTitle = element<HTMLHeadingElement>('governor-title');
  private readonly governorBox = element<HTMLDivElement>('governor-box');
  private readonly contractBox = element<HTMLDivElement>('contract-box');
  private readonly islandBox = element<HTMLDivElement>('island-box');
  private readonly rescueBox = element<HTMLDivElement>('rescue-box');
  private readonly cardBox = element<HTMLDivElement>('card-box');
  /** Um wie viel Gold man am Kartentisch spielen möchte. */
  private stake = 0;

  /** Hafen, in dessen Becken das eigene Schiff gerade liegt. */
  private nearby: PortInfo | null = null;
  /** Hafen, dessen Ansicht offen ist. */
  private open: PortInfo | null = null;
  private room: Room = 'overview';
  /** Tafeln, die gerade aufgeklappt sind. */
  private readonly shown = new Set<Board>();
  private amount = 1;
  private readonly sound: Sound;
  /** Welcher Satz einer Sorte als Nächstes dran ist, damit sich niemand gleich wiederholt. */
  private readonly turns = new Map<string, number>();
  /** Welche Tafeln seit dem Anlegen schon jemand angesagt hat. */
  private readonly announced = new Set<string>();

  constructor(session: Session, scenes: ScenePanel, sound: Sound) {
    this.session = session;
    this.scenes = scenes;
    this.sound = sound;
    this.hintButton.addEventListener('click', () => this.toggle());
    element<HTMLButtonElement>('port-leave').addEventListener('click', () => this.close());
    this.backButton.addEventListener('click', () => this.enter('overview'));
    for (const [board, node] of Object.entries(this.boards) as [Board, HTMLElement][]) {
      node.querySelector('.panel-close')?.addEventListener('click', () => this.setBoard(board, false));
    }

    for (const amount of AMOUNTS) {
      this.amounts.append(
        button(String(amount), true, () => {
          this.amount = amount;
          this.render();
        }),
      );
    }

    session.onYou(() => {
      this.showMessage('');
      this.render();
    });
    session.onIsland(() => this.render());
    session.onQuests(() => this.render());
    session.onBoss(() => this.render());
    session.onCardTables(() => this.render());
    session.onFailed((text) => {
      if (this.open) this.showMessage(text);
    });
  }

  get isOpen(): boolean {
    return this.open !== null;
  }

  /** Wo der Kapitän gerade an Land ist. Danach richtet sich die Musik. */
  /** Welches Hintergrundgeräusch zum Raum passt, in dem der Spieler gerade steht. */
  get ambience(): Ambience | null {
    if (!this.open) return null;
    if (this.room === 'overview') return 'town';
    if (this.room === 'harbor') return 'harbor';
    if (this.room === 'governor') return 'governor';
    // Der Empfang im Piratennest klingt wie die Taverne: Dort sitzen dieselben Leute.
    return 'tavern';
  }

  get place(): 'port' | 'tavern' | null {
    if (!this.open) return null;
    return this.room === 'tavern' ? 'tavern' : 'port';
  }

  /** Von der Szene in jedem Bild gemeldet: Welcher Hafen ist in Reichweite? */
  setNearby(port: PortInfo | null): void {
    if (port?.id === this.nearby?.id) return;
    this.nearby = port;
    // Treibt das Schiff aus dem Hafenbecken, schließt sich die Ansicht.
    if (this.open && this.open.id !== port?.id) this.close();
    this.renderHint();
  }

  /** Taste H oder Klick auf den Hinweis. Gibt zurück, ob es hier etwas zu öffnen oder schließen gab. */
  toggle(): boolean {
    if (this.open) {
      this.close();
      return true;
    }
    if (this.nearby && this.session.phase === 'playing') {
      this.show(this.nearby);
      return true;
    }
    return false;
  }

  /** Taste Esc: erst die Tafeln zuklappen, dann aus dem Raum zurück zur Stadt, dann aufs Schiff. */
  back(): void {
    if (!this.open) return;
    if (this.shown.size > 0) {
      if (this.shown.has('tasks')) this.sound.hush();
      this.shown.clear();
      this.showMessage('');
      this.render();
    } else if (this.room === 'overview') this.close();
    else this.enter('overview');
  }

  close(): void {
    if (!this.open) return;
    this.open = null;
    this.sound.hush();
    this.panel.hidden = true;
    this.renderHint();
  }

  private show(port: PortInfo): void {
    this.open = port;
    this.announced.clear();
    // Im Hafen wird angelegt: Segel runter, damit das Schiff nicht davonfährt.
    this.session.dropSails();
    this.title.textContent = port.name;
    this.nation.textContent = `${port.nation} · Anfang des 18. Jahrhunderts`;
    this.info.textContent = port.info;
    this.panel.hidden = false;
    this.enter('overview');
    this.renderHint();
  }

  private enter(room: Room): void {
    const port = this.open;
    if (!port) return;
    this.room = room;
    this.shown.clear();
    const picture = ROOM_PICTURE[room] ?? `${SCENES}/stadt_${port.view}.jpg`;
    this.card.style.backgroundImage = `url("${picture}")`;
    this.backButton.hidden = room === 'overview';
    this.showMessage('');
    this.render();
    this.sound.hush();
    this.greet(port, room);
  }

  // -------------------------------------------------------------------------
  // Stimmen: Wer hier wohnt, redet mit dem Kapitän (Texte in voiceLines.ts)
  // -------------------------------------------------------------------------

  /** Lässt jemanden einen Satz der Sorte sagen, reihum. Beim ersten Mal fängt es irgendwo an. */
  private talk<V extends keyof typeof LAND_LINES>(voice: V, kind: keyof (typeof LAND_LINES)[V] & string): void {
    const lines = (LAND_LINES[voice] as Record<string, string[]>)[kind] ?? [];
    if (lines.length === 0) return;
    const key = `${voice}/${kind}`;
    const index = (this.turns.get(key) ?? Math.floor(Math.random() * lines.length)) % lines.length;
    this.turns.set(key, index + 1);
    this.sound.speak(landFile(voice, kind, index));
  }

  private greet(port: PortInfo, room: Room): void {
    if (room === 'tavern') this.talk('wirt', 'gruss');
    else if (room === 'king') this.talk('piratenkoenig', 'gruss');
    else if (room === 'governor') this.talk('gouverneur', this.session.you.reputation[port.flag] < 0 ? 'feind' : this.session.respected(port.flag) ? 'freund' : 'gruss');
  }

  /** Zu jeder Tafel ein Satz, aber nur beim ersten Aufklappen seit dem Anlegen. */
  private announce(port: PortInfo, board: Board): void {
    if (this.announced.has(`${this.room}/${board}`)) return;
    this.announced.add(`${this.room}/${board}`);
    const session = this.session;
    const { you, quests } = session;
    if (board === 'rescue') {
      const offer = this.rescueHere(port);
      const [who, kind] = offer?.source === 'familie' ? ['piratenkoenig', 'entfuehrt'] : offer?.source === 'gouverneur' ? ['gouverneur', `entfuehrt_${offer.victim}`] : ['haendlerin', 'entfuehrt'];
      const line = storyLine(who as string, kind as string, 0);
      if (offer && line) this.sound.speak(line.file);
    } else if (board === 'cards') {
      const line = storyLine('wirt', 'karten_tafel', 0);
      if (line) this.sound.speak(line.file);
    } else if (board === 'yard') this.talk('schiffsbauer', 'gruss');
    else if (board === 'trade') {
      const wanted = quests.market.some((offer) => offer.kind === 'wanted' && offer.portId === port.id);
      this.talk('haendlerin', session.boss.closedPorts.includes(port.id) ? 'zu' : wanted ? 'gesucht' : session.respected(port.flag) ? 'freund' : 'gruss');
    } else if (board === 'crew') {
      if (you.crew < you.maxCrew) this.talk('wirt', 'crew');
    } else if (board === 'rumours') {
      const piece = quests.hunt?.pieces.some((one) => one.where === 'tavern' && one.portId === port.id);
      this.talk('wirt', piece ? (session.respected(port.flag) ? 'karte_freund' : 'karte') : quests.rumours.length > 0 ? 'geruechte' : 'nichts');
    } else if (board === 'audience') {
      if (you.reputation[port.flag] < 0) this.talk('gouverneur', 'spende');
      else if (session.respected(port.flag) && you.news.ready.includes(port.flag)) this.talk('gouverneur', 'neuigkeit');
    } else if (board === 'contracts') this.talk(this.room === 'king' ? 'piratenkoenig' : 'gouverneur', you.contract ? 'laeuft' : 'auftrag');
    else if (board === 'tasks') {
      // Die Piratenkönigin liest die ganze Tafel vor.
      const [first, ...rest] = currentTasks(quests, session.boss, session.island).map(taskFile);
      if (first !== undefined) this.sound.speak(first, rest);
    }
  }

  private setBoard(board: Board, show: boolean): void {
    if (show) this.shown.add(board);
    else this.shown.delete(board);
    this.showMessage('');
    this.render();
    if (show && this.open) this.announce(this.open, board);
    // Wer die Aufgaben zuklappt, will sie nicht weiter vorgelesen bekommen.
    else if (board === 'tasks') this.sound.hush();
  }

  /** Bittet in diesem Raum gerade jemand um Hilfe? Im Überblick zählt der Raum, zu dem das Schild führt. */
  private rescueHere(port: PortInfo, room = this.room): RescueOffer | undefined {
    const source = room === 'king' ? 'familie' : room === 'governor' ? 'gouverneur' : room === 'harbor' ? 'haendler' : '';
    return this.session.you.rescueOffers.find((offer) => offer.portId === port.id && offer.source === source);
  }

  /** Die Schilder des Raums, in dem man gerade steht. */
  private spotsHere(port: PortInfo): PortSpot[] {
    if (this.room !== 'overview') {
      const spots = ROOM_SPOTS[this.room].filter((spot) => spot.board !== 'audience' || port.governor || port.letters);
      const at = RESCUE_SPOTS[this.room];
      if (at && this.rescueHere(port)) spots.push({ id: 'open-rescue', label: 'Sonderauftrag!', symbol: 'gefahr', x: at[0], y: at[1], board: 'rescue' });
      return spots;
    }
    const at = TOWN_SPOTS[port.view === 'piratennest' ? 'piratennest' : 'nation'];
    const spots: PortSpot[] = [
      { id: 'go-harbor', label: 'Hafen', symbol: 'anker', x: at.harbor[0], y: at.harbor[1], room: 'harbor' },
      { id: 'go-tavern', label: 'Taverne', symbol: 'rum', x: at.tavern[0], y: at.tavern[1], room: 'tavern' },
    ];
    if (port.governor) {
      spots.push({ id: 'go-governor', label: 'Gouverneur', symbol: 'ruhm', x: at.governor[0], y: at.governor[1], room: 'governor' });
    } else if (port.view === 'piratennest') {
      spots.push({ id: 'go-king', label: 'Piratenkönig', symbol: 'piratenkoenig', x: at.governor[0], y: at.governor[1], room: 'king' });
    }
    if (this.session.island?.portId === port.id) {
      spots.push({ id: 'go-island', label: 'Festung der Piratenbande', symbol: 'verteidigung', x: at.island[0], y: at.island[1], board: 'island' });
    }
    return spots;
  }

  private showMessage(text: string): void {
    this.message.textContent = text;
    this.message.hidden = text === '';
  }

  private renderHint(): void {
    const show = this.nearby !== null && this.open === null;
    this.hint.hidden = !show;
    if (show && this.nearby) {
      this.hintButton.textContent = `${this.nearby.name} (${this.nearby.nation}): An Land gehen mit Taste H`;
    }
  }

  private render(): void {
    const port = this.open;
    if (!port) return;
    // Schilder: Ist die Tafel eines Schilds offen, verschwindet es so lange.
    this.spots.replaceChildren(
      ...this.spotsHere(port)
        .filter((spot) => !spot.board || !this.shown.has(spot.board))
        .map((spot) =>
          spotButton({ ...spot, label: this.spotLabel(spot, port) }, () => {
            if (spot.room) this.enter(spot.room);
            else if (spot.board) this.setBoard(spot.board, true);
          }),
        ),
    );
    // Angenommen oder an jemand anderen vergeben: Dann geht die Tafel zu.
    if (this.shown.has('rescue') && !this.rescueHere(port)) this.shown.delete('rescue');
    for (const [board, node] of Object.entries(this.boards) as [Board, HTMLElement][]) node.hidden = !this.shown.has(board);
    // Der Satz über die Stadt steht nur im Überblick und macht Platz, wenn eine Tafel offen ist.
    this.info.hidden = this.room !== 'overview' || this.shown.size > 0;

    if (this.shown.has('trade')) this.renderTrade(port);
    if (this.shown.has('yard')) this.renderYard();
    if (this.shown.has('crew')) this.renderTavern();
    if (this.shown.has('rumours')) this.renderRumours(port);
    if (this.shown.has('audience')) this.renderGovernor(port);
    if (this.shown.has('contracts')) renderContracts(this.contractBox, this.session, port);
    if (this.shown.has('tasks')) this.renderTasks();
    if (this.shown.has('island')) this.renderIsland();
    if (this.shown.has('cards')) this.renderCards(port);
    if (this.shown.has('rescue')) {
      const offer = this.rescueHere(port);
      if (offer) renderRescue(this.rescueBox, this.session, offer);
    }
  }

  /** Wird jemand vermisst, hat der Gouverneur etwas zu erzählen oder sitzt jemand am Kartentisch, steht es auf dem Schild. */
  private spotLabel(spot: PortSpot, port: PortInfo): string {
    if (spot.room && this.rescueHere(port, spot.room)) return `${spot.label}: Sonderauftrag!`;
    if (spot.id === 'open-audience' && this.session.you.news.ready.includes(port.flag)) return `${spot.label}: Neuigkeiten!`;
    const names = this.session.cardTables.find((table) => table.portId === port.id)?.names ?? [];
    if (names.length > 0 && (spot.board === 'cards' || spot.room === 'tavern')) return `${spot.label}: ${names.join(', ')} spielt Karten`.replace(/, ([^,]*) spielt/, ' und $1 spielen');
    return spot.label;
  }

  // -------------------------------------------------------------------------
  // Taverne: der Kartentisch. Gespielt wird im eigenen Fenster (cardPanel.ts).
  // -------------------------------------------------------------------------

  private renderCards(port: PortInfo): void {
    const session = this.session;
    const table = session.cardTables.find((one) => one.portId === port.id);
    const nodes: HTMLElement[] = [rules()];
    const sit = (label: string, enabled = true): void => {
      const node = button(label, enabled, () => session.cards({ action: 'sit', stake: this.stake }));
      node.classList.add('fence-next');
      nodes.push(node);
    };
    if (!table) {
      nodes.push(make('p', 'Um wie viel möchtest du spielen? Der Verlierer zahlt es dem Gewinner.', 'card-ask'));
      if (session.you.gold < this.stake) this.stake = 0;
      nodes.push(
        stakeButtons(session.cardStakes, this.stake, session.you.gold, (stake) => {
          this.stake = stake;
          this.render();
        }),
      );
      sit('An den Tisch setzen');
    } else if (session.selfId !== null && table.players.includes(session.selfId)) sit('Zurück an den Tisch');
    else {
      const names = table.names.join(' und ');
      nodes.push(make('p', `${names} ${table.names.length > 1 ? 'sitzen' : 'sitzt'} schon am Tisch. Einsatz: ${stakeText(table.stake)}.${table.playing ? ' Gerade läuft eine Runde, gleich kannst du einsteigen.' : ''}`, 'card-ask'));
      sit('Dazusetzen', !table.playing && session.you.gold >= table.stake);
      if (session.you.gold < table.stake) nodes.push(make('p', 'Dafür reicht dein Gold nicht. Bitte um einen kleineren Einsatz.'));
    }
    this.cardBox.replaceChildren(...nodes);
  }

  // -------------------------------------------------------------------------
  // Hafen: Handelsposten und Werft
  // -------------------------------------------------------------------------

  private trade(port: PortInfo, good: string, action: TradeAction): void {
    this.showMessage('');
    this.session.trade(port.id, good, action, this.amount);
  }

  private renderTrade(port: PortInfo): void {
    const { gold, cargo, capacity } = this.session.you;
    const used = Object.values(cargo).reduce((sum, n) => sum + n, 0);

    // Hat der böse Pirat den Hafen geplündert, ist der Handelsposten eine Weile zu.
    const closed = this.session.boss.closedPorts.includes(port.id);
    this.status.textContent = closed
      ? `${this.session.boss.name} hat den Hafen geplündert. Der Handelsposten öffnet bald wieder.`
      : `Dein Gold: ${gold}   ·   Laderaum: ${used} von ${capacity}${this.session.respected(port.flag) ? '   ·   ★ Du bist hier geachtet: bessere Preise' : ''}`;
    [...this.amounts.querySelectorAll('button')].forEach((node, index) => {
      node.classList.toggle('active', AMOUNTS[index] === this.amount);
    });

    const rows: HTMLTableRowElement[] = [];
    for (const good of this.session.goods) {
      // Der Preis, der gerade für diesen Kapitän gilt.
      const price = this.session.priceAt(port, good.id);
      if (!price) continue;
      const owned = amountOf(cargo, good.id);
      const tr = make('tr');
      tr.dataset.good = good.id;
      const offer = this.session.offerAt(port, good.id)?.kind;
      if (offer) tr.classList.add(offer);
      const buy = make('td');
      // Was die Stadt dringend sucht, hat sie nicht zu verkaufen.
      if (offer === 'wanted') buy.append(button('Ausverkauft', false, () => {}));
      else buy.append(button(`Kaufen für ${price.buy}`, !closed && gold >= price.buy && used < capacity, () => this.trade(port, good.id, 'buy')));
      const sell = make('td');
      sell.append(button(`Verkaufen für ${price.sell}`, !closed && owned > 0, () => this.trade(port, good.id, 'sell')));
      const name = make('td', '', 'good');
      const icon = symbol(good.symbol);
      if (icon) name.append(icon);
      name.append(good.name);
      // Was das Preisbuch aus den anderen besuchten Häfen weiß.
      const tip = priceTip(this.session.ports, this.session.you.visited, port, good.id, (one, id) => (one === port ? price : this.session.bookPrice(one, id)));
      const hint = make('td', '', 'tip');
      if (tip.buy) hint.append(make('small', `billiger: ${tip.buy.port} ${tip.buy.price}`));
      if (tip.sell) hint.append(make('small', `bringt mehr: ${tip.sell.port} ${tip.sell.price}`));
      if (!tip.buy && !tip.sell) hint.append(make('small', this.session.you.visited.length > 1 ? 'hier am besten' : 'noch kein Vergleich'));
      tr.append(name, make('td', String(owned), 'owned'), buy, sell, hint);
      rows.push(tr);
    }
    this.rows.replaceChildren(...rows);
  }

  /** Ein Schiff zum Kaufen: Bild, Werte, Preis und Knopf. */
  private shipRow(offer: Session['shipyard'][number]): HTMLElement {
    const you = this.session.you;
    const self = this.session.ships.get(this.session.selfId);
    const color = self ? colorOf(self) : { name: 'rot', kenney: 3 };
    const row = make('div', '', 'build-row ship-row');
    row.dataset.ship = offer.id;
    const image = make('img', '', 'ship-picture');
    image.src = shipPicture(offer.model, color.name, color.kenney);
    image.alt = '';
    const body = make('div', '', 'build-body');
    const head = make('div', '', 'build-head');
    head.append(make('strong', offer.name));
    const stats = `Rumpf ${offer.hull} · ${offer.cannons} Kanonen je Seite · Laderaum ${offer.cargo} · Crew ${offer.crew}`;
    body.append(head, make('p', `${offer.text} ${stats}`, 'build-text'));

    const foot = make('div', '', 'build-foot');
    const yard = amountOf(you.buildings, 'werft');
    if (you.shipType === offer.id) {
      foot.append(make('span', 'Dein Schiff', 'build-done'));
    } else {
      const blocked = yard < offer.needsYard ? `Braucht die Werft in deiner Bucht auf Stufe ${offer.needsYard}` : '';
      const affordable = canPay(you, offer.price);
      foot.append(make('span', blocked || costText(offer.price, this.session.goods), blocked || !affordable ? 'build-cost missing' : 'build-cost'));
      foot.append(
        button('Kaufen', !blocked && affordable, () => {
          this.showMessage('');
          this.session.buyShip(offer.id);
        }),
      );
    }
    body.append(foot);
    row.append(image, body);
    return row;
  }

  /** Werft: ein größeres Schiff kaufen und das Schiff verbessern. Beides hängt an der Werft in der eigenen Bucht. */
  private renderYard(): void {
    const you = this.session.you;
    const ships = this.session.shipyard.map((offer) => this.shipRow(offer));
    const rows = this.session.upgrades.map((option) => {
      const level = amountOf(you.upgrades, option.id);
      const blocked =
        level < option.levels.length && level + 1 > you.maxUpgradeLevel
          ? `Braucht die Werft in deiner Bucht auf Stufe ${level}`
          : '';
      return buildRow(option, level, you, this.session.goods, blocked, () => {
        this.showMessage('');
        this.session.upgradeShip(option.id);
      });
    });
    this.yard.replaceChildren(make('h4', 'Schiffe'), ...ships, make('h4', 'Ausbau'), ...rows);
  }

  // -------------------------------------------------------------------------
  // Taverne: Crew anheuern
  // -------------------------------------------------------------------------

  private renderTavern(): void {
    const { crew, maxCrew, gold } = this.session.you;
    const price = this.session.hirePrice;
    const missing = maxCrew - crew;
    const hire = (amount: number): void => {
      this.showMessage('');
      this.session.hire(amount);
    };
    const status = make('p', `Deine Crew: ${crew} von ${maxCrew} Matrosen   ·   Dein Gold: ${gold}`, 'crew-status');
    const why = make(
      'p',
      missing > 0
        ? 'Mit voller Crew laden deine Kanonen am schnellsten nach.'
        : 'Deine Crew ist vollzählig. Mehr Platz gibt es mit einer Taverne in deiner Bucht.',
    );
    const buttons = make('div', '', 'crew-buttons');
    buttons.append(
      button(`1 Matrose für ${price} Gold`, missing > 0 && gold >= price, () => hire(1)),
      button(
        missing > 1 ? `Alle ${missing} für ${missing * price} Gold` : 'Alle anheuern',
        missing > 1 && gold >= price,
        () => hire(missing),
      ),
    );
    this.crew.replaceChildren(status, why, buttons);
  }

  // -------------------------------------------------------------------------
  // Gerüchte, Gouverneur und die Aufgaben der Bande
  // -------------------------------------------------------------------------

  /** Taverne: Was man sich erzählt, und der Handel mit Kartenteilen. */
  private renderRumours(port: PortInfo): void {
    const session = this.session;
    const quests = session.quests;
    const list = make('ul', '', 'rumours');
    const rumours = quests.rumours.length > 0 ? quests.rumours : ['Heute gibt es nichts Neues. Komm später wieder.'];
    for (const rumour of rumours) list.append(make('li', rumour));
    const nodes: HTMLElement[] = [list];

    const pieces = quests.hunt?.pieces ?? [];
    if (pieces.some((piece) => piece.where === 'tavern' && piece.portId === port.id)) {
      const offer = make('div', '', 'piece-offer');
      offer.dataset.offer = 'buy';
      const friend = session.respected(port.flag);
      const piecePrice = friend ? quests.friendPiecePrice : quests.piecePrice;
      offer.append(make('span', `Der Wirt flüstert: „Ich hätte da ein Stück einer alten Karte …${friend ? ' Für dich zum halben Preis!' : ''}“`));
      offer.append(
        button(`Kaufen für ${piecePrice} Gold`, session.you.gold >= piecePrice, () => {
          this.showMessage('');
          session.buyPiece();
        }),
      );
      nodes.push(offer);
    }
    pieces.forEach((piece, index) => {
      if (piece.where !== 'player' || piece.holderId !== session.selfId) return;
      const offer = make('div', '', 'piece-offer');
      offer.dataset.offer = 'sell';
      offer.append(make('span', `Dein Kartenteil ${index + 1}: Wer verkauft, teilt später nicht mit.`));
      offer.append(
        button(`Verkaufen für ${quests.pieceSellPrice} Gold`, true, () => {
          this.showMessage('');
          session.sellPiece(index);
        }),
      );
      nodes.push(offer);
    });
    this.rumourList.replaceChildren(...nodes);
  }

  /** Wie das Ansehen in Worten heißt. */
  private standing(value: number): { text: string; kind: string } {
    if (value < 0) return { text: `${value} · feindlich`, kind: 'bad' };
    if (value >= this.session.diplomacy.allyAt) return { text: `+${value} · verbündet`, kind: 'good' };
    if (value >= this.session.diplomacy.respectAt) return { text: `+${value} · geachtet`, kind: 'good' };
    return { text: value > 0 ? `+${value} · freundlich` : '0 · neutral', kind: '' };
  }

  /**
   * Gouverneur (oder im Piratennest sein Gesandter): was die Stadt braucht,
   * das Ansehen bei den Nationen, Kaperbrief und Begnadigung.
   */
  private renderGovernor(port: PortInfo): void {
    const session = this.session;
    const you = session.you;
    const diplomacy = session.diplomacy;
    const nation = diplomacy.nations.find((n) => n.id === port.flag);
    const nameOf = (id: Nation): string => diplomacy.nations.find((n) => n.id === id)?.name ?? id;
    const demand = session.quests.market.find((offer) => offer.kind === 'wanted' && offer.portId === port.id);
    const good = session.goods.find((g) => g.id === demand?.goodId);
    const pays = good && session.priceAt(port, good.id)?.sell;

    this.governorTitle.textContent = port.governor ? 'Empfang beim Gouverneur' : `Gesandter aus ${port.nation}`;
    this.governorText.textContent =
      good && pays
        ? `Der Gouverneur lässt ausrichten: „${port.name} braucht dringend ${good.name}. Der Handelsposten zahlt dafür jetzt ${pays} Gold je Stück.“`
        : port.governor
          ? `Der Gouverneur von ${port.name} empfängt dich im Namen von ${port.nation}.`
          : `Ein Gesandter des Gouverneurs stellt hier Kaperbriefe von ${port.nation} aus.`;

    const nodes: HTMLElement[] = [];
    // Ansehen bei allen Nationen: Im Minus greifen ihre Patrouillen sofort an.
    const list = make('div', '', 'reputation');
    for (const entry of diplomacy.nations) {
      const value = you.reputation[entry.id];
      const standing = this.standing(value);
      const bar = make('span', '', 'bar');
      const mark = make('i');
      mark.style.left = `${(value + 100) / 2}%`;
      bar.append(mark);
      const letter = you.letters.includes(entry.id) ? ' (Kaperbrief)' : '';
      list.append(make('strong', `${entry.name}${letter}`), bar, make('span', standing.text, standing.kind));
    }
    nodes.push(
      list,
      make(
        'p',
        `Ab +${diplomacy.respectAt} bist du geachtet: Dann gibt es in den Häfen dieser Nation bessere Preise, ihre Patrouillen helfen dir gegen Piraten, und ihre Gouverneure haben Neuigkeiten für dich. ` +
          `Im Minus greifen die Patrouillen sofort an. Ansehen gewinnt, wer Piraten versenkt, gesuchte Waren liefert oder einen Hafen vor ${session.boss.name} rettet. ` +
          `Mit Kaperbrief oder ab +${diplomacy.allyAt} bist du Verbündeter: Dann sehen die Patrouillen weg, wenn du Schiffe ihrer Feinde angreifst.`,
        'later',
      ),
    );

    if (nation) nodes.unshift(this.newsBox(port, nation.name));
    if (nation) {
      const here = you.reputation[nation.id];
      const enemies = nation.enemies.map(nameOf).join(' und ');
      // Begnadigung: nur nötig, wenn das Ansehen hier im Minus ist.
      if (here < 0) {
        const price = Math.ceil(-here * diplomacy.pardonGoldPerPoint);
        const row = make('div', '', 'piece-offer');
        row.dataset.offer = 'pardon';
        row.append(make('span', `${nation.name} ist dir böse. Gegen eine Spende vergisst man die Sache.`));
        row.append(
          button(`Begnadigung für ${price} Gold`, you.gold >= price, () => {
            this.showMessage('');
            session.pardon();
          }),
        );
        nodes.push(row);
      }
      if (port.letters) {
        const row = make('div', '', 'piece-offer');
        row.dataset.offer = 'letter';
        const picture: ScenePicture = `kaperbrief_${nation.id}`;
        if (you.letters.includes(nation.id)) {
          row.append(make('span', `Du fährst für ${nation.name}: ${diplomacy.bounty} Gold Prisengeld für jedes versenkte Schiff aus ${enemies}.`));
          row.append(
            button('Kaperbrief ansehen', true, () =>
              this.scenes.show({
                picture,
                title: `Kaperbrief von ${nation.name}`,
                text: `Mit diesem Brief zahlt ${nation.name} ${diplomacy.bounty} Gold Prisengeld für jedes versenkte Schiff seiner Feinde (${enemies}). Greifst du Schiffe von ${nation.name} an, ist er wieder weg.`,
              }),
            ),
          );
        } else {
          const rival = you.letters.find((letter) => nation.enemies.includes(letter));
          const blocked = here < 0 ? 'Erst begnadigen lassen.' : rival ? `Du fährst schon für ${nameOf(rival)}, einen Feind von ${nation.name}.` : '';
          row.append(
            make(
              'span',
              blocked ||
                `Kaperbrief von ${nation.name}: ${diplomacy.bounty} Gold Prisengeld und mehr Ansehen für jedes versenkte Schiff aus ${enemies}.`,
            ),
          );
          row.append(
            button(`Kaufen für ${diplomacy.letterPrice} Gold`, !blocked && you.gold >= diplomacy.letterPrice, () => {
              this.showMessage('');
              session.buyLetter();
            }),
          );
        }
        nodes.push(row);
      }
    }
    this.governorBox.replaceChildren(...nodes);
  }

  /** Neuigkeiten für geachtete Kapitäne. Alle anderen lesen, was ihnen noch fehlt. */
  private newsBox(port: PortInfo, nation: string): HTMLElement {
    const session = this.session;
    const { news, reputation } = session.you;
    const box = make('div', '', 'news');
    const row = make('div', '', 'piece-offer');
    row.dataset.offer = 'news';
    const ready = news.ready.includes(port.flag);
    if (!session.respected(port.flag)) {
      const missing = session.diplomacy.respectAt - reputation[port.flag];
      row.append(make('span', `Neuigkeiten gibt es nur für geachtete Kapitäne. Dir ${missing === 1 ? 'fehlt' : 'fehlen'} in ${nation} noch ${missing} Ansehen.`));
    } else {
      row.append(make('span', ready ? '★ Du bist hier geachtet. „Setz dich, ich habe etwas gehört …“' : '★ Du bist hier geachtet. Im Moment gibt es nichts Neues.'));
      row.append(
        button('Neuigkeiten hören', ready, () => {
          this.showMessage('');
          session.askNews();
        }),
      );
    }
    if (news.text !== '') box.append(make('p', news.text, 'news-text'));
    box.append(row);
    return box;
  }

  /** Piratenkönig und Piratenkönigin: Was die Bande gerade gemeinsam vorhat. */
  private renderTasks(): void {
    const { quests, boss, island } = this.session;
    const list = make('ul', '', 'rumours');
    const texts = taskTexts({ boss: boss.name, fortress: island?.levelNames ?? [] });
    currentTasks(quests, boss, island).forEach((key, index) => {
      let found = '';
      if (index === 0 && quests.hunt) {
        const { pieces } = quests.hunt;
        const holders = pieces.filter((piece) => piece.where === 'player').map((piece) => piece.holderName ?? '?');
        found = holders.length === 0 ? ' Noch hat niemand ein Teil.' : ` Gefunden: ${holders.length} von ${pieces.length} (${[...new Set(holders)].join(', ')}).`;
      }
      list.append(make('li', `„${texts[key] ?? ''}“${found}`));
    });
    this.taskList.replaceChildren(list);
  }

  // -------------------------------------------------------------------------
  // Festung der Piratenbande: gemeinsam einzahlen
  // -------------------------------------------------------------------------

  private renderIsland(): void {
    const island = this.session.island;
    if (!island) return;
    const you = this.session.you;
    const nodes: HTMLElement[] = [make('h3', island.name)];

    const steps = make('p', '', 'island-steps');
    island.levelNames.forEach((name, index) => {
      steps.append(make('span', name, index < island.level ? 'done' : index === island.level ? 'next' : ''));
    });
    nodes.push(steps);

    const need = island.need;
    if (!need) {
      nodes.push(make('p', 'Die Festung ist fertig ausgebaut. Gut gemacht, Piratenbande!'));
    } else {
      nodes.push(make('p', `Nächste Stufe: ${island.levelNames[island.level] ?? ''}. Alle zahlen gemeinsam ein.`));
      const donate = (what: string, amount: number): void => {
        this.showMessage('');
        this.session.donate(what, amount);
      };
      const line = (label: string, what: string, have: number, wanted: number, owned: number, steps: number[]): HTMLElement => {
        const row = make('div', '', 'island-row');
        row.dataset.what = what;
        const open = wanted - have;
        row.append(make('strong', label), make('span', `${have} von ${wanted}`, open > 0 ? '' : 'full'));
        const buttons = make('span', '', 'island-buttons');
        for (const amount of steps) {
          buttons.append(button(`+${amount}`, open > 0 && owned >= 1, () => donate(what, amount)));
        }
        buttons.append(button('alles', open > 0 && owned >= 1, () => donate(what, Math.min(open, owned))));
        row.append(buttons);
        return row;
      };
      nodes.push(line('Gold', 'gold', island.have.gold, need.gold, you.gold, [10, 50]));
      for (const good of this.session.goods) {
        const wanted = amountOf(need.goods, good.id);
        if (wanted < 1) continue;
        nodes.push(line(good.name, good.id, amountOf(island.have.goods, good.id), wanted, amountOf(you.cargo, good.id), [1, 5]));
      }
    }

    // Piratenehre: Jeder sieht, wer wie viel beigetragen hat.
    if (island.contributions.length > 0) {
      const list = make('p', '', 'island-givers');
      list.append(make('strong', 'Beiträge: '));
      list.append(
        island.contributions
          .map((entry) => {
            const parts = [`${entry.gold} Gold`];
            for (const good of this.session.goods) {
              const amount = amountOf(entry.goods, good.id);
              if (amount > 0) parts.push(`${amount} ${good.name}`);
            }
            return `${entry.name} ${parts.join(', ')}`;
          })
          .join('   ·   '),
      );
      nodes.push(list);
    }
    this.islandBox.replaceChildren(...nodes);
  }
}
