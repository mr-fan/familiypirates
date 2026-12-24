// WebSocket-Anbindung: nimmt Nachrichten an, prüft sie und verteilt den
// Spielzustand. Die Regeln selbst stehen in game.ts.

import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  MAX_CLIENT_MESSAGE_LENGTH,
  PROTOCOL_VERSION,
  parseClientMsg,
  type ErrorCode,
  type ServerMsg,
} from '../../shared/protocol.ts';
import type { Game, TradeProblem } from './game.ts';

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
};

/** Mehr Nachrichten pro Sekunde werden verworfen. */
const MAX_MESSAGES_PER_SECOND = 40;
/** Ab so vielen Nachrichten pro Sekunde wird die Verbindung getrennt. */
const FLOOD_MESSAGES_PER_SECOND = 400;
/** Stockt eine Verbindung, werden Zustandsmeldungen für sie ausgelassen. */
const MAX_BUFFERED_BYTES = 256 * 1024;
const HEARTBEAT_MS = 5000;

interface Connection {
  playerId: number | null;
  alive: boolean;
  windowStart: number;
  windowCount: number;
}

export interface Net {
  /** Schickt den aktuellen Zustand und alle angefallenen Meldungen an die Spieler. */
  broadcastState(): void;
  close(): Promise<void>;
  /** Zähler für verworfene Nachrichten, nur zur Kontrolle. */
  readonly stats: { dropped: number };
}

export function attachNet(httpServer: HttpServer, game: Game, log: (line: string) => void): Net {
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    // Bytes; großzügiger als die Zeichenprüfung, damit Umlaute Platz haben.
    maxPayload: MAX_CLIENT_MESSAGE_LENGTH * 4,
  });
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
    const youChanged = new Set<number>();
    for (const event of game.drainEvents()) {
      switch (event.type) {
        case 'roster':
          rosterChanged = true;
          break;
        case 'you':
          youChanged.add(event.playerId);
          break;
        case 'toast':
          sendTo(event.playerId, { type: 'toast', text: event.text });
          break;
        case 'fired':
          sendTo(event.playerId, { type: 'fired', side: event.side, reloadMs: event.reloadMs });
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
      else send(ws, { type: 'tradeFailed', text: TRADE_TEXT[result.problem] });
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
      you: game.youState(player),
      ships: game.shipInfos(),
    });
    broadcastRoster();
    log(`${player.name} ${result.resumed ? 'ist wieder an Bord' : 'sticht in See'} (${game.onlinePlayers().length} auf See)`);
  };

  wss.on('connection', (ws) => {
    const conn: Connection = { playerId: null, alive: true, windowStart: Date.now(), windowCount: 0 };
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
    close(): Promise<void> {
      clearInterval(heartbeat);
      for (const ws of connections.keys()) ws.terminate();
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
