#!/usr/bin/env bash
set -euo pipefail

: "${UNITY_DESKTOP_USER:?Set UNITY_DESKTOP_USER in Railway}"
: "${UNITY_DESKTOP_PASSWORD:?Set UNITY_DESKTOP_PASSWORD in Railway}"
if [ "${#UNITY_DESKTOP_PASSWORD}" -lt 16 ]; then
  echo "UNITY_DESKTOP_PASSWORD must contain at least 16 characters." >&2
  exit 1
fi

mkdir -p /workspace /tmp/runtime-root /var/log/supervisor /etc/nginx/templates
chmod 700 /tmp/runtime-root
htpasswd -Bbn "$UNITY_DESKTOP_USER" "$UNITY_DESKTOP_PASSWORD" > /etc/nginx/.htpasswd
chmod 600 /etc/nginx/.htpasswd

PORT="${PORT:-8080}" envsubst '${PORT}' < /etc/nginx/templates/unity-desktop.conf.template > /etc/nginx/conf.d/default.conf
nginx -t
exec /usr/bin/supervisord -n -c /etc/supervisor/supervisord.conf
