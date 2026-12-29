// Baut Webserver, WebSocket und Simulation zusammen.
// Von main.ts gestartet und in den Tests direkt benutzt.

import { randomInt } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { MAX_SLOTS, MUSIC_OCCASIONS, type MusicList, type NewGameMsg, type SlotInfo } from '../../shared/protocol.ts';
import type { AddressInfo } from 'node:net';
import type { Config } from './config.ts';
import { Game } from './game.ts';
import { attachNet } from './net.ts';
import { OwnSayings } from './ownSayings.ts';
import { loadSave, writeSave } from './save.ts';
import { settingsOptions } from './settings.ts';
import { Slots } from './slots.ts';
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
  /** Die vierstellige Spielleiter-Zahl. Ohne Angabe würfelt der Server eine und schreibt sie ins Protokoll. */
  gmPin?: string;
  log?: (line: string) => void;
}

export type AdminResult = { ok: boolean; text: string };

/** Was nur der Spielleiter darf. net.ts prüft vorher, ob die Spielleiter-Zahl stimmt. */
export interface Admin {
  checkPin(pin: string): AdminResult;
  slots(): { available: boolean; slots: SlotInfo[] };
  saveSlot(name: string): AdminResult;
  loadSlot(id: string): AdminResult;
  deleteSlot(id: string): AdminResult;
  newGame(msg: NewGameMsg): AdminResult;
}

/** Nach so vielen falschen Spielleiter-Zahlen ist eine Weile Schluss. */
const MAX_WRONG_PINS = 8;
const PIN_LOCK_MS = 5 * 60 * 1000;

export interface RunningServer {
  port: number;
  /** Das laufende Spiel. Nach "Neues Spiel" oder dem Laden eines Stands ist es ein anderes. */
  readonly game: Game;
  /** Die Spielleiter-Zahl, mit der dieser Server läuft. */
  gmPin: string;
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
  const config = options.config;
  const saveFile = options.saveFile;
  // Selbst gedichtete Sprüche gelten für alle Spiele auf diesem Server. Sie liegen neben dem Spielstand.
  const own = new OwnSayings();
  if (saveFile) {
    const ownFile = join(dirname(saveFile), 'sprueche.json');
    const loaded = loadSave(ownFile);
    if (loaded.status === 'ok') log(`Eigene Sprüche: ${own.importState(loaded.data)}`);
    else if (loaded.status === 'broken') log(`ACHTUNG: Die eigenen Sprüche waren nicht lesbar und liegen jetzt in ${loaded.movedTo}.`);
    own.onChange = () => {
      try {
        writeSave(ownFile, own.exportState());
      } catch (err) {
        log(`ACHTUNG: Die eigenen Sprüche konnten nicht gespeichert werden: ${(err as Error).message}`);
      }
    };
  }
  let game = new Game(config, Math.random, undefined, own);
  const slots = saveFile ? new Slots(join(dirname(saveFile), 'staende')) : null;
  const gmPin = options.gmPin && /^[0-9]{4}$/.test(options.gmPin) ? options.gmPin : String(randomInt(0, 10000)).padStart(4, '0');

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
  const saveTimer = setInterval(save, config.game.saveIntervalSeconds * 1000);
  const music = availableMusic(options.config.music, options.musicDir);
  const pieces = new Set(Object.values(music).flat()).size;
  if (options.musicDir) {
    log(pieces > 0 ? `Musik: ${pieces} Stücke gefunden.` : 'Musik: keine Dateien gefunden. Wie sie ins Spiel kommt, steht in musik/LIESMICH.md.');
  }
  const mounts: Record<string, string> = options.musicDir ? { '/musik/': options.musicDir } : {};
  const httpServer = createServer(createStaticHandler(options.clientDir, mounts));

  /** Tauscht das laufende Spiel aus. Alle Kapitäne melden sich danach von selbst neu an. */
  const replaceGame = (next: Game, text: string): void => {
    game = next;
    net.replaceGame(next, text);
    game.dirty = true;
    save();
  };

  /** Sichert das laufende Spiel, bevor es ersetzt wird. */
  const backup = (name: string): void => {
    try {
      slots?.save(name, true, game);
    } catch (err) {
      log(`ACHTUNG: Sicherung fehlgeschlagen: ${(err as Error).message}`);
    }
  };

  let wrongPins = 0;
  let pinLockedUntil = 0;
  const admin: Admin = {
    checkPin(pin) {
      const now = Date.now();
      if (now < pinLockedUntil) return { ok: false, text: 'Zu viele falsche Versuche. Bitte warte ein paar Minuten.' };
      if (pin === gmPin) {
        wrongPins = 0;
        return { ok: true, text: 'Stimmt. Du bist jetzt Spielleiter.' };
      }
      wrongPins++;
      if (wrongPins >= MAX_WRONG_PINS) {
        wrongPins = 0;
        pinLockedUntil = now + PIN_LOCK_MS;
      }
      return { ok: false, text: 'Das ist nicht die Spielleiter-Zahl.' };
    },
    slots() {
      try {
        return { available: slots !== null, slots: slots?.list() ?? [] };
      } catch {
        return { available: false, slots: [] };
      }
    },
    saveSlot(name) {
      if (!slots) return { ok: false, text: 'Dieser Server speichert keine Spielstände.' };
      try {
        const saved = slots.save(name, false, game);
        if (!saved) return { ok: false, text: `Es gibt schon ${MAX_SLOTS} Spielstände. Lösche zuerst einen.` };
        return { ok: true, text: `Spielstand „${saved.name}“ ist gesichert.` };
      } catch (err) {
        log(`ACHTUNG: Spielstand sichern fehlgeschlagen: ${(err as Error).message}`);
        return { ok: false, text: 'Der Spielstand konnte nicht gesichert werden.' };
      }
    },
    loadSlot(id) {
      if (!slots) return { ok: false, text: 'Dieser Server speichert keine Spielstände.' };
      const info = slots.list().find((slot) => slot.id === id);
      const data = info ? slots.read(id) : null;
      if (!info || typeof data !== 'object' || data === null || !Array.isArray((data as { players?: unknown }).players)) {
        return { ok: false, text: 'Dieser Spielstand ist nicht lesbar.' };
      }
      const next = new Game(config, Math.random, undefined, own);
      next.importState(data);
      backup('Vor dem Laden');
      replaceGame(next, `Der Spielstand „${info.name}“ wird geladen. Gleich geht es weiter.`);
      return { ok: true, text: `Spielstand „${info.name}“ ist geladen.` };
    },
    deleteSlot(id) {
      if (!slots) return { ok: false, text: 'Dieser Server speichert keine Spielstände.' };
      try {
        return slots.delete(id) ? { ok: true, text: 'Der Spielstand ist gelöscht.' } : { ok: false, text: 'Diesen Spielstand gibt es nicht mehr.' };
      } catch {
        return { ok: false, text: 'Der Spielstand konnte nicht gelöscht werden.' };
      }
    },
    newGame(msg) {
      if (msg.mode === 'campaign') {
        game.newCampaign(msg.campaign);
        return { ok: true, text: 'Die neue Kampagne hat begonnen.' };
      }
      if (!config.settings.startGold.includes(msg.startGold) || !config.settings.startShips.includes(msg.startShip)) {
        return { ok: false, text: 'Diese Startbedingungen stehen nicht zur Auswahl.' };
      }
      // Die Schwierigkeit bleibt, wie sie eingestellt war. Alles andere beginnt neu.
      const next = new Game(config, Math.random, {
        ...game.settingsInfo(),
        gentle: [],
        round: 1,
        startGold: msg.startGold,
        startShip: msg.startShip,
        campaign: msg.campaign,
      }, own);
      // Schiffsname, Farbe und Flagge gehören den Kindern, nicht dem Spielstand: Sie ziehen mit um.
      next.keepStyles(game);
      backup('Vor dem neuen Spiel');
      replaceGame(next, 'Ein neues Spiel beginnt. Gleich geht es los.');
      return { ok: true, text: 'Das neue Spiel hat begonnen.' };
    },
  };

  const net = attachNet(httpServer, game, log, music, admin, settingsOptions(config));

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
    get game(): Game {
      return game;
    },
    gmPin,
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
