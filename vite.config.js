import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const rooms = new Map();
const listeners = new Map();
function liveScores() {
  return {
    name: 'live-scores',
    configureServer(server) {
      server.middlewares.use('/__score', (req, res) => {
        const url = new URL(req.url, 'http://localhost');
        const room = (url.searchParams.get('room') || '').toUpperCase();
        if (!room) { res.statusCode = 400; return res.end('room required'); }
        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json');
          return res.end(JSON.stringify(rooms.get(room) || null));
        }
        if (req.method === 'POST') {
          let body = '';
          req.on('data', chunk => { body += chunk; });
          req.on('end', () => {
            try {
              const state = JSON.parse(body);
              rooms.set(room, state);
              for (const client of listeners.get(room) || []) client.write(`data: ${JSON.stringify(state)}\n\n`);
              res.setHeader('Content-Type', 'application/json');
              res.end('{"ok":true}');
            } catch { res.statusCode = 400; res.end('invalid state'); }
          });
          return;
        }
        res.statusCode = 405; res.end();
      });
      server.middlewares.use('/__score-events', (req, res) => {
        const url = new URL(req.url, 'http://localhost');
        const room = (url.searchParams.get('room') || '').toUpperCase();
        if (!room) { res.statusCode = 400; return res.end(); }
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        res.write(`data: ${JSON.stringify(rooms.get(room) || null)}\n\n`);
        const clients = listeners.get(room) || new Set(); clients.add(res); listeners.set(room, clients);
        req.on('close', () => { clients.delete(res); if (!clients.size) listeners.delete(room); });
      });
    },
  };
}
export default defineConfig({ plugins: [react(), liveScores()] });
