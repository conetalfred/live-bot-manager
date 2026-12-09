const active = new Map();

function safeEvent(type, data) {
  const user = data?.user || {};
  return {
    type,
    username: String(user.uniqueId || user.nickname || 'Usuario').slice(0, 80),
    nickname: String(user.nickname || user.uniqueId || 'Usuario').slice(0, 80),
    comment: type === 'chat' ? String(data?.comment || '').slice(0, 1000) : null,
    giftName: type === 'gift' ? String(data?.giftDetails?.giftName || data?.giftName || data?.giftId || 'Regalo').slice(0, 120) : null,
    giftCount: type === 'gift' ? Math.min(1000000, Math.max(1, Number.isSafeInteger(Number(data?.repeatCount)) ? Number(data.repeatCount) : 1)) : null,
    createdAt: new Date().toISOString()
  };
}

export function getLiveRuntime(id) {
  const item = active.get(String(id));
  return item ? { connected: Boolean(item.connection.isConnected), connecting: Boolean(item.connection.isConnecting) } : { connected: false, connecting: false };
}

export async function startLiveConnection(record, onEvent, onStatus) {
  const id = String(record.id);
  if (active.has(id)) return getLiveRuntime(id);
  const username = String(record.tiktok_username || '').replace(/^@/, '').trim();
  if (!/^[a-zA-Z0-9._]{2,24}$/.test(username)) throw new Error('El usuario de TikTok no es válido.');

  // Load the community connector only when the user explicitly starts a LIVE.
  // A missing or incompatible connector must never prevent the core API from booting.
  let TikTokLiveConnection;
  let WebcastEvent;
  let ControlEvent;
  try {
    ({ TikTokLiveConnection, WebcastEvent, ControlEvent } = await import('tiktok-live-connector'));
  } catch (error) {
    const detail = error?.code ? ` (${error.code})` : '';
    throw new Error(`No se pudo cargar el conector de TikTok LIVE${detail}. Revisa la instalación de dependencias y la versión de Node.js.`);
  }

  const connection = new TikTokLiveConnection(username, {
    processInitialData: false,
    fetchRoomInfoOnConnect: true,
    enableExtendedGiftInfo: false
  });
  const entry = { connection, stopped: false };
  active.set(id, entry);
  const handle = (type) => (data) => {
    const event = safeEvent(type, data);
    Promise.resolve(onEvent(event)).catch((error) => console.error('LIVE event persistence failed:', error.message));
  };
  connection.on(WebcastEvent.CHAT, handle('chat'));
  connection.on(WebcastEvent.GIFT, handle('gift'));
  connection.on(WebcastEvent.FOLLOW, handle('follow'));
  connection.on(WebcastEvent.SHARE, handle('share'));
  connection.on(WebcastEvent.MEMBER, handle('member'));
  connection.on(ControlEvent.DISCONNECTED, () => {
    if (!entry.stopped) {
      active.delete(id);
      Promise.resolve(onStatus('disconnected')).catch(() => {});
    }
  });
  connection.on(ControlEvent.ERROR, (error) => {
    console.error('TikTok LIVE connector error:', error?.message || error);
  });
  try {
    const state = await connection.connect();
    await onStatus('connected', state.roomId || null);
    return { connected: true, connecting: false, roomId: state.roomId || null };
  } catch (error) {
    entry.stopped = true;
    active.delete(id);
    try { await connection.disconnect(); } catch {}
    await onStatus('error').catch(() => {});
    throw new Error(error?.message || 'No se pudo conectar con esa transmisión. Comprueba que esté en directo.');
  }
}

export async function stopLiveConnection(id) {
  const key = String(id);
  const entry = active.get(key);
  if (!entry) return false;
  entry.stopped = true;
  active.delete(key);
  try { await entry.connection.disconnect(); } catch {}
  return true;
}
