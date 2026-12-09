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


function requireSuperadmin(req, res, next) {
  if (req.user?.role !== 'superadmin') return res.status(403).json({ error: 'forbidden', message: 'Esta sección es solo para el superadministrador.' });
  next();
}

app.get('/api/v1/admin/overview', requireDatabase, authenticate, requireSuperadmin, async (_req, res, next) => {
  try {
    const [users, activeSubs, pendingSubs, revenue] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS total FROM users WHERE role = $1', ['user']),
      pool.query("SELECT COUNT(*)::int AS total FROM subscriptions WHERE status = 'active' AND (ends_at IS NULL OR ends_at > NOW())"),
      pool.query("SELECT COUNT(*)::int AS total FROM subscriptions WHERE status = 'pending'"),
      pool.query("SELECT COALESCE(SUM(p.price_usd), 0)::numeric(12,2) AS total FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.status = 'active' AND (s.ends_at IS NULL OR s.ends_at > NOW())")
    ]);
    res.json({ users: users.rows[0].total, activeSubscriptions: activeSubs.rows[0].total, pendingSubscriptions: pendingSubs.rows[0].total, activePlanValueUsd: revenue.rows[0].total });
  } catch (error) { next(error); }
});

app.get('/api/v1/admin/users', requireDatabase, authenticate, requireSuperadmin, async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT u.id, u.name, u.email, u.role, u.created_at,
        s.status AS subscription_status, s.ends_at,
        p.name AS plan_name, p.billing_period
      FROM users u
      LEFT JOIN LATERAL (
        SELECT * FROM subscriptions WHERE user_id = u.id
        ORDER BY created_at DESC LIMIT 1
      ) s ON TRUE
      LEFT JOIN plans p ON p.id = s.plan_id
      ORDER BY u.created_at DESC LIMIT 500
    `);
    res.json({ users: result.rows });
  } catch (error) { next(error); }
});

app.get('/api/v1/admin/plans', requireDatabase, authenticate, requireSuperadmin, async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT id, code, name, billing_period, price_usd, active FROM plans ORDER BY billing_period, id');
    res.json({ currency: 'USD', plans: result.rows });
  } catch (error) { next(error); }
});

app.patch('/api/v1/admin/plans/:code', requireDatabase, authenticate, requireSuperadmin, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const price = Number(req.body?.price_usd);
    const active = req.body?.active;
    if (name.length < 2 || name.length > 100 || !Number.isFinite(price) || price < 0 || price > 100000 || typeof active !== 'boolean') {
      return res.status(400).json({ error: 'invalid_plan', message: 'Revisa el nombre, precio en USD y estado del plan.' });
    }
    const result = await pool.query(
      'UPDATE plans SET name = $1, price_usd = $2, active = $3 WHERE code = $4 RETURNING id, code, name, billing_period, price_usd, active',
      [name, price, active, req.params.code]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'plan_not_found', message: 'No se encontró ese plan.' });
    res.json({ plan: result.rows[0] });
  } catch (error) { next(error); }
});


app.get('/api/v1/admin/subscriptions', requireDatabase, authenticate, requireSuperadmin, async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT s.id, s.status, s.starts_at, s.ends_at, s.created_at,
        u.name AS user_name, u.email AS user_email,
        p.code AS plan_code, p.name AS plan_name, p.billing_period, p.price_usd
      FROM subscriptions s
      JOIN users u ON u.id = s.user_id
      JOIN plans p ON p.id = s.plan_id
      ORDER BY s.created_at DESC LIMIT 500
    `);
    res.json({ subscriptions: result.rows });
  } catch (error) { next(error); }
});

app.patch('/api/v1/admin/subscriptions/:id', requireDatabase, authenticate, requireSuperadmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const action = String(req.body?.action || '');
    if (!Number.isSafeInteger(id) || id < 1 || !['extend','cancel','activate'].includes(action)) {
      return res.status(400).json({ error: 'invalid_subscription_action', message: 'La acción solicitada no es válida.' });
    }
    let result;
    if (action === 'cancel') {
      result = await pool.query(
        "UPDATE subscriptions SET status = 'cancelled' WHERE id = $1 AND status IN ('active','pending') RETURNING id, status, starts_at, ends_at",
        [id]
      );
    } else if (action === 'activate') {
      const days = Number(req.body?.days || 30);
      if (!Number.isInteger(days) || days < 1 || days > 3660) return res.status(400).json({ error: 'invalid_duration', message: 'La duración debe estar entre 1 y 3660 días.' });
      result = await pool.query(
        "UPDATE subscriptions SET status = 'active', starts_at = NOW(), ends_at = NOW() + ($2 * INTERVAL '1 day') WHERE id = $1 RETURNING id, status, starts_at, ends_at",
        [id, days]
      );
    } else {
      const days = Number(req.body?.days || 30);
      if (!Number.isInteger(days) || days < 1 || days > 3660) return res.status(400).json({ error: 'invalid_duration', message: 'La extensión debe estar entre 1 y 3660 días.' });
      result = await pool.query(
        "UPDATE subscriptions SET status = 'active', ends_at = GREATEST(COALESCE(ends_at, NOW()), NOW()) + ($2 * INTERVAL '1 day') WHERE id = $1 RETURNING id, status, starts_at, ends_at",
        [id, days]
      );
    }
    if (!result.rowCount) return res.status(404).json({ error: 'subscription_not_found', message: 'No se encontró una suscripción que pueda modificarse.' });
    res.json({ subscription: result.rows[0] });
  } catch (error) { next(error); }
});

app.post('/api/v1/admin/subscriptions', requireDatabase, authenticate, requireSuperadmin, async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const planCode = String(req.body?.plan_code || '').trim();
    const days = Number(req.body?.days || 30);
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || !Number.isInteger(days) || days < 1 || days > 3660) {
      return res.status(400).json({ error: 'invalid_subscription', message: 'Correo o duración no válidos.' });
    }
    const user = await pool.query('SELECT id FROM users WHERE email = $1 AND role = $2', [email, 'user']);
    if (!user.rowCount) return res.status(404).json({ error: 'user_not_found', message: 'No existe un usuario con ese correo.' });
    const plan = await pool.query('SELECT id FROM plans WHERE code = $1', [planCode]);
    if (!plan.rowCount) return res.status(404).json({ error: 'plan_not_found', message: 'No se encontró ese plan.' });
    const result = await pool.query(
      "INSERT INTO subscriptions (user_id, plan_id, status, starts_at, ends_at) VALUES ($1, $2, 'active', NOW(), NOW() + ($3 * INTERVAL '1 day')) RETURNING id, status, starts_at, ends_at",
      [user.rows[0].id, plan.rows[0].id, days]
    );
    res.status(201).json({ subscription: result.rows[0] });
  } catch (error) { next(error); }
});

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
