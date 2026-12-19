# A SOCIAL DISTRIBUTOR — OAuth setup

This feature adds account authorization and encrypted token storage. It does **not** publish or schedule posts yet.

## Railway API variables

Set these variables on the API service in Railway. Never paste client secrets or the encryption key into chat, source code, or the web app.

| Variable | Purpose |
|---|---|
| `SOCIAL_TOKEN_ENCRYPTION_KEY` | 32-byte AES-256 key, represented as 64 hexadecimal characters |
| `TIKTOK_APP_ID` | TikTok developer app Client Key |
| `TIKTOK_APP_SECRET` | TikTok developer app Client Secret |
| `TIKTOK_REDIRECT_URI` | Exact TikTok callback URL below |
| `YOUTUBE_CLIENT_ID` | Google OAuth Web Client ID |
| `YOUTUBE_CLIENT_SECRET` | Google OAuth Web Client Secret |
| `YOUTUBE_REDIRECT_URI` | Exact Google callback URL below |
| `META_APP_ID` | Meta app ID |
| `META_APP_SECRET` | Meta app secret |
| `META_REDIRECT_URI` | Exact Meta callback URL below |
| `META_GRAPH_VERSION` | Optional Graph API version; defaults to `v27.0` |

Generate the encryption key in a trusted terminal:

```bash
openssl rand -hex 32
```

Use the same key across API restarts and deployments. If it is changed or lost, previously stored social tokens cannot be decrypted and each account must be connected again.

## Exact OAuth callback URLs

Register each URL as an allowed redirect URI in its provider's developer console:

- TikTok: `https://live-bot-managerapi-production-328864f4.up.railway.app/api/v1/social/callback/tiktok`
- Google / YouTube: `https://live-bot-managerapi-production-328864f4.up.railway.app/api/v1/social/callback/youtube`
- Meta (Facebook + Instagram): `https://live-bot-managerapi-production-328864f4.up.railway.app/api/v1/social/callback/meta`

The redirect URI entered in Railway must match the developer console exactly.

## Provider requirements

- **TikTok:** Add the Login Kit and Content Posting API products. Request `user.info.basic`, `video.publish`, and `video.upload`. Direct posting is subject to TikTok's app review/audit and account limits.
- **YouTube:** Enable YouTube Data API v3 and configure an OAuth Web application with the YouTube upload scope. Google may require OAuth consent-screen verification for external users.
- **Facebook + Instagram:** Configure the Meta Facebook Login / Graph API use case and request `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, and `instagram_content_publish`. Instagram must be a professional account linked to an eligible Facebook Page for this connection flow.

The user must authorize each account in the browser. Tokens are stored server-side encrypted with AES-256-GCM and are never returned to the web client.

## Current scope

The current implementation supports OAuth authorization, account identity retrieval, encrypted token storage, account listing, and disconnection. It does not yet upload or publish media, refresh expiring tokens, or run scheduled jobs. WhatsApp Status remains a manual share action; the WhatsApp Cloud API does not provide a general Status publishing endpoint.
