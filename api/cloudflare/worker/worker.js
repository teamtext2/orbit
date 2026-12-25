/**
 * Spac2 Orbit — Cloudflare Worker (D1 + R2 + Spac2 Unified JWT Auth)
 *
 * Handles:
 * - Auto-initialization of D1 tables & indexes on first request (no manual schema.sql needed)
 * - Unified Spac2 HS256 JWT verification & automatic D1 user indexing
 * - Feed, Posts, Comments, Likes, Reposts, Follows, Blocks, Notifications, Search
 * - Media uploads & streaming via Cloudflare R2
 * - 1-on-1 P2P Video Call Signaling (D1-backed via call.js)
 */

import { handleCallSignalRoute } from './call.js';
import { UserSocketDO, isWsEnabledUserId, emitToUserSocket } from './ws.js';
export { UserSocketDO };
import {
  DEFAULT_AVATAR_URL,
  SAFE_MEDIA_MIME_EXT,
  buildCorsHeaders,
  json,
  verifySpac2Jwt,
  mergeOrbitProfile,
  ensureOrbitUser,
  sanitizeStoredMediaUrl,
  escapeSqlLike,
  parseMediaUrls,
  extractR2Key,
  mapPostRows,
  attachQuotePosts,
} from './utils.js';
import {
  getOrCreateVapidKeys,
  handlePushSubscribe,
  sendPushToUsers,
  pruneNotificationsDaily,
} from './push.js';
import { handleAdminRoute } from './admin.js';
import {
  parseChatReactions,
  attachSharedPostsToMessages,
  handleChatRoute,
} from './chat.js';
import {
  handleGetFeed,
  handleTrackImpressions,
} from './recommend.js';

let schemaReady = false;
const SCHEMA_VERSION = '20261225-posts-pinned-v27';

async function ensureSchema(env) {
  if (!env.DB || schemaReady) return;
  const verRow = await env.DB.prepare(
    `SELECT value FROM app_settings WHERE key = 'schema_version' LIMIT 1`
  ).first().catch(() => null);
  if (verRow && verRow.value === SCHEMA_VERSION) {
    schemaReady = true;
    return;
  }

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
          is_verified INTEGER NOT NULL DEFAULT 0,
          last_active_at INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_handle ON users(handle)`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_spac2_id ON users(spac2_user_id)`,
        `CREATE INDEX IF NOT EXISTS idx_users_handle_lower ON users(LOWER(handle))`,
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
          is_nsfw INTEGER NOT NULL DEFAULT 0,
          is_pinned INTEGER NOT NULL DEFAULT 0,
          quote_post_id TEXT DEFAULT '',
          likes_count INTEGER NOT NULL DEFAULT 0,
          comments_count INTEGER NOT NULL DEFAULT 0,
          reposts_count INTEGER NOT NULL DEFAULT 0,
          views_count INTEGER NOT NULL DEFAULT 0,
          highlight_notified INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_posts_feed_latest ON posts(visibility, created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_posts_user_timeline ON posts(user_id, created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_posts_user_media ON posts(user_id, media_url, created_at DESC)`,

        // 3. Comments
        `CREATE TABLE IF NOT EXISTS comments (
          id TEXT PRIMARY KEY,
          post_id TEXT NOT NULL,
          user_id INTEGER NOT NULL,
          parent_id TEXT NOT NULL DEFAULT '',
          reply_to_id TEXT NOT NULL DEFAULT '',
          reply_to_handle TEXT NOT NULL DEFAULT '',
          reply_to_name TEXT NOT NULL DEFAULT '',
          reply_to_preview TEXT NOT NULL DEFAULT '',
          reply_to_media TEXT NOT NULL DEFAULT '',
          content TEXT NOT NULL,
          media_url TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at ASC)`,
        `CREATE INDEX IF NOT EXISTS idx_comments_user ON comments(user_id, created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_comments_created_post ON comments(created_at DESC, post_id)`,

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
          notify_mode TEXT NOT NULL DEFAULT 'all',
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
          comment_id TEXT NOT NULL DEFAULT '',
          message TEXT NOT NULL,
          is_read INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC)`,

        // 9. Web Push Subscriptions (iOS, Android, Desktop)
        `CREATE TABLE IF NOT EXISTS push_subscriptions (
          id TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL,
          endpoint TEXT NOT NULL UNIQUE,
          p256dh TEXT NOT NULL,
          auth TEXT NOT NULL,
          user_agent TEXT DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id)`,

        // 10. App Settings (VAPID fallback keys)
        `CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )`,

        // 11. Post Impressions (deduplicated viewport views for For You ranking)
        `CREATE TABLE IF NOT EXISTS post_impressions (
          post_id TEXT NOT NULL,
          viewer_key TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (post_id, viewer_key),
          FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_impressions_post ON post_impressions(post_id)`,

        // 11b. Short-lived For You Session Snapshots (stable pagination while scrolling)
        `CREATE TABLE IF NOT EXISTS feed_sessions (
          session_key TEXT PRIMARY KEY,
          post_ids TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )`,
        `CREATE INDEX IF NOT EXISTS idx_feed_sessions_created ON feed_sessions(created_at)`,

        // 12. Hidden Posts (explicit negative feedback)
        `CREATE TABLE IF NOT EXISTS hidden_posts (
          user_id INTEGER NOT NULL,
          post_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, post_id),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_hidden_user ON hidden_posts(user_id)`,

        // 13. Orbit User Profiles (per-user Orbit customizations overriding Spac2 defaults; handle stays immutable)
        `CREATE TABLE IF NOT EXISTS orbit_user_profiles (
          user_id INTEGER PRIMARY KEY,
          display_name TEXT NOT NULL DEFAULT '',
          avatar_url TEXT NOT NULL DEFAULT '',
          banner_url TEXT NOT NULL DEFAULT '',
          bio TEXT NOT NULL DEFAULT '',
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`,

        // 14. Post Reports (User reports reviewed in /hero/ admin)
        `CREATE TABLE IF NOT EXISTS post_reports (
          id TEXT PRIMARY KEY,
          post_id TEXT NOT NULL,
          reporter_id INTEGER NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          details TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending',
          reviewed_by INTEGER DEFAULT NULL,
          reviewed_at INTEGER DEFAULT NULL,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
          FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_reports_unique ON post_reports(post_id, reporter_id)`,
        `CREATE INDEX IF NOT EXISTS idx_reports_status ON post_reports(status, created_at DESC)`,
        // 14b. Chat / Spam Reports
        `CREATE TABLE IF NOT EXISTS chat_reports (
          id TEXT PRIMARY KEY,
          reporter_id INTEGER NOT NULL,
          reported_user_id INTEGER NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          details TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending',
          created_at INTEGER NOT NULL,
          FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_reports_unique ON chat_reports(reporter_id, reported_user_id)`,
        // 15. Comment Likes
        `CREATE TABLE IF NOT EXISTS comment_likes (
          user_id INTEGER NOT NULL,
          comment_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, comment_id),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_comment_likes_comment ON comment_likes(comment_id)`,

        // 16. Direct Chat Messages (Text + Shared Posts)
        `CREATE TABLE IF NOT EXISTS chat_messages (
          id TEXT PRIMARY KEY,
          sender_id INTEGER NOT NULL,
          receiver_id INTEGER NOT NULL,
          content TEXT NOT NULL DEFAULT '',
          shared_post_id TEXT DEFAULT '',
          media_urls TEXT NOT NULL DEFAULT '',
          is_delivered INTEGER NOT NULL DEFAULT 0,
          is_read INTEGER NOT NULL DEFAULT 0,
          is_pinned INTEGER NOT NULL DEFAULT 0,
          reply_to_id TEXT NOT NULL DEFAULT '',
          reply_to_preview TEXT NOT NULL DEFAULT '',
          reply_to_sender TEXT NOT NULL DEFAULT '',
          liked_by_ids TEXT NOT NULL DEFAULT '',
          delivered_at INTEGER DEFAULT 0,
          read_at INTEGER DEFAULT 0,
          deleted_at INTEGER DEFAULT 0,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        `CREATE INDEX IF NOT EXISTS idx_chat_pair ON chat_messages(sender_id, receiver_id, created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_chat_receiver_unread ON chat_messages(receiver_id, is_read, created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_chat_created ON chat_messages(created_at DESC)`,

        // 17. 1-on-1 P2P Video Call Signaling (D1-backed)
        `CREATE TABLE IF NOT EXISTS call_peers (
          room_id TEXT NOT NULL,
          peer_id TEXT NOT NULL,
          handle TEXT NOT NULL DEFAULT '',
          name TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL DEFAULT 'caller',
          last_seen INTEGER NOT NULL,
          PRIMARY KEY (room_id, peer_id)
        )`,
        `CREATE TABLE IF NOT EXISTS call_signals (
          id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL,
          sender_peer_id TEXT NOT NULL,
          type TEXT NOT NULL,
          payload TEXT NOT NULL DEFAULT '{}',
          created_at INTEGER NOT NULL
        )`,
        `CREATE INDEX IF NOT EXISTS idx_call_signals_room ON call_signals(room_id, created_at ASC)`,

        // 18. Per-user Chat Thread Preferences (Pin & Archive)
        `CREATE TABLE IF NOT EXISTS chat_thread_prefs (
          user_id INTEGER NOT NULL,
          partner_id INTEGER NOT NULL,
          is_pinned INTEGER NOT NULL DEFAULT 0,
          is_archived INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, partner_id),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (partner_id) REFERENCES users(id) ON DELETE CASCADE
        )`,

        // 19. 2-way Daily Chat Streaks & Milestones
        `CREATE TABLE IF NOT EXISTS chat_streaks (
          min_user_id INTEGER NOT NULL,
          max_user_id INTEGER NOT NULL,
          streak_days INTEGER NOT NULL DEFAULT 0,
          last_day_key TEXT NOT NULL DEFAULT '',
          min_last_day TEXT NOT NULL DEFAULT '',
          max_last_day TEXT NOT NULL DEFAULT '',
          last_milestone_sent INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (min_user_id, max_user_id),
          FOREIGN KEY (min_user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (max_user_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
      ];

      await env.DB.batch(statements.map((sql) => env.DB.prepare(sql)));

      // Safe column migrations for existing D1 databases (must run BEFORE indexing new columns)
      const migrations = [
        `ALTER TABLE comments ADD COLUMN parent_id TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE comments ADD COLUMN reply_to_handle TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE comments ADD COLUMN reply_to_name TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE comments ADD COLUMN likes_count INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE posts ADD COLUMN is_nsfw INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE posts ADD COLUMN quote_post_id TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE posts ADD COLUMN highlight_notified INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE posts ADD COLUMN is_indexed INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE users ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE users ADD COLUMN badge_country TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE users ADD COLUMN badge_org_name TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE users ADD COLUMN badge_org_icon TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE users ADD COLUMN last_active_at INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE follows ADD COLUMN notify_mode TEXT NOT NULL DEFAULT 'all'`,
        `ALTER TABLE chat_messages ADD COLUMN is_delivered INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE chat_messages ADD COLUMN liked_by_ids TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE chat_messages ADD COLUMN delivered_at INTEGER DEFAULT 0`,
        `ALTER TABLE chat_messages ADD COLUMN read_at INTEGER DEFAULT 0`,
        `ALTER TABLE chat_messages ADD COLUMN media_urls TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE chat_messages ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE chat_messages ADD COLUMN reply_to_id TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE chat_messages ADD COLUMN reply_to_preview TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE chat_messages ADD COLUMN reply_to_sender TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE chat_messages ADD COLUMN deleted_at INTEGER DEFAULT 0`,
        `ALTER TABLE orbit_user_profiles ADD COLUMN custom_handle TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE posts ADD COLUMN algo_status INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE posts ADD COLUMN views_count INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE posts ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE users ADD COLUMN algo_status INTEGER NOT NULL DEFAULT 0`,
      ];
      for (const sql of migrations) {
        await env.DB.prepare(sql).run().catch(() => null);
      }

      await env.DB.prepare(
        `CREATE INDEX IF NOT EXISTS idx_posts_user_pinned ON posts(user_id, is_pinned DESC, created_at DESC)`
      ).run().catch(() => null);

      // One-time backfill of views_count from historical post_impressions for existing posts
      await env.DB.prepare(
        `UPDATE posts
         SET views_count = (SELECT COUNT(*) FROM post_impressions pi WHERE pi.post_id = posts.id)
         WHERE COALESCE(views_count, 0) = 0
           AND EXISTS (SELECT 1 FROM post_impressions pi WHERE pi.post_id = posts.id)`
      ).run().catch(() => null);

      await env.DB.prepare(
        `CREATE INDEX IF NOT EXISTS idx_comments_parent ON comments(parent_id, created_at ASC)`
      ).run();
      await env.DB.prepare(
        `CREATE INDEX IF NOT EXISTS idx_chat_receiver_delivered ON chat_messages(receiver_id, is_delivered)`
      ).run();
      await env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS scheduled_posts (
          id TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL,
          content TEXT NOT NULL DEFAULT '',
          media_url TEXT DEFAULT '',
          media_type TEXT DEFAULT '',
          visibility TEXT NOT NULL DEFAULT 'public',
          is_nsfw INTEGER NOT NULL DEFAULT 0,
          is_pinned INTEGER NOT NULL DEFAULT 0,
          quote_post_id TEXT DEFAULT '',
          scheduled_at INTEGER NOT NULL,
          timezone TEXT NOT NULL DEFAULT 'UTC',
          status TEXT NOT NULL DEFAULT 'pending',
          published_post_id TEXT DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`
      ).run();
      await env.DB.prepare(
        `CREATE INDEX IF NOT EXISTS idx_scheduled_posts_due ON scheduled_posts(status, scheduled_at ASC)`
      ).run();
      await env.DB.prepare(
        `CREATE INDEX IF NOT EXISTS idx_scheduled_posts_user ON scheduled_posts(user_id, status, scheduled_at ASC)`
      ).run();
      await env.DB.prepare(
        `ALTER TABLE chat_messages ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0`
      ).run().catch(() => null);
      await env.DB.prepare(
        `CREATE INDEX IF NOT EXISTS idx_chat_updated_at ON chat_messages(updated_at DESC)`
      ).run().catch(() => null);
      await env.DB.prepare(
        `ALTER TABLE comments ADD COLUMN media_url TEXT NOT NULL DEFAULT ''`
      ).run().catch(() => null);
      await env.DB.prepare(
        `ALTER TABLE comments ADD COLUMN reply_to_id TEXT NOT NULL DEFAULT ''`
      ).run().catch(() => null);
      await env.DB.prepare(
        `ALTER TABLE comments ADD COLUMN reply_to_preview TEXT NOT NULL DEFAULT ''`
      ).run().catch(() => null);
      await env.DB.prepare(
        `ALTER TABLE comments ADD COLUMN reply_to_media TEXT NOT NULL DEFAULT ''`
      ).run().catch(() => null);
      await env.DB.prepare(
        `ALTER TABLE notifications ADD COLUMN comment_id TEXT NOT NULL DEFAULT ''`
      ).run().catch(() => null);

      await env.DB.prepare(
        `UPDATE users SET avatar_url = ? WHERE avatar_url IS NULL OR TRIM(avatar_url) = ''`
      ).bind(DEFAULT_AVATAR_URL).run().catch(() => null);

  await env.DB.prepare(
    `INSERT INTO app_settings (key, value) VALUES ('schema_version', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).bind(SCHEMA_VERSION).run().catch(() => null);

  schemaReady = true;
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
      if (ctx && typeof ctx.waitUntil === 'function') {
        maybeSweepScheduledPosts(env, ctx);
      }

      // 1-on-1 P2P Call Signaling (D1-backed)
      if (url.pathname === '/api/call/ice' || url.pathname.startsWith('/api/call/room/')) {
        const callAuthPayload = url.pathname === '/api/call/ice' ? await verifySpac2Jwt(request, env) : null;
        const callRes = await handleCallSignalRoute(request, url, env, corsHeaders, callAuthPayload);
        if (callRes) return callRes;
      }

      // Per-Post Open Graph Share Card: GET /post/<postId> or GET /p/<postId>
      if (request.method === 'GET' && (url.pathname.startsWith('/post/') || url.pathname.startsWith('/p/'))) {
        const rawPostId = url.pathname.startsWith('/post/')
          ? url.pathname.slice('/post/'.length)
          : url.pathname.slice('/p/'.length);
        const sharePostId = decodeURIComponent(rawPostId).replace(/\/+$/, '');
        if (sharePostId) {
          return await handleServePostOpenGraph(env, sharePostId);
        }
      }

      // Per-User / Friend Invite Open Graph Share Card: GET /u/<handle> or GET /@<handle>
      if (request.method === 'GET' && (url.pathname.startsWith('/u/') || url.pathname.startsWith('/@'))) {
        const rawHandle = url.pathname.startsWith('/u/')
          ? url.pathname.slice('/u/'.length)
          : url.pathname.slice('/@'.length);
        const shareHandle = decodeURIComponent(rawHandle).replace(/^@+/, '').replace(/\/+$/, '');
        if (shareHandle) {
          return await handleServeUserOpenGraph(env, shareHandle);
        }
      }

      if (url.pathname === '/' || url.pathname === '/api/health') {
        return json({ status: 'ok', service: 'spac2-orbit-worker', db_ready: true, ts: Date.now() }, 200, corsHeaders);
      }

      // Per-User WebSocket Upgrade Route (Hibernation DO)
      if (url.pathname === '/api/ws' && request.method === 'GET') {
        let wsAuthReq = request;
        const qpToken = url.searchParams.get('token');
        if (qpToken && !request.headers.get('Authorization')) {
          const h = new Headers(request.headers);
          h.set('Authorization', `Bearer ${qpToken}`);
          wsAuthReq = new Request(request.url, { headers: h });
        }
        const wsAuthPayload = await verifySpac2Jwt(wsAuthReq, env);
        const wsUser = wsAuthPayload ? await ensureOrbitUser(wsAuthPayload, env) : null;
        if (!wsUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        if (!isWsEnabledUserId(env, wsUser.id)) {
          return json({ error: 'WebSocket not enabled for this account' }, 403, corsHeaders);
        }
        if (!env.USER_SOCKET) {
          return json({ error: 'USER_SOCKET binding unavailable' }, 501, corsHeaders);
        }
        const stub = env.USER_SOCKET.get(env.USER_SOCKET.idFromName(`u:${wsUser.id}`));
        return await stub.fetch(request);
      }

      // Resolve optional authenticated Spac2 user
      const authPayload = await verifySpac2Jwt(request, env);
      const currentUser = authPayload ? await ensureOrbitUser(authPayload, env) : null;

      // Auth & Session Sync
      if (url.pathname === '/api/auth/me' && request.method === 'GET') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return json({ user: { ...currentUser, ws_enabled: isWsEnabledUserId(env, currentUser.id) } }, 200, corsHeaders);
      }

      if (url.pathname === '/api/auth/sync' && request.method === 'POST') {
        if (!authPayload) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        const synced = await ensureOrbitUser(authPayload, env, body.user || null);
        return json({ user: synced ? { ...synced, ws_enabled: isWsEnabledUserId(env, synced.id) } : synced }, 200, corsHeaders);
      }

      // Resolve Mobile Share Video Links (YouTube, Facebook, TikTok, X)
      if (url.pathname === '/api/video/resolve' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        return await handleResolveVideoUrl(body, corsHeaders);
      }

      // Resolve Open Graph metadata for external links (SSRF-safe + Edge cached)
      if (url.pathname === '/api/og/preview' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        return await handleResolveOpenGraphPreview(body, corsHeaders, ctx);
      }

      // Media Upload to R2
      if (url.pathname === '/api/media/upload' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleMediaUpload(request, url, env, currentUser, corsHeaders);
      }

      // Custom User Stickers (D1 + R2 stickers/ folder)
      if (url.pathname === '/api/stickers' && request.method === 'GET') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleGetStickers(url, env, currentUser, corsHeaders);
      }

      if (url.pathname === '/api/stickers' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleCreateSticker(request, url, env, currentUser, corsHeaders);
      }

      const stickerDeleteMatch = url.pathname.match(/^\/api\/stickers\/([a-zA-Z0-9_-]+)$/);
      if (stickerDeleteMatch && request.method === 'DELETE') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleDeleteSticker(stickerDeleteMatch[1], env, currentUser, corsHeaders);
      }

      // Feed (10 posts per page by default)
      if (url.pathname === '/api/feed' && request.method === 'GET') {
        const tab = url.searchParams.get('tab') || 'latest';
        const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 10)));
        const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
        const seed = (url.searchParams.get('seed') || '').trim() || String(Math.floor(Date.now() / 60000));
        const excludeRaw = (url.searchParams.get('exclude') || '').trim();
        const excludeIds = excludeRaw ? excludeRaw.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 30) : [];
        return await handleGetFeed(request, env, currentUser, tab, limit, offset, seed, excludeIds, corsHeaders);
      }

      // Realtime Delta Sync (new posts, new comments on active post, new notifications)
      if (url.pathname === '/api/realtime' && request.method === 'GET') {
        const since = Math.max(0, Number(url.searchParams.get('since') || 0));
        const postId = (url.searchParams.get('post_id') || '').trim();
        const tab = url.searchParams.get('tab') || 'latest';
        const scope = url.searchParams.get('scope') || 'full';
        const chatPartner = (url.searchParams.get('chat_partner') || '').replace(/^@+/, '').trim();
        return await handleRealtimeSync(env, currentUser, since, postId, tab, corsHeaders, chatPartner, scope);
      }

      // Impression Event Tracking
      if (url.pathname === '/api/events/impression' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        return await handleTrackImpressions(request, env, currentUser, body, corsHeaders);
      }

      // Create Post (or Schedule Post)
      if (url.pathname === '/api/posts' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        return await handleCreatePost(env, currentUser, body, corsHeaders, ctx);
      }

      // Scheduled Posts Management
      if (url.pathname === '/api/scheduled-posts' && request.method === 'GET') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        await publishDueScheduledPosts(env, ctx).catch(() => null);
        return await handleListScheduledPosts(env, currentUser, corsHeaders);
      }

      const scheduledMatch = url.pathname.match(/^\/api\/scheduled-posts\/([^/]+)(?:\/(publish))?$/);
      if (scheduledMatch) {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const schedId = decodeURIComponent(scheduledMatch[1]);
        const schedAction = scheduledMatch[2] || '';
        if (schedAction === 'publish' && request.method === 'POST') {
          return await handlePublishScheduledPostNow(env, currentUser, schedId, corsHeaders, ctx);
        }
        if (!schedAction && request.method === 'PATCH') {
          const body = await request.json().catch(() => ({}));
          return await handleUpdateScheduledPost(env, currentUser, schedId, body, corsHeaders);
        }
        if (!schedAction && request.method === 'DELETE') {
          return await handleDeleteScheduledPost(env, currentUser, schedId, corsHeaders);
        }
      }

      // Post Detail / Delete / Pin / Like / Repost / Hide / Report / Comments
      const postMatch = url.pathname.match(/^\/api\/posts\/([^/]+)(?:\/(like|repost|hide|report|comments|pin))?$/);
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
          return await handleToggleLike(env, currentUser, postId, corsHeaders, ctx);
        }
        if (subAction === 'repost' && request.method === 'POST') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          return await handleToggleRepost(env, currentUser, postId, corsHeaders);
        }
        if (subAction === 'pin' && request.method === 'POST') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          return await handleTogglePinPost(env, currentUser, postId, corsHeaders);
        }
        if (subAction === 'hide' && request.method === 'POST') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          await env.DB.prepare(
            `INSERT OR IGNORE INTO hidden_posts (user_id, post_id, created_at) VALUES (?, ?, ?)`
          ).bind(currentUser.id, postId, Date.now()).run();
          return json({ hidden: true }, 200, corsHeaders);
        }
        if (subAction === 'report' && request.method === 'POST') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          const body = await request.json().catch(() => ({}));
          return await handleReportPost(env, currentUser, postId, body, corsHeaders);
        }
        if (subAction === 'comments' && request.method === 'POST') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          const body = await request.json().catch(() => ({}));
          return await handleAddComment(env, currentUser, postId, body, corsHeaders, ctx);
        }
      }

      // Comment Like & Delete
      const commentLikeMatch = url.pathname.match(/^\/api\/comments\/([^/]+)\/like$/);
      if (commentLikeMatch && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleToggleCommentLike(env, currentUser, decodeURIComponent(commentLikeMatch[1]), corsHeaders, ctx);
      }
      const commentDeleteMatch = url.pathname.match(/^\/api\/comments\/([^/]+)$/);
      if (commentDeleteMatch && request.method === 'DELETE') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleDeleteComment(env, currentUser, decodeURIComponent(commentDeleteMatch[1]), corsHeaders);
      }

      // Direct Chat (delegated to chat.js)
      const chatRes = await handleChatRoute(request, url, env, currentUser, corsHeaders, ctx);
      if (chatRes) return chatRes;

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

      if (url.pathname === '/api/users/search' && request.method === 'GET') {
        const rl = checkSearchRateLimit(request, currentUser);
        if (!rl.ok) {
          return json({ error: 'Bạn tìm kiếm quá nhanh, vui lòng thử lại sau vài giây.' }, 429, { ...corsHeaders, 'Retry-After': '5' });
        }
        const rawQ = (url.searchParams.get('q') || '').trim().slice(0, 60);
        const q = rawQ.replace(/^@+/, '').toLowerCase();
        const result = await handleSearchUsers(request, env, q, corsHeaders);
        return result;
      }

      const userMatch = url.pathname.match(/^\/api\/users\/([^/]+)(?:\/(follow|follow-notify|block|followers|following))?$/);
      if (userMatch) {
        const handle = decodeURIComponent(userMatch[1]).toLowerCase();
        const action = userMatch[2];
        if (!action && request.method === 'GET') {
          const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 20)));
          const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
          const tab = (url.searchParams.get('tab') || 'all').toLowerCase();
          return await handleGetUserProfile(env, currentUser, handle, limit, offset, corsHeaders, tab);
        }
        if ((action === 'followers' || action === 'following') && request.method === 'GET') {
          return await handleGetUserFollows(env, currentUser, handle, action, corsHeaders);
        }
        if (action === 'follow' && request.method === 'POST') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          const body = await request.json().catch(() => ({}));
          return await handleToggleFollow(env, currentUser, handle, body, corsHeaders, ctx);
        }
        if (action === 'follow-notify' && (request.method === 'POST' || request.method === 'PATCH')) {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          const body = await request.json().catch(() => ({}));
          return await handleSetFollowNotify(env, currentUser, handle, body, corsHeaders);
        }
        if (action === 'block' && request.method === 'POST') {
          if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
          return await handleToggleBlock(env, currentUser, handle, corsHeaders);
        }
      }

      // Notifications (keep latest 10 & prune once per day if > 10)
      if (url.pathname === '/api/notifications' && request.method === 'GET') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        if (ctx && typeof ctx.waitUntil === 'function') {
          ctx.waitUntil(pruneNotificationsDaily(env, currentUser.id));
        }
        const rows = await env.DB.prepare(
          `SELECT n.*, u.handle AS actor_handle,
                  COALESCE(NULLIF(op.display_name, ''), u.name) AS actor_name,
                  COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS actor_avatar,
                  p.content AS post_content,
                  p.media_url AS post_media_url
           FROM notifications n
           JOIN users u ON u.id = n.actor_id
           LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
           LEFT JOIN posts p ON p.id = n.post_id
           WHERE n.user_id = ? AND n.type != 'message'
           ORDER BY n.created_at DESC LIMIT 10`
        ).bind(currentUser.id).all();
        return json({ notifications: rows.results || [] }, 200, corsHeaders);
      }

      if (url.pathname === '/api/notifications/read' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        await env.DB.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0`)
          .bind(currentUser.id).run();
        if (ctx && typeof ctx.waitUntil === 'function') {
          ctx.waitUntil(pruneNotificationsDaily(env, currentUser.id));
        }
        return json({ status: 'ok' }, 200, corsHeaders);
      }

      // Web Push Routes (iOS / Android / Desktop)
      if (url.pathname === '/api/push/vapid-public-key' && request.method === 'GET') {
        const vapid = await getOrCreateVapidKeys(env);
        return json({ publicKey: vapid.publicKey }, 200, corsHeaders);
      }

      if (url.pathname === '/api/push/subscribe' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        return await handlePushSubscribe(request, env, currentUser, body, corsHeaders);
      }

      if (url.pathname === '/api/push/unsubscribe' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        const endpoint = String(body.endpoint || '').trim();
        if (endpoint) {
          await env.DB.prepare(`DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?`)
            .bind(endpoint, currentUser.id).run();
        }
        return json({ status: 'unsubscribed' }, 200, corsHeaders);
      }

      if (url.pathname === '/api/push/test' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const result = await sendPushToUsers(env, [currentUser.id], {
          title: 'Spac2 Orbit',
          body: 'Push notifications are working on this device.',
          url: '/#notifications',
          tag: 'orbit-test',
        });
        return json(result, 200, corsHeaders);
      }

      // Trending Hashtags (edge-cached 90s to keep D1 reads near zero)
      if (url.pathname === '/api/trends' && request.method === 'GET') {
        const cache = typeof caches !== 'undefined' ? caches.default : null;
        const cacheKey = new Request('https://orbit-trends-cache.local/trends');
        if (cache) {
          const cachedResp = await cache.match(cacheKey);
          if (cachedResp) {
            return new Response(cachedResp.body, {
              status: 200,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'public, max-age=90',
                ...corsHeaders,
              },
            });
          }
        }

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

        const resp = json({ trends }, 200, { 'Cache-Control': 'public, max-age=90', ...corsHeaders });
        if (cache) {
          ctx?.waitUntil?.(cache.put(cacheKey, resp.clone()));
        }
        return resp;
      }

      // Search (separated: type=posts | type=users, rate-limited + edge-cached + LIKE-escaped)
      if (url.pathname === '/api/search' && request.method === 'GET') {
        const rl = checkSearchRateLimit(request, currentUser);
        if (!rl.ok) {
          return json({ error: 'Bạn tìm kiếm quá nhanh, vui lòng thử lại sau vài giây.' }, 429, { ...corsHeaders, 'Retry-After': '5' });
        }
        const type = (url.searchParams.get('type') || 'posts').trim().toLowerCase();
        const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
        if (type === 'users') {
          return await handleSearchUsers(request, env, q.replace(/^@+/, '').toLowerCase(), corsHeaders);
        }
        return await handleSearchPosts(request, env, currentUser, q, corsHeaders);
      }

      // Admin Routes (/hero/ - delegated to admin.js)
      const adminRes = await handleAdminRoute(request, url, env, currentUser, corsHeaders);
      if (adminRes) return adminRes;

      return json({ error: 'Not Found' }, 404, corsHeaders);
    } catch (err) {
      return json({ error: err.message || 'Internal Server Error' }, 500, corsHeaders);
    }
  },
  async scheduled(event, env, ctx) {
    await ensureSchema(env);
    await publishDueScheduledPosts(env, ctx);
  },
};

let lastScheduledSweepAt = 0;
function maybeSweepScheduledPosts(env, ctx) {
  const now = Date.now();
  if (now - lastScheduledSweepAt < 15000) return;
  lastScheduledSweepAt = now;
  ctx.waitUntil(publishDueScheduledPosts(env, ctx).catch(() => null));
}

async function publishSingleScheduledPost(env, row, ctx) {
  if (!row || row.status !== 'pending') return null;

  // Claim atomically so concurrent sweeps/cron ticks cannot double-publish
  const claim = await env.DB.prepare(
    `UPDATE scheduled_posts SET status = 'publishing', updated_at = ? WHERE id = ? AND status = 'pending'`
  ).bind(Date.now(), row.id).run();
  if (!claim || !claim.meta || claim.meta.changes === 0) return null;

  const author = await env.DB.prepare(
    `SELECT id, handle, name, avatar_url, bio FROM users WHERE id = ? LIMIT 1`
  ).bind(row.user_id).first();
  if (!author) {
    await env.DB.prepare(`UPDATE scheduled_posts SET status = 'cancelled', updated_at = ? WHERE id = ?`)
      .bind(Date.now(), row.id).run();
    return null;
  }

  const postId = crypto.randomUUID();
  const publishTime = Date.now();
  const visibility = ['public', 'friends', 'followers', 'private'].includes(row.visibility) ? row.visibility : 'public';
  const quotePostId = String(row.quote_post_id || '').trim();

  const batch = [
    env.DB.prepare(
      `INSERT INTO posts (id, user_id, content, media_url, media_type, visibility, is_nsfw, quote_post_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      postId,
      author.id,
      row.content || '',
      row.media_url || '',
      row.media_type || '',
      visibility,
      row.is_nsfw ? 1 : 0,
      quotePostId,
      publishTime
    ),
    env.DB.prepare(`UPDATE users SET posts_count = posts_count + 1 WHERE id = ?`).bind(author.id),
    env.DB.prepare(
      `UPDATE scheduled_posts SET status = 'published', published_post_id = ?, updated_at = ? WHERE id = ?`
    ).bind(postId, publishTime, row.id),
  ];

  if (quotePostId) {
    batch.push(env.DB.prepare(`UPDATE posts SET reposts_count = reposts_count + 1 WHERE id = ?`).bind(quotePostId));
  }

  let followerIds = [];
  if (visibility !== 'private') {
    const followersRes = await env.DB.prepare(
      `SELECT follower_id FROM follows WHERE following_id = ? AND follower_id != ? AND COALESCE(notify_mode, 'all') = 'all' LIMIT 500`
    ).bind(author.id, author.id).all();
    followerIds = (followersRes.results || []).map((r) => r.follower_id);

    if (followerIds.length) {
      batch.push(
        env.DB.prepare(
          `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at)
           SELECT lower(hex(randomblob(16))), follower_id, ?, 'post', ?, 'published a new post.', ?
           FROM follows
           WHERE following_id = ? AND follower_id != ? AND COALESCE(notify_mode, 'all') = 'all'
           LIMIT 500`
        ).bind(author.id, postId, publishTime, author.id, author.id)
      );
    }
  }

  await env.DB.batch(batch);

  if (followerIds.length && ctx && typeof ctx.waitUntil === 'function') {
    const preview = row.content ? String(row.content).slice(0, 120) : 'Shared new media on Orbit.';
    ctx.waitUntil(
      sendPushToUsers(env, followerIds, {
        title: `${author.name} posted on Orbit`,
        body: preview,
        icon: author.avatar_url || '',
        url: `/#post/${postId}`,
        tag: `post-${postId}`,
      })
    );
  }

  if (visibility !== 'private' && row.content) {
    const notifyTask = notifyMentionedUsers(env, author, row.content, postId, 'post', followerIds, ctx);
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(notifyTask);
  }

  return postId;
}

async function publishDueScheduledPosts(env, ctx) {
  const now = Date.now();
  const dueRes = await env.DB.prepare(
    `SELECT * FROM scheduled_posts WHERE status = 'pending' AND scheduled_at <= ? ORDER BY scheduled_at ASC LIMIT 25`
  ).bind(now).all();
  const rows = dueRes.results || [];
  for (const row of rows) {
    await publishSingleScheduledPost(env, row, ctx).catch(() => null);
  }
  return rows.length;
}

function serializeScheduledPost(row) {
  let mediaUrls = [];
  if (row.media_url) {
    if (row.media_type === 'link_preview') {
      mediaUrls = [row.media_url];
    } else if (String(row.media_url).startsWith('[')) {
      try {
        const parsed = JSON.parse(row.media_url);
        if (Array.isArray(parsed)) mediaUrls = parsed;
      } catch {
        mediaUrls = [row.media_url];
      }
    } else {
      mediaUrls = [row.media_url];
    }
  }
  return {
    id: row.id,
    content: row.content || '',
    media_url: mediaUrls[0] || '',
    media_urls: mediaUrls,
    media_type: row.media_type || '',
    visibility: row.visibility || 'public',
    is_nsfw: Boolean(row.is_nsfw),
    quote_post_id: row.quote_post_id || '',
    scheduled_at: Number(row.scheduled_at),
    timezone: row.timezone || 'UTC',
    status: row.status,
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
  };
}

async function handleListScheduledPosts(env, currentUser, corsHeaders) {
  const res = await env.DB.prepare(
    `SELECT * FROM scheduled_posts WHERE user_id = ? AND status = 'pending' ORDER BY scheduled_at ASC LIMIT 100`
  ).bind(currentUser.id).all();
  return json(
    { scheduled_posts: (res.results || []).map(serializeScheduledPost) },
    200,
    corsHeaders
  );
}

async function handleUpdateScheduledPost(env, currentUser, schedId, body, corsHeaders) {
  const existing = await env.DB.prepare(
    `SELECT * FROM scheduled_posts WHERE id = ? AND user_id = ? AND status = 'pending' LIMIT 1`
  ).bind(schedId, currentUser.id).first();
  if (!existing) {
    return json({ error: 'Scheduled post not found' }, 404, corsHeaders);
  }

  const now = Date.now();
  let nextScheduledAt = Number(existing.scheduled_at);
  if (body.scheduled_at !== undefined) {
    const parsed = Number(body.scheduled_at);
    if (!Number.isFinite(parsed) || parsed <= now + 30000) {
      return json({ error: 'Scheduled time must be at least 1 minute in the future.' }, 400, corsHeaders);
    }
    if (parsed > now + 366 * 86400000) {
      return json({ error: 'Scheduled time cannot be more than 1 year in the future.' }, 400, corsHeaders);
    }
    nextScheduledAt = Math.round(parsed);
  }

  const nextTimezone = body.timezone !== undefined
    ? (String(body.timezone || 'UTC').trim().slice(0, 80) || 'UTC')
    : existing.timezone;
  const nextContent = body.content !== undefined
    ? String(body.content || '').trim().slice(0, 10000)
    : existing.content;
  const nextVisibility = body.visibility !== undefined && ['public', 'friends', 'followers', 'private'].includes(body.visibility)
    ? body.visibility
    : existing.visibility;
  const nextNsfw = body.is_nsfw !== undefined ? (body.is_nsfw ? 1 : 0) : existing.is_nsfw;

  await env.DB.prepare(
    `UPDATE scheduled_posts
     SET content = ?, visibility = ?, is_nsfw = ?, scheduled_at = ?, timezone = ?, updated_at = ?
     WHERE id = ? AND user_id = ? AND status = 'pending'`
  ).bind(nextContent, nextVisibility, nextNsfw, nextScheduledAt, nextTimezone, now, schedId, currentUser.id).run();

  const updated = await env.DB.prepare(`SELECT * FROM scheduled_posts WHERE id = ? LIMIT 1`).bind(schedId).first();
  return json({ scheduled_post: serializeScheduledPost(updated) }, 200, corsHeaders);
}

async function handlePublishScheduledPostNow(env, currentUser, schedId, corsHeaders, ctx) {
  const existing = await env.DB.prepare(
    `SELECT * FROM scheduled_posts WHERE id = ? AND user_id = ? AND status = 'pending' LIMIT 1`
  ).bind(schedId, currentUser.id).first();
  if (!existing) {
    return json({ error: 'Scheduled post not found' }, 404, corsHeaders);
  }
  const postId = await publishSingleScheduledPost(env, existing, ctx);
  if (!postId) {
    return json({ error: 'Could not publish scheduled post' }, 409, corsHeaders);
  }
  return json({ ok: true, post_id: postId }, 200, corsHeaders);
}

async function handleDeleteScheduledPost(env, currentUser, schedId, corsHeaders) {
  const existing = await env.DB.prepare(
    `SELECT id, media_url, media_type FROM scheduled_posts WHERE id = ? AND user_id = ? AND status = 'pending' LIMIT 1`
  ).bind(schedId, currentUser.id).first();
  if (!existing) {
    return json({ error: 'Scheduled post not found' }, 404, corsHeaders);
  }
  await env.DB.prepare(
    `DELETE FROM scheduled_posts WHERE id = ? AND user_id = ?`
  ).bind(schedId, currentUser.id).run();

  // Clean up R2 objects if media_url points to /media/
  if (existing.media_url && existing.media_type !== 'link_preview') {
    let urls = [];
    if (String(existing.media_url).startsWith('[')) {
      try { urls = JSON.parse(existing.media_url); } catch { urls = []; }
    } else {
      urls = [existing.media_url];
    }
    for (const u of urls) {
      const m = String(u || '').match(/\/media\/([^?#]+)/);
      if (m && m[1] && env.MEDIA_BUCKET) {
        await env.MEDIA_BUCKET.delete(decodeURIComponent(m[1])).catch(() => null);
      }
    }
  }
  return json({ ok: true }, 200, corsHeaders);
}

const searchRateBuckets = new Map();

function checkSearchRateLimit(request, currentUser) {
  const now = Date.now();
  const windowMs = 10000;
  const maxReqs = 20;
  const ip = (request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '').split(',')[0].trim();
  const key = currentUser ? `u:${currentUser.id}` : `ip:${ip || 'anon'}`;

  if (searchRateBuckets.size > 2000) {
    for (const [k, v] of searchRateBuckets.entries()) {
      if (now - v.start > windowMs) searchRateBuckets.delete(k);
    }
  }
  const bucket = searchRateBuckets.get(key);
  if (!bucket || now - bucket.start > windowMs) {
    searchRateBuckets.set(key, { start: now, count: 1 });
    return { ok: true };
  }
  bucket.count += 1;
  if (bucket.count > maxReqs) {
    return { ok: false };
  }
  return { ok: true };
}

async function handleSearchUsers(request, env, q, corsHeaders) {
  if (q && q.length < 2) {
    return json({ users: [], min_length: 2 }, 200, corsHeaders);
  }
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(`https://orbit-search-cache.local/users?q=${encodeURIComponent(q)}`);
  if (cache) {
    const cached = await cache.match(cacheKey).catch(() => null);
    if (cached) {
      const body = await cached.text();
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=30', ...corsHeaders },
      });
    }
  }

  let rows;
  if (q) {
    const likeQ = `%${escapeSqlLike(q)}%`;
    rows = await env.DB.prepare(
      `SELECT u.handle,
              u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
              u.followers_count,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              COALESCE(NULLIF(op.bio, ''), u.bio) AS bio
       FROM users u
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE u.handle LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\' OR op.display_name LIKE ? ESCAPE '\\'
       ORDER BY (LOWER(u.handle) = ?) DESC, u.is_verified DESC, u.followers_count DESC, u.created_at DESC
       LIMIT 15`
    ).bind(likeQ, likeQ, likeQ, q).all();
  } else {
    rows = await env.DB.prepare(
      `SELECT u.handle,
              u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
              u.followers_count,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              COALESCE(NULLIF(op.bio, ''), u.bio) AS bio
       FROM users u
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       ORDER BY u.is_verified DESC, u.followers_count DESC, u.created_at DESC
       LIMIT 10`
    ).all();
  }
  const users = (rows.results || []).map((u) => ({
    ...u,
    avatar_url: u.avatar_url || DEFAULT_AVATAR_URL,
    is_verified: Number(u.is_verified || 0),
    badge_country: u.badge_country || '',
    badge_org_name: u.badge_org_name || '',
    badge_org_icon: u.badge_org_icon || '',
  }));
  const payload = JSON.stringify({ users });
  if (cache) {
    await cache.put(cacheKey, new Response(payload, {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': q ? 'public, max-age=30' : 'public, max-age=60' },
    })).catch(() => null);
  }
  return new Response(payload, {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=30', ...corsHeaders },
  });
}

async function handleSearchPosts(request, env, currentUser, q, corsHeaders) {
  if (!q || q.length < 2) {
    return json({ posts: [], min_length: 2 }, 200, corsHeaders);
  }
  const viewerId = currentUser ? currentUser.id : -1;
  const cache = !currentUser && typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = cache ? new Request(`https://orbit-search-cache.local/posts?q=${encodeURIComponent(q.toLowerCase())}`) : null;
  if (cache && cacheKey) {
    const cached = await cache.match(cacheKey).catch(() => null);
    if (cached) {
      const body = await cached.text();
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=20', ...corsHeaders },
      });
    }
  }

  const escaped = escapeSqlLike(q);
  const likeQ = `%${escaped}%`;
  const rows = await env.DB.prepare(
    `SELECT p.*, u.handle, u.is_verified,
            COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
            COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
            COALESCE(NULLIF(op.bio, ''), u.bio) AS bio,
            EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
            EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me
     FROM posts p
     JOIN users u ON u.id = p.user_id
     LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
     WHERE p.visibility = 'public'
       AND p.content LIKE ? ESCAPE '\\'
     ORDER BY p.created_at DESC
     LIMIT 20`
  ).bind(viewerId, viewerId, likeQ).all();

  const posts = await attachQuotePosts(env, mapPostRows(rows.results || []), viewerId);
  const payload = JSON.stringify({ posts });
  if (cache && cacheKey) {
    await cache.put(cacheKey, new Response(payload, {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=20' },
    })).catch(() => null);
  }
  return new Response(payload, {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders },
  });
}

// ============================================================================
// CORS & Response Helpers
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

  const mime = String(file.type || '').toLowerCase().split(';')[0].trim();
  const ext = SAFE_MEDIA_MIME_EXT[mime];
  if (!ext) {
    return json({ error: 'Unsupported media file type' }, 400, corsHeaders);
  }

  const rawFolder = String(formData.get('folder') || 'orbit').trim().toLowerCase();
  let key;
  if (rawFolder === 'comment' || rawFolder === 'comments') {
    const dayStr = new Date().toISOString().slice(0, 10);
    key = `comments/${dayStr}/${currentUser.id}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  } else {
    const folder = rawFolder === 'avatar' ? 'avatar' : rawFolder === 'banner' ? 'banner' : 'orbit';
    key = `${folder}/${currentUser.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  }

  await env.MEDIA_BUCKET.put(key, file.stream(), {
    httpMetadata: { contentType: mime },
  });

  const publicUrl = env.R2_PUBLIC_URL
    ? `${env.R2_PUBLIC_URL.replace(/\/+$/, '')}/${key}`
    : `${url.origin}/media/${key}`;

  return json({ key, url: publicUrl }, 201, corsHeaders);
}

async function handleServeMedia(key, env) {
  const decodedKey = decodeURIComponent(String(key || '')).replace(/^\/+/, '');
  if (!decodedKey || decodedKey.includes('..') || decodedKey.startsWith('chat-encrypted/')) {
    return new Response('Forbidden', { status: 403 });
  }
  const obj = await env.MEDIA_BUCKET.get(decodedKey);
  if (!obj) return new Response('Not Found', { status: 404 });

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  const ct = String(headers.get('Content-Type') || '').toLowerCase().split(';')[0].trim();
  if (!SAFE_MEDIA_MIME_EXT[ct]) {
    headers.set('Content-Type', 'application/octet-stream');
    headers.set('Content-Disposition', 'attachment');
  }
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; sandbox");
  headers.set('etag', obj.httpEtag);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('X-Robots-Tag', 'noindex, noimageindex, noarchive');
  return new Response(obj.body, { headers });
}

let userStickersTableReady = false;
async function ensureUserStickersTable(env) {
  if (userStickersTableReady) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS user_stickers (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      r2_key TEXT NOT NULL,
      url TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'image/webp',
      is_animated INTEGER NOT NULL DEFAULT 0,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`
  ).run();
  await env.DB.prepare(
    `CREATE INDEX IF NOT EXISTS idx_user_stickers_user_created ON user_stickers(user_id, created_at DESC)`
  ).run();
  userStickersTableReady = true;
}

async function handleGetStickers(url, env, currentUser, corsHeaders) {
  await ensureUserStickersTable(env);
  const limit = Math.min(20, Math.max(1, Number(url.searchParams.get('limit') || 20)));
  const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));

  const res = await env.DB.prepare(
    `SELECT id, url, mime_type, is_animated, width, height, size_bytes, created_at
     FROM user_stickers
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ? OFFSET ?`
  )
    .bind(currentUser.id, limit + 1, offset)
    .all();

  const rows = res.results || [];
  const hasMore = rows.length > limit;
  const stickers = (hasMore ? rows.slice(0, limit) : rows).map((r) => ({
    id: r.id,
    url: r.url,
    mime_type: r.mime_type,
    is_animated: Boolean(r.is_animated),
    width: Number(r.width || 0),
    height: Number(r.height || 0),
    size_bytes: Number(r.size_bytes || 0),
    created_at: Number(r.created_at || 0),
  }));

  return json({ stickers, has_more: hasMore }, 200, corsHeaders);
}

async function handleCreateSticker(request, url, env, currentUser, corsHeaders) {
  await ensureUserStickersTable(env);
  const formData = await request.formData();
  const file = formData.get('file');
  if (!file || typeof file === 'string') {
    return json({ error: 'Missing sticker file' }, 400, corsHeaders);
  }

  const maxBytes = 3.5 * 1024 * 1024; // 3.5MB max for higher-quality GIF stickers
  if (file.size > maxBytes) {
    return json({ error: 'Sticker quá lớn (tối đa 3.5MB)' }, 413, corsHeaders);
  }

  const mime = String(file.type || '').toLowerCase().split(';')[0].trim();
  const ext = SAFE_MEDIA_MIME_EXT[mime];
  if (!ext || !['webp', 'gif', 'png', 'jpg'].includes(ext)) {
    return json({ error: 'Chỉ hỗ trợ WebP, GIF, PNG hoặc JPG cho sticker' }, 400, corsHeaders);
  }

  const id = `stk-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
  const key = `stickers/${currentUser.id}/${id}.${ext}`;
  const width = Math.max(0, Math.min(512, Number(formData.get('width') || 0) || 0));
  const height = Math.max(0, Math.min(512, Number(formData.get('height') || 0) || 0));
  const isAnimated = mime === 'image/gif' ? 1 : 0;
  const now = Date.now();

  await env.MEDIA_BUCKET.put(key, file.stream(), {
    httpMetadata: { contentType: mime },
  });

  const publicUrl = env.R2_PUBLIC_URL
    ? `${env.R2_PUBLIC_URL.replace(/\/+$/, '')}/${key}`
    : `${url.origin}/media/${key}`;

  await env.DB.prepare(
    `INSERT INTO user_stickers (id, user_id, r2_key, url, mime_type, is_animated, width, height, size_bytes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, currentUser.id, key, publicUrl, mime, isAnimated, width, height, file.size, now)
    .run();

  return json(
    {
      sticker: {
        id,
        url: publicUrl,
        mime_type: mime,
        is_animated: Boolean(isAnimated),
        width,
        height,
        size_bytes: file.size,
        created_at: now,
      },
    },
    201,
    corsHeaders
  );
}

async function handleDeleteSticker(stickerId, env, currentUser, corsHeaders) {
  await ensureUserStickersTable(env);
  const row = await env.DB.prepare(
    `SELECT id, r2_key, url FROM user_stickers WHERE id = ? AND user_id = ?`
  )
    .bind(stickerId, currentUser.id)
    .first();

  if (!row) {
    return json({ error: 'Không tìm thấy sticker' }, 404, corsHeaders);
  }

  let r2Key = String(row.r2_key || '').trim();
  if (!r2Key && row.url) {
    const m = String(row.url).match(/(stickers\/[^?#]+)/i);
    if (m) r2Key = m[1];
  }
  if (r2Key) {
    try {
      r2Key = decodeURIComponent(r2Key);
    } catch {}
    r2Key = r2Key.replace(/^\/+/, '');
  }

  let r2Deleted = false;
  if (r2Key && env.MEDIA_BUCKET) {
    try {
      await env.MEDIA_BUCKET.delete(r2Key);
      r2Deleted = true;
    } catch {
      // Proceed to delete DB record even if R2 object is already absent
    }
  }

  await env.DB.prepare(`DELETE FROM user_stickers WHERE id = ? AND user_id = ?`)
    .bind(stickerId, currentUser.id)
    .run();

  return json({ ok: true, id: stickerId, r2_deleted: r2Deleted }, 200, corsHeaders);
}

// ============================================================================
// Feed, Posts & Interactions
// ============================================================================


async function handleRealtimeSync(env, currentUser, since, postId, tab, corsHeaders, chatPartner = '', scope = 'full') {
  const viewerId = currentUser ? currentUser.id : -1;
  const serverTs = Date.now();
  const safeSince = since > 0 ? since : serverTs - 10000;

  if (scope === 'feed_check') {
    let checkSql;
    let checkParams;
    if (tab === 'following' && currentUser) {
      checkSql = `
        SELECT p.id
        FROM posts p
        WHERE p.created_at > ?
          AND (p.user_id = ? OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?))
          AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
          AND p.id NOT IN (SELECT post_id FROM hidden_posts WHERE user_id = ?)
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
          )
        LIMIT 1
      `;
      checkParams = [safeSince, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId];
    } else {
      checkSql = `
        SELECT p.id
        FROM posts p
        WHERE p.created_at > ?
          AND p.visibility = 'public'
          AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
          AND p.id NOT IN (SELECT post_id FROM hidden_posts WHERE user_id = ?)
        LIMIT 1
      `;
      checkParams = [safeSince, viewerId, viewerId];
    }
    const checkRes = await env.DB.prepare(checkSql).bind(...checkParams).first().catch(() => null);
    return json({ server_ts: serverTs, has_new_posts: Boolean(checkRes && checkRes.id) }, 200, corsHeaders);
  }

  let newPostsSql = '';
  let newPostsParams = [];
  if (scope !== 'personal') {
    if (tab === 'following' && currentUser) {
      newPostsSql = `
        SELECT p.*, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
               COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
               COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
               COALESCE(NULLIF(op.bio, ''), u.bio) AS bio,
               EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
               EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me
        FROM posts p
        JOIN users u ON u.id = p.user_id
        LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
        WHERE p.created_at > ?
          AND (p.user_id = ? OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?))
          AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
          AND p.id NOT IN (SELECT post_id FROM hidden_posts WHERE user_id = ?)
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
          )
        ORDER BY p.created_at DESC LIMIT 20
      `;
      newPostsParams = [viewerId, viewerId, safeSince, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId];
    } else {
      newPostsSql = `
        SELECT p.*, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
               COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
               COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
               COALESCE(NULLIF(op.bio, ''), u.bio) AS bio,
               EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
               EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me
        FROM posts p
        JOIN users u ON u.id = p.user_id
        LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
        WHERE p.created_at > ?
          AND p.visibility = 'public'
          AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
          AND p.id NOT IN (SELECT post_id FROM hidden_posts WHERE user_id = ?)
        ORDER BY p.created_at DESC LIMIT 20
      `;
      newPostsParams = [viewerId, viewerId, safeSince, viewerId, viewerId];
    }
  }

  const promises = [
    newPostsSql ? env.DB.prepare(newPostsSql).bind(...newPostsParams).all() : Promise.resolve({ results: [] }),
  ];

  if (postId && scope !== 'personal') {
    promises.push(
      env.DB.prepare(
        `SELECT c.id, c.post_id, c.parent_id, c.reply_to_id, c.reply_to_handle, c.reply_to_name, c.reply_to_preview, c.reply_to_media, c.content, c.media_url, c.likes_count, c.created_at,
                u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
                COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
                COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
                EXISTS(SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = ?) AS liked_by_me
         FROM comments c
         JOIN users u ON u.id = c.user_id
         LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
         WHERE c.post_id = ? AND c.created_at > ?
         ORDER BY c.created_at ASC LIMIT 50`
      ).bind(viewerId, postId, safeSince).all()
    );
  } else {
    promises.push(Promise.resolve({ results: [] }));
  }

  if (currentUser) {
    promises.push(
      env.DB.prepare(
        `SELECT n.*, u.handle AS actor_handle,
                COALESCE(NULLIF(op.display_name, ''), u.name) AS actor_name,
                COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS actor_avatar,
                p.content AS post_content,
                p.media_url AS post_media_url
         FROM notifications n
         JOIN users u ON u.id = n.actor_id
         LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
         LEFT JOIN posts p ON p.id = n.post_id
         WHERE n.user_id = ? AND n.type != 'message' AND n.created_at > ?
         ORDER BY n.created_at DESC LIMIT 20`
      ).bind(currentUser.id, safeSince).all()
    );
  } else {
    promises.push(Promise.resolve({ results: [] }));
  }

  const [postsRes, commentsRes, notifsRes] = await Promise.all(promises);

  const newPosts = await attachQuotePosts(env, mapPostRows(postsRes.results || []), viewerId);

  let unreadChatCount = 0;
  let newChatMessages = [];
  let chatReceipts = [];
  let hasMoreChat = false;
  if (currentUser) {
    try {
      const nowMs = Date.now();
      await env.DB.batch([
        env.DB.prepare(`UPDATE users SET last_active_at = ? WHERE id = ?`).bind(nowMs, currentUser.id),
        env.DB.prepare(
          `UPDATE chat_messages SET is_delivered = 1, delivered_at = ?, updated_at = ? WHERE receiver_id = ? AND is_delivered = 0`
        ).bind(nowMs, nowMs, currentUser.id),
      ]);

      const chatQueries = [
        env.DB.prepare(
          `SELECT COUNT(*) AS cnt FROM chat_messages WHERE receiver_id = ? AND is_read = 0`
        ).bind(currentUser.id).first(),
        env.DB.prepare(
          `SELECT m.id, m.sender_id, m.receiver_id, m.content, m.shared_post_id, m.media_urls, m.is_delivered, m.is_read, m.is_pinned, m.reply_to_id, m.reply_to_preview, m.reply_to_sender, m.deleted_at, m.created_at,
                  su.handle AS sender_handle,
                  COALESCE(NULLIF(sop.display_name, ''), su.name) AS sender_name,
                  COALESCE(NULLIF(sop.avatar_url, ''), su.avatar_url) AS sender_avatar,
                  su.is_verified AS sender_verified,
                  ru.handle AS receiver_handle
           FROM chat_messages m
           JOIN users su ON su.id = m.sender_id
           LEFT JOIN orbit_user_profiles sop ON sop.user_id = su.id
           JOIN users ru ON ru.id = m.receiver_id
           WHERE (m.receiver_id = ? OR m.sender_id = ?) AND m.created_at > ?
           ORDER BY m.created_at ASC LIMIT 21`
        ).bind(currentUser.id, currentUser.id, safeSince).all(),
      ];

      if (chatPartner) {
        const partnerRow = await env.DB.prepare(
          `SELECT id FROM users WHERE LOWER(handle) = LOWER(?) LIMIT 1`
        ).bind(chatPartner).first();
        if (partnerRow) {
          chatQueries.push(
            env.DB.prepare(
              `SELECT m.id, m.is_delivered, m.is_read, m.is_pinned, m.deleted_at, m.liked_by_ids
               FROM chat_messages m
               WHERE ((m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?))
                 AND (m.updated_at > ? OR m.created_at > ? OR m.updated_at = 0)
               ORDER BY m.created_at DESC LIMIT 30`
            ).bind(currentUser.id, partnerRow.id, partnerRow.id, currentUser.id, safeSince, safeSince).all()
          );
        }
      } else if (scope === 'personal') {
        chatQueries.push(
          env.DB.prepare(
            `SELECT m.id, m.is_delivered, m.is_read, m.is_pinned, m.deleted_at, m.liked_by_ids
             FROM chat_messages m
             WHERE (m.sender_id = ? OR m.receiver_id = ?) AND m.updated_at > ?
             ORDER BY m.updated_at DESC LIMIT 30`
          ).bind(currentUser.id, currentUser.id, safeSince).all()
        );
      }

      const [unreadRow, chatRows, receiptRows] = await Promise.all(chatQueries);
      unreadChatCount = Number(unreadRow?.cnt || 0);
      const rawChatList = chatRows && Array.isArray(chatRows.results) ? chatRows.results : [];
      hasMoreChat = rawChatList.length > 20;
      const slicedChatRows = rawChatList.slice(0, 20);
      if (receiptRows && Array.isArray(receiptRows.results)) {
        chatReceipts = receiptRows.results.map((r) => {
          const rx = parseChatReactions(r.liked_by_ids, currentUser.id);
          return {
            id: r.id,
            is_delivered: Boolean(r.is_delivered),
            is_read: Boolean(r.is_read),
            is_pinned: Boolean(r.is_pinned),
            is_deleted: Number(r.deleted_at || 0) > 0,
            likes_count: rx.total,
            liked_by_me: rx.liked_by_me,
            my_reaction: rx.my_reaction,
            reactions: rx.reactions,
          };
        });
      }
      newChatMessages = await attachSharedPostsToMessages(
        env,
        slicedChatRows.map((m) => {
          const rx = parseChatReactions(m.liked_by_ids, currentUser.id);
          const isDeleted = Number(m.deleted_at || 0) > 0;
          return {
            id: m.id,
            content: isDeleted ? '' : m.content,
            shared_post_id: isDeleted ? '' : (m.shared_post_id || ''),
            shared_post: null,
            media_urls: isDeleted ? [] : parseMediaUrls(m.media_urls),
            is_delivered: Boolean(m.is_delivered),
            is_read: Boolean(m.is_read),
            is_pinned: !isDeleted && Boolean(m.is_pinned),
            is_deleted: isDeleted,
            reply_to_id: m.reply_to_id || '',
            reply_to_preview: m.reply_to_preview || '',
            reply_to_sender: m.reply_to_sender || '',
            likes_count: rx.total,
            liked_by_me: rx.liked_by_me,
            my_reaction: rx.my_reaction,
            reactions: rx.reactions,
            is_mine: m.sender_id === currentUser.id,
            sender_handle: m.sender_handle,
            sender_name: m.sender_name,
            sender_avatar: m.sender_avatar || DEFAULT_AVATAR_URL,
            sender_verified: Number(m.sender_verified || 0),
            receiver_handle: m.receiver_handle,
            partner_handle: m.sender_id === currentUser.id ? m.receiver_handle : m.sender_handle,
            created_at: m.created_at,
          };
        }),
        currentUser.id
      );
    } catch {
      // Ignore transient chat realtime errors
    }
  }

  return json(
    {
      server_ts: serverTs,
      new_posts: newPosts,
      new_comments: (commentsRes.results || []).map((c) => ({
        id: c.id,
        parent_id: c.parent_id || '',
        reply_to_id: c.reply_to_id || '',
        reply_to_handle: c.reply_to_handle || '',
        reply_to_name: c.reply_to_name || '',
        reply_to_preview: c.reply_to_preview || '',
        reply_to_media: c.reply_to_media || '',
        content: c.content,
        media_url: c.media_url || '',
        likes_count: c.likes_count || 0,
        liked_by_me: Boolean(c.liked_by_me),
        created_at: c.created_at,
        user: { handle: c.handle, name: c.name, avatar_url: c.avatar_url, is_verified: Number(c.is_verified || 0), badge_country: c.badge_country || '', badge_org_name: c.badge_org_name || '', badge_org_icon: c.badge_org_icon || '' },
      })),
      new_notifications: notifsRes.results || [],
      unread_chat_count: unreadChatCount,
      new_chat_messages: newChatMessages,
      chat_receipts: chatReceipts,
      has_more_chat: hasMoreChat,
    },
    200,
    corsHeaders
  );
}

function isAllowedVideoSourceHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^www\./, '');
  const allowed = [
    'youtube.com', 'm.youtube.com', 'youtu.be', 'youtube-nocookie.com', 'music.youtube.com',
    'facebook.com', 'm.facebook.com', 'web.facebook.com', 'fb.watch', 'fb.com', 'l.facebook.com',
    'tiktok.com', 'm.tiktok.com', 'vt.tiktok.com', 'vm.tiktok.com',
    'x.com', 'twitter.com', 'mobile.twitter.com', 't.co', 'fxtwitter.com', 'vxtwitter.com', 'fixupx.com',
  ];
  return allowed.includes(host);
}

function normalizeResolvedVideoUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const h = u.hostname.toLowerCase().replace(/^www\./, '');
    if (h === 'l.facebook.com' && u.pathname === '/l.php' && u.searchParams.get('u')) {
      return normalizeResolvedVideoUrl(u.searchParams.get('u'));
    }
    if (h === 'm.facebook.com' || h === 'web.facebook.com') {
      u.hostname = 'www.facebook.com';
    }
    if (h === 'fxtwitter.com' || h === 'vxtwitter.com' || h === 'fixupx.com') {
      u.hostname = 'x.com';
    }
    const finalHost = u.hostname.toLowerCase().replace(/^www\./, '');
    if (finalHost.endsWith('tiktok.com') || finalHost === 'x.com' || finalHost.endsWith('twitter.com')) {
      return `${u.origin}${u.pathname}`;
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

async function handleResolveVideoUrl(body, corsHeaders) {
  const raw = String(body.url || '').trim();
  const match = raw.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) {
    return json({ error: 'No valid video URL found.' }, 400, corsHeaders);
  }

  let currentUrl = normalizeResolvedVideoUrl(match[0].replace(/[.,!?;:)\]]+$/, ''));
  let parsed;
  try {
    parsed = new URL(currentUrl);
  } catch {
    return json({ error: 'Invalid URL.' }, 400, corsHeaders);
  }
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !isAllowedVideoSourceHost(parsed.hostname)) {
    return json({ error: 'Only YouTube, Facebook, TikTok, and X video links are supported.' }, 400, corsHeaders);
  }

  // Follow up to 6 redirects + fallback to canonical/og:url extraction for mobile share links
  for (let hop = 0; hop < 6; hop++) {
    const h = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const needsHop =
      h === 'vt.tiktok.com' ||
      h === 'vm.tiktok.com' ||
      h === 'fb.watch' ||
      h === 'fb.com' ||
      h === 't.co' ||
      (h.endsWith('tiktok.com') && parsed.pathname.startsWith('/t/')) ||
      (h.endsWith('facebook.com') && parsed.pathname.startsWith('/share/'));

    if (!needsHop) break;

    try {
      const resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
          'Accept': 'text/html,application/xhtml+xml',
        },
      });
      const loc = resp.headers.get('location');
      if (loc) {
        const nextParsed = new URL(loc, currentUrl);
        if (
          (nextParsed.protocol !== 'https:' && nextParsed.protocol !== 'http:') ||
          !isAllowedVideoSourceHost(nextParsed.hostname)
        ) {
          break;
        }
        currentUrl = normalizeResolvedVideoUrl(nextParsed.toString());
        parsed = new URL(currentUrl);
        continue;
      }

      // If 200 OK HTML (common for Facebook /share/r/ or TikTok short links), inspect og:url / canonical
      const ct = resp.headers.get('content-type') || '';
      if (resp.ok && ct.includes('text/html')) {
        const htmlSnippet = (await resp.text()).slice(0, 28000);
        const ogMatch =
          htmlSnippet.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i) ||
          htmlSnippet.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:url["']/i) ||
          htmlSnippet.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
        if (ogMatch && ogMatch[1]) {
          const candidateUrl = normalizeResolvedVideoUrl(ogMatch[1].replace(/&amp;/g, '&'));
          if (candidateUrl !== currentUrl && isSupportedVideoEmbedUrl(candidateUrl)) {
            currentUrl = candidateUrl;
            parsed = new URL(currentUrl);
            break;
          }
        }
      }
      break;
    } catch {
      break;
    }
  }

  currentUrl = normalizeResolvedVideoUrl(currentUrl);

  if (!isSupportedVideoEmbedUrl(currentUrl)) {
    return json({ error: 'Could not extract a supported video from this link.' }, 400, corsHeaders);
  }

  return json({ resolved_url: currentUrl }, 200, corsHeaders);
}

function isSupportedVideoEmbedUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') return true;
    if (host === 'facebook.com' || host === 'm.facebook.com' || host === 'web.facebook.com' || host === 'fb.watch' || host === 'fb.com') return true;
    if (host === 'tiktok.com' || host === 'm.tiktok.com') return /\/(?:video|photo)\/\d+/.test(u.pathname);
    if (host === 'x.com' || host === 'twitter.com' || host === 'mobile.twitter.com' || host === 'fxtwitter.com' || host === 'vxtwitter.com' || host === 'fixupx.com') return /\/status\/\d+/.test(u.pathname);
    return false;
  } catch {
    return false;
  }
}

async function handleCreatePost(env, currentUser, body, corsHeaders, ctx) {
  const content = String(body.content || '').trim().slice(0, 10000);
  const requestedType = String(body.media_type || '').trim();
  let mediaUrls = [];
  let storedMediaUrl = '';
  let mediaType = requestedType;

  if (requestedType === 'link_preview') {
    let rawMeta = null;
    try {
      rawMeta = typeof body.media_url === 'string' ? JSON.parse(body.media_url) : body.media_url;
    } catch {
      rawMeta = null;
    }
    const safeLinkUrl = isSafePublicHttpUrl(rawMeta && rawMeta.url);
    if (!safeLinkUrl) {
      return json({ error: 'Invalid link preview URL.' }, 400, corsHeaders);
    }
    let domain = '';
    try {
      domain = new URL(safeLinkUrl).hostname.replace(/^www\./i, '');
    } catch {
      domain = '';
    }
    const safeImg = isSafePublicHttpUrl(rawMeta && rawMeta.image);
    const cleanPreview = {
      url: safeLinkUrl,
      domain,
      title: String((rawMeta && rawMeta.title) || domain || safeLinkUrl).replace(/\s+/g, ' ').trim().slice(0, 200),
      description: String((rawMeta && rawMeta.description) || '').replace(/\s+/g, ' ').trim().slice(0, 300),
      image: safeImg || '',
      site_name: String((rawMeta && rawMeta.site_name) || domain).replace(/\s+/g, ' ').trim().slice(0, 80),
    };
    storedMediaUrl = JSON.stringify(cleanPreview);
    mediaUrls = [storedMediaUrl];
  } else {
    const rawUrls = Array.isArray(body.media_urls)
      ? body.media_urls.map((u) => sanitizeStoredMediaUrl(u)).filter(Boolean)
      : [];
    const singleUrl = sanitizeStoredMediaUrl(body.media_url);
    mediaUrls = rawUrls.length ? rawUrls : (singleUrl ? [singleUrl] : []);
    storedMediaUrl = mediaUrls.length > 1 ? JSON.stringify(mediaUrls) : (mediaUrls[0] || '');
    mediaType = String(requestedType || (mediaUrls.length ? 'image' : '')).trim();
    if (mediaType === 'video_embed' && (!mediaUrls[0] || !isSupportedVideoEmbedUrl(mediaUrls[0]))) {
      return json({ error: 'Only YouTube, Facebook, TikTok, and X video links are supported.' }, 400, corsHeaders);
    }
  }
  const visibility = ['public', 'friends', 'followers', 'private'].includes(body.visibility) ? body.visibility : 'public';
  const isNsfw = body.is_nsfw ? 1 : 0;
  const quotePostId = String(body.quote_post_id || '').trim();

  if (!content && mediaUrls.length === 0 && !quotePostId) {
    return json({ error: 'Post cannot be empty' }, 400, corsHeaders);
  }

  let quotedPostRecord = null;
  if (quotePostId) {
    quotedPostRecord = await env.DB.prepare(`SELECT id, user_id FROM posts WHERE id = ? LIMIT 1`).bind(quotePostId).first();
    if (!quotedPostRecord) {
      return json({ error: 'Quoted post not found' }, 404, corsHeaders);
    }
  }

  const id = crypto.randomUUID();
  const now = Date.now();

  if (body.scheduled_at !== undefined && body.scheduled_at !== null && body.scheduled_at !== '') {
    const scheduledAt = Number(body.scheduled_at);
    if (!Number.isFinite(scheduledAt) || scheduledAt <= now + 30000) {
      return json({ error: 'Scheduled time must be at least 1 minute in the future.' }, 400, corsHeaders);
    }
    if (scheduledAt > now + 366 * 86400000) {
      return json({ error: 'Scheduled time cannot be more than 1 year in the future.' }, 400, corsHeaders);
    }
    const timezone = String(body.timezone || 'UTC').trim().slice(0, 80) || 'UTC';
    const roundedAt = Math.round(scheduledAt);
    await env.DB.prepare(
      `INSERT INTO scheduled_posts (id, user_id, content, media_url, media_type, visibility, is_nsfw, quote_post_id, scheduled_at, timezone, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).bind(id, currentUser.id, content, storedMediaUrl, mediaType, visibility, isNsfw, quotePostId, roundedAt, timezone, now, now).run();

    return json(
      {
        scheduled: true,
        scheduled_post: serializeScheduledPost({
          id,
          content,
          media_url: storedMediaUrl,
          media_type: mediaType,
          visibility,
          is_nsfw: isNsfw,
          quote_post_id: quotePostId,
          scheduled_at: roundedAt,
          timezone,
          status: 'pending',
          created_at: now,
          updated_at: now,
        }),
      },
      201,
      corsHeaders
    );
  }

  const batch = [
    env.DB.prepare(
      `INSERT INTO posts (id, user_id, content, media_url, media_type, visibility, is_nsfw, quote_post_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, currentUser.id, content, storedMediaUrl, mediaType, visibility, isNsfw, quotePostId, now),
    env.DB.prepare(`UPDATE users SET posts_count = posts_count + 1 WHERE id = ?`).bind(currentUser.id),
  ];

  if (quotePostId) {
    batch.push(
      env.DB.prepare(`UPDATE posts SET reposts_count = reposts_count + 1 WHERE id = ?`).bind(quotePostId)
    );
  }

  // Notify followers who opted into 'all' posts when posting public/followers post
  let followerIds = [];
  if (visibility !== 'private') {
    const followersRes = await env.DB.prepare(
      `SELECT follower_id FROM follows WHERE following_id = ? AND follower_id != ? AND COALESCE(notify_mode, 'all') = 'all' LIMIT 500`
    ).bind(currentUser.id, currentUser.id).all();
    followerIds = (followersRes.results || []).map((r) => r.follower_id);

    if (followerIds.length) {
      batch.push(
        env.DB.prepare(
          `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at)
           SELECT lower(hex(randomblob(16))), follower_id, ?, 'post', ?, 'published a new post.', ?
           FROM follows
           WHERE following_id = ? AND follower_id != ? AND COALESCE(notify_mode, 'all') = 'all'
           LIMIT 500`
        ).bind(currentUser.id, id, now, currentUser.id, currentUser.id)
      );
    }
  }

  await env.DB.batch(batch);

  if (followerIds.length && ctx && typeof ctx.waitUntil === 'function') {
    const preview = content ? content.slice(0, 120) : 'Shared new media on Orbit.';
    ctx.waitUntil(
      sendPushToUsers(env, followerIds, {
        title: `${currentUser.name} posted on Orbit`,
        body: preview,
        icon: currentUser.avatar_url || '',
        url: `/#post/${id}`,
        tag: `post-${id}`,
      })
    );
  }

  if (visibility !== 'private' && content) {
    const notifyTask = notifyMentionedUsers(env, currentUser, content, id, 'post', followerIds, ctx);
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(notifyTask);
  }

  const createdPost = {
    id,
    content,
    media_url: mediaUrls[0] || '',
    media_urls: mediaUrls,
    media_type: mediaType,
    visibility,
    is_nsfw: Boolean(isNsfw),
    quote_post_id: quotePostId,
    quoted_post: null,
    likes_count: 0,
    comments_count: 0,
    reposts_count: 0,
    views_count: 0,
    liked_by_me: false,
    reposted_by_me: false,
    created_at: now,
    user: {
      handle: currentUser.handle,
      name: currentUser.name,
      avatar_url: currentUser.avatar_url,
      bio: currentUser.bio,
    },
  };
  if (quotePostId) {
    await attachQuotePosts(env, [createdPost], currentUser.id);
  }

  return json(
    {
      post: createdPost,
    },
    201,
    corsHeaders
  );
}

function escapeOgHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(val) {
  return JSON.stringify(val)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function sanitizeOgUrl(raw) {
  const s = String(raw || '').trim();
  if (/^https?:\/\//i.test(s) || /^\/[^/]/.test(s)) return s;
  return '';
}

async function handleServePostOpenGraph(env, postId) {
  const targetAppUrl = `https://orbit.spac2.com/#post/${encodeURIComponent(postId)}`;
  const shareUrl = `https://orbit.spac2.com/post/${encodeURIComponent(postId)}`;
  const defaultImage = 'https://orbit.spac2.com/media/thum.png?v=7';

  let ogTitle = 'Spac2 Orbit — Share every moment';
  let ogDesc = 'Connect fast, share photos, posts, and ideas across the Spac2 ecosystem.';
  let ogImage = defaultImage;
  let allowIndex = false;
  let articleText = '';
  let authorDisplay = '';
  let authorHandle = '';
  let postImages = [];

  try {
    const row = await env.DB.prepare(
      `SELECT p.id, p.content, p.media_url, p.media_type, p.visibility, p.is_nsfw, COALESCE(p.is_indexed, 0) AS is_indexed,
              u.handle, COALESCE(NULLIF(op.display_name, ''), u.name) AS name
       FROM posts p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE p.id = ? LIMIT 1`
    ).bind(postId).first();

    if (row && row.visibility === 'public') {
      allowIndex = Number(row.is_indexed || 0) === 1;
      const authorName = row.name || row.handle || 'Spac2 User';
      authorDisplay = authorName;
      authorHandle = row.handle || '';
      ogTitle = `${authorName} (@${row.handle}) on Spac2 Orbit`;

      const rawText = String(row.content || '').replace(/\s+/g, ' ').trim();
      articleText = String(row.content || '').trim();
      if (rawText) {
        ogDesc = rawText.length > 180 ? `${rawText.slice(0, 177)}...` : rawText;
      } else if (row.media_type === 'video' || row.media_type === 'video_embed') {
        ogDesc = `Watch video shared by @${row.handle} on Spac2 Orbit.`;
      } else {
        ogDesc = `View post by @${row.handle} on Spac2 Orbit.`;
      }

      const urls = parseMediaUrls(row.media_url);
      if (urls.length && !row.is_nsfw && (row.media_type === 'image' || !row.media_type)) {
        ogImage = urls[0];
        postImages = urls;
      }
    }
  } catch {
    // Fallback to default OG tags on error
  }

  const robotsMeta = allowIndex
    ? '<meta name="robots" content="index, follow, max-image-preview:large" />'
    : '<meta name="robots" content="noindex, nofollow" />';
  const robotsHeader = allowIndex ? 'index, follow' : 'noindex, nofollow';
  const canonicalUrl = allowIndex ? shareUrl : targetAppUrl;
  const redirectTags = allowIndex
    ? `<script>if(!/bot|crawl|spider|google|bing|yahoo|duckduck|slurp|facebookexternalhit|zalo|telegram/i.test(navigator.userAgent||'')){window.location.replace(${safeJsonForScript(targetAppUrl)});}</script>`
    : `<meta http-equiv="refresh" content="0;url=${escapeOgHtml(targetAppUrl)}" />\n  <script>window.location.replace(${safeJsonForScript(targetAppUrl)});</script>`;

  const articleBodyHtml = allowIndex
    ? `<article style="max-width:640px;margin:0 auto;font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#0f1419;">
    <h1 style="font-size:20px;margin:0 0 8px;">${escapeOgHtml(authorDisplay)} (@${escapeOgHtml(authorHandle)})</h1>
    ${articleText ? `<p style="white-space:pre-wrap;font-size:16px;margin:0 0 14px;">${escapeOgHtml(articleText)}</p>` : ''}
    ${postImages.map((u) => sanitizeOgUrl(u)).filter(Boolean).map((u) => `<img src="${escapeOgHtml(u)}" alt="${escapeOgHtml(ogTitle)}" style="max-width:100%;border-radius:12px;margin-bottom:10px;" />`).join('')}
    <p><a href="${escapeOgHtml(targetAppUrl)}" style="color:#FC8424;font-weight:600;">Xem bài viết trên Spac2 Orbit →</a></p>
  </article>`
    : `<p>Opening post on <a href="${escapeOgHtml(targetAppUrl)}">Spac2 Orbit</a>...</p>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeOgHtml(ogTitle)}</title>
  <meta name="description" content="${escapeOgHtml(ogDesc)}" />
  ${robotsMeta}
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="Spac2 Orbit" />
  <meta property="og:title" content="${escapeOgHtml(ogTitle)}" />
  <meta property="og:description" content="${escapeOgHtml(ogDesc)}" />
  <meta property="og:url" content="${escapeOgHtml(shareUrl)}" />
  <meta property="og:image" content="${escapeOgHtml(ogImage)}" />
  <meta property="og:image:alt" content="${escapeOgHtml(ogTitle)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:site" content="@spac2com" />
  <meta name="twitter:title" content="${escapeOgHtml(ogTitle)}" />
  <meta name="twitter:description" content="${escapeOgHtml(ogDesc)}" />
  <meta name="twitter:image" content="${escapeOgHtml(ogImage)}" />
  <link rel="canonical" href="${escapeOgHtml(canonicalUrl)}" />
  ${redirectTags}
</head>
<body style="font-family:sans-serif;padding:24px;color:#0f1419;">
  ${articleBodyHtml}
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Robots-Tag': robotsHeader,
      'Cache-Control': 'public, max-age=120',
    },
  });
}

function isSafePublicHttpUrl(rawUrl) {
  const raw = String(rawUrl || '').trim();
  if (!raw || raw.length > 1200) return '';
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  if (parsed.username || parsed.password) return '';
  if (
    parsed.port &&
    !((parsed.protocol === 'http:' && parsed.port === '80') || (parsed.protocol === 'https:' && parsed.port === '443'))
  ) {
    return '';
  }
  const host = String(parsed.hostname || '').toLowerCase().replace(/\.+$/, '');
  if (!host) return '';
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain') ||
    host.endsWith('.arpa')
  ) {
    return '';
  }
  if (host.startsWith('[') || host.includes(':')) {
    const bare = host.replace(/^\[|\]$/g, '');
    if (
      bare === '::1' ||
      bare === '::' ||
      bare.startsWith('fe80:') ||
      bare.startsWith('fc') ||
      bare.startsWith('fd') ||
      bare.includes('::ffff:')
    ) {
      return '';
    }
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a > 255 || b > 255 || Number(ipv4Match[3]) > 255 || Number(ipv4Match[4]) > 255) return '';
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    ) {
      return '';
    }
  }
  return parsed.toString();
}

function decodeOgEntities(str) {
  return String(str || '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d{1,6});/g, (_, n) => {
      const code = Number(n);
      return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function extractOpenGraphMeta(html, finalUrl) {
  const metaMap = {};
  const metaRegex = /<meta\s+[^>]*>/gi;
  let match;
  while ((match = metaRegex.exec(html)) !== null) {
    const tag = match[0];
    const keyMatch = tag.match(/(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const valMatch = tag.match(/content\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!keyMatch || !valMatch) continue;
    const key = String(keyMatch[1] ?? keyMatch[2] ?? keyMatch[3] ?? '').trim().toLowerCase();
    const val = decodeOgEntities(String(valMatch[1] ?? valMatch[2] ?? valMatch[3] ?? '').trim());
    if (key && val && !metaMap[key]) {
      metaMap[key] = val;
    }
  }

  let titleTag = '';
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch && titleMatch[1]) {
    titleTag = decodeOgEntities(titleMatch[1].replace(/\s+/g, ' ').trim());
  }

  let domain = '';
  try {
    domain = new URL(finalUrl).hostname.replace(/^www\./i, '');
  } catch {
    domain = '';
  }

  const rawTitle = metaMap['og:title'] || metaMap['twitter:title'] || titleTag || domain;
  const rawDesc = metaMap['og:description'] || metaMap['twitter:description'] || metaMap['description'] || '';
  const rawSiteName = metaMap['og:site_name'] || domain;
  const rawImage =
    metaMap['og:image'] ||
    metaMap['og:image:secure_url'] ||
    metaMap['twitter:image'] ||
    metaMap['twitter:image:src'] ||
    '';

  let resolvedImage = '';
  if (rawImage) {
    try {
      const absImg = new URL(rawImage, finalUrl).toString();
      resolvedImage = isSafePublicHttpUrl(absImg);
    } catch {
      resolvedImage = '';
    }
  }

  return {
    url: finalUrl,
    domain,
    title: String(rawTitle || domain).replace(/\s+/g, ' ').trim().slice(0, 200),
    description: String(rawDesc || '').replace(/\s+/g, ' ').trim().slice(0, 300),
    image: resolvedImage,
    site_name: String(rawSiteName || domain).replace(/\s+/g, ' ').trim().slice(0, 80),
  };
}

async function handleResolveOpenGraphPreview(body, corsHeaders, ctx) {
  const safeInitialUrl = isSafePublicHttpUrl(body && body.url);
  if (!safeInitialUrl) {
    return json({ error: 'Invalid or unsupported URL.' }, 400, corsHeaders);
  }

  const cache = caches.default;
  const cacheKey = new Request(`https://og-cache.internal/v1?u=${encodeURIComponent(safeInitialUrl)}`);
  try {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const cachedPayload = await cached.json().catch(() => null);
      if (cachedPayload && cachedPayload.preview) {
        return json(cachedPayload, 200, corsHeaders);
      }
    }
  } catch {
    // Ignore cache read error
  }

  let currentUrl = safeInitialUrl;
  let resp = null;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4500);

  try {
    for (let hop = 0; hop < 4; hop += 1) {
      const r = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; Spac2OrbitBot/1.0; +https://orbit.spac2.com)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'vi,en-US;q=0.9,en;q=0.8',
        },
      });
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get('location');
        if (!loc) {
          resp = r;
          break;
        }
        let nextUrl = '';
        try {
          nextUrl = isSafePublicHttpUrl(new URL(loc, currentUrl).toString());
        } catch {
          nextUrl = '';
        }
        if (!nextUrl) {
          return json({ error: 'Unsafe redirect target.' }, 400, corsHeaders);
        }
        currentUrl = nextUrl;
        continue;
      }
      resp = r;
      break;
    }

    if (!resp) {
      return json({ error: 'Too many redirects.' }, 400, corsHeaders);
    }

    const finalUrl = isSafePublicHttpUrl(resp.url || currentUrl) || currentUrl;
    const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
    let preview;

    if (resp.ok && (contentType.includes('text/html') || contentType.includes('application/xhtml+xml') || !contentType)) {
      let html = '';
      if (resp.body && typeof resp.body.getReader === 'function') {
        const reader = resp.body.getReader();
        const decoder = new TextDecoder('utf-8', { fatal: false });
        let bytesRead = 0;
        const maxBytes = 65536;
        while (bytesRead < maxBytes) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          bytesRead += value.byteLength;
          html += decoder.decode(value, { stream: true });
          if (html.toLowerCase().includes('</head>')) break;
        }
        try {
          await reader.cancel();
        } catch {}
      } else {
        html = (await resp.text()).slice(0, 65536);
      }
      preview = extractOpenGraphMeta(html, finalUrl);
    } else {
      let domain = '';
      try {
        domain = new URL(finalUrl).hostname.replace(/^www\./i, '');
      } catch {}
      preview = {
        url: finalUrl,
        domain,
        title: domain || finalUrl,
        description: '',
        image: '',
        site_name: domain,
      };
    }

    const payload = { ok: true, preview };
    const cacheResp = new Response(JSON.stringify(payload), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=3600',
      },
    });
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(cache.put(cacheKey, cacheResp).catch(() => {}));
    }
    return json(payload, 200, corsHeaders);
  } catch (err) {
    return json({ error: 'Could not fetch link preview.' }, 502, corsHeaders);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function handleServeUserOpenGraph(env, handle) {
  const cleanHandle = String(handle || '').replace(/^@+/, '').trim();
  let resolvedHandle = cleanHandle;
  const defaultImage = 'https://orbit.spac2.com/media/thum.png?v=7';

  let ogTitle = cleanHandle ? `@${cleanHandle} on Spac2 Orbit` : 'Spac2 Orbit — Connect & share';
  let ogDesc = 'Connect fast, add friends, and share every moment on Spac2 Orbit.';
  let ogImage = defaultImage;
  let twitterCard = 'summary_large_image';

  try {
    const row = await env.DB.prepare(
      `SELECT u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon, u.followers_count, u.posts_count,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              COALESCE(NULLIF(op.banner_url, ''), u.banner_url) AS banner_url,
              COALESCE(NULLIF(op.bio, ''), u.bio) AS bio
       FROM users u
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE LOWER(u.handle) = LOWER(?)
       LIMIT 1`
    ).bind(cleanHandle).first();

    if (row) {
      resolvedHandle = row.handle;
      const displayName = row.name || row.handle || 'Spac2 User';
      const verifiedMark = row.is_verified ? ' ✓' : '';
      ogTitle = `${displayName} (@${row.handle})${verifiedMark} — Spac2 Orbit`;

      const bioText = String(row.bio || '').replace(/\s+/g, ' ').trim();
      const statsText = `${row.followers_count || 0} followers · ${row.posts_count || 0} posts`;
      if (bioText) {
        const clipped = bioText.length > 140 ? `${bioText.slice(0, 137)}...` : bioText;
        ogDesc = `${clipped} (${statsText})`;
      } else {
        ogDesc = `Add friend & follow ${displayName} (@${row.handle}) on Spac2 Orbit · ${statsText}`;
      }

      if (row.avatar_url && row.avatar_url !== DEFAULT_AVATAR_URL) {
        ogImage = row.avatar_url;
        twitterCard = 'summary';
      } else if (row.banner_url) {
        ogImage = row.banner_url;
        twitterCard = 'summary_large_image';
      }
    }
  } catch {
    // Fallback to default OG tags on error
  }

  const targetAppUrl = `https://orbit.spac2.com/#profile/${encodeURIComponent(resolvedHandle)}`;
  const shareUrl = `https://orbit.spac2.com/u/${encodeURIComponent(resolvedHandle)}`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeOgHtml(ogTitle)}</title>
  <meta name="description" content="${escapeOgHtml(ogDesc)}" />
  <meta property="og:type" content="profile" />
  <meta property="og:site_name" content="Spac2 Orbit" />
  <meta property="profile:username" content="${escapeOgHtml(resolvedHandle)}" />
  <meta property="og:title" content="${escapeOgHtml(ogTitle)}" />
  <meta property="og:description" content="${escapeOgHtml(ogDesc)}" />
  <meta property="og:url" content="${escapeOgHtml(shareUrl)}" />
  <meta property="og:image" content="${escapeOgHtml(ogImage)}" />
  <meta property="og:image:alt" content="${escapeOgHtml(ogTitle)}" />
  <meta name="twitter:card" content="${twitterCard}" />
  <meta name="twitter:site" content="@spac2com" />
  <meta name="twitter:title" content="${escapeOgHtml(ogTitle)}" />
  <meta name="twitter:description" content="${escapeOgHtml(ogDesc)}" />
  <meta name="twitter:image" content="${escapeOgHtml(ogImage)}" />
  <link rel="canonical" href="${escapeOgHtml(targetAppUrl)}" />
  <meta http-equiv="refresh" content="0;url=${escapeOgHtml(targetAppUrl)}" />
  <script>window.location.replace(${safeJsonForScript(targetAppUrl)});</script>
</head>
<body style="font-family:sans-serif;padding:24px;color:#0f1419;">
  <p>Opening @${escapeOgHtml(resolvedHandle)}'s profile on <a href="${escapeOgHtml(targetAppUrl)}">Spac2 Orbit</a>...</p>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=120',
    },
  });
}

async function handleGetPostDetail(env, currentUser, postId, corsHeaders) {
  const viewerId = currentUser ? currentUser.id : -1;
  const row = await env.DB.prepare(
    `SELECT p.*, u.handle, u.is_verified,
            COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
            COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
            COALESCE(NULLIF(op.bio, ''), u.bio) AS bio,
            EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
            EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me
     FROM posts p
     JOIN users u ON u.id = p.user_id
     LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
     WHERE p.id = ? LIMIT 1`
  ).bind(viewerId, viewerId, postId).first();

  if (!row) return json({ error: 'Post not found' }, 404, corsHeaders);

  if (row.visibility === 'private' && row.user_id !== viewerId) {
    return json({ error: 'Post not found' }, 404, corsHeaders);
  }
  if ((row.visibility === 'friends' || row.visibility === 'followers') && row.user_id !== viewerId) {
    if (viewerId <= 0) return json({ error: 'Post not found' }, 404, corsHeaders);
    const mutual = await env.DB.prepare(
      `SELECT 1 FROM follows f1
       JOIN follows f2 ON f2.follower_id = ? AND f2.following_id = ?
       WHERE f1.follower_id = ? AND f1.following_id = ? LIMIT 1`
    ).bind(viewerId, row.user_id, row.user_id, viewerId).first();
    if (!mutual) return json({ error: 'Post not found' }, 404, corsHeaders);
  }

  const commentsRes = await env.DB.prepare(
    `SELECT c.id, c.post_id, c.parent_id, c.reply_to_id, c.reply_to_handle, c.reply_to_name, c.reply_to_preview, c.reply_to_media, c.content, c.media_url, c.likes_count, c.created_at,
            u.handle, u.is_verified,
            COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
            COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
            EXISTS(SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = ?) AS liked_by_me
     FROM comments c
     JOIN users u ON u.id = c.user_id
     LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
     WHERE c.post_id = ? ORDER BY c.created_at ASC LIMIT 200`
  ).bind(viewerId, postId).all();

  const [post] = await attachQuotePosts(env, mapPostRows([row]), viewerId);
  post.comments = (commentsRes.results || []).map((c) => ({
    id: c.id,
    parent_id: c.parent_id || '',
    reply_to_id: c.reply_to_id || '',
    reply_to_handle: c.reply_to_handle || '',
    reply_to_name: c.reply_to_name || '',
    reply_to_preview: c.reply_to_preview || '',
    reply_to_media: c.reply_to_media || '',
    content: c.content,
    media_url: c.media_url || '',
    likes_count: c.likes_count || 0,
    liked_by_me: Boolean(c.liked_by_me),
    created_at: c.created_at,
    user: { handle: c.handle, name: c.name, avatar_url: c.avatar_url, is_verified: Number(c.is_verified || 0), badge_country: c.badge_country || '', badge_org_name: c.badge_org_name || '', badge_org_icon: c.badge_org_icon || '' },
  }));

  return json({ post }, 200, corsHeaders);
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
    env.DB.prepare(`DELETE FROM post_impressions WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM hidden_posts WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM post_reports WHERE post_id = ?`).bind(postId),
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

async function handleTogglePinPost(env, currentUser, postId, corsHeaders) {
  const existing = await env.DB.prepare(
    `SELECT id, user_id, is_pinned FROM posts WHERE id = ? LIMIT 1`
  ).bind(postId).first();

  if (!existing) {
    return json({ error: 'Post not found' }, 404, corsHeaders);
  }
  if (existing.user_id !== currentUser.id) {
    return json({ error: 'Forbidden' }, 403, corsHeaders);
  }

  const nextPinned = !Boolean(existing.is_pinned);
  await env.DB.prepare(
    `UPDATE posts SET is_pinned = ? WHERE id = ? AND user_id = ?`
  ).bind(nextPinned ? 1 : 0, postId, currentUser.id).run();

  return json({ pinned: nextPinned, post_id: postId }, 200, corsHeaders);
}

async function handleToggleLike(env, currentUser, postId, corsHeaders, ctx) {
  const post = await env.DB.prepare(
    `SELECT p.user_id, p.content, p.visibility, p.likes_count, p.highlight_notified,
            COALESCE(NULLIF(op.display_name, ''), u.name) AS author_name,
            COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS author_avatar
     FROM posts p
     JOIN users u ON u.id = p.user_id
     LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
     WHERE p.id = ?`
  ).bind(postId).first();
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

  const now = Date.now();
  const batch = [
    env.DB.prepare(`INSERT INTO likes (user_id, post_id, created_at) VALUES (?, ?, ?)`).bind(currentUser.id, postId, now),
    env.DB.prepare(`UPDATE posts SET likes_count = likes_count + 1 WHERE id = ?`).bind(postId),
  ];
  if (post.user_id !== currentUser.id) {
    batch.push(
      env.DB.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at) VALUES (?, ?, ?, 'like', ?, ?, ?)`
      ).bind(crypto.randomUUID(), post.user_id, currentUser.id, postId, 'liked your post.', now)
    );
  }
  await env.DB.batch(batch);
  if (post.user_id !== currentUser.id && ctx && typeof ctx.waitUntil === 'function') {
    const likePreview = post.content && String(post.content).trim()
      ? String(post.content).trim().slice(0, 120)
      : 'Liked your post on Orbit.';
    ctx.waitUntil(
      sendPushToUsers(env, [post.user_id], {
        title: `${currentUser.name} liked your post`,
        body: likePreview,
        icon: currentUser.avatar_url || '',
        url: `/#post/${postId}`,
        tag: `like-${postId}`,
      })
    );
  }

  // Highlighted post notification for followers with notify_mode = 'highlights' (threshold: 5 likes)
  const newLikesCount = Number(post.likes_count || 0) + 1;
  if (post.visibility !== 'private' && !post.highlight_notified && newLikesCount >= 5) {
    const claimed = await env.DB.prepare(
      `UPDATE posts SET highlight_notified = 1 WHERE id = ? AND COALESCE(highlight_notified, 0) = 0`
    ).bind(postId).run();
    if (claimed.meta && claimed.meta.changes > 0) {
      const hlRes = await env.DB.prepare(
        `SELECT follower_id FROM follows WHERE following_id = ? AND follower_id != ? AND notify_mode = 'highlights' LIMIT 500`
      ).bind(post.user_id, post.user_id).all();
      const hlFollowerIds = (hlRes.results || []).map((r) => r.follower_id);
      if (hlFollowerIds.length) {
        await env.DB.prepare(
          `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at)
           SELECT lower(hex(randomblob(16))), follower_id, ?, 'post', ?, 'shared a highlighted post.', ?
           FROM follows
           WHERE following_id = ? AND follower_id != ? AND notify_mode = 'highlights'
           LIMIT 500`
        ).bind(post.user_id, postId, now, post.user_id, post.user_id).run();
        if (ctx && typeof ctx.waitUntil === 'function') {
          const preview = post.content ? String(post.content).slice(0, 120) : 'Popular post on Orbit.';
          ctx.waitUntil(
            sendPushToUsers(env, hlFollowerIds, {
              title: `Highlighted post from ${post.author_name || 'Orbit'}`,
              body: preview,
              icon: post.author_avatar || '',
              url: `/#post/${postId}`,
              tag: `highlight-${postId}`,
            })
          );
        }
      }
    }
  }

  return json({ liked: true }, 200, corsHeaders);
}

async function handleToggleCommentLike(env, currentUser, commentId, corsHeaders, ctx) {
  const comment = await env.DB.prepare(`SELECT id, post_id, user_id, content FROM comments WHERE id = ? LIMIT 1`)
    .bind(commentId).first();
  if (!comment) return json({ error: 'Comment not found' }, 404, corsHeaders);

  const existing = await env.DB.prepare(`SELECT 1 FROM comment_likes WHERE user_id = ? AND comment_id = ?`)
    .bind(currentUser.id, commentId).first();

  if (existing) {
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM comment_likes WHERE user_id = ? AND comment_id = ?`).bind(currentUser.id, commentId),
      env.DB.prepare(`UPDATE comments SET likes_count = MAX(0, likes_count - 1) WHERE id = ?`).bind(commentId),
    ]);
    return json({ liked: false }, 200, corsHeaders);
  }

  const batch = [
    env.DB.prepare(`INSERT INTO comment_likes (user_id, comment_id, created_at) VALUES (?, ?, ?)`)
      .bind(currentUser.id, commentId, Date.now()),
    env.DB.prepare(`UPDATE comments SET likes_count = likes_count + 1 WHERE id = ?`).bind(commentId),
  ];

  if (comment.user_id !== currentUser.id) {
    batch.push(
      env.DB.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at)
         VALUES (?, ?, ?, 'comment_like', ?, ?, ?)`
      ).bind(crypto.randomUUID(), comment.user_id, currentUser.id, comment.post_id, 'liked your comment.', Date.now())
    );
  }

  await env.DB.batch(batch);

  if (comment.user_id !== currentUser.id && ctx && typeof ctx.waitUntil === 'function') {
    const commentPreview = comment.content && String(comment.content).trim()
      ? String(comment.content).trim().slice(0, 120)
      : 'Liked your comment on Orbit.';
    ctx.waitUntil(
      sendPushToUsers(env, [comment.user_id], {
        title: `${currentUser.name} liked your comment`,
        body: commentPreview,
        icon: currentUser.avatar_url || '',
        url: `/#post/${comment.post_id}`,
        tag: `clike-${commentId}`,
      })
    );
  }

  return json({ liked: true }, 200, corsHeaders);
}

async function handleToggleRepost(env, currentUser, postId, corsHeaders) {
  const post = await env.DB.prepare(`SELECT user_id, content, media_url FROM posts WHERE id = ?`).bind(postId).first();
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

async function handleAddComment(env, currentUser, postId, body, corsHeaders, ctx) {
  const content = String(body.content || '').trim().slice(0, 500);
  const mediaUrl = sanitizeStoredMediaUrl(body.media_url || '');
  if (!content && !mediaUrl) return json({ error: 'Comment cannot be empty' }, 400, corsHeaders);

  const post = await env.DB.prepare(`SELECT user_id, content, media_url FROM posts WHERE id = ?`).bind(postId).first();
  if (!post) return json({ error: 'Post not found' }, 404, corsHeaders);

  let parentId = String(body.parent_id || '').trim();
  let replyToId = '';
  let replyToHandle = '';
  let replyToName = '';
  let replyToPreview = '';
  let replyToMedia = '';
  let parentAuthorId = null;

  if (parentId) {
    const parentRow = await env.DB.prepare(
      `SELECT c.id, c.parent_id, c.user_id, c.content, c.media_url, u.handle, u.name
       FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.id = ? AND c.post_id = ? LIMIT 1`
    ).bind(parentId, postId).first();
    if (parentRow) {
      replyToId = parentRow.id;
      replyToHandle = parentRow.handle || '';
      replyToName = parentRow.name || '';
      replyToPreview = parentRow.content
        ? String(parentRow.content).replace(/\s+/g, ' ').trim().slice(0, 90)
        : parentRow.media_url
        ? '[Hình ảnh]'
        : '';
      replyToMedia = parentRow.media_url || '';
      parentAuthorId = parentRow.user_id;
      // Keep thread depth at 1 level (attach replies of replies to the root parent)
      if (parentRow.parent_id) {
        parentId = parentRow.parent_id;
      }
    } else {
      parentId = '';
    }
  }

  const id = crypto.randomUUID();
  const now = Date.now();

  if (body.scheduled_at !== undefined && body.scheduled_at !== null && body.scheduled_at !== '') {
    const scheduledAt = Number(body.scheduled_at);
    if (!Number.isFinite(scheduledAt) || scheduledAt <= now + 30000) {
      return json({ error: 'Scheduled time must be at least 1 minute in the future.' }, 400, corsHeaders);
    }
    if (scheduledAt > now + 366 * 86400000) {
      return json({ error: 'Scheduled time cannot be more than 1 year in the future.' }, 400, corsHeaders);
    }
    const timezone = String(body.timezone || 'UTC').trim().slice(0, 80) || 'UTC';
    const roundedAt = Math.round(scheduledAt);
    await env.DB.prepare(
      `INSERT INTO scheduled_posts (id, user_id, content, media_url, media_type, visibility, is_nsfw, quote_post_id, scheduled_at, timezone, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).bind(id, currentUser.id, content, storedMediaUrl, mediaType, visibility, isNsfw, quotePostId, roundedAt, timezone, now, now).run();

    return json(
      {
        scheduled: true,
        scheduled_post: serializeScheduledPost({
          id,
          content,
          media_url: storedMediaUrl,
          media_type: mediaType,
          visibility,
          is_nsfw: isNsfw,
          quote_post_id: quotePostId,
          scheduled_at: roundedAt,
          timezone,
          status: 'pending',
          created_at: now,
          updated_at: now,
        }),
      },
      201,
      corsHeaders
    );
  }
  const batch = [
    env.DB.prepare(
      `INSERT INTO comments (id, post_id, user_id, parent_id, reply_to_id, reply_to_handle, reply_to_name, reply_to_preview, reply_to_media, content, media_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, postId, currentUser.id, parentId, replyToId, replyToHandle, replyToName, replyToPreview, replyToMedia, content, mediaUrl, now),
    env.DB.prepare(`UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?`).bind(postId),
  ];

  const pushTargets = [];

  const wsNotifs = [];
  if (parentAuthorId && parentAuthorId !== currentUser.id) {
    const replyNotifId = crypto.randomUUID();
    batch.push(
      env.DB.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, post_id, comment_id, message, created_at) VALUES (?, ?, ?, 'reply', ?, ?, ?, ?)`
      ).bind(replyNotifId, parentAuthorId, currentUser.id, postId, id, 'replied to your comment.', now)
    );
    wsNotifs.push({
      targetUserId: parentAuthorId,
      notification: {
        id: replyNotifId,
        type: 'reply',
        post_id: postId,
        comment_id: id,
        message: 'replied to your comment.',
        post_content: post.content || '',
        post_media_url: post.media_url || '',
        actor_handle: currentUser.handle,
        actor_name: currentUser.name,
        actor_avatar: currentUser.avatar_url || DEFAULT_AVATAR_URL,
        is_read: false,
        created_at: now,
      },
    });
    pushTargets.push({
      userIds: [parentAuthorId],
      payload: {
        title: `${currentUser.name} replied to your comment`,
        body: content ? content.slice(0, 120) : 'Đã gửi một hình ảnh',
        icon: currentUser.avatar_url || '',
        url: `/#post/${postId}?comment=${encodeURIComponent(id)}`,
        tag: `reply-${postId}`,
      },
    });
  }

  if (post.user_id !== currentUser.id && post.user_id !== parentAuthorId) {
    const commentNotifId = crypto.randomUUID();
    batch.push(
      env.DB.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, post_id, comment_id, message, created_at) VALUES (?, ?, ?, 'comment', ?, ?, ?, ?)`
      ).bind(commentNotifId, post.user_id, currentUser.id, postId, id, 'commented on your post.', now)
    );
    wsNotifs.push({
      targetUserId: post.user_id,
      notification: {
        id: commentNotifId,
        type: 'comment',
        post_id: postId,
        comment_id: id,
        message: 'commented on your post.',
        post_content: post.content || '',
        post_media_url: post.media_url || '',
        actor_handle: currentUser.handle,
        actor_name: currentUser.name,
        actor_avatar: currentUser.avatar_url || DEFAULT_AVATAR_URL,
        is_read: false,
        created_at: now,
      },
    });
    pushTargets.push({
      userIds: [post.user_id],
      payload: {
        title: `${currentUser.name} commented on your post`,
        body: content ? content.slice(0, 120) : 'Đã gửi một hình ảnh',
        icon: currentUser.avatar_url || '',
        url: `/#post/${postId}?comment=${encodeURIComponent(id)}`,
        tag: `comment-${postId}`,
      },
    });
  }

  await env.DB.batch(batch);
  for (const wn of wsNotifs) {
    emitToUserSocket(env, wn.targetUserId, { type: 'notification', notification: wn.notification, server_ts: now }, ctx);
  }

  if (pushTargets.length && ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(
      Promise.allSettled(pushTargets.map((t) => sendPushToUsers(env, t.userIds, t.payload)))
    );
  }

  const alreadyNotified = [post.user_id, parentAuthorId].filter(Boolean);
  const mentionTask = notifyMentionedUsers(env, currentUser, content, postId, 'comment', alreadyNotified, ctx);
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(mentionTask);

  return json(
    {
      comment: {
        id,
        parent_id: parentId,
        reply_to_id: replyToId,
        reply_to_handle: replyToHandle,
        reply_to_name: replyToName,
        reply_to_preview: replyToPreview,
        reply_to_media: replyToMedia,
        content,
        media_url: mediaUrl,
        created_at: now,
        user: {
          handle: currentUser.handle,
          name: currentUser.name,
          avatar_url: currentUser.avatar_url,
          is_verified: Number(currentUser.is_verified || 0),
          badge_country: currentUser.badge_country || '',
          badge_org_name: currentUser.badge_org_name || '',
          badge_org_icon: currentUser.badge_org_icon || '',
        },
      },
    },
    201,
    corsHeaders
  );
}

async function handleDeleteComment(env, currentUser, commentId, corsHeaders) {
  const comment = await env.DB.prepare(
    `SELECT c.id, c.post_id, c.user_id, p.user_id AS post_user_id
     FROM comments c
     JOIN posts p ON p.id = c.post_id
     WHERE c.id = ? LIMIT 1`
  ).bind(commentId).first();
  if (!comment) return json({ error: 'Comment not found' }, 404, corsHeaders);

  if (comment.user_id !== currentUser.id && comment.post_user_id !== currentUser.id) {
    return json({ error: 'Forbidden' }, 403, corsHeaders);
  }

  const repliesRes = await env.DB.prepare(
    `SELECT id FROM comments WHERE parent_id = ?`
  ).bind(commentId).all();
  const idsToDelete = [commentId, ...(repliesRes.results || []).map((r) => r.id)];
  const placeholders = idsToDelete.map(() => '?').join(',');
  const deletedCount = idsToDelete.length;

  await env.DB.batch([
    env.DB.prepare(`DELETE FROM comment_likes WHERE comment_id IN (${placeholders})`).bind(...idsToDelete),
    env.DB.prepare(`DELETE FROM comments WHERE id IN (${placeholders})`).bind(...idsToDelete),
    env.DB.prepare(`UPDATE posts SET comments_count = MAX(0, comments_count - ?) WHERE id = ?`).bind(deletedCount, comment.post_id),
  ]);

  return json({ deleted: true, deleted_ids: idsToDelete, deleted_count: deletedCount }, 200, corsHeaders);
}

// ============================================================================
// User Profile, Follow & Block
// ============================================================================
async function handleGetUserProfile(env, currentUser, handle, limit, offset, corsHeaders, tab = 'all') {
  const rawUser = await env.DB.prepare(
    `SELECT u.*
     FROM users u
     LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
     WHERE LOWER(u.handle) = LOWER(?) OR LOWER(op.custom_handle) = LOWER(?)
     LIMIT 1`
  ).bind(handle, handle).first();
  if (!rawUser) return json({ error: 'User not found' }, 404, corsHeaders);
  const user = await mergeOrbitProfile(env, rawUser);

  const viewerId = currentUser ? currentUser.id : -1;
  const fetchLimit = limit + 1;

  let results = [];
  let hasMore = false;
  if (tab === 'all' || tab === 'posts') {
    const postsRes = await env.DB.prepare(
      `SELECT p.*, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              COALESCE(NULLIF(op.bio, ''), u.bio) AS bio,
              EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
              EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me
       FROM posts p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE p.user_id = ?
         AND (
           p.visibility = 'public'
           OR p.user_id = ?
           OR (
             p.visibility IN ('friends', 'followers')
             AND (? > 0)
             AND EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
             AND (
               p.visibility = 'followers'
               OR EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
             )
           )
         )
       ORDER BY p.is_pinned DESC, p.created_at DESC LIMIT ? OFFSET ?`
    ).bind(viewerId, viewerId, user.id, viewerId, viewerId, viewerId, viewerId, fetchLimit, offset).all();
    const rawPosts = postsRes.results || [];
    hasMore = rawPosts.length > limit;
    results = rawPosts.slice(0, limit);
  }

  let repostRows = [];
  let repostsHasMore = false;
  if ((tab === 'all' && offset === 0) || tab === 'reposts') {
    const repostsOffset = tab === 'reposts' ? offset : 0;
    const repostsRes = await env.DB.prepare(
      `SELECT p.*, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              COALESCE(NULLIF(op.bio, ''), u.bio) AS bio,
              EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
              EXISTS(SELECT 1 FROM reposts r2 WHERE r2.post_id = p.id AND r2.user_id = ?) AS reposted_by_me
       FROM reposts rp
       JOIN posts p ON p.id = rp.post_id
       JOIN users u ON u.id = p.user_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE rp.user_id = ?
         AND (
           p.visibility = 'public'
           OR p.user_id = ?
           OR (
             p.visibility IN ('friends', 'followers')
             AND (? > 0)
             AND EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
             AND (
               p.visibility = 'followers'
               OR EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
             )
           )
         )
       ORDER BY rp.created_at DESC LIMIT ? OFFSET ?`
    ).bind(viewerId, viewerId, user.id, viewerId, viewerId, viewerId, viewerId, fetchLimit, repostsOffset).all();
    const rawReposts = repostsRes.results || [];
    repostsHasMore = rawReposts.length > limit;
    repostRows = rawReposts.slice(0, limit);
  }

  let mediaRows = [];
  let mediaHasMore = false;
  if ((tab === 'all' && offset === 0) || tab === 'media') {
    const mediaOffset = tab === 'media' ? offset : 0;
    const mediaRes = await env.DB.prepare(
      `SELECT p.*, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              COALESCE(NULLIF(op.bio, ''), u.bio) AS bio,
              EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
              EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me
       FROM posts p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE p.user_id = ?
         AND p.media_url != ''
         AND (
           p.visibility = 'public'
           OR p.user_id = ?
           OR (
             p.visibility IN ('friends', 'followers')
             AND (? > 0)
             AND EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
             AND (
               p.visibility = 'followers'
               OR EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
             )
           )
         )
       ORDER BY p.created_at DESC LIMIT ? OFFSET ?`
    ).bind(viewerId, viewerId, user.id, viewerId, viewerId, viewerId, viewerId, fetchLimit, mediaOffset).all();
    const rawMedia = mediaRes.results || [];
    mediaHasMore = rawMedia.length > limit;
    mediaRows = rawMedia.slice(0, limit);
  }

  let isFollowing = false;
  let followNotifyMode = 'all';
  if (currentUser) {
    const f = await env.DB.prepare(`SELECT notify_mode FROM follows WHERE follower_id = ? AND following_id = ?`)
      .bind(currentUser.id, user.id).first();
    isFollowing = Boolean(f);
    if (f && ['all', 'highlights', 'none'].includes(f.notify_mode)) {
      followNotifyMode = f.notify_mode;
    }
  }

  return json(
    {
      user,
      is_following: isFollowing,
      follow_notify_mode: followNotifyMode,
      posts: results.length ? await attachQuotePosts(env, mapPostRows(results), viewerId) : [],
      reposts: repostRows.length ? await attachQuotePosts(env, mapPostRows(repostRows), viewerId) : [],
      media_posts: mediaRows.length ? mapPostRows(mediaRows) : [],
      has_more: hasMore,
      reposts_has_more: repostsHasMore,
      media_has_more: mediaHasMore,
    },
    200,
    corsHeaders
  );
}

async function handleUpdateMe(env, currentUser, body, corsHeaders) {
  const existingCustom = await env.DB.prepare(
    `SELECT display_name, avatar_url, banner_url, bio, custom_handle FROM orbit_user_profiles WHERE user_id = ? LIMIT 1`
  ).bind(currentUser.id).first();

  let nextHandle = currentUser.handle;
  let customHandle = existingCustom?.custom_handle ?? '';
  if (body.handle !== undefined) {
    const requested = String(body.handle || '').replace(/^@+/, '').trim();
    if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(requested)) {
      return json({ error: 'Username phải từ 3–30 ký tự (chữ cái, số, _, ., -).' }, 400, corsHeaders);
    }
    if (/^spac2/i.test(requested)) {
      return json({ error: 'Username bắt đầu bằng "spac2" chỉ được cấp bởi Admin.' }, 403, corsHeaders);
    }
    const reservedHandles = new Set(['admin', 'orbit', 'guest', 'system', 'support', 'moderator', 'root']);
    if (reservedHandles.has(requested.toLowerCase())) {
      return json({ error: 'Username này không khả dụng.' }, 400, corsHeaders);
    }
    const conflict = await env.DB.prepare(
      `SELECT id FROM users WHERE LOWER(handle) = LOWER(?) AND id != ? LIMIT 1`
    ).bind(requested, currentUser.id).first();
    if (conflict) {
      return json({ error: 'Username này đã có người sử dụng.' }, 409, corsHeaders);
    }
    nextHandle = requested;
    customHandle = requested;
  }

  const displayName = body.name !== undefined
    ? String(body.name).trim().slice(0, 60)
    : (existingCustom?.display_name ?? currentUser.name ?? '');
  const avatarUrl = body.avatar_url !== undefined
    ? sanitizeStoredMediaUrl(body.avatar_url)
    : (existingCustom?.avatar_url ?? currentUser.avatar_url ?? '');
  const bannerUrl = body.banner_url !== undefined
    ? sanitizeStoredMediaUrl(body.banner_url)
    : (existingCustom?.banner_url ?? currentUser.banner_url ?? '');
  const bio = body.bio !== undefined
    ? String(body.bio).trim().slice(0, 160)
    : (existingCustom?.bio ?? currentUser.bio ?? '');

  const now = Date.now();
  const batch = [
    env.DB.prepare(
      `INSERT INTO orbit_user_profiles (user_id, display_name, avatar_url, banner_url, bio, custom_handle, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         display_name = excluded.display_name,
         avatar_url = excluded.avatar_url,
         banner_url = excluded.banner_url,
         bio = excluded.bio,
         custom_handle = excluded.custom_handle,
         updated_at = excluded.updated_at`
    ).bind(currentUser.id, displayName, avatarUrl, bannerUrl, bio, customHandle, now),
  ];
  if (nextHandle !== currentUser.handle) {
    batch.push(
      env.DB.prepare(`UPDATE users SET handle = ?, updated_at = ? WHERE id = ?`).bind(nextHandle, now, currentUser.id)
    );
  }
  await env.DB.batch(batch);

  // Clean up replaced R2 avatar/banner objects if they changed
  if (env.MEDIA_BUCKET) {
    const oldUrls = [];
    if (existingCustom?.avatar_url && existingCustom.avatar_url !== avatarUrl) oldUrls.push(existingCustom.avatar_url);
    if (existingCustom?.banner_url && existingCustom.banner_url !== bannerUrl) oldUrls.push(existingCustom.banner_url);
    const oldKeys = oldUrls.map((u) => extractR2Key(u, env)).filter(Boolean);
    if (oldKeys.length) {
      await Promise.allSettled(oldKeys.map((k) => env.MEDIA_BUCKET.delete(k)));
    }
  }

  return json(
    {
      user: {
        ...currentUser,
        handle: nextHandle,
        name: displayName || currentUser.name,
        avatar_url: avatarUrl || currentUser.avatar_url || DEFAULT_AVATAR_URL,
        banner_url: bannerUrl || currentUser.banner_url,
        bio,
      },
    },
    200,
    corsHeaders
  );
}

async function handleToggleFollow(env, currentUser, handle, body, corsHeaders, ctx) {
  const target = await env.DB.prepare(`SELECT id FROM users WHERE LOWER(handle) = LOWER(?) LIMIT 1`).bind(handle).first();
  if (!target) return json({ error: 'User not found' }, 404, corsHeaders);
  if (target.id === currentUser.id) return json({ error: 'Cannot follow yourself' }, 400, corsHeaders);

  const existing = await env.DB.prepare(`SELECT notify_mode FROM follows WHERE follower_id = ? AND following_id = ?`)
    .bind(currentUser.id, target.id).first();

  if (existing) {
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM follows WHERE follower_id = ? AND following_id = ?`).bind(currentUser.id, target.id),
      env.DB.prepare(`UPDATE users SET following_count = MAX(0, following_count - 1) WHERE id = ?`).bind(currentUser.id),
      env.DB.prepare(`UPDATE users SET followers_count = MAX(0, followers_count - 1) WHERE id = ?`).bind(target.id),
    ]);
    return json({ following: false }, 200, corsHeaders);
  }

  const notifyMode = body && ['all', 'highlights', 'none'].includes(body.notify_mode) ? body.notify_mode : 'highlights';

  await env.DB.batch([
    env.DB.prepare(`INSERT INTO follows (follower_id, following_id, notify_mode, created_at) VALUES (?, ?, ?, ?)`)
      .bind(currentUser.id, target.id, notifyMode, Date.now()),
    env.DB.prepare(`UPDATE users SET following_count = following_count + 1 WHERE id = ?`).bind(currentUser.id),
    env.DB.prepare(`UPDATE users SET followers_count = followers_count + 1 WHERE id = ?`).bind(target.id),
    env.DB.prepare(
      `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at) VALUES (?, ?, ?, 'follow', '', ?, ?)`
    ).bind(crypto.randomUUID(), target.id, currentUser.id, 'started following you.', Date.now()),
  ]);

  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(
      sendPushToUsers(env, [target.id], {
        title: `${currentUser.name} started following you`,
        body: `@${currentUser.handle} is now following you on Orbit`,
        icon: currentUser.avatar_url || '',
        url: `/#follow/followers`,
        tag: `follow-${currentUser.id}`,
      })
    );
  }

  return json({ following: true, notify_mode: notifyMode }, 200, corsHeaders);
}

async function handleSetFollowNotify(env, currentUser, handle, body, corsHeaders) {
  const notifyMode = body && ['all', 'highlights', 'none'].includes(body.notify_mode) ? body.notify_mode : null;
  if (!notifyMode) {
    return json({ error: 'Invalid notify_mode. Must be all, highlights, or none.' }, 400, corsHeaders);
  }

  const target = await env.DB.prepare(`SELECT id, handle FROM users WHERE LOWER(handle) = LOWER(?) LIMIT 1`)
    .bind(handle).first();
  if (!target) return json({ error: 'User not found' }, 404, corsHeaders);

  const res = await env.DB.prepare(
    `UPDATE follows SET notify_mode = ? WHERE follower_id = ? AND following_id = ?`
  ).bind(notifyMode, currentUser.id, target.id).run();

  if (!res.meta || res.meta.changes === 0) {
    return json({ error: 'Not following this user' }, 400, corsHeaders);
  }

  return json({ status: 'ok', handle: target.handle, notify_mode: notifyMode }, 200, corsHeaders);
}

async function handleGetUserFollows(env, currentUser, handle, mode, corsHeaders) {
  const target = await env.DB.prepare(`SELECT id, handle, name FROM users WHERE handle = ? LIMIT 1`)
    .bind(handle).first();
  if (!target) return json({ error: 'User not found' }, 404, corsHeaders);

  const query = mode === 'followers'
    ? `SELECT u.id, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              COALESCE(NULLIF(op.bio, ''), u.bio) AS bio
       FROM follows f
       JOIN users u ON u.id = f.follower_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE f.following_id = ?
       ORDER BY f.created_at DESC
       LIMIT 100`
    : `SELECT u.id, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              COALESCE(NULLIF(op.bio, ''), u.bio) AS bio
       FROM follows f
       JOIN users u ON u.id = f.following_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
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
    is_verified: Number(u.is_verified || 0),
    badge_country: u.badge_country || '',
    badge_org_name: u.badge_org_name || '',
    badge_org_icon: u.badge_org_icon || '',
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

// ============================================================================
// Post Reporting & Admin Moderation (/hero/)
// ============================================================================
async function handleReportPost(env, currentUser, postId, body, corsHeaders) {
  const post = await env.DB.prepare(`SELECT id FROM posts WHERE id = ? LIMIT 1`).bind(postId).first();
  if (!post) return json({ error: 'Post not found' }, 404, corsHeaders);

  const reason = String(body.reason || 'Inappropriate content').trim().slice(0, 80);
  const details = String(body.details || '').trim().slice(0, 400);
  const now = Date.now();

  await env.DB.prepare(
    `INSERT INTO post_reports (id, post_id, reporter_id, reason, details, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?)
     ON CONFLICT(post_id, reporter_id) DO UPDATE SET
       reason = excluded.reason,
       details = excluded.details,
       status = 'pending',
       created_at = excluded.created_at`
  ).bind(crypto.randomUUID(), postId, currentUser.id, reason, details, now).run();

  return json({ status: 'reported' }, 201, corsHeaders);
}

// ============================================================================
// @username Mentions Helper
// ============================================================================
function extractMentionHandles(text) {
  const handles = new Set();
  const re = /(?:^|[^a-zA-Z0-9_.-])@([a-zA-Z0-9_.-]{2,40})/g;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    handles.add(m[1].toLowerCase());
    if (handles.size >= 10) break;
  }
  return Array.from(handles);
}

async function notifyMentionedUsers(env, currentUser, text, postId, contextLabel, excludeUserIds = []) {
  const handles = extractMentionHandles(text);
  if (!handles.length) return;

  const placeholders = handles.map(() => '?').join(',');
  const usersRes = await env.DB.prepare(
    `SELECT id, handle FROM users WHERE LOWER(handle) IN (${placeholders})`
  ).bind(...handles).all();

  const allMentioned = (usersRes.results || []).filter((u) => u.id !== currentUser.id);
  if (!allMentioned.length) return;

  // Exclude pairs where either user has blocked the other
  const mIds = allMentioned.map((u) => u.id);
  const bPh = mIds.map(() => '?').join(',');
  const blockRows = await env.DB.prepare(
    `SELECT blocker_id, blocked_id FROM blocks
     WHERE (blocker_id = ? AND blocked_id IN (${bPh}))
        OR (blocked_id = ? AND blocker_id IN (${bPh}))`
  ).bind(currentUser.id, ...mIds, currentUser.id, ...mIds).all().catch(() => ({ results: [] }));
  const blockedSet = new Set();
  for (const b of blockRows.results || []) {
    blockedSet.add(b.blocker_id === currentUser.id ? b.blocked_id : b.blocker_id);
  }
  const safeMentioned = allMentioned.filter((u) => !blockedSet.has(u.id));
  if (!safeMentioned.length) return;

  const now = Date.now();
  const excludedNotif = new Set(excludeUserIds);
  const notifTargets = safeMentioned.filter((u) => !excludedNotif.has(u.id));
  const msg = contextLabel === 'comment' ? 'mentioned you in a comment.' : 'mentioned you in a post.';

  const batch = notifTargets.map((t) =>
    env.DB.prepare(
      `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at)
       VALUES (?, ?, ?, 'mention', ?, ?, ?)`
    ).bind(crypto.randomUUID(), t.id, currentUser.id, postId, msg, now)
  );

  // Automatically share the post into the 1-on-1 chat with each @mentioned user
  if (contextLabel === 'post') {
    for (const t of safeMentioned) {
      batch.push(
        env.DB.prepare(
          `INSERT INTO chat_messages (id, sender_id, receiver_id, content, shared_post_id, media_urls, is_read, created_at)
           VALUES (?, ?, ?, ?, ?, '', 0, ?)`
        ).bind(crypto.randomUUID(), currentUser.id, t.id, 'Đã nhắc đến bạn trong một bài viết', postId, now)
      );
    }
  }

  if (batch.length) {
    await env.DB.batch(batch);
  }

  if (notifTargets.length) {
    await sendPushToUsers(
      env,
      notifTargets.map((t) => t.id),
      {
        title: `${currentUser.name} mentioned you`,
        body: String(text || '').slice(0, 120),
        icon: currentUser.avatar_url || '',
        url: `/#post/${postId}`,
        tag: `mention-${postId}`,
      }
    );
  }
}

