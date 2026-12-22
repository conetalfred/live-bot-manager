import { Router } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { pool } from './db.js';

const hashCode = (value) => createHash('sha256').update(String(value).trim().toUpperCase()).digest('hex');
const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const validUdid = (value) => /^[a-f0-9-]{20,64}$/i.test(value);

export function createIpaSignerRouter({ authenticate, requireSuperadmin }) {
  const router = Router();

  router.get('/plans', async (_req, res, next) => {
    try {
      const result = await pool.query("SELECT id, code, name, description, duration_days, price_usd FROM ipa_signer_plans WHERE active = TRUE ORDER BY duration_days, id");
      res.json({ plans: result.rows });
    } catch (error) { next(error); }
  });

  router.get('/status', authenticate, async (req, res, next) => {
    try {
      const result = await pool.query(`
        SELECT a.id, a.udid, a.status, a.created_at, a.ends_at, p.name AS plan_name
        FROM ipa_signer_activations a JOIN ipa_signer_plans p ON p.id = a.plan_id
        WHERE a.user_id = $1 ORDER BY a.created_at DESC LIMIT 20
      `, [req.user.id]);
      res.set('Cache-Control', 'no-store');
      res.json({ activations: result.rows });
    } catch (error) { next(error); }
  });

  router.post('/activate', authenticate, async (req, res, next) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const udid = String(req.body?.udid || '').trim();
    if (!/^[A-Z0-9-]{12,64}$/.test(code) || !validUdid(udid)) {
      return res.status(400).json({ error: 'invalid_activation', message: 'Introduce un código y un UDID válidos.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const found = await client.query(`
        SELECT c.id, c.user_email, c.plan_id, p.duration_days
        FROM ipa_signer_activation_codes c JOIN ipa_signer_plans p ON p.id = c.plan_id
        WHERE c.code_hash = $1 AND c.status = 'available' AND p.active = TRUE
        FOR UPDATE OF c
      `, [hashCode(code)]);
      if (!found.rowCount) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'code_invalid', message: 'El código no existe, ya fue utilizado o está desactivado.' });
      }
      const activationCode = found.rows[0];
      if (activationCode.user_email && activationCode.user_email.toLowerCase() !== req.user.email.toLowerCase()) {
        await client.query('ROLLBACK');
        return res.status(403).json({ error: 'code_email_mismatch', message: 'Este código fue asignado a otro correo electrónico.' });
      }
      const duplicate = await client.query("SELECT id FROM ipa_signer_activations WHERE udid = $1 AND status = 'active' AND ends_at > NOW()", [udid]);
      if (duplicate.rowCount) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'udid_already_active', message: 'Este UDID ya tiene una activación vigente.' });
      }
      const activation = await client.query(`
        INSERT INTO ipa_signer_activations(user_id, plan_id, activation_code_id, udid, status, starts_at, ends_at)
        VALUES($1,$2,$3,$4,'active',NOW(),NOW() + ($5 * INTERVAL '1 day'))
        RETURNING id, udid, status, starts_at, ends_at
      `, [req.user.id, activationCode.plan_id, activationCode.id, udid, activationCode.duration_days]);
      await client.query("UPDATE ipa_signer_activation_codes SET status = 'used', used_by = $2, used_at = NOW() WHERE id = $1", [activationCode.id, req.user.id]);
      await client.query('COMMIT');
      res.status(201).json({ activation: activation.rows[0], message: 'Plan registrado. La firma de IPA requiere credenciales de distribución autorizadas.' });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      next(error);
    } finally { client.release(); }
  });

  router.get('/admin/plans', authenticate, requireSuperadmin, async (_req, res, next) => {
    try {
      const result = await pool.query('SELECT id, code, name, description, duration_days, price_usd, active, created_at FROM ipa_signer_plans ORDER BY duration_days, id');
      res.json({ plans: result.rows });
    } catch (error) { next(error); }
  });

  router.post('/admin/plans', authenticate, requireSuperadmin, async (req, res, next) => {
    try {
      const code = String(req.body?.code || '').trim().toLowerCase();
      const name = String(req.body?.name || '').trim();
      const description = String(req.body?.description || '').trim();
      const duration = Number(req.body?.duration_days);
      const price = Number(req.body?.price_usd);
      const active = req.body?.active === true;
      if (!/^[a-z0-9_-]{2,40}$/.test(code) || name.length < 2 || name.length > 100 || description.length > 1000 || !Number.isInteger(duration) || duration < 1 || duration > 3660 || !Number.isFinite(price) || price < 0 || price > 100000) {
        return res.status(400).json({ error: 'invalid_plan', message: 'Revisa el código, nombre, descripción, duración y precio.' });
      }
      const result = await pool.query('INSERT INTO ipa_signer_plans(code,name,description,duration_days,price_usd,active) VALUES($1,$2,$3,$4,$5,$6) RETURNING *', [code,name,description || null,duration,price,active]);
      res.status(201).json({ plan: result.rows[0] });
    } catch (error) { next(error); }
  });

  router.patch('/admin/plans/:id', authenticate, requireSuperadmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id), name = String(req.body?.name || '').trim();
      const description = String(req.body?.description || '').trim(), duration = Number(req.body?.duration_days);
      const price = Number(req.body?.price_usd), active = req.body?.active;
      if (!Number.isSafeInteger(id) || id < 1 || name.length < 2 || name.length > 100 || description.length > 1000 || !Number.isInteger(duration) || duration < 1 || duration > 3660 || !Number.isFinite(price) || price < 0 || price > 100000 || typeof active !== 'boolean') {
        return res.status(400).json({ error: 'invalid_plan', message: 'Revisa los datos del plan.' });
      }
      const result = await pool.query('UPDATE ipa_signer_plans SET name=$1,description=$2,duration_days=$3,price_usd=$4,active=$5,updated_at=NOW() WHERE id=$6 RETURNING *', [name,description || null,duration,price,active,id]);
      if (!result.rowCount) return res.status(404).json({ error: 'plan_not_found', message: 'No se encontró el plan.' });
      res.json({ plan: result.rows[0] });
    } catch (error) { next(error); }
  });

  router.delete('/admin/plans/:id', authenticate, requireSuperadmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'invalid_plan', message: 'Plan no válido.' });
      const result = await pool.query("UPDATE ipa_signer_plans SET active=FALSE, updated_at=NOW() WHERE id=$1 RETURNING id", [id]);
      if (!result.rowCount) return res.status(404).json({ error: 'plan_not_found', message: 'No se encontró el plan.' });
      res.json({ deactivated: true });
    } catch (error) { next(error); }
  });

  router.get('/admin/codes', authenticate, requireSuperadmin, async (_req, res, next) => {
    try {
      const result = await pool.query(`
        SELECT c.id, c.user_email, c.status, c.created_at, c.used_at, p.name AS plan_name, p.duration_days
        FROM ipa_signer_activation_codes c JOIN ipa_signer_plans p ON p.id = c.plan_id
        ORDER BY c.created_at DESC LIMIT 500
      `);
      res.json({ codes: result.rows });
    } catch (error) { next(error); }
  });

  router.post('/admin/codes', authenticate, requireSuperadmin, async (req, res, next) => {
    try {
      const planId = Number(req.body?.plan_id);
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!Number.isSafeInteger(planId) || planId < 1 || (email && !validEmail(email))) return res.status(400).json({ error: 'invalid_code_request', message: 'Selecciona un plan y revisa el correo.' });
      const plan = await pool.query('SELECT id FROM ipa_signer_plans WHERE id=$1 AND active=TRUE', [planId]);
      if (!plan.rowCount) return res.status(404).json({ error: 'plan_not_found', message: 'El plan no existe o está desactivado.' });
      const code = 'ALF-' + randomBytes(9).toString('hex').toUpperCase();
      const result = await pool.query("INSERT INTO ipa_signer_activation_codes(plan_id,code_hash,user_email,status,created_by) VALUES($1,$2,$3,'available',$4) RETURNING id,user_email,status,created_at", [planId,hashCode(code),email || null,req.user.id]);
      res.status(201).json({ code, record: result.rows[0], message: 'Código creado. Cópialo ahora; por seguridad no se volverá a mostrar.' });
    } catch (error) { next(error); }
  });

  router.get('/admin/activations', authenticate, requireSuperadmin, async (_req, res, next) => {
    try {
      const result = await pool.query('SELECT a.id, a.udid, a.status, a.starts_at, a.ends_at, a.created_at, u.email AS user_email, p.name AS plan_name FROM ipa_signer_activations a JOIN users u ON u.id = a.user_id JOIN ipa_signer_plans p ON p.id = a.plan_id ORDER BY a.created_at DESC LIMIT 500');
      res.set('Cache-Control', 'no-store');
      res.json({ activations: result.rows });
    } catch (error) { next(error); }
  });

  router.patch('/admin/codes/:id/revoke', authenticate, requireSuperadmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'invalid_code', message: 'Código no válido.' });
      const result = await pool.query("UPDATE ipa_signer_activation_codes SET status='revoked' WHERE id=$1 AND status='available' RETURNING id", [id]);
      if (!result.rowCount) return res.status(409).json({ error: 'code_not_available', message: 'El código no existe o ya fue utilizado/revocado.' });
      res.json({ revoked: true });
    } catch (error) { next(error); }
  });

  router.patch('/admin/activations/:id/status', authenticate, requireSuperadmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const status = String(req.body?.status || '');
      if (!Number.isSafeInteger(id) || id < 1 || !['active','suspended'].includes(status)) return res.status(400).json({ error: 'invalid_activation_status', message: 'Estado de activación no válido.' });
      const result = await pool.query("UPDATE ipa_signer_activations SET status=$1 WHERE id=$2 AND (status <> 'expired') AND (ends_at > NOW() OR $1='suspended') RETURNING id,status,ends_at", [status,id]);
      if (!result.rowCount) return res.status(404).json({ error: 'activation_not_found', message: 'No se encontró una activación vigente que pueda modificarse.' });
      res.json({ activation: result.rows[0] });
    } catch (error) { next(error); }
  });

  return router;
}
