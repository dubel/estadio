import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/**
 * `make dev-run` (VITE_SV_DEV=1): serwer deweloperski podaje hasło prywatnego wariantu (zdjecia/demo/HASLO.txt,
 * poza gitem) pod /__sv-dev, tylko klientom z localhost; gra bierze je zamiast pytać (src/private.ts). Wyłącznie
 * w `vite serve`, nigdy w buildzie.
 */
function svDev(): Plugin {
  return {
    name: 'sv-dev',
    apply: 'serve',
    configureServer(server) {
      if (process.env.VITE_SV_DEV !== '1') return;
      server.middlewares.use('/__sv-dev', (req, res) => {
        const ip = req.socket.remoteAddress ?? '';
        if (!/^(127\.|::1$|::ffff:127\.)/.test(ip)) { res.statusCode = 403; res.end(); return; }
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(readFileSync('zdjecia/demo/HASLO.txt', 'utf8').trim());
      });
    }
  };
}

export default defineConfig({
  // Względna baza: build działa spod podścieżki (GitHub Pages: dubel.dev/estadio/)
  base: './',
  plugins: [svDev()],
  server: {
    port: 3000,
    open: false,
    host: true
  },
  build: {
    target: 'esnext'
  }
});
