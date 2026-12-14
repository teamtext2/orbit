/**
 * Spac2 Orbit — 1-on-1 P2P Video Call Signaling (D1-backed, Zero Durable Object needed)
 *
 * - Enforces a strict 2-person limit per room using `call_peers`.
 * - Exchanges WebRTC SDP (offer/answer), ICE candidates, and hangup via `call_signals`.
 * - Works 100% on standard Cloudflare Workers + D1 (copy-paste deployable).
 */

function callJson(data, status = 200, corsHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders,
    },
  });
}

export async function handleCallSignalRoute(request, url, env, corsHeaders, authPayload = null) {
  if (url.pathname === '/api/call/ice' && request.method === 'GET') {
    const fallbackServers = [
      { urls: 'stun:stun.cloudflare.com:3478' },
      { urls: 'stun:stun.l.google.com:19302' },
    ];
    if (!authPayload) {
      return callJson({ iceServers: fallbackServers, provider: 'fallback', force_relay: false }, 200, corsHeaders);
    }
    let cfStatus = 0;
    if (env.CF_TURN_KEY_ID && env.CF_TURN_API_TOKEN) {
      try {
        const resp = await fetch(
          `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.CF_TURN_KEY_ID)}/credentials/generate-ice-servers`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${env.CF_TURN_API_TOKEN}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ ttl: 86400 }),
          }
        );
        cfStatus = resp.status;
        if (resp.ok) {
          const data = await resp.json();
          const servers = Array.isArray(data?.iceServers)
            ? data.iceServers
            : data?.iceServers && typeof data.iceServers === 'object'
            ? [data.iceServers]
            : [];
          if (servers.length) {
            return callJson({ iceServers: servers, provider: 'cloudflare-turn', force_relay: true }, 200, corsHeaders);
          }
        }
      } catch {
        // Fallback if Cloudflare TURN API is temporarily unreachable
      }
    }
    return callJson({ iceServers: fallbackServers, provider: 'fallback', force_relay: false, cf_status: cfStatus }, 200, corsHeaders);
  }

  const match = url.pathname.match(/^\/api\/call\/room\/([^/]+)\/(join|signal|poll)$/);
  if (!match) return null;

  const roomId = decodeURIComponent(match[1]).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const action = match[2];
  if (!roomId) return callJson({ error: 'Invalid room id' }, 400, corsHeaders);

  const now = Date.now();
  const stalePeerCutoff = now - 60000; // 60s heartbeat timeout
  const staleSignalCutoff = now - 10 * 60 * 1000; // 10m signal retention
  const isGroupRoom = roomId.startsWith('g-');
  const maxPeers = isGroupRoom ? 10 : 2;

  // 1. Join Room (max 2 for 1-on-1, max 10 for group calls)
  if (action === 'join' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const peerId = String(body.peer_id || crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const handle = String(body.handle || 'guest').slice(0, 60);
    const name = String(body.name || handle).slice(0, 80);

    // Clean up expired peers & old signals
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM call_peers WHERE room_id = ? AND last_seen < ?`).bind(roomId, stalePeerCutoff),
      env.DB.prepare(`DELETE FROM call_signals WHERE created_at < ?`).bind(staleSignalCutoff),
    ]);

    // Check if 1-on-1 call room was already ended
    if (!isGroupRoom) {
      const endedSig = await env.DB.prepare(
        `SELECT 1 FROM call_signals WHERE room_id = ? AND type = 'hangup' LIMIT 1`
      ).bind(roomId).first().catch(() => null);
      if (endedSig) {
        return callJson({ ended: true, error: 'Cuộc gọi đã kết thúc.' }, 410, corsHeaders);
      }
    }

    const peersRes = await env.DB.prepare(
      `SELECT peer_id, handle, name, role, last_seen FROM call_peers WHERE room_id = ? ORDER BY last_seen ASC`
    ).bind(roomId).all();
    const activePeers = peersRes.results || [];
    const others = activePeers.filter((p) => p.peer_id !== peerId);

    if (others.length >= maxPeers) {
      return callJson({ full: true, error: `Phòng gọi đã đầy (tối đa ${maxPeers} người).` }, 409, corsHeaders);
    }

    const existingMe = activePeers.find((p) => p.peer_id === peerId);
    const role = existingMe ? existingMe.role : others.length === 0 ? 'caller' : 'callee';

    await env.DB.prepare(
      `INSERT INTO call_peers (room_id, peer_id, handle, name, role, last_seen)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(room_id, peer_id) DO UPDATE SET
         handle = excluded.handle,
         name = excluded.name,
         last_seen = excluded.last_seen`
    ).bind(roomId, peerId, handle, name, role, now).run();

    const otherPeers = others.map((o) => ({
      peerId: o.peer_id,
      handle: o.handle,
      name: o.name,
      role: o.role,
    }));

    return callJson(
      {
        peer_id: peerId,
        role,
        is_group: isGroupRoom,
        peers_count: others.length + 1,
        other_peer: otherPeers[0] || null,
        other_peers: otherPeers,
        server_ts: now,
      },
      200,
      corsHeaders
    );
  }

  // 2. Send Signal / Heartbeat / Hangup
  if (action === 'signal' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const peerId = String(body.peer_id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const type = String(body.type || '').trim();
    if (!peerId || !type) return callJson({ error: 'Missing peer_id or type' }, 400, corsHeaders);

    const activePeer = await env.DB.prepare(
      `SELECT 1 FROM call_peers WHERE room_id = ? AND peer_id = ? LIMIT 1`
    ).bind(roomId, peerId).first();
    if (!activePeer) return callJson({ error: 'Forbidden: peer not in room' }, 403, corsHeaders);

    if (type === 'ping') {
      await env.DB.prepare(
        `UPDATE call_peers SET last_seen = ? WHERE room_id = ? AND peer_id = ?`
      ).bind(now, roomId, peerId).run();
      return callJson({ ok: true, pong: now }, 200, corsHeaders);
    }

    const allowed = new Set(['offer', 'answer', 'ice', 'hangup']);
    if (!allowed.has(type)) return callJson({ error: 'Invalid signal type' }, 400, corsHeaders);

    const payload = body.payload !== undefined ? JSON.stringify(body.payload).slice(0, 32768) : '{}';
    const batch = [
      env.DB.prepare(
        `INSERT INTO call_signals (id, room_id, sender_peer_id, type, payload, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(crypto.randomUUID(), roomId, peerId, type, payload, now),
    ];

    if (type === 'hangup') {
      batch.push(
        env.DB.prepare(`DELETE FROM call_peers WHERE room_id = ? AND peer_id = ?`).bind(roomId, peerId)
      );
      let shouldMarkEnded = !isGroupRoom;
      if (isGroupRoom) {
        const remRow = await env.DB.prepare(
          `SELECT COUNT(*) AS c FROM call_peers WHERE room_id = ? AND peer_id != ? AND last_seen >= ?`
        ).bind(roomId, peerId, stalePeerCutoff).first();
        if (!remRow || Number(remRow.c || 0) === 0) {
          shouldMarkEnded = true;
        }
      }
      if (shouldMarkEnded) {
        const escapedRoomId = roomId.replace(/[\\%_]/g, '\\$&');
        batch.push(
          env.DB.prepare(
            `UPDATE chat_messages
             SET content = content || ' [ended]'
             WHERE content LIKE ? ESCAPE '\\' AND content NOT LIKE '%[ended]%'`
          ).bind(`%#call/${escapedRoomId}%`),
          env.DB.prepare(
            `UPDATE chat_group_messages
             SET content = content || ' [ended]'
             WHERE content LIKE ? ESCAPE '\\' AND content NOT LIKE '%[ended]%'`
          ).bind(`%#call/${escapedRoomId}%`)
        );
      }
    } else {
      batch.push(
        env.DB.prepare(`UPDATE call_peers SET last_seen = ? WHERE room_id = ? AND peer_id = ?`).bind(now, roomId, peerId)
      );
    }

    await env.DB.batch(batch);
    return callJson({ ok: true, ts: now }, 200, corsHeaders);
  }

  // 3. Poll Signals + Heartbeat
  if (action === 'poll' && request.method === 'GET') {
    const peerId = String(url.searchParams.get('peer_id') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const since = Math.max(0, Number(url.searchParams.get('since') || 0));
    if (!peerId) return callJson({ error: 'Missing peer_id' }, 400, corsHeaders);

    const activePeer = await env.DB.prepare(
      `SELECT 1 FROM call_peers WHERE room_id = ? AND peer_id = ? LIMIT 1`
    ).bind(roomId, peerId).first();
    if (!activePeer) return callJson({ error: 'Forbidden: peer not in room' }, 403, corsHeaders);

    await env.DB.prepare(
      `UPDATE call_peers SET last_seen = ? WHERE room_id = ? AND peer_id = ?`
    ).bind(now, roomId, peerId).run();

    const [otherRowsRes, sigRes] = await Promise.all([
      env.DB.prepare(
        `SELECT peer_id, handle, name, role
         FROM call_peers
         WHERE room_id = ? AND peer_id != ? AND last_seen >= ?
         ORDER BY last_seen ASC
         LIMIT 10`
      ).bind(roomId, peerId, stalePeerCutoff).all(),
      env.DB.prepare(
        `SELECT id, sender_peer_id, type, payload, created_at
         FROM call_signals
         WHERE room_id = ? AND sender_peer_id != ? AND created_at >= ?
         ORDER BY created_at ASC
         LIMIT 100`
      ).bind(roomId, peerId, since).all(),
    ]);

    const otherPeers = (otherRowsRes.results || []).map((r) => ({
      peerId: r.peer_id,
      handle: r.handle,
      name: r.name,
      role: r.role,
    }));

    const signals = (sigRes.results || [])
      .map((s) => {
        let parsed = {};
        try { parsed = JSON.parse(s.payload || '{}'); } catch { /* ignore */ }
        return {
          id: s.id,
          sender_peer_id: s.sender_peer_id,
          type: s.type,
          payload: parsed,
          created_at: s.created_at,
        };
      })
      .filter((s) => !s.payload?.to_peer_id || s.payload.to_peer_id === peerId);

    return callJson(
      {
        server_ts: now,
        other_peer: otherPeers[0] || null,
        other_peers: otherPeers,
        signals,
      },
      200,
      corsHeaders
    );
  }

  return callJson({ error: 'Method not allowed' }, 405, corsHeaders);
}
