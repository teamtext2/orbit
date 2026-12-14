/**
 * Spac2 Orbit — 1-on-1 Direct Chat, Encrypted R2 Media, Pin/Archive, Reactions & Streaks
 */

import {
  DEFAULT_AVATAR_URL,
  SAFE_CHAT_IMAGE_MIMES,
  json,
  parseMediaUrls,
  extractR2Key,
  mapPostRows,
} from './utils.js';
import { sendPushToUsers } from './push.js';
import { emitToUserSocket } from './ws.js';

export const CHAT_REACTION_EMOJIS = ['❤️', '😂', '😮', '😢', '😡', '👍'];

export function parseChatReactions(raw, viewerId = 0) {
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

export async function attachSharedPostsToMessages(env, messages, viewerId) {
  if (!Array.isArray(messages) || !messages.length) return messages;
  const postIds = [...new Set(messages.map((m) => m.shared_post_id).filter(Boolean))];
  if (!postIds.length) return messages;

  const placeholders = postIds.map(() => '?').join(',');
  const res = await env.DB.prepare(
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

function getOrbitDayKeys(nowMs = Date.now()) {
  const offsetMs = 7 * 3600 * 1000;
  const todayKey = new Date(nowMs + offsetMs).toISOString().slice(0, 10);
  const yesterdayKey = new Date(nowMs + offsetMs - 86400000).toISOString().slice(0, 10);
  return { todayKey, yesterdayKey };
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
  for (const r of rows.results || []) {
    const isMine = r.sender_id === currentUser.id;
    const partnerId = isMine ? r.receiver_id : r.sender_id;
    const isDeleted = Number(r.deleted_at || 0) > 0;
    const isUnread = !isMine && !r.is_read && !isDeleted;

    if (!partnerMap.has(partnerId)) {
      const mUrls = isDeleted ? [] : parseMediaUrls(r.media_urls);
      partnerMap.set(partnerId, {
        partner_id: partnerId,
        has_sent: isMine,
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
    } else {
      if (isMine) partnerMap.get(partnerId).has_sent = true;
      if (isUnread) partnerMap.get(partnerId).unread_count += 1;
    }
  }

  const partnerIds = Array.from(partnerMap.keys());
  if (!partnerIds.length) {
    return json({ threads: [], total_unread: 0, archived_count: 0 }, 200, corsHeaders);
  }

  const placeholders = partnerIds.map(() => '?').join(',');
  const [usersRes, prefsRes, streaksRes, followingRes] = await Promise.all([
    env.DB.prepare(
      `SELECT u.id, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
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
    env.DB.prepare(
      `SELECT following_id FROM follows WHERE follower_id = ? AND following_id IN (${placeholders})`
    ).bind(currentUser.id, ...partnerIds).all().catch(() => ({ results: [] })),
  ]);

  const { todayKey, yesterdayKey } = getOrbitDayKeys();
  const followingSet = new Set((followingRes.results || []).map((f) => f.following_id));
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
  let archivedUnread = 0;
  for (const [pid, meta] of partnerMap.entries()) {
    const u = userById.get(pid);
    if (!u) continue;
    const pref = prefMap.get(pid);
    const isStranger = !followingSet.has(pid) && !meta.has_sent;
    const isPinned = Boolean(pref && pref.is_pinned);
    const isArchived = pref ? Boolean(pref.is_archived) : isStranger;
    if (isArchived) {
      archivedCount += 1;
      archivedUnread += meta.unread_count;
    } else {
      inboxUnread += meta.unread_count;
    }
    threads.push({
      user: {
        handle: u.handle,
        name: u.name,
        avatar_url: u.avatar_url || DEFAULT_AVATAR_URL,
        is_verified: Number(u.is_verified || 0),
        badge_country: u.badge_country || '',
        badge_org_name: u.badge_org_name || '',
        badge_org_icon: u.badge_org_icon || '',
      },
      last_message: meta.last_message,
      unread_count: meta.unread_count,
      is_pinned: isPinned,
      is_archived: isArchived,
      is_stranger: isStranger,
      streak: streakMap.get(pid) || { days: 0, active: false, today_done: false },
    });
  }

  threads.sort(
    (a, b) =>
      (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0) ||
      Number(b.last_message?.created_at || 0) - Number(a.last_message?.created_at || 0)
  );

  return json({ threads, total_unread: inboxUnread, archived_count: archivedCount, archived_unread: archivedUnread }, 200, corsHeaders);
}

async function handleGetChatUsers(env, currentUser, q, corsHeaders) {
  let rows = [];
  const cleanQ = String(q || '').replace(/^@+/, '').trim();
  if (cleanQ) {
    const escaped = cleanQ.replace(/[\\%_]/g, '\\$&');
    const likeQ = `%${escaped}%`;
    const prefixQ = `${escaped}%`;
    const res = await env.DB.prepare(
      `SELECT u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
              EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id) AS is_following,
              EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = u.id AND f2.following_id = ?) AS follows_me
       FROM users u
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE u.id != ?
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
         AND (
           LOWER(u.handle) LIKE LOWER(?) ESCAPE '\\'
           OR LOWER(u.name) LIKE LOWER(?) ESCAPE '\\'
           OR LOWER(COALESCE(op.display_name, '')) LIKE LOWER(?) ESCAPE '\\'
         )
       ORDER BY
         (LOWER(u.handle) = LOWER(?)) DESC,
         (LOWER(u.handle) LIKE LOWER(?) ESCAPE '\\') DESC,
         (LOWER(COALESCE(NULLIF(op.display_name, ''), u.name)) LIKE LOWER(?) ESCAPE '\\') DESC,
         (is_following AND follows_me) DESC,
         is_following DESC,
         u.followers_count DESC,
         u.created_at DESC
       LIMIT 20`
    )
      .bind(
        currentUser.id,
        currentUser.id,
        currentUser.id,
        currentUser.id,
        likeQ,
        likeQ,
        likeQ,
        cleanQ,
        prefixQ,
        prefixQ
      )
      .all();
    rows = res.results || [];
  } else {
    const [msgRes, followingRes, followersRes, blockedRes] = await Promise.all([
      env.DB.prepare(
        `SELECT sender_id, receiver_id, created_at
         FROM chat_messages
         WHERE sender_id = ? OR receiver_id = ?
         ORDER BY created_at DESC
         LIMIT 200`
      ).bind(currentUser.id, currentUser.id).all(),
      env.DB.prepare(
        `SELECT following_id AS uid, created_at FROM follows WHERE follower_id = ? ORDER BY created_at DESC LIMIT 80`
      ).bind(currentUser.id).all(),
      env.DB.prepare(
        `SELECT follower_id AS uid FROM follows WHERE following_id = ? LIMIT 120`
      ).bind(currentUser.id).all(),
      env.DB.prepare(
        `SELECT blocked_id AS uid FROM blocks WHERE blocker_id = ?
         UNION
         SELECT blocker_id AS uid FROM blocks WHERE blocked_id = ?`
      ).bind(currentUser.id, currentUser.id).all(),
    ]);

    const blockedSet = new Set((blockedRes.results || []).map((r) => r.uid));
    const followingMap = new Map();
    for (const r of followingRes.results || []) {
      if (r.uid && r.uid !== currentUser.id && !blockedSet.has(r.uid)) {
        followingMap.set(r.uid, Number(r.created_at || 0));
      }
    }
    const followerSet = new Set(
      (followersRes.results || []).map((r) => r.uid).filter((uid) => uid && uid !== currentUser.id && !blockedSet.has(uid))
    );

    const chatStats = new Map();
    for (const m of msgRes.results || []) {
      const partnerId = m.sender_id === currentUser.id ? m.receiver_id : m.sender_id;
      if (!partnerId || partnerId === currentUser.id || blockedSet.has(partnerId)) continue;
      const ts = Number(m.created_at || 0);
      const prev = chatStats.get(partnerId);
      if (prev) {
        prev.count += 1;
        if (ts > prev.lastAt) prev.lastAt = ts;
      } else {
        chatStats.set(partnerId, { count: 1, lastAt: ts });
      }
    }

    const candidateIds = new Set([...chatStats.keys(), ...followingMap.keys()]);
    if (candidateIds.size > 0) {
      const idList = Array.from(candidateIds).slice(0, 60);
      const placeholders = idList.map(() => '?').join(',');
      const usersRes = await env.DB.prepare(
        `SELECT u.id, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon, u.followers_count,
                COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
                COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url
         FROM users u
         LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
         WHERE u.id IN (${placeholders})`
      ).bind(...idList).all();

      const scored = (usersRes.results || []).map((u) => {
        const chat = chatStats.get(u.id);
        const chatCount = chat ? chat.count : 0;
        const lastChatAt = chat ? chat.lastAt : 0;
        const isFollowing = followingMap.has(u.id);
        const isMutual = isFollowing && followerSet.has(u.id);
        const followAt = followingMap.get(u.id) || 0;
        const score =
          (chatCount > 0 ? 1000 : 0) +
          Math.min(chatCount, 100) * 15 +
          (isMutual ? 500 : isFollowing ? 150 : 0);
        return { u, score, lastChatAt, followAt };
      });

      scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.lastChatAt !== a.lastChatAt) return b.lastChatAt - a.lastChatAt;
        if (b.followAt !== a.followAt) return b.followAt - a.followAt;
        return Number(b.u.followers_count || 0) - Number(a.u.followers_count || 0);
      });

      rows = scored.slice(0, 10).map((item) => item.u);
    }
  }

  const users = rows.map((u) => ({
    handle: u.handle,
    name: u.name,
    avatar_url: u.avatar_url || DEFAULT_AVATAR_URL,
    is_verified: Number(u.is_verified || 0),
    badge_country: u.badge_country || '',
    badge_org_name: u.badge_org_name || '',
    badge_org_icon: u.badge_org_icon || '',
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
    const nowMs = Date.now();
    const readRes = await env.DB.prepare(
      `UPDATE chat_messages
       SET is_delivered = 1,
           delivered_at = COALESCE(NULLIF(delivered_at, 0), ?),
           is_read = 1,
           read_at = ?,
           updated_at = ?
       WHERE sender_id = ? AND receiver_id = ? AND is_read = 0`
    ).bind(nowMs, nowMs, nowMs, partner.id, currentUser.id).run();

    await env.DB.prepare(
      `UPDATE notifications SET is_read = 1 WHERE user_id = ? AND actor_id = ? AND type = 'message' AND is_read = 0`
    ).bind(currentUser.id, partner.id).run().catch(() => null);

    if (readRes && readRes.meta && readRes.meta.changes > 0) {
      emitToUserSocket(
        env,
        partner.id,
        {
          type: 'chat_read',
          partner_handle: currentUser.handle,
          read_at: nowMs,
          server_ts: nowMs,
        },
        ctx
      );
    }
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
function refreshStreakMilestoneContent(rawContent, currentUser, partner) {
  const prefix = '__ORBIT_STREAK_MILESTONE__:';
  if (typeof rawContent !== 'string' || !rawContent.startsWith(prefix)) return rawContent;
  try {
    const meta = JSON.parse(rawContent.slice(prefix.length));
    if (!meta || typeof meta !== 'object') return rawContent;
    const handles = Array.isArray(meta.handles) ? meta.handles : [];
    const names = Array.isArray(meta.names) ? [...meta.names] : [];
    const avatars = Array.isArray(meta.avatars) ? [...meta.avatars] : [];
    const meHandle = String(currentUser?.handle || '').toLowerCase();
    const partnerHandle = String(partner?.handle || '').toLowerCase();
    for (let i = 0; i < 2; i++) {
      const h = String(handles[i] || '').toLowerCase();
      if (h && h === meHandle) {
        names[i] = currentUser.name || currentUser.handle;
        avatars[i] = currentUser.avatar_url || DEFAULT_AVATAR_URL;
      } else if (h && h === partnerHandle) {
        names[i] = partner.name || partner.handle;
        avatars[i] = partner.avatar_url || DEFAULT_AVATAR_URL;
      }
    }
    return `${prefix}${JSON.stringify({ ...meta, names, avatars })}`;
  } catch {
    return rawContent;
  }
}

  const replyIds = Array.from(new Set(ordered.map((m) => m.reply_to_id).filter(Boolean)));
  const replyMediaMap = new Map();
  if (replyIds.length) {
    const ph = replyIds.map(() => '?').join(',');
    const replyRows = await env.DB.prepare(
      `SELECT id, media_urls FROM chat_messages WHERE id IN (${ph}) AND deleted_at = 0`
    ).bind(...replyIds).all();
    for (const rr of replyRows.results || []) {
      const mList = parseMediaUrls(rr.media_urls);
      if (mList.length) replyMediaMap.set(rr.id, mList[0]);
    }
  }

  const messages = await attachSharedPostsToMessages(
    env,
    ordered.map((m) => {
      const rx = parseChatReactions(m.liked_by_ids, currentUser.id);
      const isDeleted = Number(m.deleted_at || 0) > 0;
      return {
        id: m.id,
        content: isDeleted ? '' : refreshStreakMilestoneContent(m.content, currentUser, partner),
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
        reply_to_media: (!isDeleted && m.reply_to_id) ? (replyMediaMap.get(m.reply_to_id) || '') : '',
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
        is_verified: Number(partner.is_verified || 0),
        badge_country: partner.badge_country || '',
        badge_org_name: partner.badge_org_name || '',
        badge_org_icon: partner.badge_org_icon || '',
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

  await env.DB.prepare(
    `INSERT INTO chat_messages (id, sender_id, receiver_id, content, shared_post_id, media_urls, reply_to_id, reply_to_preview, reply_to_sender, is_read, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).bind(id, currentUser.id, partner.id, content, sharedPostId, storedMediaUrls, replyToId, replyToPreview, replyToSender, now, now).run();

  if (ctx && typeof ctx.waitUntil === 'function') {
    const callMatch = content.match(/#call\/([a-zA-Z0-9_-]+)/);
    const isStickerContent =
      content.startsWith('__ORBIT_STICKER__:') || content.startsWith('__ORBIT_STICKER_URL__:');
    const pushTitle = callMatch ? `${currentUser.name} is calling you` : `${currentUser.name} sent a message`;
    const pushBody = callMatch
      ? 'Tap to join the 1-on-1 P2P video call on Orbit.'
      : isStickerContent
      ? 'Sticker'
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
        icon: currentUser.avatar_url || '',
        url: pushUrl,
        tag: callMatch ? `call-${callMatch[1]}` : `chat-${currentUser.handle}`,
      })
    );
  }

  let replyToMedia = '';
  if (replyToId) {
    const origRow = await env.DB.prepare(
      `SELECT media_urls FROM chat_messages WHERE id = ? AND deleted_at = 0 LIMIT 1`
    ).bind(replyToId).first();
    if (origRow) {
      const origMedia = parseMediaUrls(origRow.media_urls);
      replyToMedia = origMedia[0] || '';
    }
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
    reply_to_media: replyToMedia,
    likes_count: 0,
    liked_by_me: false,
    is_mine: true,
    created_at: now,
  };
  if (sharedPostId) {
    await attachSharedPostsToMessages(env, [message], currentUser.id);
  }

  const streakResult = await updateChatStreakOnMessage(env, currentUser, partner, now + 1);

  const socketMeta = {
    sender_handle: currentUser.handle,
    sender_name: currentUser.name,
    sender_avatar: currentUser.avatar_url || DEFAULT_AVATAR_URL,
    sender_verified: Number(currentUser.is_verified || 0),
    receiver_handle: partner.handle,
  };
  emitToUserSocket(
    env,
    partner.id,
    {
      type: 'chat_message',
      message: { ...message, ...socketMeta, is_mine: false, partner_handle: currentUser.handle },
      milestone_message: streakResult.milestoneMessage
        ? { ...streakResult.milestoneMessage, ...socketMeta, is_mine: false, partner_handle: currentUser.handle }
        : null,
      streak: streakResult.streak || null,
      server_ts: Date.now(),
    },
    ctx
  );
  emitToUserSocket(
    env,
    currentUser.id,
    {
      type: 'chat_message',
      client_id: String((body && body.client_id) || '').slice(0, 80),
      message: { ...message, ...socketMeta, is_mine: true, partner_handle: partner.handle },
      milestone_message: streakResult.milestoneMessage
        ? { ...streakResult.milestoneMessage, ...socketMeta, is_mine: true, partner_handle: partner.handle }
        : null,
      streak: streakResult.streak || null,
      server_ts: Date.now(),
    },
    ctx
  );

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

async function handleToggleChatMessageLike(env, currentUser, messageId, body, corsHeaders, ctx = null) {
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

  const nowMs = Date.now();
  const serialized = Object.keys(rx.map).length ? JSON.stringify(rx.map) : '';
  await env.DB.prepare(
    `UPDATE chat_messages SET liked_by_ids = ?, updated_at = ? WHERE id = ?`
  ).bind(serialized, nowMs, messageId).run();

  const updated = parseChatReactions(serialized, currentUser.id);
  const participants = msg.sender_id === msg.receiver_id ? [msg.sender_id] : [msg.sender_id, msg.receiver_id];
  for (const uid of participants) {
    const viewRx = parseChatReactions(serialized, uid);
    emitToUserSocket(
      env,
      uid,
      {
        type: 'chat_receipt',
        receipt: {
          id: messageId,
          likes_count: viewRx.total,
          liked_by_me: viewRx.liked_by_me,
          my_reaction: viewRx.my_reaction,
          reactions: viewRx.reactions,
        },
        server_ts: nowMs,
      },
      ctx
    );
  }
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

async function handleToggleChatMessagePin(env, currentUser, messageId, corsHeaders, ctx = null) {
  const msg = await env.DB.prepare(
    `SELECT id, sender_id, receiver_id, is_pinned, deleted_at FROM chat_messages WHERE id = ? LIMIT 1`
  ).bind(messageId).first();
  if (!msg || Number(msg.deleted_at || 0) > 0) return json({ error: 'Message not found' }, 404, corsHeaders);
  if (msg.sender_id !== currentUser.id && msg.receiver_id !== currentUser.id) {
    return json({ error: 'Forbidden' }, 403, corsHeaders);
  }
  const nowMs = Date.now();
  const nextPinned = msg.is_pinned ? 0 : 1;
  await env.DB.prepare(`UPDATE chat_messages SET is_pinned = ?, updated_at = ? WHERE id = ?`).bind(nextPinned, nowMs, messageId).run();
  const participants = msg.sender_id === msg.receiver_id ? [msg.sender_id] : [msg.sender_id, msg.receiver_id];
  for (const uid of participants) {
    emitToUserSocket(
      env,
      uid,
      {
        type: 'chat_receipt',
        receipt: { id: messageId, is_pinned: Boolean(nextPinned) },
        server_ts: nowMs,
      },
      ctx
    );
  }
  return json({ id: messageId, is_pinned: Boolean(nextPinned) }, 200, corsHeaders);
}

async function handleDeleteChatMessage(env, currentUser, messageId, corsHeaders, ctx = null) {
  const msg = await env.DB.prepare(
    `SELECT id, sender_id, receiver_id FROM chat_messages WHERE id = ? LIMIT 1`
  ).bind(messageId).first();
  if (!msg) return json({ error: 'Message not found' }, 404, corsHeaders);
  if (msg.sender_id !== currentUser.id) return json({ error: 'Forbidden' }, 403, corsHeaders);

  const nowMs = Date.now();
  await env.DB.prepare(
    `UPDATE chat_messages SET deleted_at = ?, is_pinned = 0, updated_at = ? WHERE id = ? AND sender_id = ?`
  ).bind(nowMs, nowMs, messageId, currentUser.id).run();
  const participants = msg.sender_id === msg.receiver_id ? [msg.sender_id] : [msg.sender_id, msg.receiver_id];
  for (const uid of participants) {
    emitToUserSocket(
      env,
      uid,
      {
        type: 'chat_receipt',
        receipt: { id: messageId, is_deleted: true, is_pinned: false },
        server_ts: nowMs,
      },
      ctx
    );
  }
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
    if (!existing) {
      const [followRow, sentRow] = await Promise.all([
        env.DB.prepare(`SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ? LIMIT 1`).bind(currentUser.id, partner.id).first(),
        env.DB.prepare(`SELECT 1 FROM chat_messages WHERE sender_id = ? AND receiver_id = ? LIMIT 1`).bind(currentUser.id, partner.id).first(),
      ]);
      const isStrangerDefaultArchived = !followRow && !sentRow;
      nextArchived = isStrangerDefaultArchived ? 0 : 1;
    } else {
      nextArchived = nextArchived ? 0 : 1;
    }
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

async function handleChatAvatarProxy(url, env, corsHeaders) {
  const handle = String(url.searchParams.get('handle') || '').replace(/^@+/, '').trim().toLowerCase();
  if (!handle) return new Response('Missing handle', { status: 400, headers: corsHeaders });

  const row = await env.DB.prepare(
    `SELECT COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url
     FROM users u
     LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
     WHERE LOWER(u.handle) = ? OR LOWER(op.custom_handle) = ?
     LIMIT 1`
  ).bind(handle, handle).first();

  let avatarUrl = String(row?.avatar_url || '').trim();
  if (!avatarUrl || avatarUrl === DEFAULT_AVATAR_URL || /\.svg(?:$|\?)/i.test(avatarUrl)) {
    return new Response('Default avatar', { status: 404, headers: corsHeaders });
  }
  if (avatarUrl.startsWith('/')) {
    avatarUrl = `https://orbit.spac2.com${avatarUrl}`;
  } else if (/^media\//i.test(avatarUrl)) {
    avatarUrl = `https://orbit.spac2.com/${avatarUrl}`;
  }

  const r2Key = extractR2Key(avatarUrl, env);
  if (r2Key && env.MEDIA_BUCKET) {
    const obj = await env.MEDIA_BUCKET.get(r2Key);
    if (obj) {
      const ct = String(obj.httpMetadata?.contentType || 'image/jpeg');
      return new Response(obj.body, {
        status: 200,
        headers: {
          'Content-Type': ct.startsWith('image/') ? ct : 'image/jpeg',
          'Cache-Control': 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff',
          ...corsHeaders,
        },
      });
    }
  }

  let parsed;
  try {
    parsed = new URL(avatarUrl);
  } catch {
    return new Response('Invalid avatar URL', { status: 400, headers: corsHeaders });
  }
  if (parsed.protocol !== 'https:') {
    return new Response('Forbidden URL protocol', { status: 403, headers: corsHeaders });
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
  ) {
    return new Response('Forbidden host', { status: 403, headers: corsHeaders });
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: { Accept: 'image/*' },
    });
    if (!upstream.ok) return new Response('Upstream error', { status: 502, headers: corsHeaders });
    const ct = String(upstream.headers.get('Content-Type') || '').toLowerCase().split(';')[0].trim();
    if (!ct.startsWith('image/') || ct === 'image/svg+xml') {
      return new Response('Unsupported image type', { status: 415, headers: corsHeaders });
    }
    return new Response(upstream.body, {
      status: 200,
      headers: {
        'Content-Type': ct,
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
        ...corsHeaders,
      },
    });
  } catch {
    return new Response('Avatar fetch failed', { status: 502, headers: corsHeaders });
  }
}

async function handleReportChatThread(env, currentUser, partnerHandle, body, corsHeaders) {
  const cleanHandle = String(partnerHandle || '').replace(/^@+/, '').trim();
  if (!cleanHandle) return json({ error: 'Missing handle' }, 400, corsHeaders);

  const partner = await env.DB.prepare(
    `SELECT id FROM users WHERE LOWER(handle) = LOWER(?) LIMIT 1`
  ).bind(cleanHandle).first();
  if (!partner) return json({ error: 'User not found' }, 404, corsHeaders);
  if (partner.id === currentUser.id) return json({ error: 'Cannot report yourself' }, 400, corsHeaders);

  const reason = String(body?.reason || 'Spam').trim().slice(0, 80) || 'Spam';
  const details = String(body?.details || '').trim().slice(0, 400);
  const now = Date.now();

  await env.DB.prepare(
    `INSERT INTO chat_reports (id, reporter_id, reported_user_id, reason, details, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?)
     ON CONFLICT(reporter_id, reported_user_id) DO UPDATE SET
       reason = excluded.reason,
       details = excluded.details,
       status = 'pending',
       created_at = excluded.created_at`
  ).bind(crypto.randomUUID(), currentUser.id, partner.id, reason, details, now).run();

  return json({ status: 'reported' }, 201, corsHeaders);
}

export async function handleChatRoute(request, url, env, currentUser, corsHeaders, ctx) {
  if (!url.pathname.startsWith('/api/chat/')) return null;
  if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);

  if (url.pathname === '/api/chat/avatar-proxy' && request.method === 'GET') {
    return await handleChatAvatarProxy(url, env, corsHeaders);
  }

  if (url.pathname === '/api/chat/media/upload' && request.method === 'POST') {
    return await handleChatMediaUpload(request, env, currentUser, corsHeaders);
  }
  if (url.pathname.startsWith('/api/chat/media/') && request.method === 'GET') {
    const key = decodeURIComponent(url.pathname.slice('/api/chat/media/'.length));
    return await handleServeEncryptedChatMedia(env, currentUser, key, corsHeaders);
  }
  if (url.pathname === '/api/chat/threads' && request.method === 'GET') {
    return await handleGetChatThreads(env, currentUser, corsHeaders, ctx);
  }
  const chatThreadActionMatch = url.pathname.match(/^\/api\/chat\/threads\/([^/]+)\/(pin|archive)$/);
  if (chatThreadActionMatch && request.method === 'POST') {
    return await handleToggleChatThreadPref(
      env,
      currentUser,
      decodeURIComponent(chatThreadActionMatch[1]),
      chatThreadActionMatch[2],
      corsHeaders
    );
  }
  const chatThreadReportMatch = url.pathname.match(/^\/api\/chat\/threads\/([^/]+)\/report$/);
  if (chatThreadReportMatch && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    return await handleReportChatThread(
      env,
      currentUser,
      decodeURIComponent(chatThreadReportMatch[1]),
      body,
      corsHeaders
    );
  }
  const chatThreadMatch = url.pathname.match(/^\/api\/chat\/threads\/([^/]+)$/);
  if (chatThreadMatch && request.method === 'DELETE') {
    return await handleDeleteChatThread(env, currentUser, decodeURIComponent(chatThreadMatch[1]), corsHeaders);
  }
  if (url.pathname === '/api/chat/users' && request.method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim();
    return await handleGetChatUsers(env, currentUser, q, corsHeaders);
  }
  if (url.pathname === '/api/chat/messages' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    return await handleSendChatMessage(env, currentUser, body, corsHeaders, ctx);
  }
  const chatLikeMatch = url.pathname.match(/^\/api\/chat\/messages\/([^/]+)\/like$/);
  if (chatLikeMatch && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    return await handleToggleChatMessageLike(env, currentUser, decodeURIComponent(chatLikeMatch[1]), body, corsHeaders, ctx);
  }
  const chatPinMatch = url.pathname.match(/^\/api\/chat\/messages\/([^/]+)\/pin$/);
  if (chatPinMatch && request.method === 'POST') {
    return await handleToggleChatMessagePin(env, currentUser, decodeURIComponent(chatPinMatch[1]), corsHeaders, ctx);
  }
  const chatUserMatch = url.pathname.match(/^\/api\/chat\/messages\/([^/]+)$/);
  if (chatUserMatch && request.method === 'GET') {
    const limit = Math.min(30, Math.max(1, Number(url.searchParams.get('limit') || 20)));
    const before = Math.max(0, Number(url.searchParams.get('before') || 0));
    return await handleGetChatMessages(env, currentUser, decodeURIComponent(chatUserMatch[1]), limit, before, corsHeaders, ctx);
  }
  if (chatUserMatch && request.method === 'DELETE') {
    return await handleDeleteChatMessage(env, currentUser, decodeURIComponent(chatUserMatch[1]), corsHeaders, ctx);
  }
  return json({ error: 'Not Found' }, 404, corsHeaders);
}
