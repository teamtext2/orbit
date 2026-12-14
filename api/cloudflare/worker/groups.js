/**
 * Spac2 Orbit — Group Chat (Max 10 Members), Roles & Permissions, Optimized Push & Realtime
 */

import { DEFAULT_AVATAR_URL, json, parseMediaUrls, extractR2Key } from './utils.js';
import { sendPushToUsers } from './push.js';
import { emitToUserSocket } from './ws.js';
import { parseChatReactions, attachSharedPostsToMessages } from './chat.js';

export const MAX_GROUP_MEMBERS = 10;

let groupTablesReady = false;
export async function ensureGroupTables(env) {
  if (groupTablesReady || !env.DB) return;
  const stmts = [
    `CREATE TABLE IF NOT EXISTS chat_groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      owner_id INTEGER NOT NULL,
      invite_code TEXT UNIQUE,
      only_admin_edit INTEGER NOT NULL DEFAULT 0,
      only_admin_invite INTEGER NOT NULL DEFAULT 0,
      only_admin_send INTEGER NOT NULL DEFAULT 0,
      deleted_at INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS chat_group_members (
      group_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      notify_mode TEXT NOT NULL DEFAULT 'all',
      is_archived INTEGER NOT NULL DEFAULT 0,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      last_read_at INTEGER NOT NULL DEFAULT 0,
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (group_id, user_id),
      FOREIGN KEY (group_id) REFERENCES chat_groups(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_cgm_user ON chat_group_members(user_id, is_pinned DESC, joined_at DESC)`,
    `CREATE TABLE IF NOT EXISTS chat_group_messages (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      sender_id INTEGER NOT NULL,
      msg_type TEXT NOT NULL DEFAULT 'text',
      content TEXT NOT NULL DEFAULT '',
      media_urls TEXT NOT NULL DEFAULT '',
      shared_post_id TEXT NOT NULL DEFAULT '',
      reply_to_id TEXT NOT NULL DEFAULT '',
      reply_to_preview TEXT NOT NULL DEFAULT '',
      reply_to_sender TEXT NOT NULL DEFAULT '',
      liked_by_ids TEXT NOT NULL DEFAULT '',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      deleted_at INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (group_id) REFERENCES chat_groups(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_cgmsg_group_time ON chat_group_messages(group_id, created_at DESC)`,
  ];
  for (const sql of stmts) {
    await env.DB.prepare(sql).run();
  }
  await env.DB.prepare(`ALTER TABLE chat_groups ADD COLUMN invite_code TEXT`).run().catch(() => null);
  await env.DB.prepare(`ALTER TABLE chat_groups ADD COLUMN deleted_at INTEGER NOT NULL DEFAULT 0`).run().catch(() => null);
  await env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_groups_invite ON chat_groups(invite_code)`).run().catch(() => null);
  groupTablesReady = true;
}

export async function purgeGroupCompletely(env, groupId) {
  const [grpRow, msgRows] = await Promise.all([
    env.DB.prepare(`SELECT avatar_url FROM chat_groups WHERE id = ? LIMIT 1`).bind(groupId).first(),
    env.DB.prepare(`SELECT media_urls FROM chat_group_messages WHERE group_id = ?`).bind(groupId).all(),
  ]);

  const keysToDelete = new Set();
  if (grpRow && grpRow.avatar_url) {
    const k = extractR2Key(grpRow.avatar_url, env);
    if (k) keysToDelete.add(k);
  }
  for (const r of msgRows.results || []) {
    for (const u of parseMediaUrls(r.media_urls)) {
      const k = extractR2Key(u, env);
      if (k) keysToDelete.add(k);
    }
  }

  if (keysToDelete.size && env.MEDIA_BUCKET) {
    await Promise.allSettled(Array.from(keysToDelete).map((k) => env.MEDIA_BUCKET.delete(k)));
  }

  await env.DB.batch([
    env.DB.prepare(`DELETE FROM chat_group_messages WHERE group_id = ?`).bind(groupId),
    env.DB.prepare(`DELETE FROM chat_group_members WHERE group_id = ?`).bind(groupId),
    env.DB.prepare(`DELETE FROM chat_groups WHERE id = ?`).bind(groupId),
  ]);
  return { r2_deleted: keysToDelete.size };
}

async function getGroupMember(env, groupId, userId) {
  return await env.DB.prepare(
    `SELECT group_id, user_id, role, notify_mode, is_archived, is_pinned, last_read_at, joined_at
     FROM chat_group_members WHERE group_id = ? AND user_id = ? LIMIT 1`
  )
    .bind(groupId, userId)
    .first();
}

async function getGroupMemberIds(env, groupId) {
  const res = await env.DB.prepare(
    `SELECT m.user_id, m.role, m.notify_mode, u.handle
     FROM chat_group_members m
     JOIN users u ON u.id = m.user_id
     WHERE m.group_id = ?`
  )
    .bind(groupId)
    .all();
  return res.results || [];
}

async function insertSystemMessage(env, groupId, actor, text, now) {
  const id = `gsys-${now.toString(36)}-${crypto.randomUUID().slice(0, 6)}`;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO chat_group_messages (id, group_id, sender_id, msg_type, content, created_at)
       VALUES (?, ?, ?, 'system', ?, ?)`
    ).bind(id, groupId, actor.id, text, now),
    env.DB.prepare(`UPDATE chat_groups SET updated_at = ? WHERE id = ?`).bind(now, groupId),
  ]);
  return {
    id,
    group_id: groupId,
    msg_type: 'system',
    content: text,
    media_urls: [],
    shared_post_id: '',
    shared_post: null,
    reply_to_id: '',
    reply_to_preview: '',
    reply_to_sender: '',
    is_pinned: false,
    is_deleted: false,
    is_mine: false,
    sender_handle: actor.handle,
    sender_name: actor.name,
    sender_avatar: actor.avatar_url || DEFAULT_AVATAR_URL,
    reactions: [],
    likes_count: 0,
    liked_by_me: false,
    my_reaction: '',
    created_at: now,
  };
}

export function formatGroupMessageRow(r, viewerId) {
  const isDeleted = Number(r.deleted_at || 0) > 0;
  const rx = parseChatReactions(r.liked_by_ids, viewerId);
  const mediaUrls = isDeleted ? [] : parseMediaUrls(r.media_urls);
  return {
    id: r.id,
    group_id: r.group_id,
    msg_type: r.msg_type || 'text',
    content: isDeleted ? '' : r.content || '',
    shared_post_id: isDeleted ? '' : r.shared_post_id || '',
    shared_post: null,
    media_urls: mediaUrls,
    is_mine: Number(r.sender_id) === Number(viewerId),
    sender_handle: r.sender_handle || '',
    sender_name: r.sender_name || r.sender_handle || 'Orbit User',
    sender_avatar: r.sender_avatar || DEFAULT_AVATAR_URL,
    is_verified: Number(r.sender_verified || 0),
    reply_to_id: isDeleted ? '' : r.reply_to_id || '',
    reply_to_preview: isDeleted ? '' : r.reply_to_preview || '',
    reply_to_sender: isDeleted ? '' : r.reply_to_sender || '',
    is_pinned: Boolean(r.is_pinned) && !isDeleted,
    is_deleted: isDeleted,
    likes_count: isDeleted ? 0 : rx.total,
    liked_by_me: isDeleted ? false : rx.liked_by_me,
    my_reaction: isDeleted ? '' : rx.my_reaction,
    reactions: isDeleted ? [] : rx.reactions,
    created_at: Number(r.created_at || 0),
  };
}

export async function handleGroupRoutes(request, url, env, currentUser, corsHeaders, ctx) {
  if (!url.pathname.startsWith('/api/groups')) return null;
  if (!currentUser) return json({ error: 'Unauthorized' }, 401, corsHeaders);
  await ensureGroupTables(env);

  // 1. List my groups (merged with inbox threads on client)
  if (url.pathname === '/api/groups' && request.method === 'GET') {
    const res = await env.DB.prepare(
      `SELECT g.*,
              me.role AS my_role, me.notify_mode, me.is_archived, me.is_pinned, me.last_read_at,
              (SELECT COUNT(*) FROM chat_group_members m2 WHERE m2.group_id = g.id) AS member_count,
              (SELECT COUNT(*) FROM chat_group_messages gm
               WHERE gm.group_id = g.id AND gm.deleted_at = 0 AND gm.sender_id != ? AND gm.created_at > me.last_read_at) AS unread_count,
              lm.id AS lm_id, lm.content AS lm_content, lm.msg_type AS lm_type, lm.sender_id AS lm_sender_id,
              lm.media_urls AS lm_media_urls, lm.shared_post_id AS lm_shared_post_id, lm.created_at AS lm_created_at,
              lm.deleted_at AS lm_deleted_at,
              COALESCE(NULLIF(op.display_name, ''), su.name, su.handle) AS lm_sender_name,
              su.handle AS lm_sender_handle
       FROM chat_group_members me
       JOIN chat_groups g ON g.id = me.group_id
       LEFT JOIN chat_group_messages lm ON lm.id = (
         SELECT id FROM chat_group_messages WHERE group_id = g.id ORDER BY created_at DESC LIMIT 1
       )
       LEFT JOIN users su ON su.id = lm.sender_id
       LEFT JOIN orbit_user_profiles op ON op.user_id = su.id
       WHERE me.user_id = ? AND COALESCE(g.deleted_at, 0) = 0
       ORDER BY me.is_pinned DESC, COALESCE(lm.created_at, g.updated_at) DESC`
    )
      .bind(currentUser.id, currentUser.id)
      .all();

    const groups = (res.results || []).map((r) => {
      const lmDeleted = Number(r.lm_deleted_at || 0) > 0;
      const lmMedia = !lmDeleted && r.lm_media_urls ? parseMediaUrls(r.lm_media_urls) : [];
      return {
        is_group: true,
        group: {
          id: r.id,
          name: r.name,
          avatar_url: r.avatar_url || '',
          invite_code: r.invite_code || '',
          owner_id: r.owner_id,
          member_count: Number(r.member_count || 1),
          my_role: r.my_role || 'member',
          notify_mode: r.notify_mode || 'all',
          only_admin_edit: Boolean(r.only_admin_edit),
          only_admin_invite: Boolean(r.only_admin_invite),
          only_admin_send: Boolean(r.only_admin_send),
        },
        unread_count: Number(r.unread_count || 0),
        is_pinned: Boolean(r.is_pinned),
        is_archived: Boolean(r.is_archived),
        last_message: r.lm_id
          ? {
              id: r.lm_id,
              msg_type: r.lm_type || 'text',
              content: lmDeleted ? 'Tin nhắn đã bị xóa' : r.lm_content || '',
              shared_post_id: lmDeleted ? '' : r.lm_shared_post_id || '',
              media_count: lmMedia.length,
              is_mine: Number(r.lm_sender_id) === Number(currentUser.id),
              sender_name: r.lm_sender_name || '',
              sender_handle: r.lm_sender_handle || '',
              created_at: Number(r.lm_created_at || r.updated_at || 0),
            }
          : {
              id: '',
              msg_type: 'system',
              content: 'Nhóm mới tạo',
              media_count: 0,
              is_mine: false,
              sender_name: '',
              sender_handle: '',
              created_at: Number(r.updated_at || r.created_at || 0),
            },
      };
    });

    return json({ groups }, 200, corsHeaders);
  }

  // 2. Create Group (max 10 members)
  if (url.pathname === '/api/groups' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const name = String(body.name || '').trim().slice(0, 60);
    if (!name) return json({ error: 'Vui lòng nhập tên nhóm' }, 400, corsHeaders);

    const avatarUrl = String(body.avatar_url || '').trim().slice(0, 600);
    const rawHandles = Array.isArray(body.member_handles) ? body.member_handles : [];
    const handles = Array.from(
      new Set(
        rawHandles
          .map((h) => String(h || '').replace(/^@+/, '').trim().toLowerCase())
          .filter((h) => h && h !== String(currentUser.handle || '').toLowerCase())
      )
    ).slice(0, MAX_GROUP_MEMBERS - 1);

    let invitedUsers = [];
    if (handles.length) {
      const ph = handles.map(() => '?').join(',');
      const uRes = await env.DB.prepare(
        `SELECT id, handle, name FROM users WHERE LOWER(handle) IN (${ph})`
      )
        .bind(...handles)
        .all();
      invitedUsers = uRes.results || [];
    }

    if (1 + invitedUsers.length > MAX_GROUP_MEMBERS) {
      return json({ error: `Nhóm tối đa ${MAX_GROUP_MEMBERS} thành viên` }, 400, corsHeaders);
    }

    const now = Date.now();
    const groupId = `grp-${now.toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
    const inviteCode = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
    const sysId = `gsys-${now.toString(36)}-${crypto.randomUUID().slice(0, 6)}`;

    const batch = [
      env.DB.prepare(
        `INSERT INTO chat_groups (id, name, avatar_url, owner_id, invite_code, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(groupId, name, avatarUrl, currentUser.id, inviteCode, now, now),
      env.DB.prepare(
        `INSERT INTO chat_group_members (group_id, user_id, role, notify_mode, last_read_at, joined_at)
         VALUES (?, ?, 'owner', 'all', ?, ?)`
      ).bind(groupId, currentUser.id, now, now),
      ...invitedUsers.map((u) =>
        env.DB.prepare(
          `INSERT INTO chat_group_members (group_id, user_id, role, notify_mode, last_read_at, joined_at)
           VALUES (?, ?, 'member', 'all', 0, ?)`
        ).bind(groupId, u.id, now)
      ),
      env.DB.prepare(
        `INSERT INTO chat_group_messages (id, group_id, sender_id, msg_type, content, created_at)
         VALUES (?, ?, ?, 'system', ?, ?)`
      ).bind(sysId, groupId, currentUser.id, `đã tạo nhóm "${name}"`, now),
    ];

    await env.DB.batch(batch);

    for (const u of invitedUsers) {
      emitToUserSocket(env, u.id, { type: 'group_update', group_id: groupId, action: 'added' }, ctx);
    }
    if (invitedUsers.length && ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(
        sendPushToUsers(
          env,
          invitedUsers.map((u) => u.id),
          {
            title: `${currentUser.name} đã thêm bạn vào nhóm ${name}`,
            body: 'Nhấn để mở cuộc trò chuyện nhóm trên Orbit',
            icon: avatarUrl || currentUser.avatar_url || '',
            url: `/#group/${groupId}`,
            tag: `group-${groupId}`,
          }
        )
      );
    }

    return json(
      {
        group: {
          id: groupId,
          name,
          avatar_url: avatarUrl,
          invite_code: inviteCode,
          owner_id: currentUser.id,
          member_count: 1 + invitedUsers.length,
          my_role: 'owner',
          notify_mode: 'all',
          only_admin_edit: false,
          only_admin_invite: false,
          only_admin_send: false,
        },
      },
      201,
      corsHeaders
    );
  }

  // 2b. Join Group via Permanent Invite Link
  const joinMatch = url.pathname.match(/^\/api\/groups\/join\/([a-zA-Z0-9_-]+)$/);
  if (joinMatch && request.method === 'POST') {
    const code = decodeURIComponent(joinMatch[1]).trim();
    const grp = await env.DB.prepare(`SELECT * FROM chat_groups WHERE invite_code = ? LIMIT 1`).bind(code).first();
    if (!grp || Number(grp.deleted_at || 0) > 0) {
      return json({ error: 'Nhóm không tồn tại hoặc đã bị giải tán' }, 404, corsHeaders);
    }
    const existing = await getGroupMember(env, grp.id, currentUser.id);
    if (existing) {
      return json({ group_id: grp.id, already_member: true }, 200, corsHeaders);
    }
    const members = await getGroupMemberIds(env, grp.id);
    if (members.length >= MAX_GROUP_MEMBERS) {
      return json({ error: `Nhóm đã đủ ${MAX_GROUP_MEMBERS} thành viên` }, 400, corsHeaders);
    }
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO chat_group_members (group_id, user_id, role, notify_mode, last_read_at, joined_at)
       VALUES (?, ?, 'member', 'all', ?, ?)`
    ).bind(grp.id, currentUser.id, now, now).run();
    const sysMsg = await insertSystemMessage(env, grp.id, currentUser, 'đã tham gia nhóm qua liên kết mời', now);
    for (const mem of members) {
      emitToUserSocket(env, mem.user_id, { type: 'group_update', group_id: grp.id, message: sysMsg }, ctx);
    }
    return json({ group_id: grp.id, joined: true }, 200, corsHeaders);
  }

  // Match /api/groups/:groupId/...
  const m = url.pathname.match(/^\/api\/groups\/([^/]+)(?:\/(.*))?$/);
  if (!m) return null;
  const groupId = decodeURIComponent(m[1]).trim();
  const subPath = (m[2] || '').replace(/\/+$/, '');
  if (!groupId) return json({ error: 'Invalid group id' }, 400, corsHeaders);

  const groupRow = await env.DB.prepare(`SELECT * FROM chat_groups WHERE id = ? AND COALESCE(deleted_at, 0) = 0 LIMIT 1`)
    .bind(groupId)
    .first();
  if (!groupRow) return json({ error: 'Không tìm thấy nhóm hoặc nhóm đã bị giải tán' }, 404, corsHeaders);

  const myMember = await getGroupMember(env, groupId, currentUser.id);
  if (!myMember) return json({ error: 'Bạn không phải thành viên của nhóm này' }, 403, corsHeaders);
  const isOwner = myMember.role === 'owner';
  const isAdminOrOwner = myMember.role === 'owner' || myMember.role === 'admin';

  // 3. GET /api/groups/:id (Group details + full member list + pinned messages)
  if (!subPath && request.method === 'GET') {
    const [membersRes, pinnedRes] = await Promise.all([
      env.DB.prepare(
        `SELECT m.role, m.joined_at, u.id, u.handle, u.is_verified,
                COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
                COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url, ?) AS avatar_url
         FROM chat_group_members m
         JOIN users u ON u.id = m.user_id
         LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
         WHERE m.group_id = ?
         ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, m.joined_at ASC`
      )
        .bind(DEFAULT_AVATAR_URL, groupId)
        .all(),
      env.DB.prepare(
        `SELECT gm.*, u.handle AS sender_handle,
                COALESCE(NULLIF(op.display_name, ''), u.name) AS sender_name,
                COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url, ?) AS sender_avatar
         FROM chat_group_messages gm
         JOIN users u ON u.id = gm.sender_id
         LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
         WHERE gm.group_id = ? AND gm.is_pinned = 1 AND gm.deleted_at = 0
         ORDER BY gm.created_at DESC LIMIT 20`
      )
        .bind(DEFAULT_AVATAR_URL, groupId)
        .all(),
    ]);

    const members = (membersRes.results || []).map((u) => ({
      id: u.id,
      handle: u.handle,
      name: u.name || u.handle,
      avatar_url: u.avatar_url || DEFAULT_AVATAR_URL,
      is_verified: Number(u.is_verified || 0),
      role: u.role,
      joined_at: Number(u.joined_at || 0),
    }));

    return json(
      {
        group: {
          id: groupRow.id,
          name: groupRow.name,
          avatar_url: groupRow.avatar_url || '',
          invite_code: groupRow.invite_code || '',
          owner_id: groupRow.owner_id,
          member_count: members.length,
          max_members: MAX_GROUP_MEMBERS,
          my_role: myMember.role,
          notify_mode: myMember.notify_mode || 'all',
          is_pinned: Boolean(myMember.is_pinned),
          is_archived: Boolean(myMember.is_archived),
          only_admin_edit: Boolean(groupRow.only_admin_edit),
          only_admin_invite: Boolean(groupRow.only_admin_invite),
          only_admin_send: Boolean(groupRow.only_admin_send),
          created_at: Number(groupRow.created_at || 0),
        },
        members,
        pinned_messages: (pinnedRes.results || []).map((r) => formatGroupMessageRow(r, currentUser.id)),
      },
      200,
      corsHeaders
    );
  }

  // 4. PATCH /api/groups/:id (Update group name, avatar, permissions)
  if (!subPath && request.method === 'PATCH') {
    const body = await request.json().catch(() => ({}));
    const wantsPermChange =
      body.only_admin_edit !== undefined ||
      body.only_admin_invite !== undefined ||
      body.only_admin_send !== undefined;
    if (wantsPermChange && !isAdminOrOwner) {
      return json({ error: 'Chỉ Trưởng nhóm hoặc Quản trị viên mới được đổi quyền hạn' }, 403, corsHeaders);
    }
    if ((body.name !== undefined || body.avatar_url !== undefined) && groupRow.only_admin_edit && !isAdminOrOwner) {
      return json({ error: 'Nhóm đang bật chế độ chỉ Quản trị viên được sửa thông tin' }, 403, corsHeaders);
    }

    const nextName = body.name !== undefined ? String(body.name || '').trim().slice(0, 60) : groupRow.name;
    if (!nextName) return json({ error: 'Tên nhóm không được để trống' }, 400, corsHeaders);
    const nextAvatar =
      body.avatar_url !== undefined ? String(body.avatar_url || '').trim().slice(0, 600) : groupRow.avatar_url;
    const onlyEdit =
      body.only_admin_edit !== undefined ? (body.only_admin_edit ? 1 : 0) : groupRow.only_admin_edit;
    const onlyInvite =
      body.only_admin_invite !== undefined ? (body.only_admin_invite ? 1 : 0) : groupRow.only_admin_invite;
    const onlySend =
      body.only_admin_send !== undefined ? (body.only_admin_send ? 1 : 0) : groupRow.only_admin_send;
    const now = Date.now();

    await env.DB.prepare(
      `UPDATE chat_groups
       SET name = ?, avatar_url = ?, only_admin_edit = ?, only_admin_invite = ?, only_admin_send = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(nextName, nextAvatar, onlyEdit, onlyInvite, onlySend, now, groupId)
      .run();

    let sysMsg = null;
    if (nextName !== groupRow.name) {
      sysMsg = await insertSystemMessage(env, groupId, currentUser, `đã đổi tên nhóm thành "${nextName}"`, now);
    } else if (nextAvatar !== groupRow.avatar_url) {
      sysMsg = await insertSystemMessage(env, groupId, currentUser, `đã cập nhật ảnh đại diện nhóm`, now);
    }

    const allMembers = await getGroupMemberIds(env, groupId);
    for (const mem of allMembers) {
      if (mem.user_id !== currentUser.id) {
        emitToUserSocket(env, mem.user_id, { type: 'group_update', group_id: groupId, message: sysMsg }, ctx);
      }
    }

    return json(
      {
        group: {
          id: groupId,
          name: nextName,
          avatar_url: nextAvatar,
          only_admin_edit: Boolean(onlyEdit),
          only_admin_invite: Boolean(onlyInvite),
          only_admin_send: Boolean(onlySend),
        },
        system_message: sysMsg,
      },
      200,
      corsHeaders
    );
  }

  // 5. DELETE /api/groups/:id (Disband group — Owner only, purges D1 + R2)
  if (!subPath && request.method === 'DELETE') {
    if (!isOwner) return json({ error: 'Chỉ Trưởng nhóm mới có quyền giải tán nhóm' }, 403, corsHeaders);
    const allMembers = await getGroupMemberIds(env, groupId);
    await purgeGroupCompletely(env, groupId);
    for (const mem of allMembers) {
      if (mem.user_id !== currentUser.id) {
        emitToUserSocket(env, mem.user_id, { type: 'group_deleted', group_id: groupId }, ctx);
      }
    }
    return json({ ok: true, id: groupId, purged: true }, 200, corsHeaders);
  }

  // 6. POST /api/groups/:id/settings (Personal notify_mode, pin, archive)
  if (subPath === 'settings' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const notifyMode = ['all', 'mentions', 'mute'].includes(body.notify_mode)
      ? body.notify_mode
      : myMember.notify_mode || 'all';
    const isPinned = body.is_pinned !== undefined ? (body.is_pinned ? 1 : 0) : myMember.is_pinned;
    const isArchived = body.is_archived !== undefined ? (body.is_archived ? 1 : 0) : myMember.is_archived;

    await env.DB.prepare(
      `UPDATE chat_group_members SET notify_mode = ?, is_pinned = ?, is_archived = ? WHERE group_id = ? AND user_id = ?`
    )
      .bind(notifyMode, isPinned, isArchived, groupId, currentUser.id)
      .run();

    return json(
      { notify_mode: notifyMode, is_pinned: Boolean(isPinned), is_archived: Boolean(isArchived) },
      200,
      corsHeaders
    );
  }

  // 7. POST /api/groups/:id/members (Add members, max 10)
  if (subPath === 'members' && request.method === 'POST') {
    if (groupRow.only_admin_invite && !isAdminOrOwner) {
      return json({ error: 'Nhóm đang bật chế độ chỉ Quản trị viên được thêm thành viên' }, 403, corsHeaders);
    }
    const body = await request.json().catch(() => ({}));
    const rawHandles = Array.isArray(body.handles) ? body.handles : body.handle ? [body.handle] : [];
    const cleanHandles = Array.from(
      new Set(rawHandles.map((h) => String(h || '').replace(/^@+/, '').trim().toLowerCase()).filter(Boolean))
    );
    if (!cleanHandles.length) return json({ error: 'Chọn ít nhất 1 người để thêm' }, 400, corsHeaders);

    const existingMembers = await getGroupMemberIds(env, groupId);
    const existingIds = new Set(existingMembers.map((x) => x.user_id));

    const ph = cleanHandles.map(() => '?').join(',');
    const uRes = await env.DB.prepare(
      `SELECT id, handle, name FROM users WHERE LOWER(handle) IN (${ph})`
    )
      .bind(...cleanHandles)
      .all();
    const toAdd = (uRes.results || []).filter((u) => !existingIds.has(u.id));
    if (!toAdd.length) return json({ error: 'Người dùng đã ở trong nhóm hoặc không tồn tại' }, 400, corsHeaders);

    if (existingMembers.length + toAdd.length > MAX_GROUP_MEMBERS) {
      return json(
        { error: `Nhóm chỉ hỗ trợ tối đa ${MAX_GROUP_MEMBERS} thành viên (hiện có ${existingMembers.length})` },
        400,
        corsHeaders
      );
    }

    const now = Date.now();
    await env.DB.batch(
      toAdd.map((u) =>
        env.DB.prepare(
          `INSERT OR IGNORE INTO chat_group_members (group_id, user_id, role, notify_mode, last_read_at, joined_at)
           VALUES (?, ?, 'member', 'all', 0, ?)`
        ).bind(groupId, u.id, now)
      )
    );

    const addedText = `đã thêm ${toAdd.map((u) => `@${u.handle}`).join(', ')} vào nhóm`;
    const sysMsg = await insertSystemMessage(env, groupId, currentUser, addedText, now);

    const updatedMembers = await getGroupMemberIds(env, groupId);
    for (const mem of updatedMembers) {
      if (mem.user_id !== currentUser.id) {
        emitToUserSocket(env, mem.user_id, { type: 'group_update', group_id: groupId, message: sysMsg }, ctx);
      }
    }

    return json({ added: toAdd.length, system_message: sysMsg }, 201, corsHeaders);
  }

  // 8. PATCH /api/groups/:id/members/:handle (Promote/Demote/Transfer Owner)
  const memMatch = subPath.match(/^members\/([^/]+)$/);
  if (memMatch && request.method === 'PATCH') {
    if (!isOwner) return json({ error: 'Chỉ Trưởng nhóm mới có quyền phân quyền' }, 403, corsHeaders);
    const targetHandle = decodeURIComponent(memMatch[1]).replace(/^@+/, '').trim().toLowerCase();
    const targetUser = await env.DB.prepare(`SELECT id, handle, name FROM users WHERE LOWER(handle) = ? LIMIT 1`)
      .bind(targetHandle)
      .first();
    if (!targetUser) return json({ error: 'Không tìm thấy thành viên' }, 404, corsHeaders);
    const targetMember = await getGroupMember(env, groupId, targetUser.id);
    if (!targetMember) return json({ error: 'Người này không ở trong nhóm' }, 404, corsHeaders);

    const body = await request.json().catch(() => ({}));
    const newRole = ['owner', 'admin', 'member'].includes(body.role) ? body.role : '';
    if (!newRole) return json({ error: 'Quyền không hợp lệ' }, 400, corsHeaders);

    const now = Date.now();
    if (newRole === 'owner') {
      if (targetUser.id === currentUser.id) return json({ ok: true }, 200, corsHeaders);
      await env.DB.batch([
        env.DB.prepare(`UPDATE chat_group_members SET role = 'admin' WHERE group_id = ? AND user_id = ?`).bind(
          groupId,
          currentUser.id
        ),
        env.DB.prepare(`UPDATE chat_group_members SET role = 'owner' WHERE group_id = ? AND user_id = ?`).bind(
          groupId,
          targetUser.id
        ),
        env.DB.prepare(`UPDATE chat_groups SET owner_id = ?, updated_at = ? WHERE id = ?`).bind(
          targetUser.id,
          now,
          groupId
        ),
      ]);
      await insertSystemMessage(env, groupId, currentUser, `đã chuyển quyền Trưởng nhóm cho @${targetUser.handle}`, now);
    } else {
      if (targetUser.id === currentUser.id) {
        return json({ error: 'Hãy chuyển quyền Trưởng nhóm trước khi hạ quyền bản thân' }, 400, corsHeaders);
      }
      await env.DB.prepare(`UPDATE chat_group_members SET role = ? WHERE group_id = ? AND user_id = ?`)
        .bind(newRole, groupId, targetUser.id)
        .run();
      const roleLabel = newRole === 'admin' ? 'Quản trị viên' : 'Thành viên';
      await insertSystemMessage(env, groupId, currentUser, `đã đặt @${targetUser.handle} làm ${roleLabel}`, now);
    }

    const allMembers = await getGroupMemberIds(env, groupId);
    for (const mem of allMembers) {
      if (mem.user_id !== currentUser.id) {
        emitToUserSocket(env, mem.user_id, { type: 'group_update', group_id: groupId }, ctx);
      }
    }
    return json({ ok: true, role: newRole }, 200, corsHeaders);
  }

  // 9. DELETE /api/groups/:id/members/:handle (Kick or Leave)
  if (memMatch && request.method === 'DELETE') {
    const targetHandle = decodeURIComponent(memMatch[1]).replace(/^@+/, '').trim().toLowerCase();
    const targetUser = await env.DB.prepare(`SELECT id, handle, name FROM users WHERE LOWER(handle) = ? LIMIT 1`)
      .bind(targetHandle)
      .first();
    if (!targetUser) return json({ error: 'Không tìm thấy thành viên' }, 404, corsHeaders);

    const isSelf = Number(targetUser.id) === Number(currentUser.id);
    const targetMember = await getGroupMember(env, groupId, targetUser.id);
    if (!targetMember) return json({ error: 'Người này không ở trong nhóm' }, 404, corsHeaders);

    if (!isSelf) {
      if (!isAdminOrOwner) return json({ error: 'Bạn không có quyền xóa thành viên' }, 403, corsHeaders);
      if (targetMember.role === 'owner') return json({ error: 'Không thể xóa Trưởng nhóm' }, 403, corsHeaders);
      if (targetMember.role === 'admin' && !isOwner) {
        return json({ error: 'Chỉ Trưởng nhóm mới có thể xóa Quản trị viên' }, 403, corsHeaders);
      }
    }

    const now = Date.now();
    await env.DB.prepare(`DELETE FROM chat_group_members WHERE group_id = ? AND user_id = ?`)
      .bind(groupId, targetUser.id)
      .run();

    const remaining = await env.DB.prepare(
      `SELECT user_id, role FROM chat_group_members WHERE group_id = ? ORDER BY CASE role WHEN 'admin' THEN 0 ELSE 1 END, joined_at ASC`
    )
      .bind(groupId)
      .all();
    const remList = remaining.results || [];

    if (!remList.length) {
      await purgeGroupCompletely(env, groupId);
      return json({ ok: true, deleted_group: true, purged: true }, 200, corsHeaders);
    }

    if (targetMember.role === 'owner') {
      const nextOwnerId = remList[0].user_id;
      await env.DB.batch([
        env.DB.prepare(`UPDATE chat_group_members SET role = 'owner' WHERE group_id = ? AND user_id = ?`).bind(
          groupId,
          nextOwnerId
        ),
        env.DB.prepare(`UPDATE chat_groups SET owner_id = ?, updated_at = ? WHERE id = ?`).bind(
          nextOwnerId,
          now,
          groupId
        ),
      ]);
    }

    const text = isSelf ? `đã rời khỏi nhóm` : `đã mời @${targetUser.handle} rời khỏi nhóm`;
    const sysMsg = await insertSystemMessage(env, groupId, currentUser, text, now);

    emitToUserSocket(env, targetUser.id, { type: 'group_deleted', group_id: groupId }, ctx);
    for (const mem of remList) {
      if (mem.user_id !== currentUser.id) {
        emitToUserSocket(env, mem.user_id, { type: 'group_update', group_id: groupId, message: sysMsg }, ctx);
      }
    }
    return json({ ok: true, left: isSelf }, 200, corsHeaders);
  }

  // 10. GET /api/groups/:id/messages
  if (subPath === 'messages' && request.method === 'GET') {
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 30)));
    const before = Number(url.searchParams.get('before') || 0);
    const now = Date.now();

    const rowsRes = await (before > 0
      ? env.DB.prepare(
          `SELECT gm.*, u.handle AS sender_handle, u.is_verified AS sender_verified,
                  COALESCE(NULLIF(op.display_name, ''), u.name) AS sender_name,
                  COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url, ?) AS sender_avatar
           FROM chat_group_messages gm
           JOIN users u ON u.id = gm.sender_id
           LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
           WHERE gm.group_id = ? AND gm.created_at < ?
           ORDER BY gm.created_at DESC
           LIMIT ?`
        ).bind(DEFAULT_AVATAR_URL, groupId, before, limit + 1)
      : env.DB.prepare(
          `SELECT gm.*, u.handle AS sender_handle, u.is_verified AS sender_verified,
                  COALESCE(NULLIF(op.display_name, ''), u.name) AS sender_name,
                  COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url, ?) AS sender_avatar
           FROM chat_group_messages gm
           JOIN users u ON u.id = gm.sender_id
           LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
           WHERE gm.group_id = ?
           ORDER BY gm.created_at DESC
           LIMIT ?`
        ).bind(DEFAULT_AVATAR_URL, groupId, limit + 1)
    ).all();

    await env.DB.prepare(
      `UPDATE chat_group_members SET last_read_at = ? WHERE group_id = ? AND user_id = ?`
    )
      .bind(now, groupId, currentUser.id)
      .run();

    const allRows = rowsRes.results || [];
    const hasMore = allRows.length > limit;
    const page = (hasMore ? allRows.slice(0, limit) : allRows).reverse();
    const formatted = page.map((r) => formatGroupMessageRow(r, currentUser.id));
    await attachSharedPostsToMessages(env, formatted, currentUser.id);

    return json({ messages: formatted, has_more: hasMore }, 200, corsHeaders);
  }

  // 11. POST /api/groups/:id/messages (Send message + optimized Push + WS broadcast)
  if (subPath === 'messages' && request.method === 'POST') {
    if (groupRow.only_admin_send && !isAdminOrOwner) {
      return json({ error: 'Chỉ Quản trị viên mới được phép nhắn tin trong nhóm này' }, 403, corsHeaders);
    }
    const body = await request.json().catch(() => ({}));
    const content = String(body.content || '').trim().slice(0, 2000);
    const sharedPostId = String(body.shared_post_id || '').trim();
    const replyToId = String(body.reply_to_id || '').trim().slice(0, 80);
    const replyToPreview = String(body.reply_to_preview || '').trim().slice(0, 140);
    const replyToSender = String(body.reply_to_sender || '').trim().slice(0, 80);
    const mediaUrls = Array.isArray(body.media_urls)
      ? body.media_urls.map((u) => String(u || '').trim()).filter(Boolean).slice(0, 12)
      : [];

    if (!content && !sharedPostId && !mediaUrls.length) {
      return json({ error: 'Tin nhắn trống' }, 400, corsHeaders);
    }

    const now = Date.now();
    const msgId = `gmsg-${now.toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
    const callMatch = content.match(/#call\/([a-zA-Z0-9_-]+)/);
    const msgType = callMatch ? 'call' : 'text';
    const storedMediaUrls = mediaUrls.length === 1 ? mediaUrls[0] : mediaUrls.length > 1 ? JSON.stringify(mediaUrls) : '';

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO chat_group_messages
         (id, group_id, sender_id, msg_type, content, media_urls, shared_post_id, reply_to_id, reply_to_preview, reply_to_sender, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        msgId,
        groupId,
        currentUser.id,
        msgType,
        content,
        storedMediaUrls,
        sharedPostId,
        replyToId,
        replyToPreview,
        replyToSender,
        now
      ),
      env.DB.prepare(`UPDATE chat_groups SET updated_at = ? WHERE id = ?`).bind(now, groupId),
      env.DB.prepare(`UPDATE chat_group_members SET last_read_at = ? WHERE group_id = ? AND user_id = ?`).bind(
        now,
        groupId,
        currentUser.id
      ),
    ]);

    const message = {
      id: msgId,
      group_id: groupId,
      msg_type: msgType,
      content,
      shared_post_id: sharedPostId,
      shared_post: null,
      media_urls: mediaUrls,
      is_mine: true,
      sender_handle: currentUser.handle,
      sender_name: currentUser.name,
      sender_avatar: currentUser.avatar_url || DEFAULT_AVATAR_URL,
      is_verified: Number(currentUser.is_verified || 0),
      reply_to_id: replyToId,
      reply_to_preview: replyToPreview,
      reply_to_sender: replyToSender,
      is_pinned: false,
      is_deleted: false,
      likes_count: 0,
      liked_by_me: false,
      my_reaction: '',
      reactions: [],
      created_at: now,
    };

    const allMembers = await getGroupMemberIds(env, groupId);
    const lowerContent = content.toLowerCase();
    const mentionsAll = /(?:^|\s)@all\b/i.test(lowerContent);
    const pushRecipientIds = [];

    for (const mem of allMembers) {
      if (Number(mem.user_id) === Number(currentUser.id)) continue;
      emitToUserSocket(
        env,
        mem.user_id,
        {
          type: 'group_message',
          group_id: groupId,
          group_name: groupRow.name,
          group_avatar: groupRow.avatar_url || '',
          message: { ...message, is_mine: false },
        },
        ctx
      );

      // Optimized push notification filtering per member's notify_mode
      if (mem.notify_mode === 'mute') continue;
      if (mem.notify_mode === 'mentions' && !callMatch) {
        const mentionedMe = mentionsAll || lowerContent.includes(`@${String(mem.handle || '').toLowerCase()}`);
        if (!mentionedMe) continue;
      }
      pushRecipientIds.push(mem.user_id);
    }

    if (pushRecipientIds.length && ctx && typeof ctx.waitUntil === 'function') {
      const isSticker =
        content.startsWith('__ORBIT_STICKER__:') || content.startsWith('__ORBIT_STICKER_URL__:');
      const bodyPreview = callMatch
        ? `${currentUser.name} đã bắt đầu cuộc gọi nhóm`
        : isSticker
        ? `${currentUser.name}: Sticker`
        : mediaUrls.length && !content
        ? `${currentUser.name} đã gửi ${mediaUrls.length} ảnh`
        : `${currentUser.name}: ${content.slice(0, 100)}`;

      ctx.waitUntil(
        sendPushToUsers(env, pushRecipientIds, {
          title: groupRow.name,
          body: bodyPreview,
          icon: groupRow.avatar_url || currentUser.avatar_url || '',
          url: callMatch ? `/#call/${callMatch[1]}` : `/#group/${groupId}`,
          tag: callMatch ? `call-${callMatch[1]}` : `group-${groupId}`,
        })
      );
    }

    return json({ message }, 201, corsHeaders);
  }

  // 12. Message actions: react, pin, delete
  const msgMatch = subPath.match(/^messages\/([^/]+)(?:\/(react|pin))?$/);
  if (msgMatch) {
    const msgId = decodeURIComponent(msgMatch[1]).trim();
    const action = msgMatch[2] || '';
    const msgRow = await env.DB.prepare(
      `SELECT * FROM chat_group_messages WHERE id = ? AND group_id = ? LIMIT 1`
    )
      .bind(msgId, groupId)
      .first();
    if (!msgRow) return json({ error: 'Không tìm thấy tin nhắn' }, 404, corsHeaders);

    if (action === 'react' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const emoji = String(body.emoji || '❤️').trim();
      const rx = parseChatReactions(msgRow.liked_by_ids, currentUser.id);
      const uidKey = String(currentUser.id);
      if (rx.map[uidKey] === emoji) delete rx.map[uidKey];
      else rx.map[uidKey] = emoji;
      await env.DB.prepare(`UPDATE chat_group_messages SET liked_by_ids = ? WHERE id = ?`)
        .bind(JSON.stringify(rx.map), msgId)
        .run();
      const nextRx = parseChatReactions(JSON.stringify(rx.map), currentUser.id);
      const allMembers = await getGroupMemberIds(env, groupId);
      for (const mem of allMembers) {
        if (mem.user_id !== currentUser.id) {
          emitToUserSocket(
            env,
            mem.user_id,
            {
              type: 'group_reaction',
              group_id: groupId,
              message_id: msgId,
              reactions: nextRx.reactions,
              likes_count: nextRx.total,
              actor_id: currentUser.id,
            },
            ctx
          );
        }
      }
      return json({ reactions: nextRx.reactions, my_reaction: nextRx.my_reaction, likes_count: nextRx.total }, 200, corsHeaders);
    }

    if (action === 'pin' && request.method === 'POST') {
      if (!isAdminOrOwner) return json({ error: 'Chỉ Quản trị viên mới được ghim tin nhắn' }, 403, corsHeaders);
      const nextPin = msgRow.is_pinned ? 0 : 1;
      await env.DB.prepare(`UPDATE chat_group_messages SET is_pinned = ? WHERE id = ?`).bind(nextPin, msgId).run();
      const allMembers = await getGroupMemberIds(env, groupId);
      for (const mem of allMembers) {
        if (mem.user_id !== currentUser.id) {
          emitToUserSocket(
            env,
            mem.user_id,
            { type: 'group_pin', group_id: groupId, message_id: msgId, is_pinned: Boolean(nextPin) },
            ctx
          );
        }
      }
      return json({ is_pinned: Boolean(nextPin) }, 200, corsHeaders);
    }

    if (!action && request.method === 'DELETE') {
      if (Number(msgRow.sender_id) !== Number(currentUser.id) && !isAdminOrOwner) {
        return json({ error: 'Không có quyền xóa tin nhắn này' }, 403, corsHeaders);
      }
      await env.DB.prepare(`UPDATE chat_group_messages SET deleted_at = ? WHERE id = ?`).bind(Date.now(), msgId).run();
      const allMembers = await getGroupMemberIds(env, groupId);
      for (const mem of allMembers) {
        if (mem.user_id !== currentUser.id) {
          emitToUserSocket(
            env,
            mem.user_id,
            { type: 'group_message_deleted', group_id: groupId, message_id: msgId },
            ctx
          );
        }
      }
      return json({ ok: true, id: msgId }, 200, corsHeaders);
    }
  }

  return null;
}
