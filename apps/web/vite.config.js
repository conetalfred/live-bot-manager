import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const railwayWebHost = 'live-bot-managerweb-production.up.railway.app';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: [railwayWebHost],
  },
  preview: {
    host: '0.0.0.0',
    port: Number(process.env.PORT) || 4173,
    allowedHosts: [railwayWebHost],
  },
});
