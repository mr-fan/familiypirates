// Baut Webserver, WebSocket und Simulation zusammen.
// Von main.ts gestartet und in den Tests direkt benutzt.

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Config } from './config.ts';
import { Game } from './game.ts';
import { attachNet } from './net.ts';
import { createStaticHandler } from './static.ts';

export interface ServerOptions {
  config: Config;
  /** Ordner mit der gebauten Webseite. */
  clientDir: string;
  host: string;
  port: number;
  log?: (line: string) => void;
}

export interface RunningServer {
  port: number;
  game: Game;
  stats: { dropped: number };
  stop(): Promise<void>;
}

/** Bei einem Hänger höchstens so viele Schritte auf einmal nachholen. */
const MAX_CATCH_UP_STEPS = 5;

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const log = options.log ?? (() => {});
  const game = new Game(options.config);
  const httpServer = createServer(createStaticHandler(options.clientDir));
  const net = attachNet(httpServer, game, log);

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(options.port, options.host, () => {
      httpServer.off('error', reject);
      resolve();
    });
  });

  // Fester Takt: Die Simulation rechnet immer mit derselben Schrittlänge,
  // egal wie genau der Zeitgeber gerade ist.
  const stepMs = 1000 / game.tickRate;
  let nextStep = performance.now() + stepMs;
  let timer: NodeJS.Timeout;
  const loop = (): void => {
    const now = performance.now();
    let steps = 0;
    while (now >= nextStep && steps < MAX_CATCH_UP_STEPS) {
      game.step();
      nextStep += stepMs;
      steps++;
    }
    // Nach einem langen Hänger nicht ewig hinterherrechnen.
    if (now >= nextStep) nextStep = now + stepMs;
    if (steps > 0) net.broadcastState();
    timer = setTimeout(loop, Math.max(1, nextStep - performance.now()));
  };
  timer = setTimeout(loop, stepMs);

  return {
    port: (httpServer.address() as AddressInfo).port,
    game,
    stats: net.stats,
    async stop(): Promise<void> {
      clearTimeout(timer);
      await net.close();
      httpServer.closeAllConnections();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}
