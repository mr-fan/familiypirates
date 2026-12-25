// Baut Webserver, WebSocket und Simulation zusammen.
// Von main.ts gestartet und in den Tests direkt benutzt.

import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { MUSIC_OCCASIONS, type MusicList } from '../../shared/protocol.ts';
import type { AddressInfo } from 'node:net';
import type { Config } from './config.ts';
import { Game } from './game.ts';
import { attachNet } from './net.ts';
import { loadSave, writeSave } from './save.ts';
import { createStaticHandler } from './static.ts';

export interface ServerOptions {
  config: Config;
  /** Ordner mit der gebauten Webseite. */
  clientDir: string;
  host: string;
  port: number;
  /** Datei für den Speicherstand. Ohne Angabe wird nichts gespeichert. */
  saveFile?: string;
  /** Ordner mit den Musikdateien. Ohne Angabe gibt es keine Musik. */
  musicDir?: string;
  log?: (line: string) => void;
}

export interface RunningServer {
  port: number;
  game: Game;
  stats: { dropped: number };
  /** Speichert sofort, falls sich etwas geändert hat. */
  save(): void;
  stop(): Promise<void>;
}

/** Lässt von der Liste aus music.json nur die Stücke übrig, die im Musikordner wirklich liegen. */
export function availableMusic(wanted: MusicList, musicDir: string | undefined): MusicList {
  const music = {} as MusicList;
  for (const occasion of MUSIC_OCCASIONS) {
    music[occasion] = musicDir ? wanted[occasion].filter((name) => existsSync(join(musicDir, name))) : [];
  }
  return music;
}

/** Bei einem Hänger höchstens so viele Schritte auf einmal nachholen. */
const MAX_CATCH_UP_STEPS = 5;

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const log = options.log ?? (() => {});
  const game = new Game(options.config);
  const saveFile = options.saveFile;

  if (saveFile) {
    const loaded = loadSave(saveFile);
    if (loaded.status === 'ok') {
      log(`Spielstand geladen, Kapitäne: ${game.importState(loaded.data)}`);
    } else if (loaded.status === 'broken') {
      log(`ACHTUNG: Der Spielstand war nicht lesbar und liegt jetzt in ${loaded.movedTo}. Es beginnt ein neues Spiel.`);
    } else {
      log('Kein Spielstand gefunden. Es beginnt ein neues Spiel.');
    }
    game.dirty = false;
  }

  const save = (): void => {
    if (!saveFile || !game.dirty) return;
    try {
      writeSave(saveFile, game.exportState());
      game.dirty = false;
    } catch (err) {
      log(`ACHTUNG: Speichern fehlgeschlagen: ${(err as Error).message}`);
    }
  };
  const saveTimer = setInterval(save, options.config.game.saveIntervalSeconds * 1000);
  const music = availableMusic(options.config.music, options.musicDir);
  const pieces = new Set(Object.values(music).flat()).size;
  if (options.musicDir) {
    log(pieces > 0 ? `Musik: ${pieces} Stücke gefunden.` : 'Musik: keine Dateien gefunden. Wie sie ins Spiel kommt, steht in musik/LIESMICH.md.');
  }
  const mounts: Record<string, string> = options.musicDir ? { '/musik/': options.musicDir } : {};
  const httpServer = createServer(createStaticHandler(options.clientDir, mounts));
  const net = attachNet(httpServer, game, log, music);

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
      clearInterval(saveTimer);
      await net.close();
      httpServer.closeAllConnections();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      // Zum Schluss, wenn alle abgemeldet sind und nichts mehr fährt.
      save();
    },
    save,
  };
}
