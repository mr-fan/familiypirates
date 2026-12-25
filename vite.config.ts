import { defineConfig } from 'vite';

// Der Client liegt in client/, das fertige Paket in client/dist.
// Im Entwicklungsmodus (npm run dev) leitet Vite die WebSocket-Verbindung
// an den Spielserver auf Port 3000 weiter.
export default defineConfig({
  root: 'client',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Nicht "assets": dort liegen die Grafiken aus client/public/assets.
    assetsDir: 'build',
    // Nicht verkleinern: Der Verkleinerer von Vite 8 hat beim Zusammenziehen
    // von Funktionen einen Fehler erzeugt ("Cannot access 't' before
    // initialization" in mapArt.ts). Im Heimnetz spielt die Dateigröße keine Rolle.
    minify: false,
    chunkSizeWarningLimit: 10000,
  },
  server: {
    host: true,
    proxy: {
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
});
