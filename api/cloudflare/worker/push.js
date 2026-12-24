/**
 * Spac2 Orbit — Web Push (VAPID + RFC 8291 aes128gcm) & Notification Pruning
 */

import { json } from './utils.js';

function toBase64Url(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function concatBytes(...arrays) {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

export async function getOrCreateVapidKeys(env) {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_JWK) {
    return {
      publicKey: env.VAPID_PUBLIC_KEY,
      privateJwk: JSON.parse(env.VAPID_PRIVATE_JWK),
    };
  }

  const row = await env.DB.prepare(`SELECT value FROM app_settings WHERE key = 'vapid_keys' LIMIT 1`).first();
  if (row && row.value) {
    return JSON.parse(row.value);
  }

  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const data = { publicKey: toBase64Url(rawPub), privateJwk };

  await env.DB.prepare(`INSERT OR REPLACE INTO app_settings (key, value) VALUES ('vapid_keys', ?)`)
    .bind(JSON.stringify(data)).run();

  return data;
}

async function buildVapidAuthHeader(endpoint, vapid, subject = 'mailto:orbit@spac2.com') {
  const url = new URL(endpoint);
  const safeSubject = (subject && String(subject).trim()) || 'mailto:orbit@spac2.com';
  const header = toBase64Url(new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = toBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        aud: url.origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: safeSubject,
      })
    )
  );
  const signingInput = `${header}.${payload}`;
  const key = await crypto.subtle.importKey(
    'jwk',
    vapid.privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(signingInput))
  );
  return `vapid t=${signingInput}.${toBase64Url(sig)}, k=${vapid.publicKey}`;
}

async function hkdfExpand(prk, info, length) {
  const key = await crypto.subtle.importKey('raw', prk, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, concatBytes(info, new Uint8Array([1])));
  return new Uint8Array(sig).slice(0, length);
}

async function hkdfExtract(salt, ikm) {
  const key = await crypto.subtle.importKey('raw', salt, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, ikm));
}

async function encryptWebPushPayload(payloadString, p256dhB64, authB64) {
  const uaPublic = fromBase64Url(p256dhB64);
  const authSecret = fromBase64Url(authB64);

  const asPair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', asPair.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);

  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPair.privateKey, 256)
  );

  const prkKey = await hkdfExtract(authSecret, sharedSecret);
  const keyInfo = concatBytes(new TextEncoder().encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfExpand(prk, new TextEncoder().encode('Content-Encoding: nonce\0'), 12);

  const plaintext = concatBytes(new TextEncoder().encode(payloadString), new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plaintext));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096, false);
  const idlen = new Uint8Array([asPublic.length]);

  return concatBytes(salt, rs, idlen, asPublic, ciphertext);
}

export async function handlePushSubscribe(request, env, currentUser, body, corsHeaders) {
  const endpoint = String(body.endpoint || '').trim();
  const p256dh = String(body.keys?.p256dh || '').trim();
  const auth = String(body.keys?.auth || '').trim();
  if (!endpoint || !p256dh || !auth) {
    return json({ error: 'Invalid push subscription' }, 400, corsHeaders);
  }

  const now = Date.now();
  const ua = (request.headers.get('User-Agent') || '').slice(0, 240);
  const thirtyDaysAgo = now - 30 * 24 * 3600 * 1000;

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent, updated_at = excluded.updated_at`
    ).bind(crypto.randomUUID(), currentUser.id, endpoint, p256dh, auth, ua, now, now),
    env.DB.prepare(
      `DELETE FROM push_subscriptions
       WHERE user_id = ? AND id NOT IN (
         SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5
       )`
    ).bind(currentUser.id, currentUser.id),
    env.DB.prepare(
      `DELETE FROM notifications WHERE user_id = ? AND is_read = 1 AND created_at < ?`
    ).bind(currentUser.id, thirtyDaysAgo),
  ]);

  return json({ status: 'subscribed', max_devices: 5 }, 201, corsHeaders);
}

function truncateCodepoints(str, maxLen) {
  const arr = Array.from(String(str || '').trim());
  return arr.length > maxLen ? `${arr.slice(0, maxLen).join('').trimEnd()}…` : arr.join('');
}

function normalizePushPayload(payloadObj) {
  const title = truncateCodepoints(payloadObj?.title || 'Spac2 Orbit', 100) || 'Spac2 Orbit';
  const body =
    truncateCodepoints(
      String(payloadObj?.body || '').replace(/\s+/g, ' '),
      200
    ) || 'You have a new notification.';

  const rawUrl = typeof payloadObj?.url === 'string' ? payloadObj.url.trim() : '';
  const url = rawUrl.startsWith('/') ? rawUrl.slice(0, 500) : '/#notifications';

  const rawTag = typeof payloadObj?.tag === 'string' ? payloadObj.tag.trim() : '';
  const tag = rawTag.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 64) || 'orbit-notif';

  const rawIcon = typeof payloadObj?.icon === 'string' ? payloadObj.icon.trim() : '';
  const safeIcon =
    rawIcon &&
    rawIcon.length <= 500 &&
    /^(https?:\/\/|\/[^/])/i.test(rawIcon) &&
    !/\.svg(?:$|\?)/i.test(rawIcon)
      ? rawIcon
      : '';

  const normalized = { title, body, url, tag };
  if (safeIcon) normalized.icon = safeIcon;

  // Enforce strict <= 3500 UTF-8 bytes so aes128gcm (rs=4096) & Apple APNs 4KB limit never overflow
  const encoder = new TextEncoder();
  if (encoder.encode(JSON.stringify(normalized)).length > 3500) {
    delete normalized.icon;
    normalized.body = truncateCodepoints(normalized.body, 120);
  }
  return normalized;
}

export async function sendPushToUsers(env, userIds, payloadObj) {
  if (!userIds || !userIds.length) return { sent: 0, total: 0, results: [] };
  const uniqueIds = Array.from(new Set(userIds)).slice(0, 200);
  const placeholders = uniqueIds.map(() => '?').join(',');
  const subsRes = await env.DB.prepare(
    `SELECT ps.id, ps.endpoint, ps.p256dh, ps.auth
     FROM push_subscriptions ps
     WHERE ps.user_id IN (${placeholders})
     ORDER BY ps.updated_at DESC`
  ).bind(...uniqueIds).all();

  const subs = subsRes.results || [];
  if (!subs.length) return { sent: 0, total: 0, results: [] };

  const vapid = await getOrCreateVapidKeys(env);
  const normalizedPayload = normalizePushPayload(payloadObj);
  const payloadStr = JSON.stringify(normalizedPayload);

  const settled = await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        const authHeader = await buildVapidAuthHeader(sub.endpoint, vapid, env.VAPID_SUBJECT);
        const body = await encryptWebPushPayload(payloadStr, sub.p256dh, sub.auth);
        const res = await fetch(sub.endpoint, {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/octet-stream',
            TTL: '86400',
            Urgency: 'high',
          },
          body,
        });
        if (res.status === 404 || res.status === 410) {
          await env.DB.prepare(`DELETE FROM push_subscriptions WHERE id = ?`).bind(sub.id).run();
        }
        return { ok: res.ok, status: res.status };
      } catch (err) {
        return { ok: false, status: 0, error: String(err?.message || err) };
      }
    })
  );

  const results = settled.map((r) => (r.status === 'fulfilled' ? r.value : { ok: false, status: 0 }));
  return {
    sent: results.filter((r) => r.ok).length,
    total: subs.length,
    results,
  };
}

export async function pruneNotificationsDaily(env, userId) {
  try {
    const key = `notif_prune_u_${userId}`;
    const now = Date.now();
    const oneDayMs = 24 * 3600 * 1000;

    const setting = await env.DB.prepare(`SELECT value FROM app_settings WHERE key = ? LIMIT 1`)
      .bind(key).first();
    const lastPruned = setting ? Number(setting.value || 0) : 0;
    if (lastPruned && now - lastPruned < oneDayMs) {
      return;
    }

    const countRow = await env.DB.prepare(`SELECT COUNT(*) AS c FROM notifications WHERE user_id = ?`)
      .bind(userId).first();
    const total = countRow ? Number(countRow.c || 0) : 0;

    if (total > 10) {
      await env.DB.prepare(
        `DELETE FROM notifications
         WHERE user_id = ?
           AND id NOT IN (
             SELECT id FROM notifications
             WHERE user_id = ?
             ORDER BY created_at DESC
             LIMIT 10
           )`
      ).bind(userId, userId).run();
    }

    await env.DB.prepare(`INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)`)
      .bind(key, String(now)).run();
  } catch {
    // Non-critical background cleanup
  }
}
