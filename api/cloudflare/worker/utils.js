/**
 * Spac2 Orbit — Shared Constants, CORS, JWT Auth, User Sync & Media Helpers
 */

export const DEFAULT_AVATAR_URL = 'https://orbit.spac2.com/media/default-avatar.svg';

export const SAFE_MEDIA_MIME_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/webm': 'weba',
};

export const SAFE_CHAT_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

export function buildCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim());
  const allowOrigin = allowed.includes('*') || allowed.includes(origin) ? (origin || '*') : allowed[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key',
    'Access-Control-Max-Age': '86400',
  };
}

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
      ...extraHeaders,
    },
  });
}

export function b64UrlDecodeBytes(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function b64UrlDecodeStr(str) {
  return new TextDecoder().decode(b64UrlDecodeBytes(str));
}

export async function verifySpac2Jwt(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const secret = env.SPAC2_JWT_SECRET || 'spac2_ecosystem_super_secret_jwt_key_2026_x89a!';
  const [headerB64, payloadB64, sigB64] = parts;

  try {
    const header = JSON.parse(b64UrlDecodeStr(headerB64));
    if (header.alg !== 'HS256') return null;

    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const sigBytes = b64UrlDecodeBytes(sigB64);
    const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const valid = await crypto.subtle.verify('HMAC', key, sigBytes, signingInput);
    if (!valid) return null;

    const payload = JSON.parse(b64UrlDecodeStr(payloadB64));
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && now > payload.exp) return null;

    // Verify with Spac2 Identity Worker so revoked sessions & password changes take effect immediately on orbit.spac2.com
    const verifyUrl = env.SPAC2_AUTH_VERIFY_URL || 'https://sever.spac2.com/api/auth/verify';
    try {
      const verifyRes = await fetch(verifyUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        cf: { cacheTtl: 0 },
      });
      if (verifyRes.status === 401 || verifyRes.status === 403) return null;
      if (verifyRes.ok) {
        const verifyData = await verifyRes.json().catch(() => null);
        if (!verifyData || verifyData.valid !== true) return null;
      }
    } catch {
      // If Identity Worker is temporarily unreachable, fall back to local JWT exp/signature
    }

    return payload;
  } catch {
    return null;
  }
}

export async function mergeOrbitProfile(env, user) {
  if (!user) return null;
  const baseUser = {
    ...user,
    avatar_url: user.avatar_url || DEFAULT_AVATAR_URL,
    is_verified: Number(user.is_verified || 0),
    timezone: user.timezone || '',
    country_code: user.country_code || '',
  };
  const custom = await env.DB.prepare(
    `SELECT display_name, avatar_url, banner_url, bio, custom_handle, timezone, country_code FROM orbit_user_profiles WHERE user_id = ? LIMIT 1`
  ).bind(user.id).first();
  if (!custom) return baseUser;
  return {
    ...baseUser,
    handle: custom.custom_handle || user.handle,
    name: custom.display_name || user.name,
    avatar_url: custom.avatar_url || user.avatar_url || DEFAULT_AVATAR_URL,
    banner_url: custom.banner_url || user.banner_url,
    bio: custom.bio !== '' ? custom.bio : user.bio,
    timezone: custom.timezone || '',
    country_code: custom.country_code || '',
  };
}

export async function ensureOrbitUser(jwtPayload, env, profileHint = null) {
  const spac2UserId = Number(jwtPayload.user_id || 0);
  const email = (jwtPayload.email || (profileHint && profileHint.email) || '').trim().toLowerCase();
  const exactUsername = (
    (profileHint && (profileHint.username || profileHint.handle)) ||
    jwtPayload.username ||
    (email ? email.split('@')[0] : '') ||
    `user${spac2UserId || Date.now()}`
  ).trim();
  const displayName = (profileHint && profileHint.name) || exactUsername;
  const avatarUrl = (profileHint && (profileHint.avatar_url || profileHint.avatar)) || '';
  const bio = (profileHint && profileHint.bio !== undefined) ? String(profileHint.bio) : '';
  const now = Date.now();

  const existing = await env.DB.prepare(
    `SELECT * FROM users WHERE (spac2_user_id = ? AND spac2_user_id > 0) OR handle = ? LIMIT 1`
  ).bind(spac2UserId, exactUsername).first();

  if (existing) {
    if (profileHint) {
      const customHandleRow = await env.DB.prepare(
        `SELECT custom_handle FROM orbit_user_profiles WHERE user_id = ? LIMIT 1`
      ).bind(existing.id).first().catch(() => null);
      const nextHandle = (customHandleRow && customHandleRow.custom_handle) ? customHandleRow.custom_handle : exactUsername;
      const nextName = displayName || existing.name;
      const nextAvatar = avatarUrl || existing.avatar_url || DEFAULT_AVATAR_URL;
      const nextBio = bio !== '' ? bio : existing.bio;
      await env.DB.prepare(
        `UPDATE users SET handle = ?, name = ?, avatar_url = ?, bio = ?, updated_at = ? WHERE id = ?`
      ).bind(nextHandle, nextName, nextAvatar, nextBio, now, existing.id).run();
      return await mergeOrbitProfile(env, { ...existing, handle: nextHandle, name: nextName, avatar_url: nextAvatar, bio: nextBio });
    }
    if (!existing.avatar_url) {
      await env.DB.prepare(
        `UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?`
      ).bind(DEFAULT_AVATAR_URL, now, existing.id).run();
      return await mergeOrbitProfile(env, { ...existing, avatar_url: DEFAULT_AVATAR_URL });
    }
    return await mergeOrbitProfile(env, existing);
  }

  const initialAvatarUrl = avatarUrl || DEFAULT_AVATAR_URL;
  await env.DB.prepare(
    `INSERT INTO users (spac2_user_id, handle, email, name, avatar_url, bio, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(spac2UserId || null, exactUsername, email || null, displayName, initialAvatarUrl, bio, now, now).run();

  const created = await env.DB.prepare(`SELECT * FROM users WHERE handle = ? LIMIT 1`).bind(exactUsername).first();
  return await mergeOrbitProfile(env, created);
}

export function sanitizeStoredMediaUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^\/[^/]/.test(s) || /^media\//i.test(s)) return s;
  return '';
}

export function escapeSqlLike(str) {
  return String(str || '').replace(/[\\%_]/g, '\\$&');
}

export function parseMediaUrls(rawMediaUrl) {
  const raw = String(rawMediaUrl || '').trim();
  if (!raw) return [];
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((u) => String(u || '').trim()).filter(Boolean);
      }
    } catch {
      // Fallback to single URL
    }
  }
  return [raw];
}

export function extractR2Key(mediaUrl, env) {
  const raw = String(mediaUrl || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.pathname.startsWith('/media/')) {
      return decodeURIComponent(u.pathname.slice('/media/'.length));
    }
    if (env.R2_PUBLIC_URL) {
      const base = env.R2_PUBLIC_URL.replace(/\/+$/, '');
      if (raw.startsWith(base + '/')) {
        return decodeURIComponent(raw.slice(base.length + 1));
      }
    }
  } catch {
    if (raw.startsWith('/media/')) {
      return decodeURIComponent(raw.slice('/media/'.length));
    }
  }
  return null;
}

export function mapPostRows(rows) {
  return rows.map((r) => {
    const mediaUrls = parseMediaUrls(r.media_url);
    return {
      id: r.id,
      content: r.content,
      media_url: mediaUrls[0] || '',
      media_urls: mediaUrls,
      media_type: r.media_type,
      visibility: r.visibility,
      is_nsfw: Boolean(r.is_nsfw),
      quote_post_id: r.quote_post_id || '',
      quoted_post: null,
      likes_count: r.likes_count,
      comments_count: r.comments_count,
      reposts_count: r.reposts_count,
      liked_by_me: Boolean(r.liked_by_me),
      reposted_by_me: Boolean(r.reposted_by_me),
      created_at: r.created_at,
      user: {
        handle: r.handle,
        name: r.name,
        avatar_url: r.avatar_url || DEFAULT_AVATAR_URL,
        bio: r.bio || '',
        is_verified: Number(r.is_verified || 0),
        badge_country: r.badge_country || '',
        badge_org_name: r.badge_org_name || '',
        badge_org_icon: r.badge_org_icon || '',
      },
    };
  });
}

export async function attachQuotePosts(env, posts, viewerId = -1) {
  if (!Array.isArray(posts) || !posts.length) return posts;
  const quoteIds = [...new Set(posts.map((p) => p.quote_post_id).filter(Boolean))];
  if (!quoteIds.length) return posts;

  const placeholders = quoteIds.map(() => '?').join(',');
  const qRes = await env.DB.prepare(
    `SELECT p.*, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
            COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
            COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
            COALESCE(NULLIF(op.bio, ''), u.bio) AS bio
     FROM posts p
     JOIN users u ON u.id = p.user_id
     LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
     WHERE p.id IN (${placeholders})
       AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
       AND (
         p.visibility = 'public'
         OR (
           p.visibility IN ('friends', 'followers')
           AND (? > 0)
           AND (
             p.user_id = ?
             OR (
               EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
               AND (
                 p.visibility = 'followers'
                 OR EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
               )
             )
           )
         )
         OR (p.visibility = 'private' AND p.user_id = ?)
       )`
  ).bind(...quoteIds, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId).all();

  const mappedQuotes = mapPostRows(qRes.results || []);
  const quoteMap = new Map(mappedQuotes.map((q) => [q.id, q]));
  for (const p of posts) {
    if (p.quote_post_id) {
      p.quoted_post = quoteMap.get(p.quote_post_id) || null;
    }
  }
  return posts;
}
