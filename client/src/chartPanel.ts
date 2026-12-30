// Die große Seekarte mit Namen und das Preisbuch darunter. Die kleine Karte am
// Bildrand zeigt nur Punkte. Hier steht, wie die Inseln, Meere und Häfen
// heißen, wo die eigene Bucht und die Verstecke liegen und wo man gerade ist.
// Das Preisbuch kennt die Preise aller Häfen, in denen der Kapitän schon war.

import { SIGNAL_TEXT, type PortInfo, type PortPrice } from '../../shared/protocol.ts';
import { bestPrices } from './helpText.ts';
import { destination } from './contractBoard.ts';
import type { Session } from './session.ts';
import { colorOf } from './shipArt.ts';
import { amountOf, element, make, symbol } from './ui.ts';

/** So oft wird die Karte neu gemalt, solange sie offen ist (Millisekunden). */
const REFRESH_MS = 1000;
const WATER = '#8fd3ee';
const LAND = '#f3deb0';
const COAST = '#c9a56a';

function css(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/** So viel Höhe brauchen Rahmen und Überschrift rund um die Karte (Pixel). */
const CHART_AROUND = 160;

export class ChartPanel {
  private readonly session: Session;
  private readonly panel = element<HTMLDivElement>('chart');
  private readonly canvas = element<HTMLCanvasElement>('chart-canvas');
  private readonly prices = element<HTMLDivElement>('chart-prices');
  private readonly openButton = element<HTMLButtonElement>('chart-button');
  private open = false;
  /** Die Landflächen ändern sich nie: Sie werden einmal gemalt und dann nur kopiert. */
  private land: HTMLCanvasElement | null = null;

  constructor(session: Session) {
    this.session = session;
    this.openButton.addEventListener('click', () => this.toggle());
    element<HTMLButtonElement>('chart-close').addEventListener('click', () => this.close());
    session.onYou(() => this.renderPrices());
    session.onQuests(() => this.renderPrices());
    window.setInterval(() => this.draw(), REFRESH_MS);
    window.addEventListener('resize', () => {
      this.land = null;
      this.draw();
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Taste M oder Klick auf den Knopf am Bildrand. */
  toggle(): void {
    if (this.open) {
      this.close();
      return;
    }
    if (this.session.phase !== 'playing') return;
    this.open = true;
    this.panel.hidden = false;
    this.land = null;
    this.draw();
    this.renderPrices();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
  }

  // -------------------------------------------------------------------------
  // Die Karte
  // -------------------------------------------------------------------------

  private draw(): void {
    const world = this.session.world;
    if (!this.open || !world) return;
    const session = this.session;
    const canvas = this.canvas;
    // So breit wie das Fenster, aber nur so hoch, dass die ganze Karte ohne Blättern zu sehen ist.
    const frame = canvas.parentElement;
    const card = frame?.parentElement;
    const room = card ? card.clientWidth - parseFloat(getComputedStyle(card).paddingLeft) * 2 - 6 : 900;
    const width = Math.max(320, Math.floor(Math.min(room, ((window.innerHeight - CHART_AROUND) * world.width) / world.height)));
    if (frame) frame.style.width = `${width}px`;
    const scale = width / world.width; // Bildpunkte je Kachel
    const height = Math.round(world.height * scale);
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.style.height = `${height}px`;
      this.land = null;
    }
    const g = canvas.getContext('2d');
    if (!g) return;

    if (!this.land) {
      const back = document.createElement('canvas');
      back.width = canvas.width;
      back.height = canvas.height;
      const b = back.getContext('2d');
      if (b) {
        b.scale(ratio, ratio);
        b.fillStyle = WATER;
        b.fillRect(0, 0, width, height);
        const block = world.blockTiles * scale;
        // Erst ein dunklerer Rand, dann das Land darüber: So bekommt jede Küste eine Linie.
        for (const [color, grow] of [
          [COAST, 1.2],
          [LAND, 0],
        ] as const) {
          b.fillStyle = color;
          world.rows.forEach((row, by) => {
            let start = -1;
            for (let bx = 0; bx <= row.length; bx++) {
              const isLand = row[bx] === '#';
              if (isLand && start < 0) start = bx;
              if (!isLand && start >= 0) {
                b.fillRect(start * block - grow, by * block - grow, (bx - start) * block + 2 * grow, block + 2 * grow + 0.5);
                start = -1;
              }
            }
          });
        }
      }
      this.land = back;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.land, 0, 0);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);

    const ts = world.tileSize;
    const px = (worldPixels: number): number => (worldPixels / ts) * scale;
    const big = width >= 900;
    const text = (label: string, x: number, y: number, font: string, fill: string, halo = 'rgba(255, 255, 255, 0.85)', align: CanvasTextAlign = 'center'): void => {
      g.font = font;
      g.textAlign = align;
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = 3;
      g.strokeStyle = halo;
      g.strokeText(label, x, y);
      g.fillStyle = fill;
      g.fillText(label, x, y);
    };
    const dot = (x: number, y: number, radius: number, fill: string, edge = '#3b2a1a'): void => {
      g.beginPath();
      g.arc(x, y, radius, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = edge;
      g.stroke();
    };
    const square = (x: number, y: number, half: number, fill: string): void => {
      g.fillStyle = '#3b2a1a';
      g.fillRect(x - half - 1.5, y - half - 1.5, 2 * half + 3, 2 * half + 3);
      g.fillStyle = fill;
      g.fillRect(x - half, y - half, 2 * half, 2 * half);
    };

    // Namen der Meere und Länder. Wo zwei sich überdecken würden, gewinnt der, der in world.json
    // weiter vorn steht: Inseln und Meere vor Gebirgen und Seen.
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const label of world.labels) {
      const sea = label.kind === 'sea';
      const size = big ? 13 : 10;
      const font = `${sea ? 'italic ' : ''}${size}px system-ui, sans-serif`;
      g.font = font;
      const half = g.measureText(label.name).width / 2 + 3;
      const box = { x0: label.x * scale - half, x1: label.x * scale + half, y0: label.y * scale - size * 0.8, y1: label.y * scale + size * 0.8 };
      if (boxes.some((other) => box.x0 < other.x1 && box.x1 > other.x0 && box.y0 < other.y1 && box.y1 > other.y0)) continue;
      boxes.push(box);
      text(label.name, label.x * scale, label.y * scale, font, sea ? '#2f6f96' : '#6b4420', sea ? 'rgba(143, 211, 238, 0.7)' : 'rgba(243, 222, 176, 0.8)');
    }

    // Schatzorte: kleine braune Kreuze. Wo gerade etwas liegt, verrät die Schatzkarte.
    g.strokeStyle = '#8a5a2b';
    g.lineWidth = 1.5;
    for (const landmark of world.landmarks) {
      const x = landmark.x * scale;
      const y = landmark.y * scale;
      g.beginPath();
      g.moveTo(x - 3, y - 3);
      g.lineTo(x + 3, y + 3);
      g.moveTo(x + 3, y - 3);
      g.lineTo(x - 3, y + 3);
      g.stroke();
    }

    // Verstecke: freie klein und orange, die eigenen gelb, die der anderen weiß.
    for (const hideout of session.hideouts) {
      const x = px(hideout.dock.x);
      const y = px(hideout.dock.y);
      if (hideout.ownerId === 0) dot(x, y, 3, '#ffb14a');
      else square(x, y, 3.5, hideout.ownerId === session.selfId ? '#fff3a6' : '#ffffff');
      if (hideout.ownerId === session.selfId && big) text(hideout.name, x, y - 11, '11px system-ui, sans-serif', '#3b2a1a');
    }

    // Buchten: die eigene groß und gelb.
    for (const bay of session.bays) {
      const own = bay.id === session.you.bayId;
      if (!own && bay.ownerId === 0) continue;
      const x = px(bay.dock.x);
      const y = px(bay.dock.y);
      square(x, y, own ? 5 : 3.5, own ? '#ffe45c' : '#ffffff');
      text(own ? 'Deine Bucht' : `Bucht von ${bay.ownerName}`, x, y + 13, `${own ? 'bold ' : ''}11px system-ui, sans-serif`, '#3b2a1a');
    }

    // Häfen mit Namen. Besuchte bekommen einen Haken: Ihre Preise stehen im Preisbuch.
    const visited = session.you.visited;
    for (const port of session.ports) {
      const x = (port.fort.x + 1) * scale;
      const y = (port.fort.y + 1) * scale;
      dot(x, y, 5, '#e2574c');
      const known = visited.includes(port.id);
      text(`${port.name}${known ? ' ✔' : ''}`, x, y - 12, `bold ${big ? 13 : 11}px system-ui, sans-serif`, '#7a1f16');
    }

    // Mit der ganzen Schatzkarte: das rote Kreuz am Schatzort.
    const target = session.you.map.target;
    if (target) {
      const x = px(target.x);
      const y = px(target.y);
      g.strokeStyle = '#b3261e';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(x - 7, y - 7);
      g.lineTo(x + 7, y + 7);
      g.moveTo(x + 7, y - 7);
      g.lineTo(x - 7, y + 7);
      g.stroke();
      text(target.name, x, y + 16, 'bold 12px system-ui, sans-serif', '#b3261e');
    }

    // Wohin der Auftrag oder die Wettfahrt führt: ein goldener Ring um den Hafen.
    const goal = destination(session);
    if (goal) {
      const [x, y] = [px(goal.mark.x), px(goal.mark.y)];
      g.strokeStyle = goal.ship ? '#b3261e' : '#c98a00';
      g.lineWidth = 4;
      g.beginPath();
      if (goal.ship) {
        // Das Schiff mit dem Gefangenen: ein rotes Kreuz, das mitfährt.
        g.moveTo(x - 7, y - 7);
        g.lineTo(x + 7, y + 7);
        g.moveTo(x + 7, y - 7);
        g.lineTo(x - 7, y + 7);
      } else g.arc(x, y, 12, 0, Math.PI * 2);
      g.stroke();
      text(goal.ship ? (session.you.rescue?.pirate ?? '') : 'Dein Ziel', x, y + 22, 'bold 13px system-ui, sans-serif', goal.ship ? '#b3261e' : '#8a5a00');
    }

    // Der böse Pirat, solange er auf See ist, und sein Ziel.
    const states = session.sampleShips();
    const boss = session.boss;
    const bossShip = boss.shipId ? states.find((state) => state.id === boss.shipId) : undefined;
    if (bossShip) {
      dot(px(bossShip.x), px(bossShip.y), 6, '#1b1b1b', '#ffffff');
      text(boss.name, px(bossShip.x), px(bossShip.y) - 13, 'bold 12px system-ui, sans-serif', '#1b1b1b');
      if (boss.target) {
        g.strokeStyle = '#b3261e';
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(px(boss.target.x), px(boss.target.y), 11, 0, Math.PI * 2);
        g.stroke();
      }
    }

    // Die Krake, solange sie ein Schiff festhält: So finden die anderen hin.
    for (const thing of session.sea) {
      if (thing.kind !== 'kraken' || !thing.holds) continue;
      dot(px(thing.x), px(thing.y), 8, '#c9516b', '#ffffff');
      text(`Krake bei ${session.ships.get(thing.holds)?.name ?? 'einem Schiff'}!`, px(thing.x), px(thing.y) + 22, 'bold 13px system-ui, sans-serif', '#b3261e');
    }

    // Wer vor Kurzem etwas gerufen hat: ein Ausrufezeichen und was gerufen wurde.
    for (const signal of session.recentSignals(20_000)) {
      const state = states.find((one) => one.id === signal.from);
      const x = px(state ? state.x : signal.x);
      const y = px(state ? state.y : signal.y);
      g.strokeStyle = signal.kind === 'help' ? '#b3261e' : '#8a5a2b';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x, y, 16, 0, Math.PI * 2);
      g.stroke();
      text('!', x + 22, y + 6, 'bold 22px system-ui, sans-serif', '#b3261e');
      text(`${signal.name}: ${SIGNAL_TEXT[signal.kind]}`, x, y - 26, 'bold 13px system-ui, sans-serif', signal.kind === 'help' ? '#b3261e' : '#3b2a1a');
    }

    // Die Kapitäne: man selbst mit einem Ring.
    for (const state of states) {
      const info = session.ships.get(state.id);
      if (!info || info.kind !== 'player') continue;
      const x = px(state.x);
      const y = px(state.y);
      const self = state.id === session.selfId;
      if (self) {
        g.strokeStyle = '#3b2a1a';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, 11, 0, Math.PI * 2);
        g.stroke();
      }
      dot(x, y, self ? 6 : 5, css(colorOf(info).color));
      text(self ? 'Du' : info.name, x, y + (self ? 20 : 15), `bold 12px system-ui, sans-serif`, '#3b2a1a');
    }
  }

  // -------------------------------------------------------------------------
  // Das Preisbuch
  // -------------------------------------------------------------------------

  private renderPrices(): void {
    if (!this.open) return;
    const session = this.session;
    const visited = session.you.visited;
    const known = session.ports.filter((port) => visited.includes(port.id));
    const unknown = session.ports.length - known.length;
    const nodes: HTMLElement[] = [];
    const intro =
      known.length === 0
        ? 'Noch steht kein Hafen in deinem Preisbuch. Fahr in ein Hafenbecken, dann merkt es sich die Preise.'
        : `Hier stehen die Preise der Häfen, in denen du schon warst. Grün ist der billigste Einkauf, gelb der beste Verkauf.${unknown > 0 ? ` ${unknown === 1 ? 'Ein Hafen fehlt' : `${unknown} Häfen fehlen`} noch.` : ' Du kennst jetzt alle Häfen!'}`;
    nodes.push(make('p', intro));

    if (known.length > 0) {
      const table = make('table');
      const head = make('tr');
      head.append(make('th', 'Hafen'));
      for (const good of session.goods) {
        const cell = make('th');
        const icon = symbol(good.symbol);
        if (icon) cell.append(icon);
        cell.append(good.name);
        head.append(cell);
      }
      const top = make('thead');
      top.append(head);
      const body = make('tbody');
      const here = session.sampleShips().find((state) => state.id === session.selfId);
      const priceOf = (one: PortInfo, goodId: string): PortPrice | undefined => session.bookPrice(one, goodId);
      for (const port of known) {
        const row = make('tr');
        row.dataset.port = port.id;
        const name = make('th');
        name.append(make('strong', port.name), make('small', session.respected(port.flag) ? `${port.nation} ★` : port.nation));
        row.append(name);
        const atPort = here !== undefined && Math.hypot(here.x - port.dock.x, here.y - port.dock.y) <= session.tradeRange;
        if (atPort) row.classList.add('here');
        for (const good of session.goods) {
          const price = priceOf(port, good.id);
          const cell = make('td');
          if (!price) {
            cell.textContent = '–';
          } else {
            const best = bestPrices(session.ports, visited, good.id, priceOf);
            const buy = make('span', `Kauf ${price.buy}`, known.length > 1 && price.buy === best.buy ? 'cheap' : '');
            const sell = make('span', `Verkauf ${price.sell}`, known.length > 1 && price.sell === best.sell ? 'dear' : '');
            cell.append(buy, sell);
            const offer = session.offerAt(port, good.id);
            const now = session.priceAt(port, good.id);
            if (offer && now) cell.append(make('small', offer.kind === 'wanted' ? `gesucht: zahlt jetzt ${now.sell}` : `billig: jetzt für ${now.buy}`, offer.kind));
          }
          row.append(cell);
        }
        body.append(row);
      }
      table.append(top, body);
      nodes.push(table);
      const cargo = session.goods.filter((good) => amountOf(session.you.cargo, good.id) > 0).map((good) => `${amountOf(session.you.cargo, good.id)} ${good.name}`);
      nodes.push(make('p', cargo.length > 0 ? `An Bord hast du: ${cargo.join(', ')}.` : 'Dein Laderaum ist leer.', 'later'));
    }
    this.prices.replaceChildren(...nodes);
  }
}
