/**
 * Spac2 Orbit — Per-User WebSocket Durable Object (Hibernation API)
 *
 * - 1 Durable Object instance per user_id (`u:<userId>`)
 * - 1 WebSocket connection per active tab
 * - Gates DO wakeups via WS_ENABLED_USER_IDS BEFORE calling idFromName()
 * - Zero D1/SQLite message storage inside DO (D1 remains source of truth)
 */

export function parseWsEnabledUserIds(env) {
  const raw = String((env && env.WS_ENABLED_USER_IDS) || '').trim();
  if (!raw) return null;
  if (raw === '*') return '*';
  const set = new Set();
  for (const part of raw.split(/[\s,;]+/)) {
    const clean = part.trim();
    if (clean) set.add(clean);
  }
  return set.size ? set : null;
}

export function isWsEnabledUserId(env, userId) {
  if (!userId && userId !== 0) return false;
  const parsed = parseWsEnabledUserIds(env);
  if (!parsed) return false;
  if (parsed === '*') return true;
  return parsed.has(String(userId));
}

export function emitToUserSocket(env, targetUserId, eventPayload, ctx = null) {
  if (!env || !env.USER_SOCKET || !isWsEnabledUserId(env, targetUserId)) {
    return Promise.resolve(false);
  }
  const task = (async () => {
    try {
      const id = env.USER_SOCKET.idFromName(`u:${targetUserId}`);
      const stub = env.USER_SOCKET.get(id);
      const res = await stub.fetch('https://do.internal/emit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(eventPayload),
      });
      return res.ok;
    } catch {
      return false;
    }
  })();

  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(task);
  }
  return task;
}

export class UserSocketDO {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/emit') {
      const payload = await request.json().catch(() => null);
      if (!payload) return new Response('Bad Request', { status: 400 });
      const raw = JSON.stringify(payload);
      const sockets = this.ctx.getWebSockets();
      let delivered = 0;
      for (const ws of sockets) {
        try {
          if (ws.readyState === 1 || ws.readyState === undefined) {
            ws.send(raw);
            delivered += 1;
          }
        } catch {
          try {
            ws.close(1011, 'Send failed');
          } catch {}
        }
      }
      return new Response(JSON.stringify({ ok: true, delivered }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      try {
        server.send(JSON.stringify({ type: 'hello', server_ts: Date.now() }));
      } catch {}
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not Found', { status: 404 });
  }

  async webSocketMessage(ws, message) {
    try {
      const text = typeof message === 'string' ? message : new TextDecoder().decode(message);
      if (text === 'ping' || text.includes('"ping"')) {
        ws.send(JSON.stringify({ type: 'pong', server_ts: Date.now() }));
      }
    } catch {}
  }

  async webSocketClose(ws, code, reason) {
    try {
      ws.close(code || 1000, reason || '');
    } catch {}
  }

  async webSocketError(ws) {
    try {
      ws.close(1011, 'Socket error');
    } catch {}
  }
}
