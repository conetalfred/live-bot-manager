import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { checkDatabase } from './db.js';

const app = express();
const port = Number(process.env.PORT || 3001);
const configuredOrigins = (process.env.WEB_ORIGIN || '*')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

app.disable('x-powered-by');
app.use(cors({
  origin(origin, callback) {
    // Requests without an Origin header (health checks, curl) are allowed.
    if (!origin || configuredOrigins.includes('*') || configuredOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Origin not allowed by CORS'));
  }
}));
app.use(express.json({ limit: '1mb' }));

app.get('/', (_req, res) => {
  res.status(200).json({
    name: 'LIVE BOT MANAGER API',
    status: 'online',
    message: 'API pública de LIVE BOT MANAGER.',
    endpoints: ['/health', '/api/v1', '/api/v1/status']
  });
});

app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'live-bot-manager-api',
    timestamp: new Date().toISOString()
  });
});

app.get('/api/v1', (_req, res) => {
  res.status(200).json({
    name: 'LIVE BOT MANAGER',
    version: '0.2.0',
    status: 'online',
    subscription: {
      currency: 'USD',
      billingPeriods: ['monthly', 'yearly'],
      freeTrial: false,
      accessRequiresActiveSubscription: true
    },
    modules: [
      { id: 'dashboard', name: 'Panel principal', status: 'interface' },
      { id: 'devices-lab', name: 'Laboratorio Android', status: 'planned' },
      { id: 'live-manager', name: 'Gestión de LIVE', status: 'planned' },
      { id: 'live-clipper', name: 'LIVE Clipper', status: 'planned' },
      { id: 'subscriptions', name: 'Suscripciones', status: 'planned' },
      { id: 'user-management', name: 'Gestión de usuarios', status: 'planned' }
    ],
    deployment: 'railway'
  });
});

app.get('/api/v1/status', async (_req, res) => {
  res.status(200).json({
    api: 'online',
    database: await checkDatabase(),
    timestamp: new Date().toISOString()
  });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'not_found', message: 'La ruta solicitada no existe.' });
});

app.use((error, _req, res, _next) => {
  console.error('API error:', error.message);
  res.status(500).json({ error: 'internal_error', message: 'Error interno del servidor.' });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`LIVE BOT MANAGER API listening on ${port}`);
});
