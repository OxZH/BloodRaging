/// <reference types="vitest/config" />
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

type RoomHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

/** Serves `POST /api/room` in `vite dev` from server/room.ts with the in-memory store (no Redis needed). */
function onlineRoomApi(): Plugin {
  return {
    name: 'blood-rage-room-api',
    configureServer(server) {
      server.middlewares.use('/api/room', async (req, res, next) => {
        try {
          const mod = (await server.ssrLoadModule('/server/room.ts')) as { default: RoomHandler };
          await mod.default(req, res);
        } catch (error) {
          if (error instanceof Error) server.ssrFixStacktrace(error);
          next(error);
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), onlineRoomApi()],
  server: { host: '127.0.0.1', port: 5173 },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
  },
});
