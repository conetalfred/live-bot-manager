import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { checkDatabase, initializeDatabase, pool } from './db.js';
import { hashPassword, verifyPassword, createToken, readToken } from './security.js';
import { startLiveConnection, stopLiveConnection, getLiveRuntime } from './live.js';
import { createUnityRouter } from './unity/mod-pipeline.js';
import { createIpaSignerRouter } from './ipa-signer.js';
import { randomUUID } from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const freeFireStorage = process.env.FREE_FIRE_S3_ENDPOINT && process.env.FREE_FIRE_S3_BUCKET && process.env.FREE_FIRE_S3_ACCESS_KEY_ID && process.env.FREE_FIRE_S3_SECRET_ACCESS_KEY
  ? new S3Client({
      endpoint: process.env.FREE_FIRE_S3_ENDPOINT,
      region: process.env.FREE_FIRE_S3_REGION || 'auto',
      forcePathStyle: false,
      credentials: { accessKeyId: process.env.FREE_FIRE_S3_ACCESS_KEY_ID, secretAccessKey: process.env.FREE_FIRE_S3_SECRET_ACCESS_KEY }
    })
  : null;
const freeFireBucket = process.env.FREE_FIRE_S3_BUCKET || '';
async function freeFireReadUrl(key) {
  if (!freeFireStorage || !key) return null;
  return getSignedUrl(freeFireStorage, new GetObjectCommand({ Bucket: freeFireBucket, Key: key }), { expiresIn: 3600 });
}
function validFreeFireKey(key) {
  return typeof key === 'string' && key.startsWith('free-fire/') && !key.includes('..') && key.length <= 500;
}

const app = express();
const port = Number(process.env.PORT || 3001);
const configuredOrigins = (process.env.WEB_ORIGIN || 'https://live-bot-managerweb-production.up.railway.app,http://localhost:5173').split(',').map((value) => value.trim()).filter(Boolean);

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Lightweight per-process protection for public account endpoints.
// Limits are intentionally separate so registration abuse cannot lock out logins.
const rateBuckets = new Map();
function rateLimit({ windowMs, max, message }) {
  return (req, res, next) => {
    const now = Date.now();
    const key = req.path + ':' + (req.ip || req.socket.remoteAddress || 'unknown');
    let bucket = rateBuckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      rateBuckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > max) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
      return res.status(429).json({ error: 'too_many_requests', message });
    }
    next();
  };
}
const limitLogin = rateLimit({ windowMs: 15 * 60 * 1000, max: 12, message: 'Demasiados intentos. Espera 15 minutos antes de volver a intentar.' });
const limitRegister = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, message: 'Se alcanzó el límite de registros desde esta conexión. Inténtalo más tarde.' });
const liveSubscriptionGuards = new Map();
function clearLiveSubscriptionGuard(connectionId) {
  const timer = liveSubscriptionGuards.get(String(connectionId));
  if (timer) clearInterval(timer);
  liveSubscriptionGuards.delete(String(connectionId));
}
function startLiveSubscriptionGuard(connectionId, userId) {
  clearLiveSubscriptionGuard(connectionId);
  const key = String(connectionId);
  const timer = setInterval(async () => {
    try {
      const access = await pool.query(
        "SELECT 1 FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.user_id = $1 AND s.status = 'active' AND p.price_usd > 0 AND (s.ends_at IS NULL OR s.ends_at > NOW()) LIMIT 1",
        [userId]
      );
      if (!access.rowCount) {
        clearLiveSubscriptionGuard(key);
        await stopLiveConnection(key);
        await pool.query(
          "UPDATE live_connections SET status = 'stopped', last_error = 'Suscripción inactiva', updated_at = NOW() WHERE id = $1 AND user_id = $2",
          [key, userId]
        );
      }
    } catch (error) {
      console.error('LIVE subscription guard failed:', error.message);
    }
  }, 30000);
  timer.unref();
  liveSubscriptionGuards.set(key, timer);
}

const cleanupRateBuckets = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) if (now >= bucket.resetAt) rateBuckets.delete(key);
}, 5 * 60 * 1000);
cleanupRateBuckets.unref();

app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
  });
  next();
});
app.use(cors({
  origin(origin, callback) {
    if (!origin || configuredOrigins.includes('*') || configuredOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed by CORS'));
  },
  exposedHeaders: ['X-Dump-Count', 'X-Bundle-File-Count', 'X-Primary-Asset-Count', 'X-Total-Extracted', 'X-Dump-Index', 'X-Asset-Index', 'X-Dump-Download-Token', 'Content-Disposition']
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



async function requireActiveSubscription(req, res, next) {
  if (req.user?.role === 'superadmin') return next();
  try {
    const result = await pool.query(
      "SELECT 1 FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.user_id = $1 AND s.status = 'active' AND p.price_usd > 0 AND (s.ends_at IS NULL OR s.ends_at > NOW()) LIMIT 1",
      [req.user.id]
    );
    if (!result.rowCount) return res.status(403).json({ error: 'subscription_required', message: 'Necesitas una suscripción activa para utilizar Gestión de LIVE.' });
    next();
  } catch (error) { next(error); }
}

function requireSuperadmin(req, res, next) {
  if (req.user?.role !== 'superadmin') return res.status(403).json({ error: 'forbidden', message: 'Esta sección es solo para el superadministrador.' });
  next();
}

// Secure server-side bridge: the Patch Admin secret never reaches the browser.
app.use('/api/v1/admin/patch-manager', requireDatabase, authenticate, requireSuperadmin,
  express.raw({ type: 'multipart/form-data', limit: '105mb' }),
  async (req, res) => {
    const base = String(process.env.PATCH_API_URL || '').replace(/\/+$/, '');
    const secret = process.env.PATCH_ADMIN_TOKEN || '';
    if (!base || !secret) return res.status(503).json({ error: 'patch_manager_not_configured', message: 'El servicio Patch Manager todavía no está conectado.' });
    try {
      const prefix = '/api/v1/admin/patch-manager';
      const targetPath = req.originalUrl.slice(prefix.length) || '/';
      const target = new URL('/v1/admin' + targetPath, base);
      const headers = { Authorization: 'Bearer ' + secret };
      let body;
      if (Buffer.isBuffer(req.body)) {
        body = req.body;
        if (req.headers['content-type']) headers['Content-Type'] = req.headers['content-type'];
      } else if (req.body && Object.keys(req.body).length) {
        body = JSON.stringify(req.body);
        headers['Content-Type'] = 'application/json';
      }
      const upstream = await fetch(target, { method: req.method, headers, body });
      const payload = await upstream.text();
      res.status(upstream.status);
      if (upstream.headers.get('content-type')) res.set('Content-Type', upstream.headers.get('content-type'));
      if (upstream.status === 204 || !payload) return res.end();
      return res.send(payload);
    } catch (error) {
      console.error('Patch Manager bridge failed:', error.message);
      return res.status(502).json({ error: 'patch_manager_unavailable', message: 'No se pudo conectar con el servicio Patch Manager.' });
    }
  });

async function requireUnitySubscription(req, res, next) {
  if (req.user?.role === 'superadmin') return next();
  try {
    const result = await pool.query(
      "SELECT 1 FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.user_id = $1 AND s.status = 'active' AND p.price_usd > 0 AND p.unity_enabled = TRUE AND (s.ends_at IS NULL OR s.ends_at > NOW()) LIMIT 1",
      [req.user.id]
    );
    if (!result.rowCount) return res.status(403).json({ error: 'unity_plan_required', message: 'Necesitas un plan activo que incluya Unity Workspace. Solicita al administrador que active tu plan.' });
    next();
  } catch (error) { next(error); }
}
app.get('/api/v1/unity/access', requireDatabase, authenticate, async (req, res, next) => {
  if (req.user?.role === 'superadmin') return res.json({ enabled: true, source: 'owner' });
  try {
    const result = await pool.query(
      "SELECT p.name, s.ends_at FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.user_id = $1 AND s.status = 'active' AND p.price_usd > 0 AND p.unity_enabled = TRUE AND (s.ends_at IS NULL OR s.ends_at > NOW()) ORDER BY s.ends_at DESC NULLS LAST LIMIT 1",
      [req.user.id]
    );
    res.json({ enabled: !!result.rowCount, plan: result.rows[0]?.name || null, ends_at: result.rows[0]?.ends_at || null });
  } catch (error) { next(error); }
});
app.use('/api/v1/unity', requireDatabase, authenticate, requireUnitySubscription, createUnityRouter());
app.use('/api/v1/ipa-signer', requireDatabase, createIpaSignerRouter({ authenticate, requireSuperadmin }));

app.get('/api/v1/admin/overview', requireDatabase, authenticate, requireSuperadmin, async (_req, res, next) => {
  try {
    const [users, activeSubs, pendingSubs, revenue] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS total FROM users WHERE role = $1', ['user']),
      pool.query("SELECT COUNT(*)::int AS total FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.status = 'active' AND p.price_usd > 0 AND (s.ends_at IS NULL OR s.ends_at > NOW())"),
      pool.query("SELECT COUNT(*)::int AS total FROM subscriptions WHERE status = 'pending'"),
      pool.query("SELECT COALESCE(SUM(p.price_usd), 0)::numeric(12,2) AS total FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.status = 'active' AND p.price_usd > 0 AND (s.ends_at IS NULL OR s.ends_at > NOW())")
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
        SELECT s.* FROM subscriptions s
        JOIN plans eligible_plan ON eligible_plan.id = s.plan_id
        WHERE s.user_id = u.id AND s.status = 'active' AND eligible_plan.price_usd > 0
          AND (s.ends_at IS NULL OR s.ends_at > NOW())
        ORDER BY s.created_at DESC LIMIT 1
      ) s ON TRUE
      LEFT JOIN plans p ON p.id = s.plan_id
      ORDER BY u.created_at DESC LIMIT 500
    `);
    res.json({ users: result.rows });
  } catch (error) { next(error); }
});

app.get('/api/v1/admin/plans', requireDatabase, authenticate, requireSuperadmin, async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT id, code, name, billing_period, price_usd, max_live_connections, max_stored_events, unity_enabled, active FROM plans ORDER BY billing_period, id');
    res.json({ currency: 'USD', plans: result.rows });
  } catch (error) { next(error); }
});

app.post('/api/v1/admin/plans', requireDatabase, authenticate, requireSuperadmin, async(req,res,next)=>{
  try {
    const code=String(req.body?.code||'').trim().toLowerCase(), name=String(req.body?.name||'').trim();
    const period=String(req.body?.billing_period||''), price=Number(req.body?.price_usd);
    const maxLive=Number(req.body?.max_live_connections??1), maxEvents=Number(req.body?.max_stored_events??300);
    const unityEnabled=req.body?.unity_enabled===true, active=req.body?.active===true;
    if(!/^[a-z0-9_-]{2,40}$/.test(code)||name.length<2||name.length>100||!['monthly','yearly'].includes(period)||!Number.isFinite(price)||price<0||price>100000||(active&&price<=0)||!Number.isInteger(maxLive)||maxLive<1||maxLive>100||!Number.isInteger(maxEvents)||maxEvents<50||maxEvents>10000) return res.status(400).json({error:'invalid_plan',message:'Revisa el código, nombre, período, precio y límites del plan.'});
    const result=await pool.query('INSERT INTO plans(code,name,billing_period,price_usd,max_live_connections,max_stored_events,unity_enabled,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,code,name,billing_period,price_usd,max_live_connections,max_stored_events,unity_enabled,active',[code,name,period,price,maxLive,maxEvents,unityEnabled,active]);
    res.status(201).json({plan:result.rows[0]});
  } catch(error){ if(error.code==='23505')return res.status(409).json({error:'plan_exists',message:'Ya existe un plan con ese código.'}); next(error); }
});

app.patch('/api/v1/admin/plans/:code', requireDatabase, authenticate, requireSuperadmin, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const price = Number(req.body?.price_usd);
    const active = req.body?.active;
    const maxLiveConnections = Number(req.body?.max_live_connections);
    const maxStoredEvents = Number(req.body?.max_stored_events);
    const unityEnabled = req.body?.unity_enabled === true;
    if (name.length < 2 || name.length > 100 || !Number.isFinite(price) || price < 0 || price > 100000 || typeof active !== 'boolean' || (active && price <= 0) || !Number.isInteger(maxLiveConnections) || maxLiveConnections < 1 || maxLiveConnections > 100 || !Number.isInteger(maxStoredEvents) || maxStoredEvents < 50 || maxStoredEvents > 10000) {
      return res.status(400).json({ error: 'invalid_plan', message: 'Revisa el nombre, precio en USD, estado y límites: conexiones LIVE de 1 a 100 e historial de 50 a 10,000 eventos.' });
    }
    const result = await pool.query(
      'UPDATE plans SET name = $1, price_usd = $2, active = $3, max_live_connections = $4, max_stored_events = $5, unity_enabled = $6 WHERE code = $7 RETURNING id, code, name, billing_period, price_usd, max_live_connections, max_stored_events, unity_enabled, active',
      [name, price, active, maxLiveConnections, maxStoredEvents, unityEnabled, req.params.code]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'plan_not_found', message: 'No se encontró ese plan.' });
    res.json({ plan: result.rows[0] });
  } catch (error) { next(error); }
});


app.get('/api/v1/admin/subscriptions', requireDatabase, authenticate, requireSuperadmin, async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT s.id, s.status, s.starts_at, s.ends_at, s.created_at,
        s.provider_reference, s.request_note, s.reviewed_at,
        reviewer.name AS reviewed_by_name,
        u.name AS user_name, u.email AS user_email,
        p.code AS plan_code, p.name AS plan_name, p.billing_period, p.price_usd
      FROM subscriptions s
      JOIN users u ON u.id = s.user_id
      JOIN plans p ON p.id = s.plan_id
      LEFT JOIN users reviewer ON reviewer.id = s.reviewed_by
      ORDER BY CASE WHEN s.status = 'pending' THEN 0 ELSE 1 END, s.created_at DESC
      LIMIT 500
    `);
    res.json({ subscriptions: result.rows });
  } catch (error) { next(error); }
});

app.patch('/api/v1/admin/subscriptions/:id', requireDatabase, authenticate, requireSuperadmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const action = String(req.body?.action || '');
    if (!Number.isSafeInteger(id) || id < 1 || !['extend','cancel','activate','approve','reject'].includes(action)) {
      return res.status(400).json({ error: 'invalid_subscription_action', message: 'La acción solicitada no es válida.' });
    }
    let result;
    if (action === 'approve') {
      result = await pool.query(
        `UPDATE subscriptions s
         SET status = 'active',
             starts_at = NOW(),
             ends_at = NOW() + CASE WHEN p.billing_period = 'yearly' THEN INTERVAL '365 days' ELSE INTERVAL '30 days' END,
             reviewed_at = NOW(), reviewed_by = $2
         FROM plans p
         WHERE s.id = $1 AND s.plan_id = p.id AND s.status = 'pending'
           AND p.active = TRUE AND p.price_usd > 0
         RETURNING s.id, s.status, s.starts_at, s.ends_at, s.reviewed_at`,
        [id, req.user.id]
      );
      if (!result.rowCount) return res.status(409).json({ error: 'request_not_approvable', message: 'La solicitud ya fue revisada o el plan está desactivado. Actualiza la lista y verifica el plan.' });
    } else if (action === 'reject') {
      result = await pool.query(
        `UPDATE subscriptions
         SET status = 'rejected', reviewed_at = NOW(), reviewed_by = $2
         WHERE id = $1 AND status = 'pending'
         RETURNING id, status, starts_at, ends_at, reviewed_at`,
        [id, req.user.id]
      );
      if (!result.rowCount) return res.status(409).json({ error: 'request_not_pending', message: 'Esta solicitud ya fue revisada. Actualiza la lista.' });
    } else if (action === 'cancel') {
      result = await pool.query(
        "UPDATE subscriptions SET status = 'cancelled', reviewed_at = NOW(), reviewed_by = $2 WHERE id = $1 AND status IN ('active','pending') RETURNING id, status, starts_at, ends_at",
        [id, req.user.id]
      );
    } else if (action === 'activate') {
      const days = Number(req.body?.days || 30);
      if (!Number.isInteger(days) || days < 1 || days > 3660) return res.status(400).json({ error: 'invalid_duration', message: 'La duración debe estar entre 1 y 3660 días.' });
      result = await pool.query(
        "UPDATE subscriptions s SET status = 'active', starts_at = NOW(), ends_at = NOW() + ($2 * INTERVAL '1 day'), reviewed_at = NOW(), reviewed_by = $3 FROM plans p WHERE s.id = $1 AND s.plan_id = p.id AND p.price_usd > 0 RETURNING s.id, s.status, s.starts_at, s.ends_at",
        [id, days, req.user.id]
      );
    } else {
      const days = Number(req.body?.days || 30);
      if (!Number.isInteger(days) || days < 1 || days > 3660) return res.status(400).json({ error: 'invalid_duration', message: 'La extensión debe estar entre 1 y 3660 días.' });
      result = await pool.query(
        "UPDATE subscriptions s SET status = 'active', ends_at = GREATEST(COALESCE(s.ends_at, NOW()), NOW()) + ($2 * INTERVAL '1 day'), reviewed_at = NOW(), reviewed_by = $3 FROM plans p WHERE s.id = $1 AND s.plan_id = p.id AND p.price_usd > 0 RETURNING s.id, s.status, s.starts_at, s.ends_at",
        [id, days, req.user.id]
      );
    }
    if (!result.rowCount) return res.status(404).json({ error: 'subscription_not_found', message: 'No se encontró una suscripción que pueda modificarse.' });
    res.json({ subscription: result.rows[0] });
  } catch (error) { next(error); }
});app.post('/api/v1/admin/subscriptions', requireDatabase, authenticate, requireSuperadmin, async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const planCode = String(req.body?.plan_code || '').trim();
    const days = Number(req.body?.days || 30);
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || !Number.isInteger(days) || days < 1 || days > 3660) {
      return res.status(400).json({ error: 'invalid_subscription', message: 'Correo o duración no válidos.' });
    }
    const user = await pool.query('SELECT id FROM users WHERE email = $1 AND role = $2', [email, 'user']);
    if (!user.rowCount) return res.status(404).json({ error: 'user_not_found', message: 'No existe un usuario con ese correo.' });
    const plan = await pool.query('SELECT id FROM plans WHERE code = $1 AND unity_enabled = TRUE AND price_usd > 0', [planCode]);
    if (!plan.rowCount) return res.status(409).json({ error: 'plan_not_sellable', message: 'Ese plan no incluye Unity Workspace o no tiene un precio válido. Selecciona un plan Unity configurado.' });
    const result = await pool.query(
      "INSERT INTO subscriptions (user_id, plan_id, status, starts_at, ends_at) VALUES ($1, $2, 'active', NOW(), NOW() + ($3 * INTERVAL '1 day')) RETURNING id, status, starts_at, ends_at",
      [user.rows[0].id, plan.rows[0].id, days]
    );
    res.status(201).json({ subscription: result.rows[0] });
  } catch (error) { next(error); }
});

app.get('/api/v1/subscriptions/me', requireDatabase, authenticate, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT s.id, s.status, s.starts_at, s.ends_at, s.created_at,
              s.provider_reference, s.request_note, s.reviewed_at,
              p.code AS plan_code, p.name AS plan_name, p.billing_period, p.price_usd, p.unity_enabled,
              reviewer.name AS reviewed_by_name
       FROM subscriptions s
       JOIN plans p ON p.id = s.plan_id
       LEFT JOIN users reviewer ON reviewer.id = s.reviewed_by
       WHERE s.user_id = $1
       ORDER BY s.created_at DESC
       LIMIT 20`,
      [req.user.id]
    );
    res.json({ subscriptions: result.rows });
  } catch (error) { next(error); }
});

app.post('/api/v1/subscriptions/request', requireDatabase, authenticate, async (req, res, next) => {
  const planCode = String(req.body?.plan_code || '').trim();
  const paymentReference = String(req.body?.payment_reference || '').trim();
  const requestNote = String(req.body?.request_note || '').trim();
  if (!/^[a-zA-Z0-9_-]{2,40}$/.test(planCode) || paymentReference.length < 3 || paymentReference.length > 160 || requestNote.length > 500) {
    return res.status(400).json({ error: 'invalid_subscription_request', message: 'Selecciona un plan e indica una referencia de pago válida. La nota no puede superar 500 caracteres.' });
  }
  let client;
  let inTransaction = false;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    inTransaction = true;
    await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [req.user.id]);

    if (req.user.role !== 'superadmin') {
      const active = await client.query(
        `SELECT 1 FROM subscriptions s JOIN plans p ON p.id = s.plan_id
         WHERE s.user_id = $1 AND s.status = 'active' AND p.price_usd > 0
           AND (s.ends_at IS NULL OR s.ends_at > NOW())
         LIMIT 1`,
        [req.user.id]
      );
      if (active.rowCount) {
        await client.query('ROLLBACK');
        inTransaction = false;
        return res.status(409).json({ error: 'subscription_already_active', message: 'Ya tienes una suscripción activa. Puedes solicitar un nuevo plan cuando termine la actual.' });
      }
    }

    const plan = await client.query(
      'SELECT id, name, price_usd FROM plans WHERE code = $1 AND active = TRUE AND price_usd > 0',
      [planCode]
    );
    if (!plan.rowCount) {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(409).json({ error: 'plan_not_sellable', message: 'Este plan ya no está disponible. Actualiza la página y selecciona un plan activo.' });
    }

    const pending = await client.query(
      "SELECT id FROM subscriptions WHERE user_id = $1 AND status = 'pending' ORDER BY created_at DESC LIMIT 1",
      [req.user.id]
    );
    if (pending.rowCount) {
      await client.query('ROLLBACK');
      inTransaction = false;
      return res.status(409).json({ error: 'request_already_pending', message: 'Ya tienes una solicitud pendiente. Espera a que el administrador la revise.', request_id: pending.rows[0].id });
    }

    const created = await client.query(
      `INSERT INTO subscriptions
        (user_id, plan_id, status, payment_provider, provider_reference, request_note)
       VALUES ($1, $2, 'pending', 'manual', $3, $4)
       RETURNING id, status, created_at, provider_reference, request_note`,
      [req.user.id, plan.rows[0].id, paymentReference || null, requestNote || null]
    );
    await client.query('COMMIT');
    inTransaction = false;
    return res.status(201).json({ request: { ...created.rows[0], plan_name: plan.rows[0].name, price_usd: plan.rows[0].price_usd } });
  } catch (error) {
    if (inTransaction && client) await client.query('ROLLBACK').catch(() => {});
    return next(error);
  } finally {
    client?.release();
  }
});

app.get('/', (_req, res) => res.json({
  name: 'LIVE BOT MANAGER API', status: 'online',
  endpoints: ['/health', '/api/v1', '/api/v1/status', '/api/v1/auth/register', '/api/v1/auth/login']
}));
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'live-bot-manager-api', timestamp: new Date().toISOString() }));
app.get('/ready', async (_req, res) => {
  const database = await checkDatabase();
  if (database !== 'connected') {
    return res.status(503).json({
      status: 'not_ready',
      service: 'live-bot-manager-api',
      database,
      timestamp: new Date().toISOString()
    });
  }
  return res.json({
    status: 'ready',
    service: 'live-bot-manager-api',
    database: 'connected',
    timestamp: new Date().toISOString()
  });
});

app.get('/api/v1', (_req, res) => res.json({
  name: 'LIVE BOT MANAGER', version: '0.3.0', status: 'online',
  subscription: { currency: 'USD', billingPeriods: ['monthly', 'yearly'], freeTrial: false, accessRequiresActiveSubscription: true },
  modules: [
    { id: 'dashboard', name: 'Panel principal', status: 'interface' },
    { id: 'auth', name: 'Registro e inicio de sesión', status: 'available' },
    { id: 'subscriptions', name: 'Suscripciones', status: 'foundation' },
    { id: 'devices-lab', name: 'Laboratorio Android', status: 'planned' },
    { id: 'live-manager', name: 'Gestión de LIVE', status: 'foundation' },
    { id: 'live-clipper', name: 'LIVE Clipper', status: 'planned' },
    { id: 'user-management', name: 'Gestión de usuarios', status: 'foundation' }
  ],
  deployment: 'railway'
}));

app.get('/api/v1/status', async (_req, res) => res.json({
  api: 'online', database: await checkDatabase(), timestamp: new Date().toISOString()
}));

app.post('/api/v1/auth/register', limitRegister, requireDatabase, async (req, res, next) => {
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

app.post('/api/v1/auth/login', limitLogin, requireDatabase, async (req, res, next) => {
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
       WHERE s.user_id = $1 AND s.status = 'active' AND p.price_usd > 0
         AND (s.ends_at IS NULL OR s.ends_at > NOW())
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
       WHERE s.user_id = $1 AND s.status = 'active' AND p.price_usd > 0
         AND (s.ends_at IS NULL OR s.ends_at > NOW())
       ORDER BY s.ends_at DESC NULLS LAST LIMIT 1`,
      [req.user.id]
    );
    res.json({ user: req.user, subscription: subscription.rows[0] || null, access: req.user.role === 'superadmin' || subscription.rowCount > 0 });
  } catch (error) { next(error); }
});


app.get('/api/v1/unity/desktop', requireDatabase, authenticate, requireSuperadmin, (req, res) => {
  const configured = String(process.env.UNITY_DESKTOP_URL || '').trim();
  if (!configured) return res.json({ desktopUrl: null, status: 'not_configured' });
  try {
    const parsed = new URL(configured);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      return res.status(503).json({ error: 'unity_desktop_url_invalid', message: 'UNITY_DESKTOP_URL debe usar HTTPS.' });
    }
    res.set('Cache-Control', 'no-store');
    return res.json({ desktopUrl: parsed.origin, status: 'configured' });
  } catch {
    return res.status(503).json({ error: 'unity_desktop_url_invalid', message: 'La URL del escritorio remoto no es válida.' });
  }
});

app.get('/api/v1/live/connections', requireDatabase, authenticate, requireActiveSubscription, async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id, name, tiktok_username, status, room_id, last_error, created_at, updated_at FROM live_connections WHERE user_id = $1 ORDER BY created_at DESC',
      [req.user.id]
    );
    const plan = req.user.role === 'superadmin'
      ? { max_live_connections: 100, max_stored_events: 10000 }
      : (await pool.query(
          `SELECT p.max_live_connections, p.max_stored_events
           FROM subscriptions s JOIN plans p ON p.id = s.plan_id
           WHERE s.user_id = $1 AND s.status = 'active'
             AND (s.ends_at IS NULL OR s.ends_at > NOW())
           ORDER BY s.ends_at DESC NULLS LAST LIMIT 1`,
          [req.user.id]
        )).rows[0] || { max_live_connections: 1, max_stored_events: 300 };
    res.json({
      connections: result.rows.map(item => ({ ...item, runtime: getLiveRuntime(item.id) })),
      limits: { maxLiveConnections: Number(plan.max_live_connections), maxStoredEvents: Number(plan.max_stored_events) },
      usage: { liveConnections: result.rowCount }
    });
  } catch (error) { next(error); }
});

app.post('/api/v1/live/connections', requireDatabase, authenticate, requireActiveSubscription, async (req, res, next) => {
  const name = String(req.body?.name || '').trim();
  const username = String(req.body?.tiktok_username || '').trim().replace(/^@/, '');
  if (name.length < 2 || name.length > 80 || !/^[a-zA-Z0-9._]{2,24}$/.test(username)) {
    return res.status(400).json({ error: 'invalid_live_connection', message: 'Escribe un nombre y un usuario de TikTok válidos.' });
  }
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    // Serialize creations per account so two simultaneous requests cannot exceed its plan limit.
    await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [req.user.id]);
    let maxConnections = 100;
    if (req.user.role !== 'superadmin') {
      const plan = await client.query(
        `SELECT p.max_live_connections FROM subscriptions s
         JOIN plans p ON p.id = s.plan_id
         WHERE s.user_id = $1 AND s.status = 'active'
           AND (s.ends_at IS NULL OR s.ends_at > NOW())
         ORDER BY s.ends_at DESC NULLS LAST LIMIT 1`,
        [req.user.id]
      );
      if (!plan.rowCount) {
        await client.query('ROLLBACK');
        return res.status(403).json({ error: 'subscription_required', message: 'Necesitas una suscripción activa para crear conexiones.' });
      }
      maxConnections = Number(plan.rows[0].max_live_connections);
    }
    const count = await client.query('SELECT COUNT(*)::int AS total FROM live_connections WHERE user_id = $1', [req.user.id]);
    if (count.rows[0].total >= maxConnections) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        error: 'live_connection_limit',
        message: `Tu plan permite hasta ${maxConnections} conexión(es) LIVE. Elimina una conexión existente o mejora tu plan.`,
        limit: maxConnections
      });
    }
    const result = await client.query(
      'INSERT INTO live_connections (user_id, name, tiktok_username) VALUES ($1, $2, $3) RETURNING id, name, tiktok_username, status, created_at',
      [req.user.id, name, username]
    );
    await client.query('COMMIT');
    res.status(201).json({ connection: result.rows[0], limit: maxConnections });
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    client?.release();
  }
});

app.post('/api/v1/live/connections/:id/start', requireDatabase, authenticate, requireActiveSubscription, async (req, res, next) => {
  try {
    const found = await pool.query('SELECT * FROM live_connections WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    if (!found.rowCount) return res.status(404).json({ error: 'connection_not_found', message: 'No se encontró esa conexión.' });
    const record = found.rows[0];
    const planLimit = req.user.role === 'superadmin'
      ? { max_stored_events: 10000 }
      : (await pool.query(
          `SELECT p.max_stored_events FROM subscriptions s
           JOIN plans p ON p.id = s.plan_id
           WHERE s.user_id = $1 AND s.status = 'active'
             AND (s.ends_at IS NULL OR s.ends_at > NOW())
           ORDER BY s.ends_at DESC NULLS LAST LIMIT 1`,
          [req.user.id]
        )).rows[0] || { max_stored_events: 300 };
    const maxStoredEvents = Number(planLimit.max_stored_events);
    await pool.query("UPDATE live_connections SET status = 'connecting', last_error = NULL, updated_at = NOW() WHERE id = $1", [record.id]);
    const onEvent = async (event) => {
      await pool.query(
        'INSERT INTO live_events (connection_id, event_type, username, nickname, comment, gift_name, gift_count) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [record.id, event.type, event.username, event.nickname, event.comment, event.giftName, event.giftCount]
      );
      await pool.query(
        'DELETE FROM live_events WHERE connection_id = $1 AND id NOT IN (SELECT id FROM live_events WHERE connection_id = $1 ORDER BY created_at DESC LIMIT $2)',
        [record.id, maxStoredEvents]
      );
    };
    const onStatus = async (status, roomId = null) => {
      await pool.query('UPDATE live_connections SET status = $1, room_id = COALESCE($2, room_id), updated_at = NOW() WHERE id = $3', [status, roomId, record.id]);
      if (status === 'disconnected' || status === 'error') clearLiveSubscriptionGuard(record.id);
    };
    const runtime = await startLiveConnection(record, onEvent, onStatus);
    if (req.user.role !== 'superadmin') startLiveSubscriptionGuard(record.id, req.user.id);
    res.json({ connection: { id: record.id, status: runtime.connected ? 'connected' : 'connecting', roomId: runtime.roomId || null } });
  } catch (error) {
    await pool.query("UPDATE live_connections SET status = 'error', last_error = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3", [String(error.message).slice(0, 500), req.params.id, req.user.id]).catch(() => {});
    res.status(502).json({ error: 'live_connect_failed', message: error.message || 'No se pudo conectar con TikTok LIVE.' });
  }
});

app.post('/api/v1/live/connections/:id/stop', requireDatabase, authenticate, requireActiveSubscription, async (req, res, next) => {
  try {
    const found = await pool.query('SELECT id FROM live_connections WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    if (!found.rowCount) return res.status(404).json({ error: 'connection_not_found', message: 'No se encontró esa conexión.' });
    clearLiveSubscriptionGuard(found.rows[0].id);
    await stopLiveConnection(found.rows[0].id);
    await pool.query("UPDATE live_connections SET status = 'stopped', updated_at = NOW() WHERE id = $1", [found.rows[0].id]);
    res.json({ stopped: true });
  } catch (error) { next(error); }
});

app.get('/api/v1/live/connections/:id/events', requireDatabase, authenticate, requireActiveSubscription, async (req, res, next) => {
  try {
    const found = await pool.query('SELECT id FROM live_connections WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    if (!found.rowCount) return res.status(404).json({ error: 'connection_not_found', message: 'No se encontró esa conexión.' });
    const result = await pool.query(
      'SELECT id, event_type, username, nickname, comment, gift_name, gift_count, created_at FROM live_events WHERE connection_id = $1 ORDER BY created_at DESC LIMIT 100',
      [found.rows[0].id]
    );
    res.json({ events: result.rows });
  } catch (error) { next(error); }
});

app.delete('/api/v1/live/connections/:id', requireDatabase, authenticate, requireActiveSubscription, async (req, res, next) => {
  try {
    const found = await pool.query('SELECT id FROM live_connections WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    if (!found.rowCount) return res.status(404).json({ error: 'connection_not_found', message: 'No se encontró esa conexión.' });
    clearLiveSubscriptionGuard(found.rows[0].id);
    await stopLiveConnection(found.rows[0].id);
    await pool.query('DELETE FROM live_connections WHERE id = $1', [found.rows[0].id]);
    res.json({ deleted: true });
  } catch (error) { next(error); }
});

app.get('/api/v1/plans', requireDatabase, async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT code, name, billing_period, price_usd, max_live_connections, max_stored_events, unity_enabled, active FROM plans WHERE active = TRUE AND price_usd > 0 ORDER BY price_usd ASC');
    res.json({ currency: 'USD', freeTrial: false, plans: result.rows });
  } catch (error) { next(error); }
});


// In-app notifications: actionable subscription and sales events, with per-user read state.
app.get('/api/v1/notifications', requireDatabase, authenticate, async (req, res, next) => {
  try {
    let items = [];
    if (req.user.role === 'superadmin') {
      const [pending, sales] = await Promise.all([
        pool.query(`SELECT s.id, u.name AS user_name, p.name AS plan_name, s.created_at
          FROM subscriptions s JOIN users u ON u.id=s.user_id JOIN plans p ON p.id=s.plan_id
          WHERE s.status='pending' ORDER BY s.created_at DESC LIMIT 30`),
        pool.query(`SELECT s.id, c.name AS customer_name, s.sale_type, s.ends_at, s.created_at
          FROM nex_poxy_sales s JOIN nex_poxy_customers c ON c.id=s.customer_id
          WHERE s.created_at > NOW() - INTERVAL '30 days' ORDER BY s.created_at DESC LIMIT 30`)
      ]);
      items = [
        ...pending.rows.map(x=>({ key:'subscription-pending-'+x.id, title:'Solicitud de suscripción', message:x.user_name+' solicitó el plan '+x.plan_name+'.', created_at:x.created_at, href:'Planes y suscripciones' })),
        ...sales.rows.map(x=>({ key:'nexpoxy-sale-'+x.id, title:x.sale_type==='renewal'?'Renovación Nex Poxy':'Nueva venta Nex Poxy', message:x.customer_name+' · vence '+new Date(x.ends_at).toLocaleDateString('es-ES')+'.', created_at:x.created_at, href:'VENTAS NEX POXY' }))
      ];
    } else {
      const result = await pool.query(`SELECT s.id, s.status, s.ends_at, p.name AS plan_name, s.created_at
        FROM subscriptions s JOIN plans p ON p.id=s.plan_id
        WHERE s.user_id=$1 ORDER BY s.created_at DESC LIMIT 20`,[req.user.id]);
      items = result.rows.map(x=>({ key:'my-subscription-'+x.id+'-'+x.status, title:x.status==='active'?'Suscripción activa':x.status==='pending'?'Solicitud pendiente':'Estado de suscripción', message:x.status==='active'?'Tu plan '+x.plan_name+' está activo hasta '+(x.ends_at?new Date(x.ends_at).toLocaleDateString('es-ES'):'nuevo aviso')+'.': 'Tu plan '+x.plan_name+' está '+x.status+'.', created_at:x.created_at, href:'Mi suscripción' }));
    }
    const reads = await pool.query('SELECT notification_key FROM notification_reads WHERE user_id=$1',[req.user.id]);
    const readSet = new Set(reads.rows.map(x=>x.notification_key));
    const notifications = items.map(x=>({...x, read:readSet.has(x.key)})).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
    res.set('Cache-Control','no-store');
    res.json({ notifications, unread: notifications.filter(x=>!x.read).length });
  } catch (error) { next(error); }
});
app.post('/api/v1/notifications/:key/read', requireDatabase, authenticate, async (req, res, next) => {
  try {
    const key=String(req.params.key||'');
    if (!/^[a-z0-9-]{1,180}$/i.test(key)) return res.status(400).json({error:'invalid_notification',message:'Notificación no válida.'});
    await pool.query('INSERT INTO notification_reads(user_id,notification_key) VALUES($1,$2) ON CONFLICT DO NOTHING',[req.user.id,key]);
    res.json({read:true,key});
  } catch(error){next(error);}
});

// Owner-only sales workspace: NEX POXY access keys and Free Fire product catalog.
app.get('/api/v1/admin/nex-poxy', requireDatabase, authenticate, requireSuperadmin, async (_req, res, next) => {
  try {
    const [customers, sales] = await Promise.all([
      pool.query('SELECT id, name, contact, notes, created_at FROM nex_poxy_customers ORDER BY created_at DESC'),
      pool.query(`SELECT s.id, s.customer_id, c.name AS customer_name, c.contact,
        s.access_key, s.duration_days, s.starts_at, s.ends_at, s.sale_type, s.notes, s.created_at
        FROM nex_poxy_sales s JOIN nex_poxy_customers c ON c.id = s.customer_id
        ORDER BY s.created_at DESC LIMIT 1000`)
    ]);
    const pricesResult=await pool.query('SELECT duration_days,price_usd FROM nex_poxy_prices ORDER BY duration_days');
    const prices=Object.fromEntries(pricesResult.rows.map(row=>[row.duration_days,Number(row.price_usd)]));
    const mediaResult=await pool.query('SELECT id,media_key,media_kind,caption,sort_order,active,created_at FROM nex_poxy_media ORDER BY sort_order,id');
    const media=await Promise.all(mediaResult.rows.map(async item=>({...item,url:await freeFireReadUrl(item.media_key)})));
    res.json({ customers: customers.rows, sales: sales.rows, media, prices });
  } catch (error) { next(error); }
});
app.post('/api/v1/admin/nex-poxy/customers', requireDatabase, authenticate, requireSuperadmin, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const contact = String(req.body?.contact || '').trim();
    const notes = String(req.body?.notes || '').trim();
    if (name.length < 2 || name.length > 120 || contact.length > 160 || notes.length > 1000) {
      return res.status(400).json({ error: 'invalid_customer', message: 'Revisa el nombre, contacto y notas del cliente.' });
    }
    const result = await pool.query(
      'INSERT INTO nex_poxy_customers (name, contact, notes) VALUES ($1,$2,$3) RETURNING id,name,contact,notes,created_at',
      [name, contact || null, notes || null]
    );
    res.status(201).json({ customer: result.rows[0] });
  } catch (error) { next(error); }
});
app.post('/api/v1/admin/nex-poxy/sales', requireDatabase, authenticate, requireSuperadmin, async (req, res, next) => {
  const customerId = Number(req.body?.customer_id);
  const accessKey = String(req.body?.access_key || '').trim();
  const durationDays = Number(req.body?.duration_days ?? 30);
  const notes = String(req.body?.notes || '').trim();
  if (!Number.isSafeInteger(customerId) || customerId < 1 || !accessKey || accessKey.length > 500 ||
      !Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3660 || notes.length > 1000) {
    return res.status(400).json({ error: 'invalid_nex_poxy_sale', message: 'Selecciona un cliente, introduce una KEY y una duración válida (1 a 3660 días).' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const customer = await client.query('SELECT id FROM nex_poxy_customers WHERE id = $1 FOR UPDATE', [customerId]);
    if (!customer.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'customer_not_found', message: 'No se encontró ese cliente.' });
    }
    const previous = await client.query(
      "SELECT ends_at FROM nex_poxy_sales WHERE customer_id = $1 ORDER BY ends_at DESC LIMIT 1",
      [customerId]
    );
    const saleType = previous.rowCount ? 'renewal' : 'initial';
    const now = new Date();
    const previousEnd = previous.rows[0]?.ends_at ? new Date(previous.rows[0].ends_at) : null;
    const startsAt = previousEnd && previousEnd > now ? previousEnd : now;
    const endsAt = new Date(startsAt.getTime() + durationDays * 86400000);
    const result = await client.query(
      `INSERT INTO nex_poxy_sales
       (customer_id, access_key, duration_days, starts_at, ends_at, sale_type, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, customer_id, access_key, duration_days, starts_at, ends_at, sale_type, notes, created_at`,
      [customerId, accessKey, durationDays, startsAt, endsAt, saleType, notes || null, req.user.id]
    );
    await client.query('COMMIT');
    res.status(201).json({ sale: result.rows[0], message: saleType === 'renewal' ? 'Renovación registrada con una KEY nueva.' : 'Venta inicial registrada.' });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally { client.release(); }
});
app.put('/api/v1/admin/nex-poxy/prices', requireDatabase, authenticate, requireSuperadmin, async(req,res,next)=>{
  try {
    const values=[7,15,30].map(days=>({days,price:Number(req.body?.[days])}));
    if(values.some(item=>!Number.isFinite(item.price)||item.price<0||item.price>1000000))
      return res.status(400).json({error:'invalid_prices',message:'Introduce precios válidos desde 0 hasta 1,000,000 USD.'});
    for(const item of values) await pool.query(
      'INSERT INTO nex_poxy_prices(duration_days,price_usd,updated_at) VALUES($1,$2,NOW()) ON CONFLICT(duration_days) DO UPDATE SET price_usd=EXCLUDED.price_usd,updated_at=NOW()',
      [item.days,item.price]
    );
    res.json({prices:Object.fromEntries(values.map(item=>[item.days,item.price]))});
  } catch(error){next(error);}
});
// Unity Workspace presentation image: public read, owner-only upload and management.
app.get('/api/v1/store/unity-presentation', requireDatabase, async (_req,res,next)=>{
  try {
    const result=await pool.query('SELECT image_key FROM unity_presentation WHERE id=1');
    const key=result.rows[0]?.image_key || null;
    res.set('Cache-Control','no-store');
    res.json({image:key?await freeFireReadUrl(key):null});
  } catch(error){next(error);}
});
app.post('/api/v1/admin/unity/presentation/upload', requireDatabase, authenticate, requireSuperadmin, async(req,res,next)=>{
  try {
    if(!freeFireStorage) return res.status(503).json({error:'storage_unavailable',message:'El almacenamiento multimedia no está configurado.'});
    let fileName=String(req.headers['x-upload-filename']||'unity-image').slice(0,720);
    try { fileName=decodeURIComponent(fileName); } catch {}
    fileName=fileName.split(/[\\/]/).pop().replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,180);
    const contentType=String(req.headers['content-type']||'').toLowerCase();
    const size=Number(req.headers['content-length']);
    if(!fileName||!contentType.startsWith('image/')||!Number.isSafeInteger(size)||size<1||size>15*1024*1024)
      return res.status(400).json({error:'invalid_upload',message:'Selecciona una imagen de hasta 15 MB.'});
    const key='unity/presentation/'+randomUUID()+'-'+fileName;
    await freeFireStorage.send(new PutObjectCommand({Bucket:freeFireBucket,Key:key,Body:req,ContentLength:size,ContentType:contentType}));
    res.status(201).json({key,fileName,size});
  } catch(error){next(error);}
});
app.post('/api/v1/admin/unity/presentation/upload-url', requireDatabase, authenticate, requireSuperadmin, async(req,res,next)=>{
  try {
    if(!freeFireStorage) return res.status(503).json({error:'storage_unavailable',message:'El almacenamiento multimedia no está configurado.'});
    const fileName=String(req.body?.fileName||'unity-image').replace(/[\\\\/]/g,'_').slice(0,180);
    const type=String(req.body?.contentType||'').toLowerCase(), size=Number(req.body?.size);
    if(!type.startsWith('image/')||!Number.isSafeInteger(size)||size<1||size>15*1024*1024)
      return res.status(400).json({error:'invalid_upload',message:'Selecciona una imagen de hasta 15 MB.'});
    const key='unity/presentation/'+randomUUID()+'-'+fileName.replace(/[^a-zA-Z0-9._-]/g,'_');
    const url=await getSignedUrl(freeFireStorage,new PutObjectCommand({Bucket:freeFireBucket,Key:key,ContentType:type}),{expiresIn:900});
    res.json({url,key});
  } catch(error){next(error);}
});
app.put('/api/v1/admin/unity/presentation', requireDatabase, authenticate, requireSuperadmin, async(req,res,next)=>{
  try {
    const key=String(req.body?.key||'');
    if(!key.startsWith('unity/presentation/')||key.includes('..')||key.length>500)
      return res.status(400).json({error:'invalid_image',message:'La imagen seleccionada no es válida.'});
    await pool.query('UPDATE unity_presentation SET image_key=$1,updated_at=NOW() WHERE id=1',[key]);
    res.json({saved:true});
  } catch(error){next(error);}
});
app.delete('/api/v1/admin/unity/presentation', requireDatabase, authenticate, requireSuperadmin, async(_req,res,next)=>{
  try {
    await pool.query('UPDATE unity_presentation SET image_key=NULL,updated_at=NOW() WHERE id=1');
    res.json({deleted:true});
  } catch(error){next(error);}
});

app.get('/api/v1/store/nex-poxy', requireDatabase, async (_req,res,next)=>{
  try {
    const [result,pricesResult]=await Promise.all([pool.query('SELECT id,media_key,media_kind,caption FROM nex_poxy_media WHERE active=TRUE ORDER BY sort_order,id'),pool.query('SELECT duration_days,price_usd FROM nex_poxy_prices ORDER BY duration_days')]);
    const media=await Promise.all(result.rows.map(async item=>({id:item.id,media_kind:item.media_kind,caption:item.caption,url:await freeFireReadUrl(item.media_key)})));
    res.json({media:media.filter(item=>item.url),prices:Object.fromEntries(pricesResult.rows.map(row=>[row.duration_days,Number(row.price_usd)]))});
  } catch(error){next(error);}
});
app.post('/api/v1/admin/nex-poxy/media/upload-url', requireDatabase, authenticate, requireSuperadmin, async(req,res,next)=>{
  try {
    if(!freeFireStorage) return res.status(503).json({error:'storage_unavailable',message:'El almacenamiento multimedia no está configurado.'});
    const kind=String(req.body?.kind||''), name=String(req.body?.fileName||'media').replace(/[\\/]/g,'_').slice(0,180);
    const type=String(req.body?.contentType||'').toLowerCase(), size=Number(req.body?.size);
    const max=kind==='image'?15*1024*1024:kind==='video'?200*1024*1024:0;
    if(!max||!type.startsWith(kind+'/')||!Number.isSafeInteger(size)||size<1||size>max) return res.status(400).json({error:'invalid_upload',message:'Solo imágenes de hasta 15 MB y videos de hasta 200 MB.'});
    const key='nex-poxy/media/'+randomUUID()+'-'+name.replace(/[^a-zA-Z0-9._-]/g,'_');
    const url=await getSignedUrl(freeFireStorage,new PutObjectCommand({Bucket:freeFireBucket,Key:key,ContentType:type}),{expiresIn:900});
    res.json({url,key});
  } catch(error){next(error);}
});
app.post('/api/v1/admin/nex-poxy/media', requireDatabase, authenticate, requireSuperadmin, async(req,res,next)=>{
  try {
    const key=String(req.body?.key||''),kind=String(req.body?.kind||''),caption=String(req.body?.caption||'').trim().slice(0,160);
    if(!key.startsWith('nex-poxy/media/')||!['image','video'].includes(kind)) return res.status(400).json({error:'invalid_media',message:'Selecciona una imagen o video válido.'});
    const result=await pool.query('INSERT INTO nex_poxy_media(media_key,media_kind,caption,sort_order) VALUES($1,$2,$3,(SELECT COALESCE(MAX(sort_order),0)+1 FROM nex_poxy_media)) RETURNING id,media_kind,caption',[key,kind,caption||null]);
    res.status(201).json({media:result.rows[0]});
  } catch(error){next(error);}
});
app.delete('/api/v1/admin/nex-poxy/media/:id', requireDatabase, authenticate, requireSuperadmin, async(req,res,next)=>{
  try { const id=Number(req.params.id); if(!Number.isSafeInteger(id)||id<1) return res.status(400).json({error:'invalid_media',message:'Elemento no válido.'}); const result=await pool.query('DELETE FROM nex_poxy_media WHERE id=$1 RETURNING id',[id]); if(!result.rowCount)return res.status(404).json({error:'media_not_found',message:'No se encontró el archivo.'}); res.json({deleted:true}); } catch(error){next(error);}
});
app.get('/api/v1/admin/nex-poxy/media', requireDatabase, authenticate, requireSuperadmin, async(_req,res,next)=>{
  try { const result=await pool.query('SELECT id,media_key,media_kind,caption,sort_order,active,created_at FROM nex_poxy_media ORDER BY sort_order,id'); res.json({media:await Promise.all(result.rows.map(async item=>({...item,url:await freeFireReadUrl(item.media_key)})))}); } catch(error){next(error);}
});

app.get('/api/v1/store/free-fire', requireDatabase, async (_req, res, next) => {
  try {
    const result = await pool.query("SELECT id,name,description,price,preview_keys,file_name,file_size FROM free_fire_products WHERE active = TRUE ORDER BY name");
    const products = await Promise.all(result.rows.map(async product => ({
      id: product.id, name: product.name, description: product.description, price: product.price,
      previews: await Promise.all((Array.isArray(product.preview_keys) ? product.preview_keys : []).map(async item => ({
        kind: typeof item === 'string' ? 'image' : (item.kind || 'image'),
        url: await freeFireReadUrl(typeof item === 'string' ? item : item.key)
      })))
    })));
    res.json({ products });
  } catch (error) { next(error); }
});
app.post('/api/v1/admin/free-fire-products/upload', requireDatabase, authenticate, requireSuperadmin, async (req, res, next) => {
  try {
    if (!freeFireStorage) return res.status(503).json({ error: 'storage_unavailable', message: 'El almacenamiento de la tienda no está configurado.' });
    const kind = String(req.headers['x-upload-kind'] || '');
    let fileName = String(req.headers['x-upload-filename'] || 'archivo').slice(0, 720);
    try { fileName = decodeURIComponent(fileName); } catch {}
    fileName = fileName.split(/[\\/]/).pop().replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180);
    const contentType = String(req.headers['content-type'] || 'application/octet-stream').toLowerCase();
    const size = Number(req.headers['content-length']);
    const maxSize = kind === 'file' ? 800 * 1024 * 1024 : kind === 'image' ? 15 * 1024 * 1024 : kind === 'video' ? 200 * 1024 * 1024 : 0;
    const allowed = kind === 'file'
      ? /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(contentType)
      : kind === 'image' ? contentType.startsWith('image/') : kind === 'video' ? contentType.startsWith('video/') : false;
    if (!fileName || !maxSize || !Number.isSafeInteger(size) || size < 1 || size > maxSize || !allowed) {
      return res.status(400).json({ error: 'invalid_upload', message: 'Tipo o tamaño no válido. Archivo de venta: máximo 800 MB; imagen: 15 MB; video: 200 MB.' });
    }
    const key = 'free-fire/' + kind + '/' + randomUUID() + '-' + fileName;
    await freeFireStorage.send(new PutObjectCommand({ Bucket: freeFireBucket, Key: key, Body: req, ContentLength: size, ContentType: contentType }));
    res.status(201).json({ key, fileName, size, kind });
  } catch (error) { next(error); }
});

app.post('/api/v1/admin/free-fire-products/upload-url', requireDatabase, authenticate, requireSuperadmin, async (req, res, next) => {
  try {
    if (!freeFireStorage) return res.status(503).json({ error: 'storage_unavailable', message: 'El almacenamiento de la tienda no está configurado.' });
    const kind = String(req.body?.kind || '');
    const fileName = String(req.body?.fileName || '').trim().replace(/[\\/]/g, '_').slice(0, 240);
    const contentType = String(req.body?.contentType || 'application/octet-stream').toLowerCase();
    const size = Number(req.body?.size);
    const maxSize = kind === 'file' ? 800 * 1024 * 1024 : kind === 'image' ? 15 * 1024 * 1024 : kind === 'video' ? 200 * 1024 * 1024 : 0;
    const allowed = kind === 'file'
      ? /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(contentType)
      : kind === 'image' ? contentType.startsWith('image/') : kind === 'video' ? contentType.startsWith('video/') : false;
    if (!fileName || !maxSize || !Number.isSafeInteger(size) || size < 1 || size > maxSize || !allowed) {
      return res.status(400).json({ error: 'invalid_upload', message: 'Tipo o tamaño de archivo no válido. Archivo de venta: máximo 800 MB; imagen: 15 MB; video: 200 MB.' });
    }
    const key = 'free-fire/' + kind + '/' + randomUUID() + '-' + fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const url = await getSignedUrl(freeFireStorage, new PutObjectCommand({ Bucket: freeFireBucket, Key: key, ContentType: contentType }), { expiresIn: 900 });
    res.json({ url, key, expiresIn: 900 });
  } catch (error) { next(error); }
});
app.get('/api/v1/admin/free-fire-products', requireDatabase, authenticate, requireSuperadmin, async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT id,name,description,price,active,file_key,file_name,file_type,file_size,preview_keys,created_at,updated_at FROM free_fire_products ORDER BY name');
    const products = await Promise.all(result.rows.map(async product => ({
      ...product, preview_media: await Promise.all((Array.isArray(product.preview_keys) ? product.preview_keys : []).map(async item => ({
        kind: typeof item === 'string' ? 'image' : (item.kind || 'image'),
        url: await freeFireReadUrl(typeof item === 'string' ? item : item.key)
      })))
    })));
    res.json({ products });
  } catch (error) { next(error); }
});
app.post('/api/v1/admin/free-fire-products', requireDatabase, authenticate, requireSuperadmin, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim();
    const price = Number(req.body?.price);
    const fileKey = req.body?.file_key || null;
    const fileName = String(req.body?.file_name || '').trim().slice(0,255) || null;
    const fileType = String(req.body?.file_type || '').trim().slice(0,160) || null;
    const fileSize = req.body?.file_size == null ? null : Number(req.body.file_size);
    const previewKeys = Array.isArray(req.body?.preview_keys) ? req.body.preview_keys : [];
    if (name.length < 2 || name.length > 120 || description.length > 1000 || !Number.isFinite(price) || price < 0 || price > 100000 ||
        (fileKey && !validFreeFireKey(fileKey)) || previewKeys.length > 5 || previewKeys.some(item => !item || !validFreeFireKey(typeof item === 'string' ? item : item.key) || !['image','video'].includes(typeof item === 'string' ? 'image' : item.kind)) ||
        (fileSize !== null && (!Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > 800 * 1024 * 1024))) {
      return res.status(400).json({ error: 'invalid_product', message: 'Revisa el nombre, descripción, precio y archivos del producto.' });
    }
    const result = await pool.query(
      'INSERT INTO free_fire_products (name,description,price,file_key,file_name,file_type,file_size,preview_keys) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,name,description,price,active,file_name,file_type,file_size,preview_keys,created_at',
      [name, description || null, price, fileKey, fileName, fileType, fileSize, JSON.stringify(previewKeys)]
    );
    res.status(201).json({ product: result.rows[0] });
  } catch (error) { next(error); }
});
app.patch('/api/v1/admin/free-fire-products/:id', requireDatabase, authenticate, requireSuperadmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim();
    const price = Number(req.body?.price);
    const active = req.body?.active;
    const fileKey = req.body?.file_key || null;
    const fileName = String(req.body?.file_name || '').trim().slice(0,255) || null;
    const fileType = String(req.body?.file_type || '').trim().slice(0,160) || null;
    const fileSize = req.body?.file_size == null ? null : Number(req.body.file_size);
    const previewKeys = Array.isArray(req.body?.preview_keys) ? req.body.preview_keys : [];
    if (!Number.isSafeInteger(id) || id < 1 || name.length < 2 || name.length > 120 || description.length > 1000 ||
        !Number.isFinite(price) || price < 0 || price > 100000 || typeof active !== 'boolean' ||
        (fileKey && !validFreeFireKey(fileKey)) || previewKeys.length > 5 || previewKeys.some(item => !item || !validFreeFireKey(typeof item === 'string' ? item : item.key) || !['image','video'].includes(typeof item === 'string' ? 'image' : item.kind)) ||
        (fileSize !== null && (!Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > 800 * 1024 * 1024))) {
      return res.status(400).json({ error: 'invalid_product', message: 'Revisa los datos y archivos del producto.' });
    }
    const result = await pool.query(
      'UPDATE free_fire_products SET name=$1,description=$2,price=$3,active=$4,file_key=$5,file_name=$6,file_type=$7,file_size=$8,preview_keys=$9,updated_at=NOW() WHERE id=$10 RETURNING id,name,description,price,active,file_name,file_type,file_size,preview_keys,updated_at',
      [name, description || null, price, active, fileKey, fileName, fileType, fileSize, JSON.stringify(previewKeys), id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'product_not_found', message: 'No se encontró ese producto.' });
    res.json({ product: result.rows[0] });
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

// Free Fire product uploads use signed, private object-storage URLs.
// Trigger Railway API rebuild after the shared web bundle syntax fix.
