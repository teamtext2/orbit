/**
 * Spac2 Orbit — Cloudflare Worker (D1 + R2 + Spac2 Unified JWT Auth)
 *
 * Handles:
 * - Auto-initialization of D1 tables & indexes on first request (no manual schema.sql needed)
 * - Unified Spac2 HS256 JWT verification & automatic D1 user indexing
 * - Feed, Posts, Comments, Likes, Reposts, Follows, Blocks, Notifications, Search
 * - Media uploads & streaming via Cloudflare R2
 */

let schemaReadyPromise = null;

async function ensureSchema(env) {
  if (!env.DB) return;
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const statements = [
        // 1. Users
        `CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          spac2_user_id INTEGER UNIQUE,
          handle TEXT NOT NULL UNIQUE,
          email TEXT UNIQUE,
          name TEXT NOT NULL,
          avatar_url TEXT DEFAULT '',
          banner_url TEXT DEFAULT '',
          bio TEXT DEFAULT '',
          followers_count INTEGER NOT NULL DEFAULT 0,
          following_count INTEGER NOT NULL DEFAULT 0,
          posts_count INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_handle ON users(handle)`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_spac2_id ON users(spac2_user_id)`,
        `CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)`,
        `CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at DESC)`,

        // 2. Posts
        `CREATE TABLE IF NOT EXISTS posts (
          id TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL,
          content TEXT NOT NULL DEFAULT '',
          media_url TEXT DEFAULT '',
          media_type TEXT DEFAULT '',
          visibility TEXT NOT NULL DEFAULT 'public',
          likes_count INTEGER NOT NULL DEFAULT 0,
          comments_count INTEGER NOT NULL DEFAULT 0,
          reposts_count INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_posts_feed_latest ON posts(visibility, created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_posts_user_timeline ON posts(user_id, created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_posts_user_media ON posts(user_id, media_url, created_at DESC)`,

        // 3. Comments
        `CREATE TABLE IF NOT EXISTS comments (
          id TEXT PRIMARY KEY,
          post_id TEXT NOT NULL,
          user_id INTEGER NOT NULL,
          content TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at ASC)`,
        `CREATE INDEX IF NOT EXISTS idx_comments_user ON comments(user_id, created_at DESC)`,

        // 4. Likes
        `CREATE TABLE IF NOT EXISTS likes (
          user_id INTEGER NOT NULL,
          post_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, post_id),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_likes_post ON likes(post_id)`,
        `CREATE INDEX IF NOT EXISTS idx_likes_user ON likes(user_id, created_at DESC)`,

        // 5. Reposts
        `CREATE TABLE IF NOT EXISTS reposts (
          user_id INTEGER NOT NULL,
          post_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, post_id),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_reposts_post ON reposts(post_id)`,
        `CREATE INDEX IF NOT EXISTS idx_reposts_user ON reposts(user_id, created_at DESC)`,

        // 6. Follows
        `CREATE TABLE IF NOT EXISTS follows (
          follower_id INTEGER NOT NULL,
          following_id INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (follower_id, following_id),
          FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows(follower_id, created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following_id, created_at DESC)`,

        // 7. Blocks
        `CREATE TABLE IF NOT EXISTS blocks (
          blocker_id INTEGER NOT NULL,
          blocked_id INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (blocker_id, blocked_id),
          FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_blocks_blocker ON blocks(blocker_id)`,

        // 8. Notifications
        `CREATE TABLE IF NOT EXISTS notifications (
          id TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL,
          actor_id INTEGER NOT NULL,
          type TEXT NOT NULL,
          post_id TEXT DEFAULT '',
          message TEXT NOT NULL,
          is_read INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC)`,
      ];

      await env.DB.batch(statements.map((sql) => env.DB.prepare(sql)));
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const corsHeaders = buildCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    try {
      // Public R2 Media Streaming Route: GET /media/<key>
      if (request.method === 'GET' && url.pathname.startsWith('/media/')) {
        return await handleServeMedia(url.pathname.slice('/media/'.length), env);
      }

      // Auto-create D1 tables & indexes once per isolate if not yet initialized
      await ensureSchema(env);

      if (url.pathname === '/api/health') {
        return json({ status: 'ok', service: 'spac2-orbit-worker', db_ready: true, ts: Date.now() }, 200, corsHeaders);
      }

      // Resolve optional authenticated Spac2 user
      const authPayload = await verifySpac2Jwt(request, env);
      const currentUser = authPayload ? await ensureOrbitUser(authPayload, env) : null;

      // Auth & Session Sync
      if (url.pathname === '/api/auth/me' && request.method === 'GET') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return json({ user: currentUser }, 200, corsHeaders);
      }

      if (url.pathname === '/api/auth/sync' && request.method === 'POST') {
        if (!authPayload) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        const synced = await ensureOrbitUser(authPayload, env, body.user || null);
        return json({ user: synced }, 200, corsHeaders);
      }

      // Media Upload to R2
      if (url.pathname === '/api/media/upload' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleMediaUpload(request, url, env, currentUser, corsHeaders);
      }

      // Feed
      if (url.pathname === '/api/feed' && request.method === 'GET') {
        const tab = url.searchParams.get('tab') || 'latest';
        const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 25)));
        const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
        return await handleGetFeed(env, currentUser, tab, limit, offset, corsHeaders);
      }

      // Create Post
      if (url.pathname === '/api/posts' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        return await handleCreatePost(env, currentUser, body, corsHeaders);
      }

      // Post Detail / Delete / Like / Repost / Comments
      const postMatch = url.pathname.match(/^\/api\/posts\/([^/]+)(?:\/(like|repost|comments))?$/);
      if (postMatch) {
        const postId = decodeURIComponent(postMatch[1]);
        const subAction = postMatch[2];

        if (!subAction && request.method === 'GET') {
          return await handleGetPostDetail(env, currentUser, postId, corsHeaders);
        }
        if (!subAction && request.method === 'DELETE') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          return await handleDeletePost(env, currentUser, postId, corsHeaders);
        }
        if (subAction === 'like' && request.method === 'POST') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          return await handleToggleLike(env, currentUser, postId, corsHeaders);
        }
        if (subAction === 'repost' && request.method === 'POST') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          return await handleToggleRepost(env, currentUser, postId, corsHeaders);
        }
        if (subAction === 'comments' && request.method === 'POST') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          const body = await request.json().catch(() => ({}));
          return await handleAddComment(env, currentUser, postId, body, corsHeaders);
        }
      }

      // User Profile & Social Graph
      if (url.pathname === '/api/users/me' && request.method === 'PATCH') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        return await handleUpdateMe(env, currentUser, body, corsHeaders);
      }

      if (url.pathname === '/api/users/me/blocks' && request.method === 'GET') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const rows = await env.DB.prepare(
          `SELECT u.handle, u.name, u.avatar_url FROM blocks b
           JOIN users u ON u.id = b.blocked_id
           WHERE b.blocker_id = ? ORDER BY b.created_at DESC`
        ).bind(currentUser.id).all();
        return json({ blocks: rows.results || [] }, 200, corsHeaders);
      }

      const userMatch = url.pathname.match(/^\/api\/users\/([^/]+)(?:\/(follow|block|followers|following))?$/);
      if (userMatch) {
        const handle = decodeURIComponent(userMatch[1]).toLowerCase();
        const action = userMatch[2];
        if (!action && request.method === 'GET') {
          return await handleGetUserProfile(env, currentUser, handle, corsHeaders);
        }
        if ((action === 'followers' || action === 'following') && request.method === 'GET') {
          return await handleGetUserFollows(env, currentUser, handle, action, corsHeaders);
        }
        if (action === 'follow' && request.method === 'POST') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          return await handleToggleFollow(env, currentUser, handle, corsHeaders);
        }
        if (action === 'block' && request.method === 'POST') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          return await handleToggleBlock(env, currentUser, handle, corsHeaders);
        }
      }

      // Notifications
      if (url.pathname === '/api/notifications' && request.method === 'GET') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const rows = await env.DB.prepare(
          `SELECT n.*, u.handle AS actor_handle, u.name AS actor_name, u.avatar_url AS actor_avatar
           FROM notifications n
           JOIN users u ON u.id = n.actor_id
           WHERE n.user_id = ?
           ORDER BY n.created_at DESC LIMIT 50`
        ).bind(currentUser.id).all();
        return json({ notifications: rows.results || [] }, 200, corsHeaders);
      }

      if (url.pathname === '/api/notifications/read' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        await env.DB.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0`)
          .bind(currentUser.id).run();
        return json({ status: 'ok' }, 200, corsHeaders);
      }

      // Trending Hashtags
      if (url.pathname === '/api/trends' && request.method === 'GET') {
        const rows = await env.DB.prepare(
          `SELECT content, likes_count, comments_count, reposts_count, created_at
           FROM posts
           WHERE visibility = 'public' AND content LIKE '%#%'
           ORDER BY created_at DESC LIMIT 200`
        ).all();

        const tagMap = new Map();
        const hashtagRe = /(#[a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF]+)/g;
        for (const r of rows.results || []) {
          const matches = String(r.content || '').match(hashtagRe);
          if (!matches) continue;
          const seenInPost = new Set();
          const engagement = (r.likes_count || 0) + (r.comments_count || 0) * 2 + (r.reposts_count || 0) * 2;
          for (const rawTag of matches) {
            const key = rawTag.toLowerCase();
            if (seenInPost.has(key)) continue;
            seenInPost.add(key);
            const entry = tagMap.get(key) || { tag: rawTag, count: 0, score: 0 };
            entry.count += 1;
            entry.score += 1 + engagement * 0.1;
            tagMap.set(key, entry);
          }
        }

        const trends = Array.from(tagMap.values())
          .sort((a, b) => b.count - a.count || b.score - a.score)
          .slice(0, 6)
          .map(({ tag, count }) => ({ tag, count }));

        return json({ trends }, 200, corsHeaders);
      }

      // Search
      if (url.pathname === '/api/search' && request.method === 'GET') {
        const q = (url.searchParams.get('q') || '').trim();
        if (!q) return json({ posts: [] }, 200, corsHeaders);
        const viewerId = currentUser ? currentUser.id : -1;
        const likeQ = `%${q}%`;
        const rows = await env.DB.prepare(
          `SELECT p.*, u.handle, u.name, u.avatar_url, u.bio,
                  EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
                  EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me
           FROM posts p
           JOIN users u ON u.id = p.user_id
           WHERE p.visibility = 'public' AND (p.content LIKE ? OR u.handle LIKE ? OR u.name LIKE ?)
           ORDER BY p.created_at DESC LIMIT 30`
        ).bind(viewerId, viewerId, likeQ, likeQ, likeQ).all();
        return json({ posts: mapPostRows(rows.results || []) }, 200, corsHeaders);
      }

      return json({ error: 'Not Found' }, 404, corsHeaders);
    } catch (err) {
      return json({ error: err.message || 'Internal Server Error' }, 500, corsHeaders);
    }
  },
};

// ============================================================================
// CORS & Response Helpers
// ============================================================================
function buildCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim());
  const allowOrigin = allowed.includes('*') || allowed.includes(origin) ? (origin || '*') : allowed[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  };
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
  });
}

// ============================================================================
// Spac2 Unified HS256 JWT Verification (Matches api/auth/deps.py)
// ============================================================================
async function verifySpac2Jwt(request, env) {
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

    return payload;
  } catch {
    return null;
  }
}

function b64UrlDecodeBytes(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function b64UrlDecodeStr(str) {
  return new TextDecoder().decode(b64UrlDecodeBytes(str));
}

// ============================================================================
// Auto-Sync & Index Spac2 User in D1
// ============================================================================
async function ensureOrbitUser(jwtPayload, env, profileHint = null) {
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
      const nextName = displayName || existing.name;
      const nextAvatar = avatarUrl || existing.avatar_url;
      const nextBio = bio !== '' ? bio : existing.bio;
      await env.DB.prepare(
        `UPDATE users SET handle = ?, name = ?, avatar_url = ?, bio = ?, updated_at = ? WHERE id = ?`
      ).bind(exactUsername, nextName, nextAvatar, nextBio, now, existing.id).run();
      return { ...existing, handle: exactUsername, name: nextName, avatar_url: nextAvatar, bio: nextBio };
    }
    return existing;
  }

  await env.DB.prepare(
    `INSERT INTO users (spac2_user_id, handle, email, name, avatar_url, bio, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(spac2UserId || null, exactUsername, email || null, displayName, avatarUrl, bio, now, now).run();

  return env.DB.prepare(`SELECT * FROM users WHERE handle = ? LIMIT 1`).bind(exactUsername).first();
}

// ============================================================================
// R2 Media Upload & Serving
// ============================================================================
async function handleMediaUpload(request, url, env, currentUser, corsHeaders) {
  const formData = await request.formData();
  const file = formData.get('file');
  if (!file || typeof file === 'string') {
    return json({ error: 'Missing file' }, 400, corsHeaders);
  }

  const maxBytes = 15 * 1024 * 1024; // 15MB
  if (file.size > maxBytes) {
    return json({ error: 'File too large (max 15MB)' }, 413, corsHeaders);
  }

  const ext = (file.name && file.name.split('.').pop()) || 'bin';
  const key = `orbit/${currentUser.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

  await env.MEDIA_BUCKET.put(key, file.stream(), {
    httpMetadata: { contentType: file.type || 'application/octet-stream' },
  });

  const publicUrl = env.R2_PUBLIC_URL
    ? `${env.R2_PUBLIC_URL.replace(/\/+$/, '')}/${key}`
    : `${url.origin}/media/${key}`;

  return json({ key, url: publicUrl }, 201, corsHeaders);
}

async function handleServeMedia(key, env) {
  const obj = await env.MEDIA_BUCKET.get(key);
  if (!obj) return new Response('Not Found', { status: 404 });

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  return new Response(obj.body, { headers });
}

// ============================================================================
// Feed, Posts & Interactions
// ============================================================================
function parseMediaUrls(rawMediaUrl) {
  const raw = String(rawMediaUrl || '').trim();
  if (!raw) return [];
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((u) => String(u || '').trim()).filter(Boolean);
      }
    } catch {
      return [raw];
    }
  }
  return [raw];
}

function mapPostRows(rows) {
  return rows.map((r) => {
    const mediaUrls = parseMediaUrls(r.media_url);
    return {
      id: r.id,
      content: r.content,
      media_url: mediaUrls[0] || '',
      media_urls: mediaUrls,
      media_type: r.media_type,
      visibility: r.visibility,
      likes_count: r.likes_count,
      comments_count: r.comments_count,
      reposts_count: r.reposts_count,
      liked_by_me: Boolean(r.liked_by_me),
      reposted_by_me: Boolean(r.reposted_by_me),
      created_at: r.created_at,
      user: {
        handle: r.handle,
        name: r.name,
        avatar_url: r.avatar_url,
        bio: r.bio,
      },
    };
  });
}

async function handleGetFeed(env, currentUser, tab, limit, offset, corsHeaders) {
  const viewerId = currentUser ? currentUser.id : -1;
  let sql;
  let params;

  if (tab === 'following' && currentUser) {
    sql = `
      SELECT p.*, u.handle, u.name, u.avatar_url, u.bio,
             EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
             EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE (p.user_id = ? OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?))
        AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
        AND p.visibility IN ('public', 'followers')
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?
    `;
    params = [viewerId, viewerId, viewerId, viewerId, viewerId, limit, offset];
  } else {
    sql = `
      SELECT p.*, u.handle, u.name, u.avatar_url, u.bio,
             EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
             EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE p.visibility = 'public'
        AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?
    `;
    params = [viewerId, viewerId, viewerId, limit, offset];
  }

  const rows = await env.DB.prepare(sql).bind(...params).all();
  return json({ posts: mapPostRows(rows.results || []) }, 200, corsHeaders);
}

async function handleCreatePost(env, currentUser, body, corsHeaders) {
  const content = String(body.content || '').trim().slice(0, 1000);
  const rawUrls = Array.isArray(body.media_urls)
    ? body.media_urls.map((u) => String(u || '').trim()).filter(Boolean)
    : [];
  const singleUrl = String(body.media_url || '').trim();
  const mediaUrls = rawUrls.length ? rawUrls : (singleUrl ? [singleUrl] : []);
  const storedMediaUrl = mediaUrls.length > 1 ? JSON.stringify(mediaUrls) : (mediaUrls[0] || '');
  const mediaType = String(body.media_type || (mediaUrls.length ? 'image' : '')).trim();
  const visibility = ['public', 'followers', 'private'].includes(body.visibility) ? body.visibility : 'public';

  if (!content && mediaUrls.length === 0) {
    return json({ error: 'Post cannot be empty' }, 400, corsHeaders);
  }

  const id = crypto.randomUUID();
  const now = Date.now();

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO posts (id, user_id, content, media_url, media_type, visibility, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, currentUser.id, content, storedMediaUrl, mediaType, visibility, now),
    env.DB.prepare(`UPDATE users SET posts_count = posts_count + 1 WHERE id = ?`).bind(currentUser.id),
  ]);

  return json(
    {
      post: {
        id,
        content,
        media_url: mediaUrls[0] || '',
        media_urls: mediaUrls,
        media_type: mediaType,
        visibility,
        likes_count: 0,
        comments_count: 0,
        reposts_count: 0,
        liked_by_me: false,
        reposted_by_me: false,
        created_at: now,
        user: {
          handle: currentUser.handle,
          name: currentUser.name,
          avatar_url: currentUser.avatar_url,
          bio: currentUser.bio,
        },
      },
    },
    201,
    corsHeaders
  );
}

async function handleGetPostDetail(env, currentUser, postId, corsHeaders) {
  const viewerId = currentUser ? currentUser.id : -1;
  const row = await env.DB.prepare(
    `SELECT p.*, u.handle, u.name, u.avatar_url, u.bio,
            EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
            EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me
     FROM posts p JOIN users u ON u.id = p.user_id
     WHERE p.id = ? LIMIT 1`
  ).bind(viewerId, viewerId, postId).first();

  if (!row) return json({ error: 'Post not found' }, 404, corsHeaders);

  const commentsRes = await env.DB.prepare(
    `SELECT c.*, u.handle, u.name, u.avatar_url
     FROM comments c JOIN users u ON u.id = c.user_id
     WHERE c.post_id = ? ORDER BY c.created_at ASC LIMIT 100`
  ).bind(postId).all();

  const post = mapPostRows([row])[0];
  post.comments = (commentsRes.results || []).map((c) => ({
    id: c.id,
    content: c.content,
    created_at: c.created_at,
    user: { handle: c.handle, name: c.name, avatar_url: c.avatar_url },
  }));

  return json({ post }, 200, corsHeaders);
}

function extractR2Key(mediaUrl, env) {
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

async function handleDeletePost(env, currentUser, postId, corsHeaders) {
  const existing = await env.DB.prepare(
    `SELECT id, media_url FROM posts WHERE id = ? AND user_id = ? LIMIT 1`
  ).bind(postId, currentUser.id).first();

  if (!existing) {
    return json({ error: 'Forbidden or not found' }, 403, corsHeaders);
  }

  await env.DB.batch([
    env.DB.prepare(`DELETE FROM comments WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM likes WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM reposts WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM notifications WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM posts WHERE id = ? AND user_id = ?`).bind(postId, currentUser.id),
    env.DB.prepare(`UPDATE users SET posts_count = MAX(0, posts_count - 1) WHERE id = ?`).bind(currentUser.id),
  ]);

  if (env.MEDIA_BUCKET) {
    const keys = parseMediaUrls(existing.media_url)
      .map((u) => extractR2Key(u, env))
      .filter(Boolean);
    if (keys.length) {
      await Promise.allSettled(keys.map((k) => env.MEDIA_BUCKET.delete(k)));
    }
  }

  return json({ status: 'deleted', id: postId }, 200, corsHeaders);
}

async function handleToggleLike(env, currentUser, postId, corsHeaders) {
  const post = await env.DB.prepare(`SELECT user_id FROM posts WHERE id = ?`).bind(postId).first();
  if (!post) return json({ error: 'Post not found' }, 404, corsHeaders);

  const existing = await env.DB.prepare(`SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?`)
    .bind(currentUser.id, postId).first();

  if (existing) {
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM likes WHERE user_id = ? AND post_id = ?`).bind(currentUser.id, postId),
      env.DB.prepare(`UPDATE posts SET likes_count = MAX(0, likes_count - 1) WHERE id = ?`).bind(postId),
    ]);
    return json({ liked: false }, 200, corsHeaders);
  }

  const batch = [
    env.DB.prepare(`INSERT INTO likes (user_id, post_id, created_at) VALUES (?, ?, ?)`).bind(currentUser.id, postId, Date.now()),
    env.DB.prepare(`UPDATE posts SET likes_count = likes_count + 1 WHERE id = ?`).bind(postId),
  ];
  if (post.user_id !== currentUser.id) {
    batch.push(
      env.DB.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at) VALUES (?, ?, ?, 'like', ?, ?, ?)`
      ).bind(crypto.randomUUID(), post.user_id, currentUser.id, postId, 'đã thích bài viết của bạn.', Date.now())
    );
  }
  await env.DB.batch(batch);
  return json({ liked: true }, 200, corsHeaders);
}

async function handleToggleRepost(env, currentUser, postId, corsHeaders) {
  const post = await env.DB.prepare(`SELECT user_id FROM posts WHERE id = ?`).bind(postId).first();
  if (!post) return json({ error: 'Post not found' }, 404, corsHeaders);

  const existing = await env.DB.prepare(`SELECT 1 FROM reposts WHERE user_id = ? AND post_id = ?`)
    .bind(currentUser.id, postId).first();

  if (existing) {
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM reposts WHERE user_id = ? AND post_id = ?`).bind(currentUser.id, postId),
      env.DB.prepare(`UPDATE posts SET reposts_count = MAX(0, reposts_count - 1) WHERE id = ?`).bind(postId),
    ]);
    return json({ reposted: false }, 200, corsHeaders);
  }

  await env.DB.batch([
    env.DB.prepare(`INSERT INTO reposts (user_id, post_id, created_at) VALUES (?, ?, ?)`).bind(currentUser.id, postId, Date.now()),
    env.DB.prepare(`UPDATE posts SET reposts_count = reposts_count + 1 WHERE id = ?`).bind(postId),
  ]);
  return json({ reposted: true }, 200, corsHeaders);
}

async function handleAddComment(env, currentUser, postId, body, corsHeaders) {
  const content = String(body.content || '').trim().slice(0, 300);
  if (!content) return json({ error: 'Comment cannot be empty' }, 400, corsHeaders);

  const post = await env.DB.prepare(`SELECT user_id FROM posts WHERE id = ?`).bind(postId).first();
  if (!post) return json({ error: 'Post not found' }, 404, corsHeaders);

  const id = crypto.randomUUID();
  const now = Date.now();
  const batch = [
    env.DB.prepare(`INSERT INTO comments (id, post_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)`)
      .bind(id, postId, currentUser.id, content, now),
    env.DB.prepare(`UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?`).bind(postId),
  ];
  if (post.user_id !== currentUser.id) {
    batch.push(
      env.DB.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at) VALUES (?, ?, ?, 'comment', ?, ?, ?)`
      ).bind(crypto.randomUUID(), post.user_id, currentUser.id, postId, 'đã bình luận bài viết của bạn.', now)
    );
  }
  await env.DB.batch(batch);
  return json({ comment: { id, content, created_at: now } }, 201, corsHeaders);
}

// ============================================================================
// User Profile, Follow & Block
// ============================================================================
async function handleGetUserProfile(env, currentUser, handle, corsHeaders) {
  const user = await env.DB.prepare(`SELECT * FROM users WHERE handle = ? LIMIT 1`).bind(handle).first();
  if (!user) return json({ error: 'User not found' }, 404, corsHeaders);

  const postsRes = await env.DB.prepare(
    `SELECT p.*, u.handle, u.name, u.avatar_url, u.bio
     FROM posts p JOIN users u ON u.id = p.user_id
     WHERE p.user_id = ? AND p.visibility = 'public'
     ORDER BY p.created_at DESC LIMIT 30`
  ).bind(user.id).all();

  let isFollowing = false;
  if (currentUser) {
    const f = await env.DB.prepare(`SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?`)
      .bind(currentUser.id, user.id).first();
    isFollowing = Boolean(f);
  }

  return json({ user, is_following: isFollowing, posts: mapPostRows(postsRes.results || []) }, 200, corsHeaders);
}

async function handleUpdateMe(env, currentUser, body, corsHeaders) {
  const bio = body.bio !== undefined ? String(body.bio).trim().slice(0, 160) : currentUser.bio;
  const bannerUrl = body.banner_url !== undefined ? String(body.banner_url).trim() : currentUser.banner_url;
  await env.DB.prepare(`UPDATE users SET bio = ?, banner_url = ?, updated_at = ? WHERE id = ?`)
    .bind(bio, bannerUrl, Date.now(), currentUser.id).run();
  return json({ user: { ...currentUser, bio, banner_url: bannerUrl } }, 200, corsHeaders);
}

async function handleToggleFollow(env, currentUser, handle, corsHeaders) {
  const target = await env.DB.prepare(`SELECT id FROM users WHERE handle = ?`).bind(handle).first();
  if (!target) return json({ error: 'User not found' }, 404, corsHeaders);
  if (target.id === currentUser.id) return json({ error: 'Cannot follow yourself' }, 400, corsHeaders);

  const existing = await env.DB.prepare(`SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?`)
    .bind(currentUser.id, target.id).first();

  if (existing) {
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM follows WHERE follower_id = ? AND following_id = ?`).bind(currentUser.id, target.id),
      env.DB.prepare(`UPDATE users SET following_count = MAX(0, following_count - 1) WHERE id = ?`).bind(currentUser.id),
      env.DB.prepare(`UPDATE users SET followers_count = MAX(0, followers_count - 1) WHERE id = ?`).bind(target.id),
    ]);
    return json({ following: false }, 200, corsHeaders);
  }

  await env.DB.batch([
    env.DB.prepare(`INSERT INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)`).bind(currentUser.id, target.id, Date.now()),
    env.DB.prepare(`UPDATE users SET following_count = following_count + 1 WHERE id = ?`).bind(currentUser.id),
    env.DB.prepare(`UPDATE users SET followers_count = followers_count + 1 WHERE id = ?`).bind(target.id),
    env.DB.prepare(
      `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at) VALUES (?, ?, ?, 'follow', '', ?, ?)`
    ).bind(crypto.randomUUID(), target.id, currentUser.id, 'started following you.', Date.now()),
  ]);
  return json({ following: true }, 200, corsHeaders);
}

async function handleGetUserFollows(env, currentUser, handle, mode, corsHeaders) {
  const target = await env.DB.prepare(`SELECT id, handle, name FROM users WHERE handle = ? LIMIT 1`)
    .bind(handle).first();
  if (!target) return json({ error: 'User not found' }, 404, corsHeaders);

  const query = mode === 'followers'
    ? `SELECT u.id, u.handle, u.name, u.avatar_url, u.bio
       FROM follows f
       JOIN users u ON u.id = f.follower_id
       WHERE f.following_id = ?
       ORDER BY f.created_at DESC
       LIMIT 100`
    : `SELECT u.id, u.handle, u.name, u.avatar_url, u.bio
       FROM follows f
       JOIN users u ON u.id = f.following_id
       WHERE f.follower_id = ?
       ORDER BY f.created_at DESC
       LIMIT 100`;

  const rows = await env.DB.prepare(query).bind(target.id).all();
  const users = rows.results || [];

  let myFollowingIds = new Set();
  let myFollowerIds = new Set();
  if (currentUser && users.length) {
    const [followingRes, followersRes] = await Promise.all([
      env.DB.prepare(`SELECT following_id FROM follows WHERE follower_id = ?`).bind(currentUser.id).all(),
      env.DB.prepare(`SELECT follower_id FROM follows WHERE following_id = ?`).bind(currentUser.id).all(),
    ]);
    myFollowingIds = new Set((followingRes.results || []).map((r) => r.following_id));
    myFollowerIds = new Set((followersRes.results || []).map((r) => r.follower_id));
  }

  const list = users.map((u) => ({
    handle: u.handle,
    name: u.name,
    avatar_url: u.avatar_url || '',
    bio: u.bio || '',
    is_following: myFollowingIds.has(u.id),
    follows_me: myFollowerIds.has(u.id),
  }));

  return json({ users: list }, 200, corsHeaders);
}

async function handleToggleBlock(env, currentUser, handle, corsHeaders) {
  const target = await env.DB.prepare(`SELECT id FROM users WHERE handle = ?`).bind(handle).first();
  if (!target) return json({ error: 'User not found' }, 404, corsHeaders);

  const existing = await env.DB.prepare(`SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?`)
    .bind(currentUser.id, target.id).first();

  if (existing) {
    await env.DB.prepare(`DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?`).bind(currentUser.id, target.id).run();
    return json({ blocked: false }, 200, corsHeaders);
  }

  await env.DB.prepare(`INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)`)
    .bind(currentUser.id, target.id, Date.now()).run();
  return json({ blocked: true }, 200, corsHeaders);
}
