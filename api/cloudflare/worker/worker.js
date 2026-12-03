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

let schemaReadyPromise = null;
const SCHEMA_VERSION = '20261203-streaks-v15';
const DEFAULT_AVATAR_URL = 'https://orbit.spac2.com/media/default-avatar.svg';

async function ensureSchema(env) {
  if (!env.DB) return;
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const verRow = await env.DB.prepare(
        `SELECT value FROM app_settings WHERE key = 'schema_version' LIMIT 1`
      ).first().catch(() => null);
      if (verRow && verRow.value === SCHEMA_VERSION) return;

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
          quote_post_id TEXT DEFAULT '',
          likes_count INTEGER NOT NULL DEFAULT 0,
          comments_count INTEGER NOT NULL DEFAULT 0,
          reposts_count INTEGER NOT NULL DEFAULT 0,
          highlight_notified INTEGER NOT NULL DEFAULT 0,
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
          parent_id TEXT NOT NULL DEFAULT '',
          reply_to_handle TEXT NOT NULL DEFAULT '',
          reply_to_name TEXT NOT NULL DEFAULT '',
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
        `ALTER TABLE users ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0`,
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
        `ALTER TABLE users ADD COLUMN algo_status INTEGER NOT NULL DEFAULT 0`,
      ];
      for (const sql of migrations) {
        await env.DB.prepare(sql).run().catch(() => null);
      }

      await env.DB.prepare(
        `CREATE INDEX IF NOT EXISTS idx_comments_parent ON comments(parent_id, created_at ASC)`
      ).run();
      await env.DB.prepare(
        `CREATE INDEX IF NOT EXISTS idx_chat_receiver_delivered ON chat_messages(receiver_id, is_delivered)`
      ).run();

      await backfillChatStreaksOnce(env);

      await env.DB.prepare(
        `INSERT INTO app_settings (key, value) VALUES ('schema_version', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      ).bind(SCHEMA_VERSION).run().catch(() => null);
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

      // 1-on-1 P2P Call Signaling (D1-backed)
      if (url.pathname === '/api/call/ice' || url.pathname.startsWith('/api/call/room/')) {
        const callAuthPayload = url.pathname === '/api/call/ice' ? await verifySpac2Jwt(request, env) : null;
        const callRes = await handleCallSignalRoute(request, url, env, corsHeaders, callAuthPayload);
        if (callRes) return callRes;
      }

      // Per-Post Open Graph Share Card: GET /p/<postId>
      if (request.method === 'GET' && url.pathname.startsWith('/p/')) {
        const sharePostId = decodeURIComponent(url.pathname.slice('/p/'.length)).replace(/\/+$/, '');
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

      // Resolve Mobile Share Video Links (YouTube, Facebook, TikTok, X)
      if (url.pathname === '/api/video/resolve' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        return await handleResolveVideoUrl(body, corsHeaders);
      }

      // Media Upload to R2
      if (url.pathname === '/api/media/upload' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleMediaUpload(request, url, env, currentUser, corsHeaders);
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
        const chatPartner = (url.searchParams.get('chat_partner') || '').replace(/^@+/, '').trim();
        return await handleRealtimeSync(env, currentUser, since, postId, tab, corsHeaders, chatPartner);
      }

      // Impression Event Tracking
      if (url.pathname === '/api/events/impression' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        return await handleTrackImpressions(request, env, currentUser, body, corsHeaders);
      }

      // Create Post
      if (url.pathname === '/api/posts' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        return await handleCreatePost(env, currentUser, body, corsHeaders, ctx);
      }

      // Post Detail / Delete / Like / Repost / Hide / Report / Comments
      const postMatch = url.pathname.match(/^\/api\/posts\/([^/]+)(?:\/(like|repost|hide|report|comments))?$/);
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

      // Comment Like
      const commentLikeMatch = url.pathname.match(/^\/api\/comments\/([^/]+)\/like$/);
      if (commentLikeMatch && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleToggleCommentLike(env, currentUser, decodeURIComponent(commentLikeMatch[1]), corsHeaders, ctx);
      }

      // Direct Chat (Text + Shared Posts + Encrypted R2 Images, stored in D1)
      if (url.pathname === '/api/chat/media/upload' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleChatMediaUpload(request, env, currentUser, corsHeaders);
      }
      if (url.pathname.startsWith('/api/chat/media/') && request.method === 'GET') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const key = decodeURIComponent(url.pathname.slice('/api/chat/media/'.length));
        return await handleServeEncryptedChatMedia(env, currentUser, key, corsHeaders);
      }
      if (url.pathname === '/api/chat/threads' && request.method === 'GET') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleGetChatThreads(env, currentUser, corsHeaders, ctx);
      }
      const chatThreadActionMatch = url.pathname.match(/^\/api\/chat\/threads\/([^/]+)\/(pin|archive)$/);
      if (chatThreadActionMatch && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleToggleChatThreadPref(
          env,
          currentUser,
          decodeURIComponent(chatThreadActionMatch[1]),
          chatThreadActionMatch[2],
          corsHeaders
        );
      }
      const chatThreadMatch = url.pathname.match(/^\/api\/chat\/threads\/([^/]+)$/);
      if (chatThreadMatch && request.method === 'DELETE') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleDeleteChatThread(env, currentUser, decodeURIComponent(chatThreadMatch[1]), corsHeaders);
      }
      if (url.pathname === '/api/chat/users' && request.method === 'GET') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const q = (url.searchParams.get('q') || '').trim();
        return await handleGetChatUsers(env, currentUser, q, corsHeaders);
      }
      if (url.pathname === '/api/chat/messages' && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        return await handleSendChatMessage(env, currentUser, body, corsHeaders, ctx);
      }
      const chatLikeMatch = url.pathname.match(/^\/api\/chat\/messages\/([^/]+)\/like$/);
      if (chatLikeMatch && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const body = await request.json().catch(() => ({}));
        return await handleToggleChatMessageLike(env, currentUser, decodeURIComponent(chatLikeMatch[1]), body, corsHeaders);
      }
      const chatPinMatch = url.pathname.match(/^\/api\/chat\/messages\/([^/]+)\/pin$/);
      if (chatPinMatch && request.method === 'POST') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleToggleChatMessagePin(env, currentUser, decodeURIComponent(chatPinMatch[1]), corsHeaders);
      }
      const chatUserMatch = url.pathname.match(/^\/api\/chat\/messages\/([^/]+)$/);
      if (chatUserMatch && request.method === 'GET') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        const limit = Math.min(30, Math.max(1, Number(url.searchParams.get('limit') || 20)));
        const before = Math.max(0, Number(url.searchParams.get('before') || 0));
        return await handleGetChatMessages(env, currentUser, decodeURIComponent(chatUserMatch[1]), limit, before, corsHeaders, ctx);
      }
      if (chatUserMatch && request.method === 'DELETE') {
        if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
        return await handleDeleteChatMessage(env, currentUser, decodeURIComponent(chatUserMatch[1]), corsHeaders);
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
          return await handleGetUserProfile(env, currentUser, handle, limit, offset, corsHeaders);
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
                  COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS actor_avatar
           FROM notifications n
           JOIN users u ON u.id = n.actor_id
           LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
           WHERE n.user_id = ?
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

      // Admin Routes (/hero/)
      if (url.pathname.startsWith('/api/admin/')) {
        if (!isAdminAuthorized(request, env, currentUser)) {
          return json({ error: 'Admin access denied' }, 403, corsHeaders);
        }
        if (url.pathname === '/api/admin/stats' && request.method === 'GET') {
          return await handleAdminStats(env, corsHeaders);
        }
        if (url.pathname === '/api/admin/posts' && request.method === 'GET') {
          const q = (url.searchParams.get('q') || '').trim();
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 30)));
          const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
          return await handleAdminListPosts(env, q, limit, offset, corsHeaders);
        }
        const adminPostMatch = url.pathname.match(/^\/api\/admin\/posts\/([^/]+)$/);
        if (adminPostMatch && request.method === 'DELETE') {
          return await handleAdminDeletePost(env, decodeURIComponent(adminPostMatch[1]), corsHeaders);
        }
        const adminPostAlgoMatch = url.pathname.match(/^\/api\/admin\/posts\/([^/]+)\/algo$/);
        if (adminPostAlgoMatch && request.method === 'POST') {
          const body = await request.json().catch(() => ({}));
          return await handleAdminSetPostAlgo(env, decodeURIComponent(adminPostAlgoMatch[1]), body, corsHeaders);
        }
        if (url.pathname === '/api/admin/reports' && request.method === 'GET') {
          const status = url.searchParams.get('status') || 'pending';
          return await handleAdminListReports(env, status, corsHeaders);
        }
        const adminReportMatch = url.pathname.match(/^\/api\/admin\/reports\/([^/]+)\/resolve$/);
        if (adminReportMatch && request.method === 'POST') {
          const body = await request.json().catch(() => ({}));
          return await handleAdminResolveReport(env, currentUser, decodeURIComponent(adminReportMatch[1]), body, corsHeaders);
        }
        if (url.pathname === '/api/admin/users' && request.method === 'GET') {
          const q = (url.searchParams.get('q') || '').trim();
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 30)));
          const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
          return await handleAdminListUsers(env, q, limit, offset, corsHeaders);
        }
        const adminVerifyMatch = url.pathname.match(/^\/api\/admin\/users\/([^/]+)\/verify$/);
        if (adminVerifyMatch && request.method === 'POST') {
          const body = await request.json().catch(() => ({}));
          return await handleAdminVerifyUser(env, decodeURIComponent(adminVerifyMatch[1]), body, corsHeaders);
        }
        const adminUserAlgoMatch = url.pathname.match(/^\/api\/admin\/users\/([^/]+)\/algo$/);
        if (adminUserAlgoMatch && request.method === 'POST') {
          const body = await request.json().catch(() => ({}));
          return await handleAdminSetUserAlgo(env, decodeURIComponent(adminUserAlgoMatch[1]), body, corsHeaders);
        }
      }

      return json({ error: 'Not Found' }, 404, corsHeaders);
    } catch (err) {
      return json({ error: err.message || 'Internal Server Error' }, 500, corsHeaders);
    }
  },
};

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

function escapeSqlLike(str) {
  return String(str || '').replace(/[\\%_]/g, '\\$&');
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
              u.is_verified,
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
              u.is_verified,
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
    is_verified: Boolean(u.is_verified),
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
function buildCorsHeaders(request, env) {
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

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
      ...extraHeaders,
    },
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
async function mergeOrbitProfile(env, user) {
  if (!user) return null;
  const baseUser = {
    ...user,
    avatar_url: user.avatar_url || DEFAULT_AVATAR_URL,
    is_verified: Boolean(user.is_verified),
  };
  const custom = await env.DB.prepare(
    `SELECT display_name, avatar_url, banner_url, bio, custom_handle FROM orbit_user_profiles WHERE user_id = ? LIMIT 1`
  ).bind(user.id).first();
  if (!custom) return baseUser;
  return {
    ...baseUser,
    handle: custom.custom_handle || user.handle,
    name: custom.display_name || user.name,
    avatar_url: custom.avatar_url || user.avatar_url || DEFAULT_AVATAR_URL,
    banner_url: custom.banner_url || user.banner_url,
    bio: custom.bio !== '' ? custom.bio : user.bio,
  };
}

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

const SAFE_MEDIA_MIME_EXT = {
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

const SAFE_CHAT_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

function sanitizeStoredMediaUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^\/[^/]/.test(s) || /^media\//i.test(s)) return s;
  return '';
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

  const mime = String(file.type || '').toLowerCase().split(';')[0].trim();
  const ext = SAFE_MEDIA_MIME_EXT[mime];
  if (!ext) {
    return json({ error: 'Unsupported media file type' }, 400, corsHeaders);
  }

  const rawFolder = String(formData.get('folder') || 'orbit').trim().toLowerCase();
  const folder = rawFolder === 'avatar' ? 'avatar' : rawFolder === 'banner' ? 'banner' : 'orbit';
  const key = `${folder}/${currentUser.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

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
        avatar_url: r.avatar_url,
        bio: r.bio,
        is_verified: Boolean(r.is_verified),
      },
    };
  });
}

async function attachQuotePosts(env, posts, viewerId = -1) {
  if (!Array.isArray(posts) || !posts.length) return posts;
  const quoteIds = [...new Set(posts.map((p) => p.quote_post_id).filter(Boolean))];
  if (!quoteIds.length) return posts;

  const placeholders = quoteIds.map(() => '?').join(',');
  const res = await env.DB.prepare(
    `SELECT p.*, u.handle, u.is_verified,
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
               EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
               AND EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
             )
           )
         )
         OR (p.visibility = 'private' AND p.user_id = ?)
       )`
  ).bind(...quoteIds, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId).all();

  const mapped = mapPostRows(res.results || []);
  const quoteMap = new Map(mapped.map((q) => [q.id, q]));
  for (const p of posts) {
    if (p.quote_post_id) {
      p.quoted_post = quoteMap.get(p.quote_post_id) || null;
    }
  }
  return posts;
}

async function handleGetFeed(request, env, currentUser, tab, limit, offset, seed, excludeIds, corsHeaders) {
  const viewerId = currentUser ? currentUser.id : -1;

  if (tab === 'foryou') {
    return await handleGetForYouFeed(request, env, currentUser, limit, offset, seed, excludeIds, corsHeaders);
  }

  let sql;
  let params;
  const fetchLimit = limit + 1;

  if (tab === 'following' && currentUser) {
    sql = `
      SELECT p.*, u.handle, u.is_verified,
             COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
             COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
             COALESCE(NULLIF(op.bio, ''), u.bio) AS bio,
             EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
             EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me
      FROM posts p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
      WHERE (p.user_id = ? OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?))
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
                EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
                AND EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
              )
            )
          )
        )
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?
    `;
    params = [viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, fetchLimit, offset];
  } else {
    sql = `
      SELECT p.*, u.handle, u.is_verified,
             COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
             COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
             COALESCE(NULLIF(op.bio, ''), u.bio) AS bio,
             EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
             EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me
      FROM posts p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
      WHERE p.visibility = 'public'
        AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
        AND p.id NOT IN (SELECT post_id FROM hidden_posts WHERE user_id = ?)
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?
    `;
    params = [viewerId, viewerId, viewerId, viewerId, fetchLimit, offset];
  }

  const rows = await env.DB.prepare(sql).bind(...params).all();
  const results = rows.results || [];
  const hasMore = results.length > limit;
  const posts = await attachQuotePosts(env, mapPostRows(results.slice(0, limit)), viewerId);
  return json({ posts, has_more: hasMore }, 200, corsHeaders);
}

function hashSeedToUnit(seedStr, postId) {
  const input = `${seedStr}:${postId}`;
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

async function handleGetForYouFeed(request, env, currentUser, limit, offset, seed, excludeIds, corsHeaders) {
  const excludeSet = new Set(Array.isArray(excludeIds) ? excludeIds : []);
  const viewerId = currentUser ? currentUser.id : -1;
  const ip = request.headers.get('CF-Connecting-IP') || 'anon';
  const viewerKey = currentUser ? `u:${currentUser.id}` : `ip:${ip}`;
  const now = Date.now();
  const thirtyDaysAgo = now - 30 * 24 * 3600 * 1000;

  // 1. Fetch candidate pool excluding blocked users & hidden posts
  const candidatesRes = await env.DB.prepare(
    `SELECT p.*, u.handle, u.is_verified, COALESCE(u.algo_status, 0) AS author_algo_status,
            COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
            COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
            COALESCE(NULLIF(op.bio, ''), u.bio) AS bio,
            EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
            EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me,
            EXISTS(SELECT 1 FROM post_impressions pi WHERE pi.post_id = p.id AND pi.viewer_key = ?) AS seen_by_me,
            (SELECT COUNT(*) FROM post_impressions pi WHERE pi.post_id = p.id) AS impressions_count
     FROM posts p
     JOIN users u ON u.id = p.user_id
     LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
     WHERE (
       p.visibility = 'public'
       OR (
         p.visibility IN ('friends', 'followers')
         AND (? > 0)
         AND (
           p.user_id = ?
           OR (
             EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
             AND EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
           )
         )
       )
     )
       AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
       AND p.id NOT IN (SELECT post_id FROM hidden_posts WHERE user_id = ?)
     ORDER BY p.created_at DESC
     LIMIT 150`
  ).bind(viewerId, viewerId, viewerKey, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId).all();

  const candidates = candidatesRes.results || [];
  if (!candidates.length) {
    return json({ posts: [], has_more: false }, 200, corsHeaders);
  }

  // 2. Relationship signals: following (1.0) & active reply/repost in last 30 days (0.5)
  const followingIds = new Set();
  const interacted30dIds = new Set();

  if (currentUser) {
    try {
      const [followRows, interactRows] = await Promise.all([
        env.DB.prepare(`SELECT following_id FROM follows WHERE follower_id = ?`).bind(currentUser.id).all(),
        env.DB.prepare(
          `SELECT DISTINCT p.user_id AS author_id
           FROM comments c JOIN posts p ON p.id = c.post_id
           WHERE c.user_id = ? AND c.created_at >= ?
           UNION
           SELECT DISTINCT p.user_id AS author_id
           FROM reposts r JOIN posts p ON p.id = r.post_id
           WHERE r.user_id = ? AND r.created_at >= ?`
        ).bind(currentUser.id, thirtyDaysAgo, currentUser.id, thirtyDaysAgo).all(),
      ]);
      (followRows.results || []).forEach((r) => followingIds.add(r.following_id));
      (interactRows.results || []).forEach((r) => interacted30dIds.add(r.author_id));
    } catch {
      // Fallback gracefully without relationship boost
    }
  }

  // 3. Unique engaged users per candidate post (chunked to stay within D1's 100-param limit)
  const postIds = candidates.map((c) => c.id);
  const engagedMap = new Map();
  let totalEngaged = 0;
  let totalImpressions = 0;

  try {
    const CHUNK_SIZE = 30; // 30 * 3 = 90 bound params <= 100 D1 limit
    const chunkPromises = [];
    for (let i = 0; i < postIds.length; i += CHUNK_SIZE) {
      const chunk = postIds.slice(i, i + CHUNK_SIZE);
      const placeholders = chunk.map(() => '?').join(',');
      chunkPromises.push(
        env.DB.prepare(
          `SELECT post_id, COUNT(DISTINCT user_id) AS engaged_users FROM (
             SELECT post_id, user_id FROM likes WHERE post_id IN (${placeholders})
             UNION ALL
             SELECT post_id, user_id FROM comments WHERE post_id IN (${placeholders})
             UNION ALL
             SELECT post_id, user_id FROM reposts WHERE post_id IN (${placeholders})
           ) GROUP BY post_id`
        ).bind(...chunk, ...chunk, ...chunk).all()
      );
    }
    const chunkResults = await Promise.all(chunkPromises);
    for (const res of chunkResults) {
      for (const row of res.results || []) {
        engagedMap.set(row.post_id, row.engaged_users || 0);
        totalEngaged += row.engaged_users || 0;
      }
    }
  } catch {
    // Fallback gracefully using post counts on candidate rows
    for (const c of candidates) {
      const approx = (c.likes_count || 0) + (c.comments_count || 0) + (c.reposts_count || 0);
      engagedMap.set(c.id, approx);
      totalEngaged += approx;
    }
  }
  for (const c of candidates) {
    totalImpressions += c.impressions_count || 0;
  }
  const orbitAvgRate = totalImpressions > 0 ? Math.min(1, totalEngaged / totalImpressions) : 0.05;

  // 4. Compute raw smoothed engagement rates for percentile ranking
  const enriched = candidates.map((c) => {
    const ageHours = Math.max(0, (now - Number(c.created_at)) / 3600000);
    const recency = Math.pow(2, -ageHours / 12);
    const relationship = followingIds.has(c.user_id)
      ? 1.0
      : interacted30dIds.has(c.user_id)
      ? 0.5
      : 0.0;
    const impressions = c.impressions_count || 0;
    const engaged = engagedMap.get(c.id) || 0;
    const smoothedRate = (engaged + 20 * orbitAvgRate) / (impressions + 20);
    return { row: c, ageHours, impressions, recency, relationship, smoothedRate };
  });

  // Convert smoothedRate to percentile rank (0..1)
  const sortedRates = [...enriched].sort((a, b) => a.smoothedRate - b.smoothedRate);
  const n = sortedRates.length;
  for (let i = 0; i < n; i++) {
    sortedRates[i].feedback = n === 1 ? 0.5 : i / (n - 1);
  }

  // Final score = 0.50 * recency + 0.30 * relationship + 0.20 * feedback + seeded variety + admin algo boost/restrict - seen/exclude rotation
  for (const item of enriched) {
    const baseScore = 0.50 * item.recency + 0.30 * item.relationship + 0.20 * item.feedback;
    const jitter = hashSeedToUnit(seed, item.row.id);
    const seenPenalty = item.row.seen_by_me ? 0.25 : 0;
    const excludePenalty = excludeSet.has(item.row.id) ? 0.75 : 0;
    const postAlgo = Number(item.row.algo_status || 0);
    const authorAlgo = Number(item.row.author_algo_status || 0);
    const algoDelta =
      (postAlgo === 1 ? 1.5 : postAlgo === -1 ? -2.0 : 0) +
      (authorAlgo === 1 ? 0.9 : authorAlgo === -1 ? -1.8 : 0);
    item.jitter = jitter;
    item.score = baseScore + 0.45 * jitter + algoDelta - seenPenalty - excludePenalty;
  }

  // Sort main pool & exploration pool (new, low-impression posts from unknown authors, excluding restricted items)
  const mainPool = [...enriched].sort((a, b) => b.score - a.score);
  const explorePool = [...enriched]
    .filter((item) => item.relationship === 0 && item.ageHours <= 72 && item.impressions < 25 && Number(item.row.algo_status || 0) >= 0 && Number(item.row.author_algo_status || 0) >= 0)
    .sort((a, b) => (excludeSet.has(a.row.id) ? 1 : 0) - (excludeSet.has(b.row.id) ? 1 : 0) || (a.row.seen_by_me ? 1 : 0) - (b.row.seen_by_me ? 1 : 0) || b.jitter - a.jitter);

  // Build ordered list: 2 exploration slots per 20 posts + avoid consecutive same-author posts
  const ordered = [];
  const usedIds = new Set();
  const exploreSlots = new Set([5, 14]); // 2 slots per 20-post block

  const pickNextFromPool = (pool, lastAuthorId) => {
    let fallback = null;
    for (const item of pool) {
      if (usedIds.has(item.row.id)) continue;
      if (item.row.user_id !== lastAuthorId) return item;
      if (!fallback) fallback = item;
    }
    return fallback;
  };

  while (ordered.length < candidates.length) {
    const posInBlock = ordered.length % 20;
    const lastAuthorId = ordered.length ? ordered[ordered.length - 1].user_id : -1;
    let picked = null;
    if (exploreSlots.has(posInBlock)) {
      picked = pickNextFromPool(explorePool, lastAuthorId);
    }
    if (!picked) {
      picked = pickNextFromPool(mainPool, lastAuthorId);
    }
    if (!picked) break;
    usedIds.add(picked.row.id);
    ordered.push(picked.row);
  }

  const pageRows = ordered.slice(offset, offset + limit);
  const hasMore = offset + limit < ordered.length;
  const posts = await attachQuotePosts(env, mapPostRows(pageRows), viewerId);
  return json({ posts, has_more: hasMore }, 200, corsHeaders);
}

async function handleTrackImpressions(request, env, currentUser, body, corsHeaders) {
  const postIds = Array.isArray(body.post_ids)
    ? body.post_ids.map((id) => String(id || '').trim()).filter(Boolean).slice(0, 30)
    : [];
  if (!postIds.length) return json({ recorded: 0 }, 200, corsHeaders);

  const ip = request.headers.get('CF-Connecting-IP') || 'anon';
  const viewerKey = currentUser ? `u:${currentUser.id}` : `ip:${ip}`;
  const now = Date.now();

  await env.DB.batch(
    postIds.map((pid) =>
      env.DB.prepare(
        `INSERT OR IGNORE INTO post_impressions (post_id, viewer_key, created_at)
         SELECT id, ?, ? FROM posts WHERE id = ?`
      ).bind(viewerKey, now, pid)
    )
  );
  return json({ recorded: postIds.length }, 200, corsHeaders);
}

async function handleRealtimeSync(env, currentUser, since, postId, tab, corsHeaders, chatPartner = '') {
  const viewerId = currentUser ? currentUser.id : -1;
  const serverTs = Date.now();
  const safeSince = since > 0 ? since : serverTs - 10000;

  let newPostsSql;
  let newPostsParams;
  if (tab === 'following' && currentUser) {
    newPostsSql = `
      SELECT p.*, u.handle, u.is_verified,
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
                EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
                AND EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
              )
            )
          )
        )
      ORDER BY p.created_at DESC LIMIT 20
    `;
    newPostsParams = [viewerId, viewerId, safeSince, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId];
  } else {
    newPostsSql = `
      SELECT p.*, u.handle, u.is_verified,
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

  const promises = [
    env.DB.prepare(newPostsSql).bind(...newPostsParams).all(),
  ];

  if (postId) {
    promises.push(
      env.DB.prepare(
        `SELECT c.id, c.post_id, c.parent_id, c.reply_to_handle, c.reply_to_name, c.content, c.likes_count, c.created_at,
                u.handle, u.is_verified,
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
                COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS actor_avatar
         FROM notifications n
         JOIN users u ON u.id = n.actor_id
         LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
         WHERE n.user_id = ? AND n.created_at > ?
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
  if (currentUser) {
    try {
      const nowMs = Date.now();
      await env.DB.batch([
        env.DB.prepare(`UPDATE users SET last_active_at = ? WHERE id = ?`).bind(nowMs, currentUser.id),
        env.DB.prepare(
          `UPDATE chat_messages SET is_delivered = 1, delivered_at = ? WHERE receiver_id = ? AND is_delivered = 0`
        ).bind(nowMs, currentUser.id),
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
           ORDER BY m.created_at ASC LIMIT 20`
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
               WHERE (m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?)
               ORDER BY m.created_at DESC LIMIT 20`
            ).bind(currentUser.id, partnerRow.id, partnerRow.id, currentUser.id).all()
          );
        }
      }

      const [unreadRow, chatRows, receiptRows] = await Promise.all(chatQueries);
      unreadChatCount = Number(unreadRow?.cnt || 0);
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
        (chatRows.results || []).map((m) => {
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
            sender_verified: Boolean(m.sender_verified),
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
        reply_to_handle: c.reply_to_handle || '',
        reply_to_name: c.reply_to_name || '',
        content: c.content,
        likes_count: c.likes_count || 0,
        liked_by_me: Boolean(c.liked_by_me),
        created_at: c.created_at,
        user: { handle: c.handle, name: c.name, avatar_url: c.avatar_url, is_verified: Boolean(c.is_verified) },
      })),
      new_notifications: notifsRes.results || [],
      unread_chat_count: unreadChatCount,
      new_chat_messages: newChatMessages,
      chat_receipts: chatReceipts,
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
  const content = String(body.content || '').trim().slice(0, 5000);
  const rawUrls = Array.isArray(body.media_urls)
    ? body.media_urls.map((u) => sanitizeStoredMediaUrl(u)).filter(Boolean)
    : [];
  const singleUrl = sanitizeStoredMediaUrl(body.media_url);
  const mediaUrls = rawUrls.length ? rawUrls : (singleUrl ? [singleUrl] : []);
  const storedMediaUrl = mediaUrls.length > 1 ? JSON.stringify(mediaUrls) : (mediaUrls[0] || '');
  const mediaType = String(body.media_type || (mediaUrls.length ? 'image' : '')).trim();
  if (mediaType === 'video_embed' && (!mediaUrls[0] || !isSupportedVideoEmbedUrl(mediaUrls[0]))) {
    return json({ error: 'Only YouTube, Facebook, TikTok, and X video links are supported.' }, 400, corsHeaders);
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

async function handleServePostOpenGraph(env, postId) {
  const targetAppUrl = `https://orbit.spac2.com/#post/${encodeURIComponent(postId)}`;
  const shareUrl = `https://api.orbit.spac2.com/p/${encodeURIComponent(postId)}`;
  const defaultImage = 'https://orbit.spac2.com/media/thum.png?v=7';

  let ogTitle = 'Spac2 Orbit — Share every moment';
  let ogDesc = 'Connect fast, share photos, posts, and ideas across the Spac2 ecosystem.';
  let ogImage = defaultImage;

  try {
    const row = await env.DB.prepare(
      `SELECT p.id, p.content, p.media_url, p.media_type, p.visibility, p.is_nsfw,
              u.handle, COALESCE(NULLIF(op.display_name, ''), u.name) AS name
       FROM posts p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE p.id = ? LIMIT 1`
    ).bind(postId).first();

    if (row && row.visibility === 'public') {
      const authorName = row.name || row.handle || 'Spac2 User';
      ogTitle = `${authorName} (@${row.handle}) on Spac2 Orbit`;

      const rawText = String(row.content || '').replace(/\s+/g, ' ').trim();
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
      }
    }
  } catch {
    // Fallback to default OG tags on error
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeOgHtml(ogTitle)}</title>
  <meta name="description" content="${escapeOgHtml(ogDesc)}" />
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
  <link rel="canonical" href="${escapeOgHtml(targetAppUrl)}" />
  <meta http-equiv="refresh" content="0;url=${escapeOgHtml(targetAppUrl)}" />
  <script>window.location.replace(${JSON.stringify(targetAppUrl)});</script>
</head>
<body style="font-family:sans-serif;padding:24px;color:#0f1419;">
  <p>Opening post on <a href="${escapeOgHtml(targetAppUrl)}">Spac2 Orbit</a>...</p>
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
      `SELECT u.handle, u.is_verified, u.followers_count, u.posts_count,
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
  const shareUrl = `https://api.orbit.spac2.com/u/${encodeURIComponent(resolvedHandle)}`;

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
  <script>window.location.replace(${JSON.stringify(targetAppUrl)});</script>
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
    `SELECT c.id, c.post_id, c.parent_id, c.reply_to_handle, c.reply_to_name, c.content, c.likes_count, c.created_at,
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
    reply_to_handle: c.reply_to_handle || '',
    reply_to_name: c.reply_to_name || '',
    content: c.content,
    likes_count: c.likes_count || 0,
    liked_by_me: Boolean(c.liked_by_me),
    created_at: c.created_at,
    user: { handle: c.handle, name: c.name, avatar_url: c.avatar_url, is_verified: Boolean(c.is_verified) },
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

async function handleToggleLike(env, currentUser, postId, corsHeaders, ctx) {
  const post = await env.DB.prepare(
    `SELECT p.user_id, p.content, p.visibility, p.likes_count, p.highlight_notified,
            COALESCE(NULLIF(op.display_name, ''), u.name) AS author_name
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
    ctx.waitUntil(
      sendPushToUsers(env, [post.user_id], {
        title: `${currentUser.name} liked your post`,
        body: 'Tap to view on Spac2 Orbit',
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
  const comment = await env.DB.prepare(`SELECT id, post_id, user_id FROM comments WHERE id = ? LIMIT 1`)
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
    ctx.waitUntil(
      sendPushToUsers(env, [comment.user_id], {
        title: `${currentUser.name} liked your comment`,
        body: 'Tap to view on Spac2 Orbit',
        url: `/#post/${comment.post_id}`,
        tag: `clike-${commentId}`,
      })
    );
  }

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

async function handleAddComment(env, currentUser, postId, body, corsHeaders, ctx) {
  const content = String(body.content || '').trim().slice(0, 500);
  if (!content) return json({ error: 'Comment cannot be empty' }, 400, corsHeaders);

  const post = await env.DB.prepare(`SELECT user_id FROM posts WHERE id = ?`).bind(postId).first();
  if (!post) return json({ error: 'Post not found' }, 404, corsHeaders);

  let parentId = String(body.parent_id || '').trim();
  let replyToHandle = '';
  let replyToName = '';
  let parentAuthorId = null;

  if (parentId) {
    const parentRow = await env.DB.prepare(
      `SELECT c.id, c.parent_id, c.user_id, u.handle, u.name
       FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.id = ? AND c.post_id = ? LIMIT 1`
    ).bind(parentId, postId).first();
    if (parentRow) {
      replyToHandle = parentRow.handle || '';
      replyToName = parentRow.name || '';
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
  const batch = [
    env.DB.prepare(
      `INSERT INTO comments (id, post_id, user_id, parent_id, reply_to_handle, reply_to_name, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, postId, currentUser.id, parentId, replyToHandle, replyToName, content, now),
    env.DB.prepare(`UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?`).bind(postId),
  ];

  const pushTargets = [];

  if (parentAuthorId && parentAuthorId !== currentUser.id) {
    batch.push(
      env.DB.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at) VALUES (?, ?, ?, 'reply', ?, ?, ?)`
      ).bind(crypto.randomUUID(), parentAuthorId, currentUser.id, postId, 'replied to your comment.', now)
    );
    pushTargets.push({
      userIds: [parentAuthorId],
      payload: {
        title: `${currentUser.name} replied to your comment`,
        body: content.slice(0, 120),
        url: `/#post/${postId}`,
        tag: `reply-${postId}`,
      },
    });
  }

  if (post.user_id !== currentUser.id && post.user_id !== parentAuthorId) {
    batch.push(
      env.DB.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at) VALUES (?, ?, ?, 'comment', ?, ?, ?)`
      ).bind(crypto.randomUUID(), post.user_id, currentUser.id, postId, 'commented on your post.', now)
    );
    pushTargets.push({
      userIds: [post.user_id],
      payload: {
        title: `${currentUser.name} commented on your post`,
        body: content.slice(0, 120),
        url: `/#post/${postId}`,
        tag: `comment-${postId}`,
      },
    });
  }

  await env.DB.batch(batch);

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
        reply_to_handle: replyToHandle,
        reply_to_name: replyToName,
        content,
        created_at: now,
        user: {
          handle: currentUser.handle,
          name: currentUser.name,
          avatar_url: currentUser.avatar_url,
          is_verified: Boolean(currentUser.is_verified),
        },
      },
    },
    201,
    corsHeaders
  );
}

// ============================================================================
// User Profile, Follow & Block
// ============================================================================
async function handleGetUserProfile(env, currentUser, handle, limit, offset, corsHeaders) {
  const rawUser = await env.DB.prepare(`SELECT * FROM users WHERE LOWER(handle) = LOWER(?) LIMIT 1`).bind(handle).first();
  if (!rawUser) return json({ error: 'User not found' }, 404, corsHeaders);
  const user = await mergeOrbitProfile(env, rawUser);

  const viewerId = currentUser ? currentUser.id : -1;
  const fetchLimit = limit + 1;
  const postsRes = await env.DB.prepare(
    `SELECT p.*, u.handle, u.is_verified,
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
           AND EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
           AND EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
         )
       )
     ORDER BY p.created_at DESC LIMIT ? OFFSET ?`
  ).bind(viewerId, viewerId, user.id, viewerId, viewerId, viewerId, viewerId, fetchLimit, offset).all();

  const results = postsRes.results || [];
  const hasMore = results.length > limit;

  let repostRows = [];
  if (offset === 0) {
    const repostsRes = await env.DB.prepare(
      `SELECT p.*, u.handle, u.is_verified,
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
             AND EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
             AND EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
           )
         )
       ORDER BY rp.created_at DESC LIMIT 30`
    ).bind(viewerId, viewerId, user.id, viewerId, viewerId, viewerId, viewerId).all();
    repostRows = repostsRes.results || [];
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
      posts: await attachQuotePosts(env, mapPostRows(results.slice(0, limit)), viewerId),
      reposts: await attachQuotePosts(env, mapPostRows(repostRows), viewerId),
      has_more: hasMore,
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
    const reservedHandles = new Set(['admin', 'orbit', 'spac2', 'guest', 'system', 'support', 'moderator', 'root']);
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

  const notifyMode = body && ['all', 'highlights', 'none'].includes(body.notify_mode) ? body.notify_mode : 'all';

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
    ? `SELECT u.id, u.handle, u.is_verified,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              COALESCE(NULLIF(op.bio, ''), u.bio) AS bio
       FROM follows f
       JOIN users u ON u.id = f.follower_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE f.following_id = ?
       ORDER BY f.created_at DESC
       LIMIT 100`
    : `SELECT u.id, u.handle, u.is_verified,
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
    is_verified: Boolean(u.is_verified),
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
// Web Push (VAPID + RFC 8291 aes128gcm via native Web Crypto — iOS/Android/Desktop)
// ============================================================================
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

async function getOrCreateVapidKeys(env) {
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
  const header = toBase64Url(new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = toBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        aud: url.origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: subject,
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

async function handlePushSubscribe(request, env, currentUser, body, corsHeaders) {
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
    // Keep at most 3 most recent devices per user
    env.DB.prepare(
      `DELETE FROM push_subscriptions
       WHERE user_id = ? AND id NOT IN (
         SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 3
       )`
    ).bind(currentUser.id, currentUser.id),
    // Prune old read notifications (> 30 days) to save D1 storage
    env.DB.prepare(
      `DELETE FROM notifications WHERE user_id = ? AND is_read = 1 AND created_at < ?`
    ).bind(currentUser.id, thirtyDaysAgo),
  ]);

  return json({ status: 'subscribed', max_devices: 3 }, 201, corsHeaders);
}

async function sendPushToUsers(env, userIds, payloadObj) {
  if (!userIds || !userIds.length) return;
  const uniqueIds = Array.from(new Set(userIds)).slice(0, 200);
  const placeholders = uniqueIds.map(() => '?').join(',');
  const onlineCutoff = Date.now() - 15000;
  const subsRes = await env.DB.prepare(
    `SELECT ps.id, ps.endpoint, ps.p256dh, ps.auth
     FROM push_subscriptions ps
     JOIN users u ON u.id = ps.user_id
     WHERE ps.user_id IN (${placeholders})
       AND COALESCE(u.last_active_at, 0) < ?
     ORDER BY ps.updated_at DESC`
  ).bind(...uniqueIds, onlineCutoff).all();

  const subs = subsRes.results || [];
  if (!subs.length) return;

  const vapid = await getOrCreateVapidKeys(env);
  const payloadStr = JSON.stringify(payloadObj);

  await Promise.allSettled(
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
        if (res.status === 400 || res.status === 403 || res.status === 404 || res.status === 410) {
          await env.DB.prepare(`DELETE FROM push_subscriptions WHERE id = ?`).bind(sub.id).run();
        }
      } catch {
        // Ignore transient push delivery errors
      }
    })
  );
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

function isAdminAuthorized(request, env, currentUser) {
  const headerKey = request.headers.get('X-Admin-Key') || '';
  if (env.ADMIN_KEY && headerKey && headerKey === env.ADMIN_KEY) {
    return true;
  }
  if (currentUser && env.ADMIN_HANDLES) {
    const allowed = String(env.ADMIN_HANDLES)
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (allowed.includes(String(currentUser.handle || '').toLowerCase())) {
      return true;
    }
  }
  return false;
}

async function handleAdminStats(env, corsHeaders) {
  const [usersRow, postsRow, pendingRow, totalReportsRow, pushRow] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS c FROM users`).first(),
    env.DB.prepare(`SELECT COUNT(*) AS c FROM posts`).first(),
    env.DB.prepare(`SELECT COUNT(*) AS c FROM post_reports WHERE status = 'pending'`).first(),
    env.DB.prepare(`SELECT COUNT(*) AS c FROM post_reports`).first(),
    env.DB.prepare(`SELECT COUNT(*) AS c FROM push_subscriptions`).first(),
  ]);
  return json(
    {
      total_users: usersRow?.c || 0,
      total_posts: postsRow?.c || 0,
      pending_reports: pendingRow?.c || 0,
      total_reports: totalReportsRow?.c || 0,
      push_subscriptions: pushRow?.c || 0,
    },
    200,
    corsHeaders
  );
}

async function handleAdminListPosts(env, q, limit, offset, corsHeaders) {
  const likeQ = `%${q}%`;
  const sql = q
    ? `SELECT p.*, u.handle, u.is_verified,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              (SELECT COUNT(*) FROM post_reports pr WHERE pr.post_id = p.id AND pr.status = 'pending') AS pending_reports_count
       FROM posts p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE p.content LIKE ? OR u.handle LIKE ? OR u.name LIKE ?
       ORDER BY p.created_at DESC LIMIT ? OFFSET ?`
    : `SELECT p.*, u.handle, u.is_verified,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              (SELECT COUNT(*) FROM post_reports pr WHERE pr.post_id = p.id AND pr.status = 'pending') AS pending_reports_count
       FROM posts p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       ORDER BY p.created_at DESC LIMIT ? OFFSET ?`;

  const rows = q
    ? await env.DB.prepare(sql).bind(likeQ, likeQ, likeQ, limit, offset).all()
    : await env.DB.prepare(sql).bind(limit, offset).all();

  const posts = (rows.results || []).map((r) => ({
    ...mapPostRows([r])[0],
    algo_status: Number(r.algo_status || 0),
    pending_reports_count: r.pending_reports_count || 0,
  }));

  return json({ posts }, 200, corsHeaders);
}

async function deletePostCompletely(env, postId) {
  const existing = await env.DB.prepare(`SELECT id, user_id, media_url FROM posts WHERE id = ? LIMIT 1`)
    .bind(postId).first();
  if (!existing) return false;

  await env.DB.batch([
    env.DB.prepare(`DELETE FROM comments WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM likes WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM reposts WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM notifications WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM post_impressions WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM hidden_posts WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM post_reports WHERE post_id = ?`).bind(postId),
    env.DB.prepare(`DELETE FROM posts WHERE id = ?`).bind(postId),
    env.DB.prepare(`UPDATE users SET posts_count = MAX(0, posts_count - 1) WHERE id = ?`).bind(existing.user_id),
  ]);

  if (env.MEDIA_BUCKET) {
    const keys = parseMediaUrls(existing.media_url)
      .map((u) => extractR2Key(u, env))
      .filter(Boolean);
    if (keys.length) {
      await Promise.allSettled(keys.map((k) => env.MEDIA_BUCKET.delete(k)));
    }
  }
  return true;
}

async function handleAdminDeletePost(env, postId, corsHeaders) {
  const ok = await deletePostCompletely(env, postId);
  if (!ok) return json({ error: 'Post not found' }, 404, corsHeaders);
  return json({ status: 'deleted', id: postId }, 200, corsHeaders);
}

async function handleAdminListReports(env, status, corsHeaders) {
  const filterStatus = status === 'all' ? null : status;
  const sql = filterStatus
    ? `SELECT pr.*,
              rep.handle AS reporter_handle, rep.name AS reporter_name,
              p.content AS post_content, p.media_url AS post_media_url, p.media_type AS post_media_type, p.created_at AS post_created_at,
              au.handle AS author_handle,
              COALESCE(NULLIF(op.display_name, ''), au.name) AS author_name
       FROM post_reports pr
       JOIN users rep ON rep.id = pr.reporter_id
       JOIN posts p ON p.id = pr.post_id
       JOIN users au ON au.id = p.user_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = au.id
       WHERE pr.status = ?
       ORDER BY pr.created_at DESC LIMIT 100`
    : `SELECT pr.*,
              rep.handle AS reporter_handle, rep.name AS reporter_name,
              p.content AS post_content, p.media_url AS post_media_url, p.media_type AS post_media_type, p.created_at AS post_created_at,
              au.handle AS author_handle,
              COALESCE(NULLIF(op.display_name, ''), au.name) AS author_name
       FROM post_reports pr
       JOIN users rep ON rep.id = pr.reporter_id
       JOIN posts p ON p.id = pr.post_id
       JOIN users au ON au.id = p.user_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = au.id
       ORDER BY pr.created_at DESC LIMIT 100`;

  const rows = filterStatus
    ? await env.DB.prepare(sql).bind(filterStatus).all()
    : await env.DB.prepare(sql).all();

  const reports = (rows.results || []).map((r) => ({
    id: r.id,
    post_id: r.post_id,
    reason: r.reason,
    details: r.details,
    status: r.status,
    created_at: r.created_at,
    reporter: { handle: r.reporter_handle, name: r.reporter_name },
    post: {
      id: r.post_id,
      content: r.post_content,
      media_urls: parseMediaUrls(r.post_media_url),
      media_type: r.post_media_type,
      created_at: r.post_created_at,
      author: { handle: r.author_handle, name: r.author_name },
    },
  }));

  return json({ reports }, 200, corsHeaders);
}

async function handleAdminResolveReport(env, currentUser, reportId, body, corsHeaders) {
  const report = await env.DB.prepare(`SELECT id, post_id FROM post_reports WHERE id = ? LIMIT 1`)
    .bind(reportId).first();
  if (!report) return json({ error: 'Report not found' }, 404, corsHeaders);

  const action = body.action === 'delete_post' ? 'delete_post' : 'dismiss';
  if (action === 'delete_post') {
    await deletePostCompletely(env, report.post_id);
    return json({ status: 'post_deleted', post_id: report.post_id }, 200, corsHeaders);
  }

  await env.DB.prepare(
    `UPDATE post_reports SET status = 'dismissed', reviewed_by = ?, reviewed_at = ? WHERE id = ?`
  ).bind(currentUser ? currentUser.id : null, Date.now(), reportId).run();

  return json({ status: 'dismissed', id: reportId }, 200, corsHeaders);
}

async function handleAdminListUsers(env, q, limit, offset, corsHeaders) {
  const likeQ = `%${q}%`;
  const sql = q
    ? `SELECT u.id, u.handle, u.is_verified, COALESCE(u.algo_status, 0) AS algo_status, u.followers_count, u.following_count, u.posts_count, u.created_at,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url
       FROM users u
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE u.handle LIKE ? OR u.name LIKE ? OR op.display_name LIKE ?
       ORDER BY u.is_verified DESC, u.followers_count DESC, u.created_at DESC
       LIMIT ? OFFSET ?`
    : `SELECT u.id, u.handle, u.is_verified, COALESCE(u.algo_status, 0) AS algo_status, u.followers_count, u.following_count, u.posts_count, u.created_at,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url
       FROM users u
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       ORDER BY u.is_verified DESC, u.followers_count DESC, u.created_at DESC
       LIMIT ? OFFSET ?`;

  const rows = q
    ? await env.DB.prepare(sql).bind(likeQ, likeQ, likeQ, limit, offset).all()
    : await env.DB.prepare(sql).bind(limit, offset).all();

  const users = (rows.results || []).map((u) => ({
    id: u.id,
    handle: u.handle,
    name: u.name,
    avatar_url: u.avatar_url || '',
    followers_count: u.followers_count || 0,
    following_count: u.following_count || 0,
    posts_count: u.posts_count || 0,
    is_verified: Boolean(u.is_verified),
    algo_status: Number(u.algo_status || 0),
    created_at: u.created_at,
  }));

  return json({ users }, 200, corsHeaders);
}

async function handleAdminVerifyUser(env, handle, body, corsHeaders) {
  const cleanHandle = String(handle || '').replace(/^@+/, '').trim();
  if (!cleanHandle) return json({ error: 'Missing handle' }, 400, corsHeaders);

  const user = await env.DB.prepare(`SELECT id, handle, is_verified FROM users WHERE LOWER(handle) = LOWER(?) LIMIT 1`)
    .bind(cleanHandle).first();
  if (!user) return json({ error: 'User not found' }, 404, corsHeaders);

  const nextVerified = body && body.is_verified !== undefined ? (body.is_verified ? 1 : 0) : (user.is_verified ? 0 : 1);
  await env.DB.prepare(`UPDATE users SET is_verified = ?, updated_at = ? WHERE id = ?`)
    .bind(nextVerified, Date.now(), user.id).run();

  return json({ status: 'ok', handle: user.handle, is_verified: Boolean(nextVerified) }, 200, corsHeaders);
}

async function handleAdminSetPostAlgo(env, postId, body, corsHeaders) {
  const post = await env.DB.prepare(`SELECT id FROM posts WHERE id = ? LIMIT 1`).bind(postId).first();
  if (!post) return json({ error: 'Post not found' }, 404, corsHeaders);

  const raw = Number(body && body.algo_status);
  const algoStatus = raw === 1 ? 1 : raw === -1 ? -1 : 0;
  await env.DB.prepare(`UPDATE posts SET algo_status = ? WHERE id = ?`).bind(algoStatus, postId).run();
  return json({ status: 'ok', id: postId, algo_status: algoStatus }, 200, corsHeaders);
}

async function handleAdminSetUserAlgo(env, handle, body, corsHeaders) {
  const cleanHandle = String(handle || '').replace(/^@+/, '').trim();
  if (!cleanHandle) return json({ error: 'Missing handle' }, 400, corsHeaders);

  const user = await env.DB.prepare(`SELECT id, handle FROM users WHERE LOWER(handle) = LOWER(?) LIMIT 1`)
    .bind(cleanHandle).first();
  if (!user) return json({ error: 'User not found' }, 404, corsHeaders);

  const raw = Number(body && body.algo_status);
  const algoStatus = raw === 1 ? 1 : raw === -1 ? -1 : 0;
  await env.DB.prepare(`UPDATE users SET algo_status = ?, updated_at = ? WHERE id = ?`)
    .bind(algoStatus, Date.now(), user.id).run();
  return json({ status: 'ok', handle: user.handle, algo_status: algoStatus }, 200, corsHeaders);
}

// ============================================================================
// Daily Notification Pruning (at most once per 24h per user, keeps latest 10)
// ============================================================================
async function pruneNotificationsDaily(env, userId) {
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
        url: `/#post/${postId}`,
        tag: `mention-${postId}`,
      }
    );
  }
}

// ============================================================================
// Direct Chat (Text + Shared Posts, D1-backed, No Media)
// ============================================================================
async function attachSharedPostsToMessages(env, messages, viewerId) {
  if (!Array.isArray(messages) || !messages.length) return messages;
  const postIds = [...new Set(messages.map((m) => m.shared_post_id).filter(Boolean))];
  if (!postIds.length) return messages;

  const placeholders = postIds.map(() => '?').join(',');
  const res = await env.DB.prepare(
    `SELECT p.*, u.handle, u.is_verified,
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
               EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
               AND EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
             )
           )
         )
         OR (p.visibility = 'private' AND p.user_id = ?)
       )`
  ).bind(...postIds, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId).all();

  const mapped = mapPostRows(res.results || []);
  const postMap = new Map(mapped.map((p) => [p.id, p]));
  for (const m of messages) {
    if (m.shared_post_id) {
      m.shared_post = postMap.get(m.shared_post_id) || null;
    }
  }
  return messages;
}

async function handleGetChatThreads(env, currentUser, corsHeaders, ctx) {
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(purgeExpiredDeletedChatMessages(env));
  }
  await env.DB.prepare(
    `UPDATE chat_messages SET is_delivered = 1, delivered_at = ? WHERE receiver_id = ? AND is_delivered = 0`
  ).bind(Date.now(), currentUser.id).run();

  const rows = await env.DB.prepare(
    `SELECT m.id, m.sender_id, m.receiver_id, m.content, m.shared_post_id, m.media_urls, m.is_delivered, m.is_read, m.deleted_at, m.created_at
     FROM chat_messages m
     WHERE m.sender_id = ? OR m.receiver_id = ?
     ORDER BY m.created_at DESC
     LIMIT 150`
  ).bind(currentUser.id, currentUser.id).all();

  const partnerMap = new Map();
  let totalUnread = 0;
  for (const r of rows.results || []) {
    const isMine = r.sender_id === currentUser.id;
    const partnerId = isMine ? r.receiver_id : r.sender_id;
    const isDeleted = Number(r.deleted_at || 0) > 0;
    const isUnread = !isMine && !r.is_read && !isDeleted;
    if (isUnread) totalUnread += 1;

    if (!partnerMap.has(partnerId)) {
      const mUrls = isDeleted ? [] : parseMediaUrls(r.media_urls);
      partnerMap.set(partnerId, {
        partner_id: partnerId,
        last_message: {
          id: r.id,
          content: isDeleted ? 'Tin nhắn đã bị xóa' : r.content,
          shared_post_id: isDeleted ? '' : (r.shared_post_id || ''),
          media_count: mUrls.length,
          is_delivered: Boolean(r.is_delivered),
          is_read: Boolean(r.is_read),
          is_deleted: isDeleted,
          is_mine: isMine,
          created_at: r.created_at,
        },
        unread_count: isUnread ? 1 : 0,
      });
    } else if (isUnread) {
      partnerMap.get(partnerId).unread_count += 1;
    }
  }

  const partnerIds = Array.from(partnerMap.keys());
  if (!partnerIds.length) {
    return json({ threads: [], total_unread: 0 }, 200, corsHeaders);
  }

  const placeholders = partnerIds.map(() => '?').join(',');
  const [usersRes, prefsRes, streaksRes] = await Promise.all([
    env.DB.prepare(
      `SELECT u.id, u.handle, u.is_verified,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url
       FROM users u
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE u.id IN (${placeholders})
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)`
    ).bind(...partnerIds, currentUser.id).all(),
    env.DB.prepare(
      `SELECT partner_id, is_pinned, is_archived FROM chat_thread_prefs WHERE user_id = ?`
    ).bind(currentUser.id).all().catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT * FROM chat_streaks WHERE min_user_id = ? OR max_user_id = ?`
    ).bind(currentUser.id, currentUser.id).all().catch(() => ({ results: [] })),
  ]);

  const { todayKey, yesterdayKey } = getOrbitDayKeys();
  const streakMap = new Map();
  for (const s of streaksRes.results || []) {
    const pid = s.min_user_id === currentUser.id ? s.max_user_id : s.min_user_id;
    streakMap.set(pid, formatStreakInfo(s, todayKey, yesterdayKey));
  }
  const prefMap = new Map((prefsRes.results || []).map((p) => [p.partner_id, p]));
  const userById = new Map((usersRes.results || []).map((u) => [u.id, u]));
  const threads = [];
  let inboxUnread = 0;
  let archivedCount = 0;
  for (const [pid, meta] of partnerMap.entries()) {
    const u = userById.get(pid);
    if (!u) continue;
    const pref = prefMap.get(pid);
    const isPinned = Boolean(pref && pref.is_pinned);
    const isArchived = Boolean(pref && pref.is_archived);
    if (isArchived) archivedCount += 1;
    else inboxUnread += meta.unread_count;
    threads.push({
      user: {
        handle: u.handle,
        name: u.name,
        avatar_url: u.avatar_url || DEFAULT_AVATAR_URL,
        is_verified: Boolean(u.is_verified),
      },
      last_message: meta.last_message,
      unread_count: meta.unread_count,
      is_pinned: isPinned,
      is_archived: isArchived,
      streak: streakMap.get(pid) || { days: 0, active: false, today_done: false },
    });
  }

  threads.sort(
    (a, b) =>
      (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0) ||
      Number(b.last_message?.created_at || 0) - Number(a.last_message?.created_at || 0)
  );

  return json({ threads, total_unread: inboxUnread, archived_count: archivedCount }, 200, corsHeaders);
}

async function handleGetChatUsers(env, currentUser, q, corsHeaders) {
  let res;
  if (q) {
    const likeQ = `%${q}%`;
    res = await env.DB.prepare(
      `SELECT u.handle, u.is_verified,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id) AS is_following
       FROM users u
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE u.id != ?
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
         AND (u.handle LIKE ? OR u.name LIKE ? OR op.display_name LIKE ?)
       ORDER BY is_following DESC, u.followers_count DESC, u.created_at DESC
       LIMIT 6`
    ).bind(currentUser.id, currentUser.id, currentUser.id, likeQ, likeQ, likeQ).all();
  } else {
    res = await env.DB.prepare(
      `SELECT u.handle, u.is_verified,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url
       FROM follows f
       JOIN users u ON u.id = f.following_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE f.follower_id = ?
         AND u.id != ?
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
       ORDER BY f.created_at DESC, u.followers_count DESC
       LIMIT 5`
    ).bind(currentUser.id, currentUser.id, currentUser.id).all();
  }

  const users = (res.results || []).map((u) => ({
    handle: u.handle,
    name: u.name,
    avatar_url: u.avatar_url || DEFAULT_AVATAR_URL,
    is_verified: Boolean(u.is_verified),
  }));
  return json({ users }, 200, corsHeaders);
}

async function handleGetChatMessages(env, currentUser, targetHandle, limit = 20, before = 0, corsHeaders, ctx) {
  const cleanHandle = String(targetHandle || '').replace(/^@+/, '').trim();
  if (!cleanHandle) return json({ error: 'Missing user handle' }, 400, corsHeaders);

  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(purgeExpiredDeletedChatMessages(env));
  }

  const partner = await env.DB.prepare(
    `SELECT u.id, u.handle, u.is_verified,
            COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
            COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url
     FROM users u
     LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
     WHERE LOWER(u.handle) = LOWER(?) LIMIT 1`
  ).bind(cleanHandle).first();

  if (!partner) return json({ error: 'User not found' }, 404, corsHeaders);
  if (partner.id === currentUser.id) return json({ error: 'Cannot chat with yourself' }, 400, corsHeaders);

  if (!before) {
    // Mark unread messages from this partner as delivered & read
    const nowMs = Date.now();
    await env.DB.prepare(
      `UPDATE chat_messages
       SET is_delivered = 1,
           delivered_at = COALESCE(NULLIF(delivered_at, 0), ?),
           is_read = 1,
           read_at = ?
       WHERE sender_id = ? AND receiver_id = ? AND is_read = 0`
    ).bind(nowMs, nowMs, partner.id, currentUser.id).run();

    // Also mark message notifications from this partner as read
    await env.DB.prepare(
      `UPDATE notifications SET is_read = 1 WHERE user_id = ? AND actor_id = ? AND type = 'message' AND is_read = 0`
    ).bind(currentUser.id, partner.id).run().catch(() => null);
  }

  const fetchLimit = limit + 1;
  const rows = before > 0
    ? await env.DB.prepare(
        `SELECT id, sender_id, receiver_id, content, shared_post_id, media_urls, is_delivered, is_read, is_pinned, reply_to_id, reply_to_preview, reply_to_sender, liked_by_ids, deleted_at, created_at
         FROM chat_messages
         WHERE ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
           AND created_at < ?
         ORDER BY created_at DESC
         LIMIT ?`
      ).bind(currentUser.id, partner.id, partner.id, currentUser.id, before, fetchLimit).all()
    : await env.DB.prepare(
        `SELECT id, sender_id, receiver_id, content, shared_post_id, media_urls, is_delivered, is_read, is_pinned, reply_to_id, reply_to_preview, reply_to_sender, liked_by_ids, deleted_at, created_at
         FROM chat_messages
         WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
         ORDER BY created_at DESC
         LIMIT ?`
      ).bind(currentUser.id, partner.id, partner.id, currentUser.id, fetchLimit).all();

  const rawList = rows.results || [];
  const hasMore = rawList.length > limit;
  const ordered = rawList.slice(0, limit).reverse();
  const messages = await attachSharedPostsToMessages(
    env,
    ordered.map((m) => {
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
        created_at: m.created_at,
      };
    }),
    currentUser.id
  );

  const minPairId = Math.min(currentUser.id, partner.id);
  const maxPairId = Math.max(currentUser.id, partner.id);
  const streakRow = await env.DB.prepare(
    `SELECT * FROM chat_streaks WHERE min_user_id = ? AND max_user_id = ? LIMIT 1`
  ).bind(minPairId, maxPairId).first().catch(() => null);
  const { todayKey, yesterdayKey } = getOrbitDayKeys();
  const streak = formatStreakInfo(streakRow, todayKey, yesterdayKey);

  return json(
    {
      partner: {
        handle: partner.handle,
        name: partner.name,
        avatar_url: partner.avatar_url || DEFAULT_AVATAR_URL,
        is_verified: Boolean(partner.is_verified),
      },
      messages,
      has_more: hasMore,
      streak,
    },
    200,
    corsHeaders
  );
}

async function handleSendChatMessage(env, currentUser, body, corsHeaders, ctx) {
  const toHandle = String(body.to_handle || '').replace(/^@+/, '').trim();
  const content = String(body.content || '').trim().slice(0, 2000);
  const sharedPostId = String(body.shared_post_id || '').trim();
  const replyToId = String(body.reply_to_id || '').trim().slice(0, 64);
  const replyToPreview = String(body.reply_to_preview || '').trim().slice(0, 140);
  const replyToSender = String(body.reply_to_sender || '').trim().slice(0, 80);
  const mediaUrls = Array.isArray(body.media_urls)
    ? body.media_urls.map((u) => String(u || '').trim()).filter((u) => u.startsWith('/api/chat/media/chat-encrypted/')).slice(0, 12)
    : [];

  if (!toHandle) return json({ error: 'Missing recipient' }, 400, corsHeaders);
  if (!content && !sharedPostId && mediaUrls.length === 0) {
    return json({ error: 'Message cannot be empty' }, 400, corsHeaders);
  }

  const partner = await env.DB.prepare(
    `SELECT u.id, u.handle, u.is_verified,
            COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
            COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url
     FROM users u
     LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
     WHERE LOWER(u.handle) = LOWER(?) LIMIT 1`
  ).bind(toHandle).first();

  if (!partner) return json({ error: 'Recipient not found' }, 404, corsHeaders);
  if (partner.id === currentUser.id) return json({ error: 'Cannot message yourself' }, 400, corsHeaders);

  const blocked = await env.DB.prepare(
    `SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1`
  ).bind(currentUser.id, partner.id, partner.id, currentUser.id).first();
  if (blocked) return json({ error: 'Unable to message this user' }, 403, corsHeaders);

  if (sharedPostId) {
    const postExists = await env.DB.prepare(`SELECT id FROM posts WHERE id = ? LIMIT 1`).bind(sharedPostId).first();
    if (!postExists) return json({ error: 'Shared post not found' }, 404, corsHeaders);
  }

  const minPairId = Math.min(currentUser.id, partner.id);
  const maxPairId = Math.max(currentUser.id, partner.id);
  const expectedPrefix = `/api/chat/media/chat-encrypted/${minPairId}_${maxPairId}/`;
  const validatedMediaUrls = mediaUrls.filter(
    (u) => u.startsWith(expectedPrefix) && /^\/api\/chat\/media\/chat-encrypted\/\d+_\d+\/[a-zA-Z0-9_.-]+\.enc$/.test(u)
  );
  if (mediaUrls.length && validatedMediaUrls.length !== mediaUrls.length) {
    return json({ error: 'Invalid chat media URL' }, 400, corsHeaders);
  }

  const id = crypto.randomUUID();
  const now = Date.now();
  const storedMediaUrls = validatedMediaUrls.length ? JSON.stringify(validatedMediaUrls) : '';
  const notifPreview = sharedPostId
    ? (content ? `sent you a post: "${content.slice(0, 80)}"` : 'sent you a post in chat.')
    : validatedMediaUrls.length && !content
    ? `sent you ${validatedMediaUrls.length > 1 ? `${validatedMediaUrls.length} photos` : 'a photo'} in chat.`
    : `sent you a message: "${content.slice(0, 80)}"`;

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO chat_messages (id, sender_id, receiver_id, content, shared_post_id, media_urls, reply_to_id, reply_to_preview, reply_to_sender, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).bind(id, currentUser.id, partner.id, content, sharedPostId, storedMediaUrls, replyToId, replyToPreview, replyToSender, now),
    env.DB.prepare(
      `INSERT INTO notifications (id, user_id, actor_id, type, post_id, message, created_at)
       VALUES (?, ?, ?, 'message', ?, ?, ?)`
    ).bind(crypto.randomUUID(), partner.id, currentUser.id, sharedPostId, notifPreview, now),
  ]);

  if (ctx && typeof ctx.waitUntil === 'function') {
    const callMatch = content.match(/#call\/([a-zA-Z0-9_-]+)/);
    const pushTitle = callMatch ? `${currentUser.name} is calling you` : `${currentUser.name} sent a message`;
    const pushBody = callMatch
      ? 'Tap to join the 1-on-1 P2P video call on Orbit.'
      : sharedPostId && !content
      ? 'Shared a post with you on Orbit.'
      : mediaUrls.length && !content
      ? `Sent ${mediaUrls.length > 1 ? `${mediaUrls.length} photos` : 'a photo'} on Orbit.`
      : content.slice(0, 120);
    const pushUrl = callMatch ? `/#call/${callMatch[1]}` : `/#chat/${currentUser.handle}`;
    ctx.waitUntil(
      sendPushToUsers(env, [partner.id], {
        title: pushTitle,
        body: pushBody,
        url: pushUrl,
        tag: callMatch ? `call-${callMatch[1]}` : `chat-${currentUser.handle}`,
      })
    );
  }

  const message = {
    id,
    content,
    shared_post_id: sharedPostId,
    shared_post: null,
    media_urls: mediaUrls,
    is_delivered: false,
    is_read: false,
    is_pinned: false,
    is_deleted: false,
    reply_to_id: replyToId,
    reply_to_preview: replyToPreview,
    reply_to_sender: replyToSender,
    likes_count: 0,
    liked_by_me: false,
    is_mine: true,
    created_at: now,
  };
  if (sharedPostId) {
    await attachSharedPostsToMessages(env, [message], currentUser.id);
  }

  const streakResult = await updateChatStreakOnMessage(env, currentUser, partner, now + 1);

  return json(
    {
      message,
      partner_handle: partner.handle,
      streak: streakResult.streak,
      milestone_message: streakResult.milestoneMessage,
    },
    201,
    corsHeaders
  );
}

function getOrbitDayKeys(nowMs = Date.now()) {
  const offsetMs = 7 * 3600 * 1000;
  const todayKey = new Date(nowMs + offsetMs).toISOString().slice(0, 10);
  const yesterdayKey = new Date(nowMs + offsetMs - 86400000).toISOString().slice(0, 10);
  return { todayKey, yesterdayKey };
}

function getPrevOrbitDayKey(dayKey) {
  const ts = Date.parse(`${dayKey}T00:00:00Z`);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts - 86400000).toISOString().slice(0, 10);
}

async function backfillChatStreaksOnce(env) {
  try {
    const doneRow = await env.DB.prepare(
      `SELECT value FROM app_settings WHERE key = 'streak_backfill_v4' LIMIT 1`
    ).first().catch(() => null);
    if (doneRow && doneRow.value === '1') return;

    const msgRes = await env.DB.prepare(
      `SELECT sender_id, receiver_id, created_at
       FROM chat_messages
       WHERE COALESCE(deleted_at, 0) = 0
         AND content NOT LIKE '__ORBIT_STREAK_MILESTONE__:%'
       ORDER BY created_at ASC`
    ).all();
    const rows = msgRes.results || [];

    const pairMap = new Map();
    const offsetMs = 7 * 3600 * 1000;
    for (const r of rows) {
      const sId = Number(r.sender_id);
      const rId = Number(r.receiver_id);
      if (!sId || !rId || sId === rId) continue;
      const minId = Math.min(sId, rId);
      const maxId = Math.max(sId, rId);
      const key = `${minId}_${maxId}`;
      const dayKey = new Date(Number(r.created_at || 0) + offsetMs).toISOString().slice(0, 10);
      let entry = pairMap.get(key);
      if (!entry) {
        entry = { minId, maxId, allDays: new Map(), minLastDay: '', maxLastDay: '', lastTs: 0 };
        pairMap.set(key, entry);
      }
      let dayFlags = entry.allDays.get(dayKey);
      if (!dayFlags) {
        dayFlags = { min: false, max: false };
        entry.allDays.set(dayKey, dayFlags);
      }
      if (sId === minId) {
        dayFlags.min = true;
        if (dayKey > entry.minLastDay) entry.minLastDay = dayKey;
      } else {
        dayFlags.max = true;
        if (dayKey > entry.maxLastDay) entry.maxLastDay = dayKey;
      }
      if (Number(r.created_at || 0) > entry.lastTs) entry.lastTs = Number(r.created_at || 0);
    }

    const { todayKey, yesterdayKey } = getOrbitDayKeys();
    const nowMs = Date.now();
    const streakStmts = [];
    const milestoneTargets = [];
    const neededUserIds = new Set();

    for (const entry of pairMap.values()) {
      const sortedDays = Array.from(entry.allDays.keys()).sort();
      let streakDays = 0;
      let lastDayKey = '';
      if (sortedDays.length) {
        lastDayKey = sortedDays[sortedDays.length - 1];
        if (lastDayKey === todayKey || lastDayKey === yesterdayKey) {
          let run = 1;
          let hasMin = Boolean(entry.allDays.get(lastDayKey)?.min);
          let hasMax = Boolean(entry.allDays.get(lastDayKey)?.max);
          let cursor = lastDayKey;
          for (let i = sortedDays.length - 2; i >= 0; i--) {
            const expectedPrev = getPrevOrbitDayKey(cursor);
            if (sortedDays[i] === expectedPrev) {
              run += 1;
              cursor = sortedDays[i];
              const flags = entry.allDays.get(cursor);
              if (flags?.min) hasMin = true;
              if (flags?.max) hasMax = true;
            } else {
              break;
            }
          }
          // Count streak once both participants have engaged within the consecutive window
          streakDays = (hasMin && hasMax) ? run : (run >= 1 ? 1 : 0);
        }
      }

      const lastMilestoneSent = streakDays >= 1 ? streakDays : 0;

      streakStmts.push(
        env.DB.prepare(
          `INSERT INTO chat_streaks (min_user_id, max_user_id, streak_days, last_day_key, min_last_day, max_last_day, last_milestone_sent, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(min_user_id, max_user_id) DO UPDATE SET
             streak_days = MAX(chat_streaks.streak_days, excluded.streak_days),
             last_day_key = CASE WHEN excluded.last_day_key > chat_streaks.last_day_key THEN excluded.last_day_key ELSE chat_streaks.last_day_key END,
             min_last_day = CASE WHEN excluded.min_last_day > chat_streaks.min_last_day THEN excluded.min_last_day ELSE chat_streaks.min_last_day END,
             max_last_day = CASE WHEN excluded.max_last_day > chat_streaks.max_last_day THEN excluded.max_last_day ELSE chat_streaks.max_last_day END,
             last_milestone_sent = MAX(chat_streaks.last_milestone_sent, excluded.last_milestone_sent),
             updated_at = excluded.updated_at`
        ).bind(entry.minId, entry.maxId, streakDays, lastDayKey, entry.minLastDay, entry.maxLastDay, lastMilestoneSent, nowMs)
      );

      if (lastMilestoneSent >= 1) {
        neededUserIds.add(entry.minId);
        neededUserIds.add(entry.maxId);
        milestoneTargets.push({ minId: entry.minId, maxId: entry.maxId, milestoneDays: lastMilestoneSent, ts: entry.lastTs || nowMs });
      }
    }

    for (let i = 0; i < streakStmts.length; i += 45) {
      await env.DB.batch(streakStmts.slice(i, i + 45));
    }

    if (milestoneTargets.length && neededUserIds.size) {
      const idsArr = Array.from(neededUserIds);
      const userMap = new Map();
      for (let i = 0; i < idsArr.length; i += 45) {
        const chunk = idsArr.slice(i, i + 45);
        const ph = chunk.map(() => '?').join(',');
        const uRes = await env.DB.prepare(
          `SELECT u.id, u.handle,
                  COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
                  COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url
           FROM users u
           LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
           WHERE u.id IN (${ph})`
        ).bind(...chunk).all();
        for (const u of uRes.results || []) userMap.set(u.id, u);
      }

      const cardStmts = [];
      for (const m of milestoneTargets) {
        const existingCard = await env.DB.prepare(
          `SELECT 1 FROM chat_messages
           WHERE ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
             AND content LIKE ?
           LIMIT 1`
        ).bind(m.minId, m.maxId, m.maxId, m.minId, `__ORBIT_STREAK_MILESTONE__:{"days":${m.milestoneDays},%`).first().catch(() => null);
        if (existingCard) continue;

        const u1 = userMap.get(m.minId);
        const u2 = userMap.get(m.maxId);
        if (!u1 || !u2) continue;
        const payload = {
          days: m.milestoneDays,
          handles: [u1.handle, u2.handle],
          names: [u1.name || u1.handle, u2.name || u2.handle],
          avatars: [u1.avatar_url || DEFAULT_AVATAR_URL, u2.avatar_url || DEFAULT_AVATAR_URL],
          ts: m.ts,
        };
        const content = `__ORBIT_STREAK_MILESTONE__:${JSON.stringify(payload)}`;
        cardStmts.push(
          env.DB.prepare(
            `INSERT INTO chat_messages (id, sender_id, receiver_id, content, shared_post_id, media_urls, is_read, created_at)
             VALUES (?, ?, ?, ?, '', '', 1, ?)`
          ).bind(crypto.randomUUID(), m.minId, m.maxId, content, m.ts + 1)
        );
      }
      for (let i = 0; i < cardStmts.length; i += 45) {
        await env.DB.batch(cardStmts.slice(i, i + 45));
      }
    }

    await env.DB.prepare(
      `INSERT INTO app_settings (key, value) VALUES ('streak_backfill_v4', '1')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run();
  } catch {
    // Allow retry if transient error occurred before marking completed
  }
}

function isChatStreakMilestone(days) {
  return Number(days || 0) >= 1;
}

function formatStreakInfo(row, todayKey, yesterdayKey) {
  if (!row) return { days: 0, active: false, today_done: false };
  const isAlive = row.last_day_key === todayKey || row.last_day_key === yesterdayKey;
  const days = isAlive ? Number(row.streak_days || 0) : 0;
  return {
    days,
    active: days >= 1,
    today_done: row.last_day_key === todayKey,
  };
}

async function updateChatStreakOnMessage(env, currentUser, partner, nowMs) {
  const minId = Math.min(currentUser.id, partner.id);
  const maxId = Math.max(currentUser.id, partner.id);
  const isMin = currentUser.id === minId;
  const { todayKey, yesterdayKey } = getOrbitDayKeys(nowMs);

  const existing = await env.DB.prepare(
    `SELECT * FROM chat_streaks WHERE min_user_id = ? AND max_user_id = ? LIMIT 1`
  ).bind(minId, maxId).first().catch(() => null);

  let streakDays = existing ? Number(existing.streak_days || 0) : 0;
  let lastDayKey = existing ? String(existing.last_day_key || '') : '';
  let minLastDay = existing ? String(existing.min_last_day || '') : '';
  let maxLastDay = existing ? String(existing.max_last_day || '') : '';
  let lastMilestoneSent = existing ? Number(existing.last_milestone_sent || 0) : 0;

  if (isMin) minLastDay = todayKey;
  else maxLastDay = todayKey;

  if (minLastDay && maxLastDay) {
    if (lastDayKey !== todayKey) {
      streakDays = lastDayKey === yesterdayKey ? streakDays + 1 : 1;
      if (streakDays === 1) lastMilestoneSent = 0;
      lastDayKey = todayKey;
    }
  } else if (lastDayKey !== todayKey && lastDayKey !== yesterdayKey) {
    streakDays = 0;
    lastMilestoneSent = 0;
  }

  let milestoneMessage = null;
  if (isChatStreakMilestone(streakDays) && streakDays > lastMilestoneSent) {
    lastMilestoneSent = streakDays;
    const markerPayload = {
      days: streakDays,
      handles: [currentUser.handle, partner.handle],
      names: [currentUser.name || currentUser.handle, partner.name || partner.handle],
      avatars: [currentUser.avatar_url || DEFAULT_AVATAR_URL, partner.avatar_url || DEFAULT_AVATAR_URL],
      ts: nowMs,
    };
    const markerContent = `__ORBIT_STREAK_MILESTONE__:${JSON.stringify(markerPayload)}`;
    const mId = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO chat_messages (id, sender_id, receiver_id, content, shared_post_id, media_urls, is_read, created_at)
       VALUES (?, ?, ?, ?, '', '', 0, ?)`
    ).bind(mId, currentUser.id, partner.id, markerContent, nowMs).run().catch(() => null);

    milestoneMessage = {
      id: mId,
      content: markerContent,
      shared_post_id: '',
      shared_post: null,
      media_urls: [],
      is_delivered: false,
      is_read: false,
      is_pinned: false,
      is_deleted: false,
      reply_to_id: '',
      reply_to_preview: '',
      reply_to_sender: '',
      likes_count: 0,
      liked_by_me: false,
      my_reaction: '',
      reactions: [],
      is_mine: true,
      created_at: nowMs,
    };
  }

  await env.DB.prepare(
    `INSERT INTO chat_streaks (min_user_id, max_user_id, streak_days, last_day_key, min_last_day, max_last_day, last_milestone_sent, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(min_user_id, max_user_id) DO UPDATE SET
       streak_days = excluded.streak_days,
       last_day_key = excluded.last_day_key,
       min_last_day = excluded.min_last_day,
       max_last_day = excluded.max_last_day,
       last_milestone_sent = excluded.last_milestone_sent,
       updated_at = excluded.updated_at`
  ).bind(minId, maxId, streakDays, lastDayKey, minLastDay, maxLastDay, lastMilestoneSent, nowMs).run().catch(() => null);

  return {
    streak: formatStreakInfo({ streak_days: streakDays, last_day_key: lastDayKey }, todayKey, yesterdayKey),
    milestoneMessage,
  };
}

const CHAT_REACTION_EMOJIS = ['❤️', '😂', '😮', '😢', '😡', '👍'];

function parseChatReactions(raw, viewerId = 0) {
  const map = {};
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          const n = Number(id);
          if (Number.isFinite(n) && n > 0) map[String(n)] = '❤️';
        }
      } else if (parsed && typeof parsed === 'object') {
        for (const [uid, emoji] of Object.entries(parsed)) {
          if (Number(uid) > 0 && CHAT_REACTION_EMOJIS.includes(emoji)) {
            map[String(Number(uid))] = emoji;
          }
        }
      }
    } catch {
      // ignore invalid JSON
    }
  }
  const counts = {};
  for (const emoji of Object.values(map)) {
    counts[emoji] = (counts[emoji] || 0) + 1;
  }
  const reactions = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([emoji, count]) => ({ emoji, count }));
  const myReaction = viewerId ? (map[String(viewerId)] || '') : '';
  return {
    map,
    reactions,
    total: Object.keys(map).length,
    my_reaction: myReaction,
    liked_by_me: Boolean(myReaction),
  };
}

async function handleToggleChatMessageLike(env, currentUser, messageId, body, corsHeaders) {
  const msg = await env.DB.prepare(
    `SELECT id, sender_id, receiver_id, liked_by_ids FROM chat_messages WHERE id = ? LIMIT 1`
  ).bind(messageId).first();
  if (!msg) return json({ error: 'Message not found' }, 404, corsHeaders);
  if (msg.sender_id !== currentUser.id && msg.receiver_id !== currentUser.id) {
    return json({ error: 'Forbidden' }, 403, corsHeaders);
  }

  const rawEmoji = body && body.emoji ? String(body.emoji).trim() : '❤️';
  const emoji = CHAT_REACTION_EMOJIS.includes(rawEmoji) ? rawEmoji : '❤️';
  const rx = parseChatReactions(msg.liked_by_ids, currentUser.id);
  const uidKey = String(currentUser.id);
  if (rx.map[uidKey] === emoji) {
    delete rx.map[uidKey];
  } else {
    rx.map[uidKey] = emoji;
  }

  const serialized = Object.keys(rx.map).length ? JSON.stringify(rx.map) : '';
  await env.DB.prepare(
    `UPDATE chat_messages SET liked_by_ids = ? WHERE id = ?`
  ).bind(serialized, messageId).run();

  const updated = parseChatReactions(serialized, currentUser.id);
  return json(
    {
      id: messageId,
      likes_count: updated.total,
      liked_by_me: updated.liked_by_me,
      my_reaction: updated.my_reaction,
      reactions: updated.reactions,
    },
    200,
    corsHeaders
  );
}

async function handleToggleChatMessagePin(env, currentUser, messageId, corsHeaders) {
  const msg = await env.DB.prepare(
    `SELECT id, sender_id, receiver_id, is_pinned, deleted_at FROM chat_messages WHERE id = ? LIMIT 1`
  ).bind(messageId).first();
  if (!msg || Number(msg.deleted_at || 0) > 0) return json({ error: 'Message not found' }, 404, corsHeaders);
  if (msg.sender_id !== currentUser.id && msg.receiver_id !== currentUser.id) {
    return json({ error: 'Forbidden' }, 403, corsHeaders);
  }
  const nextPinned = msg.is_pinned ? 0 : 1;
  await env.DB.prepare(`UPDATE chat_messages SET is_pinned = ? WHERE id = ?`).bind(nextPinned, messageId).run();
  return json({ id: messageId, is_pinned: Boolean(nextPinned) }, 200, corsHeaders);
}

async function handleDeleteChatMessage(env, currentUser, messageId, corsHeaders) {
  const msg = await env.DB.prepare(
    `SELECT id, sender_id FROM chat_messages WHERE id = ? LIMIT 1`
  ).bind(messageId).first();
  if (!msg) return json({ error: 'Message not found' }, 404, corsHeaders);
  if (msg.sender_id !== currentUser.id) return json({ error: 'Forbidden' }, 403, corsHeaders);

  // Soft delete first; R2 media & D1 row are permanently purged after 7 days
  await env.DB.prepare(
    `UPDATE chat_messages SET deleted_at = ?, is_pinned = 0 WHERE id = ? AND sender_id = ?`
  ).bind(Date.now(), messageId, currentUser.id).run();
  return json({ deleted: true, soft_deleted: true, id: messageId }, 200, corsHeaders);
}

async function handleToggleChatThreadPref(env, currentUser, targetHandle, action, corsHeaders) {
  const cleanHandle = String(targetHandle || '').replace(/^@+/, '').trim();
  if (!cleanHandle) return json({ error: 'Missing user handle' }, 400, corsHeaders);

  const partner = await env.DB.prepare(
    `SELECT id, handle FROM users WHERE LOWER(handle) = LOWER(?) LIMIT 1`
  ).bind(cleanHandle).first();
  if (!partner) return json({ error: 'User not found' }, 404, corsHeaders);

  const existing = await env.DB.prepare(
    `SELECT is_pinned, is_archived FROM chat_thread_prefs WHERE user_id = ? AND partner_id = ? LIMIT 1`
  ).bind(currentUser.id, partner.id).first();

  let nextPinned = existing ? Number(existing.is_pinned || 0) : 0;
  let nextArchived = existing ? Number(existing.is_archived || 0) : 0;
  if (action === 'pin') {
    nextPinned = nextPinned ? 0 : 1;
  } else if (action === 'archive') {
    nextArchived = nextArchived ? 0 : 1;
    if (nextArchived) nextPinned = 0;
  }

  await env.DB.prepare(
    `INSERT INTO chat_thread_prefs (user_id, partner_id, is_pinned, is_archived, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, partner_id) DO UPDATE SET
       is_pinned = excluded.is_pinned,
       is_archived = excluded.is_archived,
       updated_at = excluded.updated_at`
  ).bind(currentUser.id, partner.id, nextPinned, nextArchived, Date.now()).run();

  return json(
    {
      handle: partner.handle,
      is_pinned: Boolean(nextPinned),
      is_archived: Boolean(nextArchived),
    },
    200,
    corsHeaders
  );
}

async function handleDeleteChatThread(env, currentUser, targetHandle, corsHeaders) {
  const cleanHandle = String(targetHandle || '').replace(/^@+/, '').trim();
  if (!cleanHandle) return json({ error: 'Missing user handle' }, 400, corsHeaders);

  const partner = await env.DB.prepare(
    `SELECT id FROM users WHERE LOWER(handle) = LOWER(?) LIMIT 1`
  ).bind(cleanHandle).first();
  if (!partner) return json({ error: 'User not found' }, 404, corsHeaders);

  const mediaRows = await env.DB.prepare(
    `SELECT media_urls FROM chat_messages
     WHERE ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
       AND media_urls != ''`
  ).bind(currentUser.id, partner.id, partner.id, currentUser.id).all();

  const keys = new Set();
  for (const r of mediaRows.results || []) {
    for (const u of parseMediaUrls(r.media_urls)) {
      if (u.startsWith('/api/chat/media/')) {
        const k = u.slice('/api/chat/media/'.length);
        if (k.startsWith('chat-encrypted/')) keys.add(k);
      }
    }
  }

  await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM chat_messages
       WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)`
    ).bind(currentUser.id, partner.id, partner.id, currentUser.id),
    env.DB.prepare(
      `DELETE FROM chat_thread_prefs
       WHERE (user_id = ? AND partner_id = ?) OR (user_id = ? AND partner_id = ?)`
    ).bind(currentUser.id, partner.id, partner.id, currentUser.id),
    env.DB.prepare(
      `DELETE FROM chat_streaks WHERE min_user_id = ? AND max_user_id = ?`
    ).bind(Math.min(currentUser.id, partner.id), Math.max(currentUser.id, partner.id)),
  ]);

  if (env.MEDIA_BUCKET) {
    if (keys.size) {
      await Promise.allSettled(Array.from(keys).map((k) => env.MEDIA_BUCKET.delete(k)));
    }
    const minId = Math.min(currentUser.id, partner.id);
    const maxId = Math.max(currentUser.id, partner.id);
    const prefix = `chat-encrypted/${minId}_${maxId}/`;
    try {
      let cursor = undefined;
      for (let page = 0; page < 20; page++) {
        const listed = await env.MEDIA_BUCKET.list({ prefix, limit: 500, cursor });
        if (listed && listed.objects && listed.objects.length) {
          await Promise.allSettled(listed.objects.map((o) => env.MEDIA_BUCKET.delete(o.key)));
        }
        if (!listed || !listed.truncated || !listed.cursor) break;
        cursor = listed.cursor;
      }
    } catch {
      // Ignore R2 list errors
    }
  }

  return json({ deleted: true, handle: cleanHandle }, 200, corsHeaders);
}

async function purgeExpiredDeletedChatMessages(env) {
  try {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const rows = await env.DB.prepare(
      `SELECT id, media_urls FROM chat_messages WHERE deleted_at > 0 AND deleted_at < ? LIMIT 50`
    ).bind(cutoff).all();
    const expired = rows.results || [];
    if (!expired.length) return;

    if (env.MEDIA_BUCKET) {
      const keys = [];
      for (const r of expired) {
        for (const u of parseMediaUrls(r.media_urls)) {
          if (u.startsWith('/api/chat/media/')) {
            const k = u.slice('/api/chat/media/'.length);
            if (k.startsWith('chat-encrypted/')) keys.push(k);
          }
        }
      }
      if (keys.length) {
        await Promise.allSettled(keys.map((k) => env.MEDIA_BUCKET.delete(k)));
      }
    }

    const placeholders = expired.map(() => '?').join(',');
    await env.DB.prepare(`DELETE FROM chat_messages WHERE id IN (${placeholders})`)
      .bind(...expired.map((r) => r.id))
      .run();
  } catch {
    // Ignore background purge errors
  }
}

// ============================================================================
// Encrypted Chat Media in R2 (AES-256-GCM, 2-party access only)
// ============================================================================
async function deriveChatMediaKey(env, minId, maxId) {
  const secret = env.CHAT_MEDIA_SECRET || env.SPAC2_JWT_SECRET || 'spac2_ecosystem_super_secret_jwt_key_2026_x89a!';
  const raw = new TextEncoder().encode(`${secret}:orbit-chat:${minId}:${maxId}`);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  return await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function handleChatMediaUpload(request, env, currentUser, corsHeaders) {
  if (!env.MEDIA_BUCKET) {
    return json({ error: 'R2 MEDIA_BUCKET is not bound' }, 500, corsHeaders);
  }
  const formData = await request.formData();
  const file = formData.get('file');
  const toHandle = String(formData.get('to_handle') || '').replace(/^@+/, '').trim();
  if (!file || typeof file === 'string') {
    return json({ error: 'Missing image file' }, 400, corsHeaders);
  }
  if (!toHandle) {
    return json({ error: 'Missing recipient handle' }, 400, corsHeaders);
  }
  if (file.size > 10 * 1024 * 1024) {
    return json({ error: 'Image too large (max 10MB)' }, 413, corsHeaders);
  }
  const mime = String(file.type || 'image/jpeg').toLowerCase().split(';')[0].trim();
  if (!SAFE_CHAT_IMAGE_MIMES.has(mime)) {
    return json({ error: 'Only JPG, PNG, WebP, GIF, or HEIC images are allowed in chat' }, 400, corsHeaders);
  }

  const partner = await env.DB.prepare(
    `SELECT id FROM users WHERE LOWER(handle) = LOWER(?) LIMIT 1`
  ).bind(toHandle).first();
  if (!partner) return json({ error: 'Recipient not found' }, 404, corsHeaders);
  if (partner.id === currentUser.id) return json({ error: 'Invalid recipient' }, 400, corsHeaders);

  const blocked = await env.DB.prepare(
    `SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1`
  ).bind(currentUser.id, partner.id, partner.id, currentUser.id).first();
  if (blocked) return json({ error: 'Unable to send media to this user' }, 403, corsHeaders);

  const minId = Math.min(currentUser.id, partner.id);
  const maxId = Math.max(currentUser.id, partner.id);
  const folder = `chat-encrypted/${minId}_${maxId}`;
  const key = `${folder}/${Date.now()}-${crypto.randomUUID()}.enc`;

  const plainBytes = new Uint8Array(await file.arrayBuffer());
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveChatMediaKey(env, minId, maxId);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, plainBytes);
  const cipherBytes = new Uint8Array(cipherBuf);

  const combined = new Uint8Array(12 + cipherBytes.length);
  combined.set(iv, 0);
  combined.set(cipherBytes, 12);

  await env.MEDIA_BUCKET.put(key, combined, {
    httpMetadata: { contentType: 'application/octet-stream' },
    customMetadata: { origType: mime, senderId: String(currentUser.id), pair: `${minId}_${maxId}` },
  });

  return json({ url: `/api/chat/media/${key}` }, 201, corsHeaders);
}

async function handleServeEncryptedChatMedia(env, currentUser, key, corsHeaders) {
  if (!env.MEDIA_BUCKET) {
    return json({ error: 'R2 MEDIA_BUCKET is not bound' }, 500, corsHeaders);
  }
  const match = String(key || '').match(/^chat-encrypted\/(\d+)_(\d+)\/[a-zA-Z0-9_.-]+\.enc$/);
  if (!match) {
    return json({ error: 'Invalid media key' }, 400, corsHeaders);
  }
  const minId = Number(match[1]);
  const maxId = Number(match[2]);
  if (currentUser.id !== minId && currentUser.id !== maxId) {
    return json({ error: 'Forbidden' }, 403, corsHeaders);
  }

  const obj = await env.MEDIA_BUCKET.get(key);
  if (!obj) {
    return json({ error: 'Media not found' }, 404, corsHeaders);
  }

  const combined = new Uint8Array(await obj.arrayBuffer());
  if (combined.length <= 12) {
    return json({ error: 'Corrupted media' }, 500, corsHeaders);
  }
  const iv = combined.slice(0, 12);
  const cipherBytes = combined.slice(12);
  const aesKey = await deriveChatMediaKey(env, minId, maxId);

  try {
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, cipherBytes);
    const rawOrigType = String((obj.customMetadata && obj.customMetadata.origType) || 'image/jpeg').toLowerCase().split(';')[0].trim();
    const origType = SAFE_CHAT_IMAGE_MIMES.has(rawOrigType) ? rawOrigType : 'application/octet-stream';
    return new Response(plainBuf, {
      status: 200,
      headers: {
        'Content-Type': origType,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'private, max-age=86400',
        ...corsHeaders,
      },
    });
  } catch {
    return json({ error: 'Unable to decrypt media' }, 500, corsHeaders);
  }
}
