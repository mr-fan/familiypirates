// WebSocket-Anbindung: nimmt Nachrichten an, prüft sie und verteilt den
// Spielzustand. Die Regeln selbst stehen in game.ts.

import type { Server as HttpServer } from 'node:http';
import type { ContractProblem } from './contracts.ts';
import type { MarketResult } from './encounters.ts';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  MAX_CLIENT_MESSAGE_LENGTH,
  PROTOCOL_VERSION,
  parseClientMsg,
  type ErrorCode,
  type MusicList,
  type ServerMsg,
  type SettingsOptions,
} from '../../shared/protocol.ts';
import type { Admin } from './server.ts';
import type { BoardingProblem } from './boarding.ts';
import type { CardProblem } from './cards.ts';
import type { RescueProblem } from './rescues.ts';
import type { SayingProblem } from './ownSayings.ts';
import type { DiplomacyProblem } from './diplomacy.ts';
import type { EconomyProblem } from './economy.ts';
import type { Game, TradeProblem } from './game.ts';
import type { QuestProblem } from './quests.ts';

const ERROR_TEXT: Record<ErrorCode, string> = {
  name: 'Bitte gib einen Namen ein.',
  taken: 'Diesen Namen benutzt gerade schon jemand.',
  full: 'Das Meer ist voll. Mehr Kapitäne passen gerade nicht ins Spiel.',
  version: 'Das Spiel wurde aktualisiert. Bitte lade die Seite neu.',
  replaced: 'Dein Schiff wird jetzt in einem anderen Fenster gesteuert.',
};

const TRADE_TEXT: Record<TradeProblem, string> = {
  offline: 'Du bist gerade nicht auf See.',
  port: 'Diesen Hafen gibt es nicht.',
  good: 'Diese Ware wird hier nicht gehandelt.',
  range: 'Du bist zu weit vom Hafen weg.',
  gold: 'Dafür reicht dein Gold nicht.',
  space: 'Dein Laderaum ist voll.',
  nothing: 'Davon hast du nichts an Bord.',
  closed: 'Der Handelsposten ist geplündert und noch geschlossen.',
  soldOut: 'Diese Ware ist hier ausverkauft. Die Stadt sucht sie selbst.',
};

/** Warum ein Auftrag, die Hilfe nach dem Sturm, die Wettfahrt oder ein Kauf auf See nicht geklappt hat. */
const CONTRACT_TEXT: Record<ContractProblem | Extract<MarketResult, { ok: false }>['problem'], string> = {
  port: 'Dafür musst du im richtigen Hafen liegen.',
  noOffer: 'Diesen Auftrag gibt es nicht mehr.',
  busy: 'Du hast schon einen Auftrag. Erledige ihn zuerst oder gib ihn zurück.',
  noRelief: 'Gerade braucht keine Stadt Hilfe.',
  goods: 'Davon hast du nichts an Bord.',
  raceRunning: 'Es läuft schon eine Wettfahrt.',
  racePause: 'Die Mannschaften ruhen sich noch von der letzten Wettfahrt aus. Versuch es in ein paar Minuten wieder.',
  noRace: 'Von hier aus gibt es kein passendes Ziel.',
  marketGone: 'Das Marktschiff ist zu weit weg.',
  gold: 'Dafür reicht dein Gold nicht.',
  capacity: 'Dein Laderaum ist voll.',
};

const ECONOMY_TEXT: Record<EconomyProblem, string> = {
  offline: 'Du bist gerade nicht auf See.',
  port: 'Dafür musst du in einem Hafen liegen.',
  bay: 'Dafür musst du in deiner eigenen Bucht liegen.',
  unknown: 'Das gibt es hier nicht.',
  max: 'Das ist schon ganz ausgebaut.',
  werft: 'Dafür ist die Werft in deiner Bucht noch zu klein.',
  haupthaus: 'Baue zuerst dein Haupthaus weiter aus.',
  sameShip: 'Dieses Schiff fährst du schon.',
  gold: 'Dafür reicht dein Gold nicht.',
  goods: 'Dir fehlen Waren im Laderaum.',
  crewFull: 'Deine Crew ist vollzählig.',
  noStorage: 'Baue zuerst ein Lager.',
  storageFull: 'Dein Lager ist voll.',
  space: 'Dein Laderaum ist voll.',
  nothing: 'Davon hast du nichts.',
  island: 'Einzahlen kannst du nur auf der Pirateninsel.',
  done: 'Die Pirateninsel ist fertig ausgebaut.',
  notNeeded: 'Das wird gerade nicht gebraucht.',
  noHideout: 'Hier ist kein Versteck. Fahr näher heran.',
  hideoutTaken: 'Dieses Versteck gehört schon jemandem. Sicher bist du hier trotzdem.',
  noBay: 'Du brauchst zuerst eine eigene Bucht.',
  hideoutLimit: 'Mehr Verstecke kannst du noch nicht halten. Baue dein Haupthaus weiter aus.',
};

const QUEST_TEXT: Record<QuestProblem, string> = {
  offline: 'Du bist gerade nicht auf See.',
  noHunt: 'Gerade ist keine Schatzkarte im Umlauf.',
  port: 'Dafür musst du in einem Hafen liegen.',
  notForSale: 'Hier wird kein Kartenteil angeboten.',
  gold: 'Dafür reicht dein Gold nicht.',
  notYours: 'Dieses Kartenteil hast du nicht.',
  unknown: 'Diesen Kapitän gibt es gerade nicht auf See.',
  far: 'Ihr seid zu weit auseinander. Fahrt näher zusammen.',
  incomplete: 'Dafür brauchst du alle drei Teile der Karte.',
  wrongPlace: 'Hier ist kein Schatz. Sieh noch einmal auf deine Karte.',
  held: 'Die Krake hält dein Schiff fest! Schieß sie zuerst weg.',
};

const BOARDING_TEXT: Record<BoardingProblem, string> = {
  offline: 'Du bist gerade nicht auf See.',
  none: 'Hier gibt es gerade nichts zu entern.',
  far: 'Fahr näher heran, dann kannst du das Schiff entern.',
  healthy: 'Dieses Schiff ist noch zu stark. Beschädige es zuerst mit deinen Kanonen.',
  rest: 'Auf diesem Schiff passen sie gerade gut auf. Versuch es gleich noch einmal.',
  busy: 'Du fichtst doch schon!',
  held: 'Eine Krake hält dein Schiff fest. Vertreib sie zuerst.',
};

const SAYING_TEXT: Record<SayingProblem, string> = {
  full: 'Das Spruchbuch ist voll. Lösche zuerst einen Spruch.',
  twice: 'Diesen Spruch gibt es schon.',
  unknown: 'Diesen Spruch gibt es nicht mehr.',
  notYours: 'Löschen kann ihn nur, wer ihn gedichtet hat, oder der Spielleiter.',
};

const DIPLOMACY_TEXT: Record<DiplomacyProblem, string> = {
  offline: 'Du bist gerade nicht auf See.',
  noGovernor: 'Das geht nur in einem Hafen, in dem eine Nation Kaperbriefe ausstellt.',
  reputation: 'Dein Ansehen hier ist im Minus. Lass dich zuerst begnadigen.',
  hasLetter: 'Diesen Kaperbrief hast du schon.',
  enemyLetter: 'Du fährst schon für die Feinde dieser Nation.',
  gold: 'Dafür reicht dein Gold nicht.',
  notNeeded: 'Du hast hier nichts zu büßen.',
  respect: 'Neuigkeiten gibt es nur für geachtete Kapitäne.',
  noNews: 'Es gibt gerade nichts Neues. Komm in ein paar Minuten wieder.',
};

const RESCUE_TEXT: Record<RescueProblem, string> = {
  noOffer: 'Darum kümmert sich schon jemand anderes.',
  busy: 'Du hast schon einen Sonderauftrag. Bring ihn zuerst zu Ende.',
  noShip: 'Der Pirat ist gerade nicht zu finden. Versuch es gleich noch einmal.',
};

const CARD_TEXT: Record<CardProblem, string> = {
  port: 'Karten gespielt wird nur in der Taverne eines Hafens.',
  none: 'Du sitzt an keinem Kartentisch.',
  gold: 'Dafür reicht dein Gold nicht. Zum Spaß kannst du immer mitspielen.',
  poor: 'Jemand am Tisch hat nicht genug Gold für diesen Einsatz. Wählt einen kleineren!',
  full: 'Am Tisch ist kein Platz mehr frei.',
  running: 'Hier läuft gerade eine Runde. Gleich kannst du einsteigen.',
  host: 'Den Einsatz bestimmt, wer zuerst am Tisch saß.',
  stake: 'Diesen Einsatz gibt es hier nicht.',
};

/** Mehr Nachrichten pro Sekunde werden verworfen. */
const MAX_MESSAGES_PER_SECOND = 40;
/** Ab so vielen Nachrichten pro Sekunde wird die Verbindung getrennt. */
const FLOOD_MESSAGES_PER_SECOND = 400;
/** Stockt eine Verbindung, werden Zustandsmeldungen für sie ausgelassen. */
const MAX_BUFFERED_BYTES = 256 * 1024;
const HEARTBEAT_MS = 5000;

/** Antwort, wenn jemand ohne Spielleiter-Zahl etwas ändern will. */
const NOT_GM_TEXT = 'Das darf nur der Spielleiter. Gib im Menü zuerst die Spielleiter-Zahl ein.';

interface Connection {
  playerId: number | null;
  /** true, sobald auf dieser Verbindung die richtige Spielleiter-Zahl kam. */
  gm: boolean;
  alive: boolean;
  windowStart: number;
  windowCount: number;
}

export interface Net {
  /** Schickt den aktuellen Zustand und alle angefallenen Meldungen an die Spieler. */
  broadcastState(): void;
  close(): Promise<void>;
  /** Ein neues Spiel oder ein geladener Stand: Alle Kapitäne melden sich danach neu an. */
  replaceGame(next: Game, text: string): void;
  /** Zähler für verworfene Nachrichten, nur zur Kontrolle. */
  readonly stats: { dropped: number };
}

export function attachNet(
  httpServer: HttpServer,
  firstGame: Game,
  log: (line: string) => void,
  music: MusicList,
  admin: Admin,
  options: SettingsOptions,
): Net {
  let game = firstGame;
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    // Bytes; großzügiger als die Zeichenprüfung, damit Umlaute Platz haben.
    maxPayload: MAX_CLIENT_MESSAGE_LENGTH * 4,
  });
  // Fehler des Webservers (z. B. Port belegt) meldet startServer selbst.
  // Ohne diese Zeile würde derselbe Fehler hier noch einmal unbehandelt auftauchen.
  wss.on('error', () => {});
  const connections = new Map<WebSocket, Connection>();
  const socketByPlayer = new Map<number, WebSocket>();
  const stats = { dropped: 0 };

  const send = (ws: WebSocket, msg: ServerMsg): void => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  };

  const sendError = (ws: WebSocket, code: ErrorCode): void => {
    send(ws, { type: 'error', code, text: ERROR_TEXT[code] });
  };

  const broadcast = (msg: ServerMsg, skipSlow = false): void => {
    const text = JSON.stringify(msg);
    for (const ws of socketByPlayer.values()) {
      if (ws.readyState !== ws.OPEN) continue;
      if (skipSlow && ws.bufferedAmount > MAX_BUFFERED_BYTES) continue;
      ws.send(text);
    }
  };

  const broadcastRoster = (): void => {
    broadcast({ type: 'roster', ships: game.shipInfos() });
  };

  const sendTo = (playerId: number, msg: ServerMsg): void => {
    const ws = socketByPlayer.get(playerId);
    if (ws) send(ws, msg);
  };

  /** Verteilt, was im Spiel seit dem letzten Mal passiert ist. */
  const flushEvents = (): void => {
    let rosterChanged = false;
    let baysChanged = false;
    let islandChanged = false;
    let questsChanged = false;
    let bossChanged = false;
    let rankingChanged = false;
    let settingsChanged = false;
    let seaChanged = false;
    let sayingsChanged = false;
    let cardsChanged = false;
    const youChanged = new Set<number>();
    for (const event of game.drainEvents()) {
      switch (event.type) {
        case 'roster':
          rosterChanged = true;
          break;
        case 'bays':
          baysChanged = true;
          break;
        case 'island':
          islandChanged = true;
          break;
        case 'quests':
          questsChanged = true;
          break;
        case 'sea':
          seaChanged = true;
          break;
        case 'boss':
          bossChanged = true;
          break;
        case 'ranking':
          rankingChanged = true;
          break;
        case 'settings':
          settingsChanged = true;
          break;
        case 'you':
          youChanged.add(event.playerId);
          break;
        case 'toast':
          sendTo(event.playerId, { type: 'toast', text: event.text, say: event.say });
          break;
        case 'toastAll':
          broadcast({ type: 'toast', text: event.text, say: event.say });
          break;
        case 'scene':
          sendTo(event.playerId, { type: 'scene', picture: event.picture, title: event.title, text: event.text, say: event.say });
          break;
        case 'duel':
          sendTo(event.playerId, { type: 'duel', duel: event.duel });
          break;
        case 'puzzle':
          sendTo(event.playerId, { type: 'puzzle', puzzle: event.puzzle });
          break;
        case 'cardTable':
          sendTo(event.playerId, { type: 'cardTable', table: event.table });
          break;
        case 'cardTables':
          cardsChanged = true;
          break;
        case 'sayings':
          sayingsChanged = true;
          break;
        case 'fired':
          sendTo(event.playerId, { type: 'fired', side: event.side, reloadMs: event.reloadMs });
          break;
        case 'signal':
          broadcast({ type: 'signal', from: event.from, name: event.name, look: event.look, female: event.female, kind: event.kind, x: event.x, y: event.y });
          break;
        case 'fx':
          broadcast(
            event.id === undefined
              ? { type: 'fx', kind: event.kind, x: event.x, y: event.y }
              : { type: 'fx', kind: event.kind, x: event.x, y: event.y, id: event.id },
          );
          break;
      }
    }
    if (rosterChanged) broadcastRoster();
    if (baysChanged) broadcast({ type: 'bays', bays: game.economy.bayInfos(), hideouts: game.economy.hideoutInfos() });
    const island = islandChanged ? game.economy.islandInfo() : null;
    if (island) broadcast({ type: 'island', island });
    if (questsChanged) broadcast({ type: 'quests', quests: game.quests.info() });
    if (seaChanged) broadcast({ type: 'sea', things: [...game.sea.info(), ...game.encounters.info()], weather: game.encounters.weather });
    if (cardsChanged) broadcast({ type: 'cardTables', tables: game.cards.info() });
    if (sayingsChanged) broadcast({ type: 'sayings', own: [...game.own.list] });
    if (bossChanged) broadcast({ type: 'boss', boss: game.boss.info() });
    if (settingsChanged) broadcast({ type: 'settings', settings: game.settingsInfo() });
    // Auch Bauen und Einzahlen bringen Ruhm.
    if (rankingChanged || baysChanged || islandChanged) broadcast({ type: 'ranking', ranking: game.ranking() });
    for (const id of youChanged) {
      const player = game.getPlayer(id);
      if (player) sendTo(id, { type: 'you', you: game.youState(player) });
    }
  };

  const handleMessage = (ws: WebSocket, conn: Connection, raw: string): void => {
    const msg = parseClientMsg(raw);
    if (msg === null) {
      stats.dropped++;
      return;
    }

    if (msg.type === 'input') {
      if (conn.playerId === null) {
        stats.dropped++;
        return;
      }
      game.setInput(conn.playerId, msg.rudder, msg.sails);
      return;
    }

    if (msg.type === 'fire') {
      if (conn.playerId === null) {
        stats.dropped++;
        return;
      }
      // Ist nicht geladen, passiert einfach nichts.
      game.firePlayer(conn.playerId, msg.side);
      return;
    }

    if (msg.type === 'trade') {
      const player = conn.playerId === null ? undefined : game.getPlayer(conn.playerId);
      if (!player) {
        stats.dropped++;
        return;
      }
      const result = game.trade(player.id, msg.port, msg.good, msg.action, msg.amount);
      if (result.ok) send(ws, { type: 'you', you: game.youState(player) });
      else send(ws, { type: 'failed', text: TRADE_TEXT[result.problem] });
      return;
    }

    if (msg.type === 'buyPiece' || msg.type === 'sellPiece' || msg.type === 'givePiece' || msg.type === 'dig') {
      // Schatzkarte: Bei Erfolg meldet das Spiel die Änderung selbst, hier kommt nur die Absage.
      const player = conn.playerId === null ? undefined : game.getPlayer(conn.playerId);
      if (!player) {
        stats.dropped++;
        return;
      }
      const quests = game.quests;
      const result =
        msg.type === 'buyPiece'
          ? quests.buyPiece(player)
          : msg.type === 'sellPiece'
            ? quests.sellPiece(player, msg.piece)
            : msg.type === 'givePiece'
              ? quests.givePiece(player, msg.piece, msg.to)
              : game.puzzles.start(player);
      if (!result.ok) send(ws, { type: 'failed', text: QUEST_TEXT[result.problem] });
      return;
    }

    if (msg.type === 'contract' || msg.type === 'relief' || msg.type === 'race' || msg.type === 'market') {
      const player = conn.playerId === null ? undefined : game.getPlayer(conn.playerId);
      if (!player || player.sunkFor > 0) {
        stats.dropped++;
        return;
      }
      const contracts = game.contracts;
      const result =
        msg.type === 'contract'
          ? msg.action === 'take'
            ? contracts.take(player, msg.index)
            : contracts.cancel(player)
          : msg.type === 'relief'
            ? contracts.help(player, msg.amount)
            : msg.type === 'race'
              ? contracts.callRace(player)
              : game.encounters.buy(player, msg.amount);
      if (!result.ok) send(ws, { type: 'failed', text: CONTRACT_TEXT[result.problem] });
      return;
    }

    if (msg.type === 'rescue') {
      const player = conn.playerId === null ? undefined : game.getPlayer(conn.playerId);
      if (!player) {
        stats.dropped++;
        return;
      }
      const result = msg.action === 'take' ? game.rescues.take(player, msg.source) : game.rescues.cancel(player);
      if (!result.ok) send(ws, { type: 'failed', text: RESCUE_TEXT[result.problem] });
      return;
    }

    if (msg.type === 'cards') {
      const player = conn.playerId === null ? undefined : game.getPlayer(conn.playerId);
      if (!player) {
        stats.dropped++;
        return;
      }
      const result = game.cards.act(player, msg);
      if (!result.ok) send(ws, { type: 'failed', text: CARD_TEXT[result.problem] });
      return;
    }

    if (msg.type === 'puzzle') {
      const player = conn.playerId === null ? undefined : game.getPlayer(conn.playerId);
      if (!player || !game.puzzles.act(player, msg)) stats.dropped++;
      return;
    }

    if (msg.type === 'board' || msg.type === 'answer' || msg.type === 'giveUp') {
      // Entern und Fechten: Wie es ausgeht, meldet das Spiel als Ereignis 'duel'.
      const player = conn.playerId === null ? undefined : game.getPlayer(conn.playerId);
      if (!player) {
        stats.dropped++;
        return;
      }
      if (msg.type === 'board') {
        const result = game.boarding.start(player);
        // Auf See ist kein Fenster offen, das eine Absage zeigen könnte: Sie kommt als Meldung.
        if (!result.ok) send(ws, { type: 'toast', text: BOARDING_TEXT[result.problem] });
      } else if (!(msg.type === 'answer' ? game.boarding.answer(player, msg.round, msg.choice) : game.boarding.giveUp(player))) stats.dropped++;
      return;
    }

    if (msg.type === 'addSaying' || msg.type === 'removeSaying') {
      const player = conn.playerId === null ? undefined : game.getPlayer(conn.playerId);
      if (!player) {
        stats.dropped++;
        return;
      }
      const result = msg.type === 'addSaying' ? game.addSaying(player, msg.taunt, msg.answer) : game.removeSaying(player, msg.id, conn.gm);
      if (!result.ok) send(ws, { type: 'failed', text: SAYING_TEXT[result.problem] });
      else log(msg.type === 'addSaying' ? `${player.name} dichtet: „${msg.taunt}“ – „${msg.answer}“` : `${player.name} löscht den Spruch ${msg.id}.`);
      return;
    }

    if (msg.type === 'captain') {
      if (conn.playerId !== null) game.setCaptain(conn.playerId, msg.female);
      return;
    }

    if (msg.type === 'style') {
      if (conn.playerId !== null) game.setStyle(conn.playerId, msg);
      return;
    }

    if (msg.type === 'signal') {
      // Wer zu schnell hintereinander ruft, wird einfach überhört.
      if (conn.playerId === null || !game.signal(conn.playerId, msg.kind)) stats.dropped++;
      return;
    }

    if (msg.type === 'buyLetter' || msg.type === 'pardon' || msg.type === 'news') {
      const player = conn.playerId === null ? undefined : game.getPlayer(conn.playerId);
      if (!player) {
        stats.dropped++;
        return;
      }
      const { diplomacy } = game;
      const result = msg.type === 'buyLetter' ? diplomacy.buyLetter(player) : msg.type === 'news' ? diplomacy.askNews(player) : diplomacy.pardon(player);
      if (!result.ok) send(ws, { type: 'failed', text: DIPLOMACY_TEXT[result.problem] });
      return;
    }

    if (
      msg.type === 'stats' ||
      msg.type === 'slots' ||
      msg.type === 'gm' ||
      msg.type === 'gmOff' ||
      msg.type === 'setting' ||
      msg.type === 'gentle' ||
      msg.type === 'newGame' ||
      msg.type === 'saveSlot' ||
      msg.type === 'loadSlot' ||
      msg.type === 'deleteSlot'
    ) {
      // Einstellungsmenü. Ansehen darf jeder Kapitän, ändern nur der Spielleiter.
      const player = conn.playerId === null ? undefined : game.getPlayer(conn.playerId);
      if (!player) {
        stats.dropped++;
        return;
      }
      if (msg.type === 'stats') {
        send(ws, { type: 'stats', ...game.stats() });
        return;
      }
      if (msg.type === 'slots') {
        send(ws, { type: 'slots', ...admin.slots() });
        return;
      }
      if (msg.type === 'gm') {
        const result = admin.checkPin(msg.pin);
        conn.gm = result.ok;
        send(ws, { type: 'gm', ok: result.ok, text: result.text });
        if (result.ok) log(`${player.name} ist jetzt Spielleiter.`);
        return;
      }
      if (msg.type === 'gmOff') {
        conn.gm = false;
        send(ws, { type: 'gm', ok: false, text: '' });
        return;
      }
      if (!conn.gm) {
        send(ws, { type: 'failed', text: NOT_GM_TEXT });
        return;
      }
      if (msg.type === 'setting') {
        if (!game.setSetting(msg.key, msg.value)) send(ws, { type: 'failed', text: 'Diese Einstellung gibt es nicht.' });
        else log(`Spielleiter ${player.name}: ${msg.key} = ${String(msg.value)}`);
        return;
      }
      if (msg.type === 'gentle') {
        if (!game.setGentle(msg.id, msg.on)) send(ws, { type: 'failed', text: 'Diesen Kapitän gibt es nicht.' });
        return;
      }
      const result =
        msg.type === 'newGame'
          ? admin.newGame(msg)
          : msg.type === 'saveSlot'
            ? admin.saveSlot(msg.name)
            : msg.type === 'loadSlot'
              ? admin.loadSlot(msg.id)
              : admin.deleteSlot(msg.id);
      log(`Spielleiter ${player.name}: ${msg.type} – ${result.text}`);
      // Nach einem neuen Spiel meldet sich der Client ohnehin neu an.
      if (!result.ok) send(ws, { type: 'failed', text: result.text });
      else if (msg.type === 'saveSlot' || msg.type === 'deleteSlot') {
        send(ws, { type: 'toast', text: result.text });
        send(ws, { type: 'slots', ...admin.slots() });
      }
      return;
    }

    if (msg.type !== 'join') {
      // Ausbau, Crew, Bucht und Pirateninsel. Bei Erfolg meldet das Spiel die
      // Änderung selbst (Ereignis 'you'), hier kommt nur die Absage.
      const player = conn.playerId === null ? undefined : game.getPlayer(conn.playerId);
      if (!player) {
        stats.dropped++;
        return;
      }
      const economy = game.economy;
      const result =
        msg.type === 'upgrade'
          ? economy.upgradeShip(player, msg.id)
          : msg.type === 'claim'
            ? economy.claimHideout(player)
          : msg.type === 'buyShip'
            ? economy.buyShip(player, msg.id)
            : msg.type === 'hire'
            ? economy.hire(player, msg.amount)
            : msg.type === 'build'
              ? economy.build(player, msg.id)
              : msg.type === 'store'
                ? economy.store(player, msg.good, msg.action, msg.amount)
                : economy.donate(player, msg.what, msg.amount);
      if (!result.ok) send(ws, { type: 'failed', text: ECONOMY_TEXT[result.problem] });
      return;
    }

    // msg.type === 'join'
    if (conn.playerId !== null) {
      stats.dropped++;
      return;
    }
    if (msg.protocol !== PROTOCOL_VERSION) {
      sendError(ws, 'version');
      return;
    }
    const result = game.join(msg.name, msg.token);
    if (!result.ok) {
      sendError(ws, result.code);
      return;
    }

    const player = result.player;
    const previous = socketByPlayer.get(player.id);
    if (previous && previous !== ws) {
      const previousConn = connections.get(previous);
      if (previousConn) previousConn.playerId = null;
      sendError(previous, 'replaced');
      previous.close(4001, 'replaced');
    }
    conn.playerId = player.id;
    socketByPlayer.set(player.id, ws);

    send(ws, {
      type: 'welcome',
      protocol: PROTOCOL_VERSION,
      id: player.id,
      name: player.name,
      token: player.token,
      tickRate: game.tickRate,
      world: game.world.info,
      goods: game.goods,
      ports: game.ports,
      tradeRange: game.tradeRange,
      bayRange: game.bayRange,
      hirePrice: game.hirePrice,
      upgrades: game.economy.upgradeOptions,
      shipyard: game.economy.shipOffers,
      buildings: game.economy.buildingOptions,
      bays: game.economy.bayInfos(),
      hideouts: game.economy.hideoutInfos(),
      hideoutRules: game.economy.hideoutRules,
      relatives: game.relativeInfos,
      sea: [...game.sea.info(), ...game.encounters.info()],
      weather: game.encounters.weather,
      island: game.economy.islandInfo(),
      quests: game.quests.info(),
      diplomacy: game.diplomacy.info,
      boss: game.boss.info(),
      ranking: game.ranking(),
      music,
      settings: game.settingsInfo(),
      options,
      exam: game.examInfo ?? { rewards: { sea: 0, buy: 0, sell: 0, build: 0, pirate: 0 }, bonus: -1 },
      fencing: game.boarding.info,
      cardTables: game.cards.info(),
      cardStakes: game.cards.stakes,
      you: game.youState(player),
      ships: game.shipInfos(),
    });
    // Hat nur das Fenster gewechselt, geht ein laufender Fechtkampf dort weiter.
    const duel = game.boarding.current(player);
    if (duel) send(ws, { type: 'duel', duel });
    const puzzle = game.puzzles.current(player);
    if (puzzle) send(ws, { type: 'puzzle', puzzle });
    const table = game.cards.current(player);
    if (table) send(ws, { type: 'cardTable', table });
    broadcastRoster();
    log(`${player.name} ${result.resumed ? 'ist wieder an Bord' : 'sticht in See'} (${game.onlinePlayers().length} auf See)`);
  };

  wss.on('connection', (ws) => {
    const conn: Connection = { playerId: null, gm: false, alive: true, windowStart: Date.now(), windowCount: 0 };
    connections.set(ws, conn);

    ws.on('pong', () => {
      conn.alive = true;
    });

    ws.on('message', (data, isBinary) => {
      const now = Date.now();
      if (now - conn.windowStart >= 1000) {
        conn.windowStart = now;
        conn.windowCount = 0;
      }
      conn.windowCount++;
      if (conn.windowCount > FLOOD_MESSAGES_PER_SECOND) {
        ws.terminate();
        return;
      }
      if (isBinary || conn.windowCount > MAX_MESSAGES_PER_SECOND) {
        stats.dropped++;
        return;
      }
      try {
        handleMessage(ws, conn, data.toString());
      } catch (err) {
        // Eine kaputte Nachricht darf den Server nie anhalten.
        stats.dropped++;
        log(`Fehler beim Verarbeiten einer Nachricht: ${(err as Error).message}`);
      }
    });

    ws.on('close', () => {
      connections.delete(ws);
      const id = conn.playerId;
      if (id === null || socketByPlayer.get(id) !== ws) return;
      socketByPlayer.delete(id);
      const name = game.getPlayer(id)?.name ?? '?';
      game.leave(id);
      broadcastRoster();
      log(`${name} hat die Verbindung verloren (${game.onlinePlayers().length} auf See)`);
    });

    ws.on('error', () => {
      // 'close' folgt immer, dort wird aufgeräumt.
    });
  });

  // Erkennt Verbindungen, die ohne Abmeldung verschwunden sind (PC aus, Kabel raus).
  const heartbeat = setInterval(() => {
    for (const [ws, conn] of connections) {
      if (!conn.alive) {
        ws.terminate();
        continue;
      }
      conn.alive = false;
      ws.ping();
    }
  }, HEARTBEAT_MS);

  return {
    stats,
    broadcastState(): void {
      flushEvents();
      if (socketByPlayer.size === 0) return;
      broadcast(
        {
          type: 'state',
          tick: game.tick,
          wind: Math.round(game.wind.toward * 100) / 100,
          ships: game.shipStates(),
          balls: game.ballStates(),
        },
        true,
      );
    },
    replaceGame(next: Game, text: string): void {
      // Die Nummern der Kapitäne gelten im neuen Spiel nicht mehr.
      for (const [ws, conn] of connections) {
        if (conn.playerId === null) continue;
        conn.playerId = null;
        send(ws, { type: 'restart', text });
      }
      socketByPlayer.clear();
      game = next;
    },
    close(): Promise<void> {
      clearInterval(heartbeat);
      for (const ws of connections.keys()) ws.terminate();
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
