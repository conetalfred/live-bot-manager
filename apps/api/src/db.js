import pg from 'pg';

export const pool = process.env.DATABASE_URL
  ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 3000 })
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
