import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { checkDatabase, initializeDatabase, pool } from './db.js';
import { hashPassword, verifyPassword, createToken, readToken } from './security.js';

const app = express();
const port = Number(process.env.PORT || 3001);
const configuredOrigins = (process.env.WEB_ORIGIN || '*').split(',').map((value) => value.trim()).filter(Boolean);

app.disable('x-powered-by');
app.use(cors({
  origin(origin, callback) {
    if (!origin || configuredOrigins.includes('*') || configuredOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed by CORS'));
  }
}));
app.use(express.json({ limit: '1mb' }));

function requireDatabase(_req, res, next) {
  if (!pool) return res.status(503).json({ error: 'database_not_configured', message: 'La base de datos todavía no está configurada.' });
  next();
}

async function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  const claims = readToken(token);
  if (!claims) return res.status(401).json({ error: 'unauthorized', message: 'Inicia sesión para continuar.' });
  try {
    const result = await pool.query('SELECT id, name, email, role, created_at FROM users WHERE id = $1', [claims.sub]);
    if (!result.rowCount) return res.status(401).json({ error: 'unauthorized', message: 'La sesión ya no es válida.' });
    req.user = result.rows[0];
    next();
  } catch (error) { next(error); }
}

app.get('/', (_req, res) => res.json({
  name: 'LIVE BOT MANAGER API', status: 'online',
  endpoints: ['/health', '/api/v1', '/api/v1/status', '/api/v1/auth/register', '/api/v1/auth/login']
}));
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'live-bot-manager-api', timestamp: new Date().toISOString() }));

app.get('/api/v1', (_req, res) => res.json({
  name: 'LIVE BOT MANAGER', version: '0.3.0', status: 'online',
  subscription: { currency: 'USD', billingPeriods: ['monthly', 'yearly'], freeTrial: false, accessRequiresActiveSubscription: true },
  modules: [
    { id: 'dashboard', name: 'Panel principal', status: 'interface' },
    { id: 'auth', name: 'Registro e inicio de sesión', status: 'available' },
    { id: 'subscriptions', name: 'Suscripciones', status: 'foundation' },
    { id: 'devices-lab', name: 'Laboratorio Android', status: 'planned' },
    { id: 'live-manager', name: 'Gestión de LIVE', status: 'planned' },
    { id: 'live-clipper', name: 'LIVE Clipper', status: 'planned' },
    { id: 'user-management', name: 'Gestión de usuarios', status: 'foundation' }
  ],
  deployment: 'railway'
}));

app.get('/api/v1/status', async (_req, res) => res.json({
  api: 'online', database: await checkDatabase(), timestamp: new Date().toISOString()
}));

app.post('/api/v1/auth/register', requireDatabase, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (name.length < 2 || name.length > 100) return res.status(400).json({ error: 'invalid_name', message: 'Escribe un nombre válido.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) return res.status(400).json({ error: 'invalid_email', message: 'Escribe un correo válido.' });
    if (password.length < 10 || password.length > 128) return res.status(400).json({ error: 'weak_password', message: 'La contraseña debe tener entre 10 y 128 caracteres.' });
    const passwordHash = await hashPassword(password);
    const result = await pool.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email, role, created_at',
      [name, email, passwordHash]
    );
    const user = result.rows[0];
    return res.status(201).json({
      message: 'Cuenta creada. Para utilizar los módulos necesitas una suscripción activa.',
      user, token: createToken(user), subscriptionRequired: true
    });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'email_exists', message: 'Ya existe una cuenta con ese correo.' });
    next(error);
  }
});

app.post('/api/v1/auth/login', requireDatabase, async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const result = await pool.query('SELECT id, name, email, role, password_hash, created_at FROM users WHERE email = $1', [email]);
    const account = result.rows[0];
    if (!account || !(await verifyPassword(password, account.password_hash))) {
      return res.status(401).json({ error: 'invalid_credentials', message: 'Correo o contraseña incorrectos.' });
    }
    const { password_hash: _passwordHash, ...user } = account;
    const subscription = await pool.query(
      `SELECT s.status, s.starts_at, s.ends_at, p.name AS plan_name, p.billing_period
       FROM subscriptions s JOIN plans p ON p.id = s.plan_id
       WHERE s.user_id = $1 AND s.status = 'active' AND (s.ends_at IS NULL OR s.ends_at > NOW())
       ORDER BY s.ends_at DESC NULLS LAST LIMIT 1`,
      [user.id]
    );
    return res.json({
      user, token: createToken(user), subscription: subscription.rows[0] || null,
      access: user.role === 'superadmin' || subscription.rowCount > 0
    });
  } catch (error) { next(error); }
});

app.get('/api/v1/auth/me', requireDatabase, authenticate, async (req, res, next) => {
  try {
    const subscription = await pool.query(
      `SELECT s.status, s.starts_at, s.ends_at, p.name AS plan_name, p.billing_period
       FROM subscriptions s JOIN plans p ON p.id = s.plan_id
       WHERE s.user_id = $1 AND s.status = 'active' AND (s.ends_at IS NULL OR s.ends_at > NOW())
       ORDER BY s.ends_at DESC NULLS LAST LIMIT 1`,
      [req.user.id]
    );
    res.json({ user: req.user, subscription: subscription.rows[0] || null, access: req.user.role === 'superadmin' || subscription.rowCount > 0 });
  } catch (error) { next(error); }
});

app.get('/api/v1/plans', requireDatabase, async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT code, name, billing_period, price_usd, active FROM plans WHERE active = TRUE ORDER BY price_usd ASC');
    res.json({ currency: 'USD', freeTrial: false, plans: result.rows });
  } catch (error) { next(error); }
});

app.use((_req, res) => res.status(404).json({ error: 'not_found', message: 'La ruta solicitada no existe.' }));
app.use((error, _req, res, _next) => {
  console.error('API error:', error.message);
  if (error.code === '23505') return res.status(409).json({ error: 'conflict', message: 'El registro ya existe.' });
  res.status(500).json({ error: 'internal_error', message: 'Error interno del servidor.' });
});

const start = async () => {
  try {
    if (pool) {
      await initializeDatabase();
      console.log('Database schema checked.');
    } else {
      console.warn('DATABASE_URL is not configured; account features are disabled.');
    }
  } catch (error) {
    console.error('Database initialization failed:', error.message);
  }
  app.listen(port, '0.0.0.0', () => console.log(`LIVE BOT MANAGER API listening on ${port}`));
};
start();
