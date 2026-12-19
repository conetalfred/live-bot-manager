import { Router } from 'express';
import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';

const PROVIDERS = new Set(['tiktok', 'meta', 'youtube']);
const FRONTEND_ORIGIN = () => (process.env.WEB_ORIGIN || 'https://live-bot-managerweb-production.up.railway.app').split(',')[0].trim();
const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v27.0';

function encryptionKey() {
  const raw = String(process.env.SOCIAL_TOKEN_ENCRYPTION_KEY || '').trim();
  if (!/^[a-f0-9]{64}$/i.test(raw)) throw new Error('SOCIAL_TOKEN_ENCRYPTION_KEY debe ser una clave hexadecimal de 64 caracteres.');
  return Buffer.from(raw, 'hex');
}
function encrypt(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}
function decrypt(value) {
  const [iv, tag, body] = String(value || '').split('.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8'));
}
function config(provider) {
  const prefix = provider === 'meta' ? 'META' : provider.toUpperCase();
  const clientId = process.env[prefix + '_APP_ID'] || process.env[prefix + '_CLIENT_ID'];
  const clientSecret = process.env[prefix + '_APP_SECRET'] || process.env[prefix + '_CLIENT_SECRET'];
  const redirectUri = process.env[prefix + '_REDIRECT_URI'];
  if (!clientId || !clientSecret || !redirectUri) return null;
  const url = new URL(redirectUri);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) return null;
  return { clientId, clientSecret, redirectUri };
}
function providerError(provider, error) {
  const url = new URL(FRONTEND_ORIGIN());
  url.searchParams.set('social_connection', 'error');
  url.searchParams.set('provider', provider);
  url.searchParams.set('reason', String(error || 'connection_failed').slice(0, 80));
  return url.toString();
}
async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error_description || data.error?.message || data.message || 'El proveedor rechazó la conexión.');
  return data;
}
function scopes(provider) {
  if (provider === 'tiktok') return ['user.info.basic', 'video.publish', 'video.upload'];
  if (provider === 'youtube') return ['https://www.googleapis.com/auth/youtube.upload', 'openid', 'email'];
  return ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'instagram_basic', 'instagram_content_publish'];
}

async function exchange(provider, code, cfg) {
  const body = new URLSearchParams({ client_key: cfg.clientId, client_secret: cfg.clientSecret, code, grant_type: 'authorization_code', redirect_uri: cfg.redirectUri });
  if (provider === 'youtube') {
    body.delete('client_key');
    body.set('client_id', cfg.clientId);
    const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    return readJson(response);
  }
  if (provider === 'meta') {
    const url = new URL('https://graph.facebook.com/' + GRAPH_VERSION + '/oauth/access_token');
    url.search = new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: cfg.redirectUri, code }).toString();
    const shortToken = await readJson(await fetch(url));
    const longUrl = new URL('https://graph.facebook.com/' + GRAPH_VERSION + '/oauth/access_token');
    longUrl.search = new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: cfg.clientId, client_secret: cfg.clientSecret, fb_exchange_token: shortToken.access_token }).toString();
    return readJson(await fetch(longUrl));
  }
  return readJson(await fetch('https://open.tiktokapis.com/v2/oauth/token/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' }, body }));
}

async function accountIdentity(provider, token) {
  if (provider === 'tiktok') {
    const data = await readJson(await fetch('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url', { headers: { Authorization: 'Bearer ' + token } }));
    return { id: data.data?.user?.open_id || '', name: data.data?.user?.display_name || 'TikTok' };
  }
  if (provider === 'youtube') {
    const data = await readJson(await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { Authorization: 'Bearer ' + token } }));
    const channel = data.items?.[0];
    if (!channel) throw new Error('No se encontró un canal de YouTube en esta cuenta.');
    return { id: channel.id, name: channel.snippet?.title || 'YouTube' };
  }
  const url = new URL('https://graph.facebook.com/' + GRAPH_VERSION + '/me/accounts');
  url.search = new URLSearchParams({ fields: 'id,name,access_token,instagram_business_account{id,username}', limit: '100' }).toString();
  const data = await readJson(await fetch(url, { headers: { Authorization: 'Bearer ' + token } }));
  const pages = (data.data || []).map(page => ({
    id: page.id, name: page.name, page_access_token: page.access_token || null,
    instagram_id: page.instagram_business_account?.id || null,
    instagram_username: page.instagram_business_account?.username || null
  }));
  if (!pages.length) throw new Error('No se encontraron páginas administrables. Instagram requiere una cuenta profesional vinculada a una página para este flujo.');
  return { id: 'meta:' + pages.map(p => p.id).join(','), name: pages.map(p => p.name).join(', '), pages };
}

export function createSocialRouter({ pool, authenticate, requireActiveSubscription }) {
  const router = Router();

  router.get('/status', (req, res) => {
    const providers = ['tiktok', 'meta', 'youtube'].map(provider => ({
      provider, configured: Boolean(config(provider) && process.env.SOCIAL_TOKEN_ENCRYPTION_KEY),
      capabilities: provider === 'meta' ? ['facebook_pages', 'instagram_professional'] : provider === 'tiktok' ? ['video_publish', 'video_upload'] : ['youtube_upload']
    }));
    res.json({ providers, whatsapp: { mode: 'manual', reason: 'La API oficial de WhatsApp no publica estados.' } });
  });

  router.get('/accounts', authenticate, requireActiveSubscription, async (req, res, next) => {
    try {
      const result = await pool.query(
        'SELECT id, provider, provider_account_id, account_name, status, scopes, connected_at, updated_at FROM social_accounts WHERE user_id = $1 ORDER BY provider, account_name',
        [req.user.id]
      );
      res.json({ accounts: result.rows });
    } catch (error) { next(error); }
  });

  router.post('/connect/:provider', authenticate, requireActiveSubscription, async (req, res, next) => {
    const provider = String(req.params.provider || '').toLowerCase();
    if (!PROVIDERS.has(provider)) return res.status(400).json({ error: 'unsupported_provider', message: 'Proveedor no admitido.' });
    const cfg = config(provider);
    if (!cfg || !process.env.SOCIAL_TOKEN_ENCRYPTION_KEY) return res.status(503).json({ error: 'provider_not_configured', message: 'Faltan las credenciales OAuth o la clave de cifrado del servidor.' });
    try {
      encryptionKey();
      const state = randomBytes(32).toString('base64url');
      await pool.query('INSERT INTO social_oauth_states (state_hash,user_id,provider,expires_at) VALUES ($1,$2,$3,NOW()+INTERVAL \'10 minutes\')', [createHash('sha256').update(state).digest('hex'), req.user.id, provider]);
      const params = provider === 'meta'
        ? { client_id: cfg.clientId, redirect_uri: cfg.redirectUri, response_type: 'code', scope: scopes(provider).join(','), state }
        : provider === 'youtube'
          ? { client_id: cfg.clientId, redirect_uri: cfg.redirectUri, response_type: 'code', scope: scopes(provider).join(' '), state, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' }
          : { client_key: cfg.clientId, redirect_uri: cfg.redirectUri, response_type: 'code', scope: scopes(provider).join(','), state };
      const authUrl = new URL(provider === 'meta' ? 'https://www.facebook.com/' + GRAPH_VERSION + '/dialog/oauth' : provider === 'youtube' ? 'https://accounts.google.com/o/oauth2/v2/auth' : 'https://www.tiktok.com/v2/auth/authorize/');
      authUrl.search = new URLSearchParams(params).toString();
      res.set('Cache-Control', 'no-store');
      res.json({ authorizationUrl: authUrl.toString() });
    } catch (error) { next(error); }
  });

  router.get('/callback/:provider', async (req, res) => {
    const provider = String(req.params.provider || '').toLowerCase();
    const state = String(req.query.state || '');
    const code = String(req.query.code || '');
    if (!PROVIDERS.has(provider) || !state || !code || req.query.error) return res.redirect(providerError(provider, req.query.error || 'invalid_callback'));
    let client;
    try {
      const cfg = config(provider);
      if (!cfg) throw new Error('provider_not_configured');
      client = await pool.connect();
      await client.query('BEGIN');
      const claimed = await client.query(
        'DELETE FROM social_oauth_states WHERE state_hash=$1 AND provider=$2 AND expires_at>NOW() RETURNING user_id',
        [createHash('sha256').update(state).digest('hex'), provider]
      );
      if (!claimed.rowCount) { await client.query('ROLLBACK'); return res.redirect(providerError(provider, 'invalid_or_expired_state')); }
      const userId = claimed.rows[0].user_id;
      await client.query('COMMIT');
      const tokens = await exchange(provider, code, cfg);
      const identity = await accountIdentity(provider, tokens.access_token);
      const scopesGranted = String(tokens.scope || scopes(provider).join(' ')).split(/[ ,]+/).filter(Boolean);
      const secret = encrypt({ access_token: tokens.access_token, refresh_token: tokens.refresh_token || null, expires_at: tokens.expires_in ? Date.now() + Number(tokens.expires_in) * 1000 : null, pages: identity.pages || [] });
      await pool.query(
        `INSERT INTO social_accounts (user_id,provider,provider_account_id,account_name,secret_ciphertext,scopes,status,connected_at,updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,'connected',NOW(),NOW())
         ON CONFLICT (user_id,provider,provider_account_id)
         DO UPDATE SET account_name=EXCLUDED.account_name,secret_ciphertext=EXCLUDED.secret_ciphertext,scopes=EXCLUDED.scopes,status='connected',updated_at=NOW()`,
        [userId, provider, identity.id, identity.name, secret, scopesGranted]
      );
      const done = new URL(FRONTEND_ORIGIN());
      done.searchParams.set('social_connection', 'connected');
      done.searchParams.set('provider', provider);
      return res.redirect(done.toString());
    } catch (error) {
      await client?.query('ROLLBACK').catch(() => {});
      console.error('Social OAuth callback failed:', provider, error.message);
      return res.redirect(providerError(provider, 'authorization_failed'));
    } finally { client?.release(); }
  });

  router.delete('/accounts/:id', authenticate, requireActiveSubscription, async (req, res, next) => {
    try {
      const result = await pool.query('DELETE FROM social_accounts WHERE id=$1 AND user_id=$2 RETURNING id', [req.params.id, req.user.id]);
      if (!result.rowCount) return res.status(404).json({ error: 'account_not_found', message: 'No se encontró la cuenta conectada.' });
      res.json({ disconnected: true });
    } catch (error) { next(error); }
  });

  return router;
}
