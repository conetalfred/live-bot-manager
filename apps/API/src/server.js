import 'dotenv/config';
import express from 'express';
import cors from 'cors';

const app = express();
const port = Number(process.env.PORT || 3001);
const allowedOrigin = process.env.WEB_ORIGIN || 'http://localhost:5173';

app.use(cors({ origin: allowedOrigin.split(',').map((v) => v.trim()) }));
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'live-bot-manager-api',
    timestamp: new Date().toISOString()
  });
});

app.get('/api/v1', (_req, res) => {
  res.json({
    name: 'LIVE BOT MANAGER',
    version: '0.1.0',
    modules: ['dashboard', 'devices-lab', 'live-manager', 'live-clipper', 'subscriptions']
  });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`LIVE BOT MANAGER API listening on ${port}`);
});
