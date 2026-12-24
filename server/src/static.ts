// Liefert die fertige Webseite (client/dist) aus. Nichts kommt aus dem Internet.

import { createReadStream, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.glb': 'model/gltf-binary',
};

function plain(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

export function createStaticHandler(rootDir: string) {
  const root = normalize(rootDir);

  return (req: IncomingMessage, res: ServerResponse): void => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      plain(res, 405, 'Nicht erlaubt.');
      return;
    }

    let pathname: string;
    try {
      pathname = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
    } catch {
      plain(res, 400, 'Ungültige Adresse.');
      return;
    }
    if (pathname.includes('\0')) {
      plain(res, 400, 'Ungültige Adresse.');
      return;
    }
    if (pathname.endsWith('/')) pathname += 'index.html';

    // Nichts außerhalb von client/dist ausliefern.
    const filePath = normalize(join(root, pathname));
    if (!filePath.startsWith(root + sep)) {
      plain(res, 403, 'Nicht erlaubt.');
      return;
    }

    let size: number;
    try {
      const stat = statSync(filePath);
      if (!stat.isFile()) throw new Error('keine Datei');
      size = stat.size;
    } catch {
      if (pathname === '/index.html') {
        plain(res, 503, 'Die Webseite ist noch nicht gebaut. Bitte auf dem Server "npm run build" ausführen.');
      } else {
        plain(res, 404, 'Nicht gefunden.');
      }
      return;
    }

    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': size,
      // Im LAN ist Neuladen billig, dafür sieht nach einem Update niemand alte Dateien.
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(filePath)
      .on('error', () => res.destroy())
      .pipe(res);
  };
}
