// Wal und Geisterschiff im Browser: derselbe Ablauf wie begegnungen.mjs, nur mit anderen Begegnungen.
process.env.BEGEGNUNGEN = 'wal';
await import('./begegnungen.mjs');
