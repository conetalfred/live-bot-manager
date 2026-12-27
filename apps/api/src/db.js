import pg from 'pg';

export const pool = process.env.DATABASE_URL
  ? new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 5000,
      ...(process.env.PGSSL === 'true' ? { ssl: { rejectUnauthorized: false } } : {})
    })
  : null;

if (pool) pool.on('error', (error) => console.error('Postgres pool error:', error.message));

export async function checkDatabase() {
  if (!pool) return 'not_configured';
  try {
    await pool.query('SELECT 1');
    return 'connected';
  } catch (error) {
    console.error('Postgres check failed:', error.message);
    return 'unreachable';
  }
}

export async function initializeDatabase() {
  if (!pool) return false;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      email VARCHAR(255) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('user','superadmin')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS plans (
      id BIGSERIAL PRIMARY KEY,
      code VARCHAR(40) NOT NULL UNIQUE,
      name VARCHAR(100) NOT NULL,
      billing_period VARCHAR(20) NOT NULL CHECK (billing_period IN ('monthly','yearly')),
      price_usd NUMERIC(10,2) NOT NULL CHECK (price_usd >= 0),
      max_live_connections INTEGER NOT NULL DEFAULT 1,
      max_stored_events INTEGER NOT NULL DEFAULT 300,
      active BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS subscriptions (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_id BIGINT NOT NULL REFERENCES plans(id),
      status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','expired','cancelled','rejected')),
      starts_at TIMESTAMPTZ,
      ends_at TIMESTAMPTZ,
      payment_provider VARCHAR(40),
      provider_reference VARCHAR(255),
      request_note VARCHAR(500),
      reviewed_at TIMESTAMPTZ,
      reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS subscriptions_user_status_idx ON subscriptions(user_id, status, ends_at);
    CREATE TABLE IF NOT EXISTS live_connections (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name VARCHAR(80) NOT NULL,
      tiktok_username VARCHAR(24) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'stopped' CHECK (status IN ('stopped','connecting','connected','disconnected','error')),
      room_id VARCHAR(80),
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS live_connections_user_idx ON live_connections(user_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS live_events (
      id BIGSERIAL PRIMARY KEY,
      connection_id BIGINT NOT NULL REFERENCES live_connections(id) ON DELETE CASCADE,
      event_type VARCHAR(20) NOT NULL,
      username VARCHAR(80) NOT NULL,
      nickname VARCHAR(80) NOT NULL,
      comment TEXT,
      gift_name VARCHAR(120),
      gift_count INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS live_events_connection_idx ON live_events(connection_id, created_at DESC);
  `);
  // Expand subscription requests safely for manual review and approval.
  await pool.query("ALTER TABLE subscriptions DROP CONSTRAINT IF EXISTS subscriptions_status_check");
  await pool.query("ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_status_check CHECK (status IN ('pending','active','expired','cancelled','rejected'))");
  await pool.query("ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS request_note VARCHAR(500)");
  await pool.query("ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ");
  await pool.query("ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL");
  await pool.query("CREATE INDEX IF NOT EXISTS subscriptions_pending_user_idx ON subscriptions(user_id, created_at DESC) WHERE status = 'pending'");

  // Connections live only inside the current API process. Clear stale runtime states after a restart.
  await pool.query("UPDATE live_connections SET status = 'stopped', room_id = NULL, updated_at = NOW() WHERE status IN ('connecting','connected')");

  await pool.query("ALTER TABLE plans ADD COLUMN IF NOT EXISTS max_live_connections INTEGER NOT NULL DEFAULT 1");
  await pool.query("ALTER TABLE plans ADD COLUMN IF NOT EXISTS max_stored_events INTEGER NOT NULL DEFAULT 300");
  await pool.query("ALTER TABLE plans ALTER COLUMN active SET DEFAULT FALSE");
  // Never expose a zero-priced plan as a free plan: the product has no free tier or trial.
  await pool.query("UPDATE plans SET active = FALSE WHERE price_usd <= 0");
  await pool.query(`
    INSERT INTO plans (code, name, billing_period, price_usd, active)
    VALUES ('monthly', 'Plan mensual', 'monthly', 0, FALSE), ('yearly', 'Plan anual', 'yearly', 0, FALSE)
    ON CONFLICT (code) DO NOTHING
  `);

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminName = process.env.ADMIN_NAME?.trim() || 'Superadministrador';
  if (adminEmail && adminPassword) {
    const { hashPassword } = await import('./security.js');
    const passwordHash = await hashPassword(adminPassword);
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [adminEmail]);
    if (existing.rowCount === 0) {
      await pool.query(
        'INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)',
        [adminName, adminEmail, passwordHash, 'superadmin']
      );
      console.log('Initial superadmin account created.');
    } else {
      // Synchronize the configured owner account with Railway's admin credentials.
      await pool.query(
        "UPDATE users SET name = $1, password_hash = $2, role = 'superadmin' WHERE email = $3",
        [adminName, passwordHash, adminEmail]
      );
      console.log('Configured superadmin account promoted and credentials synchronized.');
    }
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS nex_poxy_customers (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      contact VARCHAR(160),
      notes VARCHAR(1000),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS nex_poxy_sales (
      id BIGSERIAL PRIMARY KEY,
      customer_id BIGINT NOT NULL REFERENCES nex_poxy_customers(id) ON DELETE RESTRICT,
      access_key TEXT NOT NULL,
      duration_days INTEGER NOT NULL CHECK (duration_days BETWEEN 1 AND 3660),
      starts_at TIMESTAMPTZ NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      sale_type VARCHAR(20) NOT NULL DEFAULT 'initial' CHECK (sale_type IN ('initial','renewal')),
      notes VARCHAR(1000),
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS nex_poxy_sales_customer_idx ON nex_poxy_sales(customer_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS nex_poxy_sales_expiry_idx ON nex_poxy_sales(ends_at);
    CREATE TABLE IF NOT EXISTS free_fire_products (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(120) NOT NULL UNIQUE,
      description VARCHAR(1000),
      price NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
      active BOOLEAN NOT NULL DEFAULT TRUE,
      file_key TEXT,
      file_name VARCHAR(255),
      file_type VARCHAR(160),
      file_size BIGINT,
      preview_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE free_fire_products ADD COLUMN IF NOT EXISTS file_key TEXT;
    ALTER TABLE free_fire_products ADD COLUMN IF NOT EXISTS file_name VARCHAR(255);
    ALTER TABLE free_fire_products ADD COLUMN IF NOT EXISTS file_type VARCHAR(160);
    ALTER TABLE free_fire_products ADD COLUMN IF NOT EXISTS file_size BIGINT;
    ALTER TABLE free_fire_products ADD COLUMN IF NOT EXISTS preview_keys JSONB NOT NULL DEFAULT '[]'::jsonb;
    DELETE FROM free_fire_products older
    USING free_fire_products newer
    WHERE older.name = newer.name AND older.id > newer.id;
    CREATE UNIQUE INDEX IF NOT EXISTS free_fire_products_name_idx ON free_fire_products(name);
    INSERT INTO free_fire_products (name) VALUES
      ('DISI PECHO BR'), ('DISI PECHO DCL'), ('DISI ALTO'), ('DISI CUELLO'),
      ('BALA MÁGICA'), ('HOLOGRAMA ARMA'), ('HOLOGRAMA PERSONAJE'),
      ('GLOBAL'), ('TRASPASA GLOO')
    ON CONFLICT (name) DO NOTHING;
  `);
  await pool.query(`
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS unity_enabled BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE TABLE IF NOT EXISTS notification_reads (
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      notification_key VARCHAR(180) NOT NULL,
      read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, notification_key)
    );
    CREATE TABLE IF NOT EXISTS nex_poxy_media (
      id BIGSERIAL PRIMARY KEY,
      media_key TEXT NOT NULL,
      media_kind VARCHAR(10) NOT NULL CHECK (media_kind IN ('image','video')),
      caption VARCHAR(160),
      sort_order INTEGER NOT NULL DEFAULT 0,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS nex_poxy_media_active_idx ON nex_poxy_media(active, sort_order, id);
    CREATE TABLE IF NOT EXISTS nex_poxy_prices (
      duration_days INTEGER PRIMARY KEY CHECK (duration_days IN (7,15,30)),
      price_usd NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price_usd >= 0),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    INSERT INTO nex_poxy_prices(duration_days,price_usd) VALUES (7,0),(15,0),(30,0)
    ON CONFLICT (duration_days) DO NOTHING;
    CREATE TABLE IF NOT EXISTS unity_presentation (
      id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      image_key TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    INSERT INTO unity_presentation(id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ipa_signer_plans (
      id BIGSERIAL PRIMARY KEY,
      code VARCHAR(40) NOT NULL UNIQUE,
      name VARCHAR(100) NOT NULL,
      description VARCHAR(1000),
      duration_days INTEGER NOT NULL CHECK (duration_days BETWEEN 1 AND 3660),
      price_usd NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price_usd >= 0),
      active BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS ipa_signer_activation_codes (
      id BIGSERIAL PRIMARY KEY,
      plan_id BIGINT NOT NULL REFERENCES ipa_signer_plans(id),
      code_hash CHAR(64) NOT NULL UNIQUE,
      user_email VARCHAR(255),
      status VARCHAR(20) NOT NULL DEFAULT 'available' CHECK (status IN ('available','used','revoked')),
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      used_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ipa_signer_codes_status_idx ON ipa_signer_activation_codes(status, created_at DESC);
    CREATE TABLE IF NOT EXISTS ipa_signer_activations (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_id BIGINT NOT NULL REFERENCES ipa_signer_plans(id),
      activation_code_id BIGINT NOT NULL UNIQUE REFERENCES ipa_signer_activation_codes(id),
      udid VARCHAR(64) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','suspended')),
      starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ends_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ipa_signer_activations_user_idx ON ipa_signer_activations(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS ipa_signer_activations_udid_idx ON ipa_signer_activations(udid, status, ends_at);
  `);
  return true;
}
