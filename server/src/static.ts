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
  '.pdf': 'application/pdf',
};

function plain(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

/**
 * Liefert Dateien aus rootDir aus. mounts: weitere Ordner unter einer festen
 * Adresse, z. B. { '/musik/': '/pfad/zu/musik' }. Auch dort gilt: nichts
 * außerhalb des Ordners.
 */
export function createStaticHandler(rootDir: string, mounts: Record<string, string> = {}) {
  const root = normalize(rootDir);
  const extra = Object.entries(mounts).map(([prefix, dir]) => ({ prefix, dir: normalize(dir) }));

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

    // Nichts außerhalb des jeweiligen Ordners ausliefern.
    const mount = extra.find((m) => pathname.startsWith(m.prefix));
    const base = mount ? mount.dir : root;
    const filePath = normalize(join(base, mount ? pathname.slice(mount.prefix.length) : pathname));
    if (!filePath.startsWith(base + sep)) {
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

    const headers: Record<string, string | number> = {
      'Content-Type': MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      // Im LAN ist Neuladen billig, dafür sieht nach einem Update niemand alte Dateien.
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Accept-Ranges': 'bytes',
    };

    // Teilabruf: Browser holen Musik stückweise und springen damit an den Anfang zurück.
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && (range[1] !== '' || range[2] !== '') && size > 0) {
      const start = range[1] === '' ? Math.max(0, size - Number(range[2])) : Number(range[1]);
      const end = range[1] === '' || range[2] === '' ? size - 1 : Math.min(size - 1, Number(range[2]));
      if (start > end || start >= size) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` });
        res.end();
        return;
      }
      res.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}` });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      createReadStream(filePath, { start, end })
        .on('error', () => res.destroy())
        .pipe(res);
      return;
    }

    res.writeHead(200, { ...headers, 'Content-Length': size });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(filePath)
      .on('error', () => res.destroy())
      .pipe(res);
  };
}
