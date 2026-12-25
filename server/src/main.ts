// Startpunkt des Spielservers: npm start

import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ConfigError, loadConfig } from './config.ts';
import { startServer } from './server.ts';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const clientDir = join(projectRoot, 'client', 'dist');

function log(line: string): void {
  const time = new Date().toLocaleTimeString('de-DE');
  console.log(`[${time}] ${line}`);
}

function lanAddresses(): string[] {
  const result: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const entry of list ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) result.push(entry.address);
    }
  }
  return result;
}

async function main(): Promise<void> {
  // DATA_DIR: ein anderer Ordner mit Spielwerten, z. B. zum Ausprobieren.
  const config = loadConfig(process.env.DATA_DIR ?? join(projectRoot, 'data'));

  // PORT und HOST lassen sich beim Start überschreiben, z. B. PORT=8080 npm start
  const envPort = process.env.PORT;
  const port = envPort === undefined ? config.game.port : Number(envPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError(`PORT "${envPort}" ist keine gültige Portnummer.`);
  }
  // 0.0.0.0 = auf allen Netzwerkkarten erreichbar, also auch von anderen PCs im LAN.
  const host = process.env.HOST ?? '0.0.0.0';

  // Der Spielstand liegt außerhalb der Versionsverwaltung in save/.
  const saveFile = process.env.SAVE_FILE ?? join(projectRoot, 'save', 'spielstand.json');

  // Die Musik liegt in musik/ und ist nicht im Repository (siehe musik/LIESMICH.md).
  const musicDir = process.env.MUSIK_DIR ?? join(projectRoot, 'musik');

  // Die Spielleiter-Zahl: aus SPIELLEITER, sonst aus der Datei neben dem Spielstand.
  // Gibt es beides nicht, wird einmal eine gewürfelt und in die Datei geschrieben.
  const pinFile = join(dirname(saveFile), 'spielleiter.txt');
  let gmPin = process.env.SPIELLEITER;
  if (gmPin !== undefined && !/^[0-9]{4}$/.test(gmPin)) {
    throw new ConfigError('SPIELLEITER muss aus genau vier Ziffern bestehen, z. B. SPIELLEITER=4711.');
  }
  if (gmPin === undefined && existsSync(pinFile)) {
    const saved = readFileSync(pinFile, 'utf8').trim();
    if (/^[0-9]{4}$/.test(saved)) gmPin = saved;
  }
  if (gmPin === undefined) {
    gmPin = String(randomInt(0, 10000)).padStart(4, '0');
    try {
      mkdirSync(dirname(pinFile), { recursive: true });
      writeFileSync(pinFile, `${gmPin}\n`, 'utf8');
    } catch {
      // Dann gilt die Zahl nur bis zum nächsten Start.
    }
  }

  const server = await startServer({ config, clientDir, host, port, saveFile, musicDir, gmPin, log });

  console.log('');
  console.log('  Piratenspiel läuft.');
  console.log('');
  console.log(`  Auf diesem Rechner:   http://localhost:${server.port}`);
  const addresses = lanAddresses();
  if (addresses.length === 0) {
    console.log('  Im Heimnetz:          keine Netzwerkadresse gefunden');
  }
  for (const address of addresses) {
    console.log(`  Für die Mitspieler:   http://${address}:${server.port}`);
  }
  console.log('');
  console.log(`  Bis zu ${config.game.maxPlayers} Kapitäne gleichzeitig. Beenden mit Strg+C.`);
  console.log(`  Spielstand: ${saveFile}`);
  console.log(`  Spielleiter-Zahl: ${server.gmPin}  (für das Einstellungsmenü im Spiel, steht in ${pinFile})`);
  console.log('');
  if (!existsSync(join(clientDir, 'index.html'))) {
    console.log('  ACHTUNG: Die Webseite ist noch nicht gebaut. Bitte zuerst "npm run build" ausführen.');
    console.log('');
  }

  let stopping = false;
  const shutdown = (): void => {
    if (stopping) return;
    stopping = true;
    log('Server wird beendet.');
    void server.stop().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err: unknown) => {
  if (err instanceof ConfigError) {
    console.error(`Fehler in den Spieldaten: ${err.message}`);
  } else if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE') {
    console.error('Der Port ist schon belegt. Läuft der Server bereits? Sonst mit PORT=3001 npm start einen anderen Port wählen.');
  } else {
    console.error(err);
  }
  process.exit(1);
});
