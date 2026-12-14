/**
 * Spac2 Orbit — Admin Moderation & Algorithm Control (/hero/)
 */

import { SAFE_MEDIA_MIME_EXT, json, mapPostRows, parseMediaUrls, extractR2Key, sanitizeStoredMediaUrl } from './utils.js';
import { ensureGroupTables, purgeGroupCompletely } from './groups.js';

export function isAdminAuthorized(request, env, currentUser) {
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
    is_indexed: Boolean(r.is_indexed),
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
    ? `SELECT u.id, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon, COALESCE(u.algo_status, 0) AS algo_status, u.followers_count, u.following_count, u.posts_count, u.created_at,
              COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
              COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url
       FROM users u
       LEFT JOIN orbit_user_profiles op ON op.user_id = u.id
       WHERE u.handle LIKE ? OR u.name LIKE ? OR op.display_name LIKE ?
       ORDER BY u.is_verified DESC, u.followers_count DESC, u.created_at DESC
       LIMIT ? OFFSET ?`
    : `SELECT u.id, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon, COALESCE(u.algo_status, 0) AS algo_status, u.followers_count, u.following_count, u.posts_count, u.created_at,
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
    is_verified: Number(u.is_verified || 0),
    badge_country: u.badge_country || '',
    badge_org_name: u.badge_org_name || '',
    badge_org_icon: u.badge_org_icon || '',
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

  let nextVerified;
  if (body && body.is_verified !== undefined) {
    const raw = Number(body.is_verified);
    nextVerified = raw === 2 ? 2 : raw ? 1 : 0;
  } else {
    nextVerified = user.is_verified ? 0 : 1;
  }
  await env.DB.prepare(`UPDATE users SET is_verified = ?, updated_at = ? WHERE id = ?`)
    .bind(nextVerified, Date.now(), user.id).run();

  return json({ status: 'ok', handle: user.handle, is_verified: nextVerified }, 200, corsHeaders);
}

async function handleAdminUploadMedia(request, url, env, corsHeaders) {
  if (!env.MEDIA_BUCKET) return json({ error: 'R2 bucket not configured' }, 500, corsHeaders);
  const formData = await request.formData();
  const file = formData.get('file');
  if (!file || typeof file === 'string') return json({ error: 'Missing file' }, 400, corsHeaders);
  if (file.size > 4 * 1024 * 1024) return json({ error: 'Icon file too large (max 4MB)' }, 413, corsHeaders);

  const mime = String(file.type || '').toLowerCase().split(';')[0].trim();
  const ext = SAFE_MEDIA_MIME_EXT[mime];
  if (!ext || !mime.startsWith('image/')) {
    return json({ error: 'Only image files (PNG, JPG, WebP, GIF, AVIF) are supported.' }, 400, corsHeaders);
  }
  const key = `org-badges/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  await env.MEDIA_BUCKET.put(key, file.stream(), {
    httpMetadata: { contentType: mime },
  });
  const publicUrl = env.R2_PUBLIC_URL
    ? `${env.R2_PUBLIC_URL.replace(/\/+$/, '')}/${key}`
    : `${url.origin}/media/${key}`;
  return json({ key, url: publicUrl }, 201, corsHeaders);
}

async function handleAdminSetPostAlgo(env, postId, body, corsHeaders) {
  const post = await env.DB.prepare(`SELECT id FROM posts WHERE id = ? LIMIT 1`).bind(postId).first();
  if (!post) return json({ error: 'Post not found' }, 404, corsHeaders);

  const raw = Number(body && body.algo_status);
  const algoStatus = raw === 1 ? 1 : raw === -1 ? -1 : 0;
  await env.DB.prepare(`UPDATE posts SET algo_status = ? WHERE id = ?`).bind(algoStatus, postId).run();
  return json({ status: 'ok', id: postId, algo_status: algoStatus }, 200, corsHeaders);
}

async function handleAdminSetPostIndex(env, postId, body, corsHeaders) {
  const post = await env.DB.prepare(`SELECT id, visibility FROM posts WHERE id = ? LIMIT 1`).bind(postId).first();
  if (!post) return json({ error: 'Post not found' }, 404, corsHeaders);

  const nextIndexed = body && body.is_indexed ? 1 : 0;
  if (nextIndexed === 1 && post.visibility !== 'public') {
    return json({ error: 'Chỉ bài viết Public mới có thể bật Index Google.' }, 400, corsHeaders);
  }
  await env.DB.prepare(`UPDATE posts SET is_indexed = ? WHERE id = ?`).bind(nextIndexed, postId).run();
  return json({ status: 'ok', id: postId, is_indexed: Boolean(nextIndexed) }, 200, corsHeaders);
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

async function handleAdminSetUserHandle(env, handle, body, corsHeaders) {
  const cleanCurrent = String(handle || '').replace(/^@+/, '').trim();
  const nextHandle = String(body && body.handle || '').replace(/^@+/, '').trim();
  if (!cleanCurrent || !/^[a-zA-Z0-9_.-]{3,30}$/.test(nextHandle)) {
    return json({ error: 'Username mới phải từ 3–30 ký tự (chữ cái, số, _, ., -).' }, 400, corsHeaders);
  }

  const user = await env.DB.prepare(`SELECT id, handle, name, avatar_url, banner_url, bio FROM users WHERE LOWER(handle) = LOWER(?) LIMIT 1`)
    .bind(cleanCurrent).first();
  if (!user) return json({ error: 'User not found' }, 404, corsHeaders);

  const conflict = await env.DB.prepare(
    `SELECT id FROM users WHERE LOWER(handle) = LOWER(?) AND id != ? LIMIT 1`
  ).bind(nextHandle, user.id).first();
  if (conflict) {
    return json({ error: 'Username này đã có người sử dụng.' }, 409, corsHeaders);
  }

  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(`UPDATE users SET handle = ?, updated_at = ? WHERE id = ?`).bind(nextHandle, now, user.id),
    env.DB.prepare(
      `INSERT INTO orbit_user_profiles (user_id, display_name, avatar_url, banner_url, bio, custom_handle, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET custom_handle = excluded.custom_handle, updated_at = excluded.updated_at`
    ).bind(user.id, user.name || nextHandle, user.avatar_url || '', user.banner_url || '', user.bio || '', nextHandle, now),
  ]);

  return json({ status: 'ok', old_handle: user.handle, handle: nextHandle }, 200, corsHeaders);
}

async function handleAdminSetUserBadges(env, handle, body, corsHeaders) {
  const cleanHandle = String(handle || '').replace(/^@+/, '').trim();
  if (!cleanHandle) return json({ error: 'Missing handle' }, 400, corsHeaders);

  const user = await env.DB.prepare(`SELECT id, handle FROM users WHERE LOWER(handle) = LOWER(?) LIMIT 1`)
    .bind(cleanHandle).first();
  if (!user) return json({ error: 'User not found' }, 404, corsHeaders);

  const badgeCountry = String(body && body.badge_country || '').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  const badgeOrgName = String(body && body.badge_org_name || '').trim().slice(0, 40);
  const badgeOrgIcon = sanitizeStoredMediaUrl(body && body.badge_org_icon ? String(body.badge_org_icon).trim() : '');

  await env.DB.prepare(
    `UPDATE users SET badge_country = ?, badge_org_name = ?, badge_org_icon = ?, updated_at = ? WHERE id = ?`
  ).bind(badgeCountry, badgeOrgName, badgeOrgIcon, Date.now(), user.id).run();

  return json(
    {
      status: 'ok',
      handle: user.handle,
      badge_country: badgeCountry,
      badge_org_name: badgeOrgName,
      badge_org_icon: badgeOrgIcon,
    },
    200,
    corsHeaders
  );
}

export async function handleAdminRoute(request, url, env, currentUser, corsHeaders) {
  if (!url.pathname.startsWith('/api/admin/')) return null;
  if (!isAdminAuthorized(request, env, currentUser)) {
    return json({ error: 'Forbidden: Admin access required' }, 403, corsHeaders);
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
  const adminPostIndexMatch = url.pathname.match(/^\/api\/admin\/posts\/([^/]+)\/index$/);
  if (adminPostIndexMatch && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    return await handleAdminSetPostIndex(env, decodeURIComponent(adminPostIndexMatch[1]), body, corsHeaders);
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
  if (url.pathname === '/api/admin/media/upload' && request.method === 'POST') {
    return await handleAdminUploadMedia(request, url, env, corsHeaders);
  }
  if (url.pathname === '/api/admin/groups' && request.method === 'GET') {
    await ensureGroupTables(env);
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const res = await env.DB.prepare(
      `SELECT g.*, u.handle AS owner_handle, u.name AS owner_name,
              (SELECT COUNT(*) FROM chat_group_members m WHERE m.group_id = g.id) AS member_count,
              (SELECT COUNT(*) FROM chat_group_messages gm WHERE gm.group_id = g.id) AS message_count
       FROM chat_groups g
       LEFT JOIN users u ON u.id = g.owner_id
       ORDER BY g.created_at DESC
       LIMIT 100`
    ).all();
    let groups = (res.results || []).map((g) => ({
      id: g.id,
      name: g.name,
      avatar_url: g.avatar_url || '',
      invite_code: g.invite_code || '',
      owner_handle: g.owner_handle || '',
      owner_name: g.owner_name || '',
      member_count: Number(g.member_count || 0),
      message_count: Number(g.message_count || 0),
      deleted_at: Number(g.deleted_at || 0),
      created_at: Number(g.created_at || 0),
    }));
    if (q) {
      groups = groups.filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          g.owner_handle.toLowerCase().includes(q) ||
          g.invite_code.toLowerCase().includes(q)
      );
    }
    return json({ groups }, 200, corsHeaders);
  }
  const adminGroupSoftMatch = url.pathname.match(/^\/api\/admin\/groups\/([^/]+)\/soft-delete$/);
  if (adminGroupSoftMatch && request.method === 'POST') {
    await ensureGroupTables(env);
    const gid = decodeURIComponent(adminGroupSoftMatch[1]);
    const row = await env.DB.prepare(`SELECT id, deleted_at FROM chat_groups WHERE id = ? LIMIT 1`).bind(gid).first();
    if (!row) return json({ error: 'Group not found' }, 404, corsHeaders);
    const nextDeleted = Number(row.deleted_at || 0) > 0 ? 0 : Date.now();
    await env.DB.prepare(`UPDATE chat_groups SET deleted_at = ? WHERE id = ?`).bind(nextDeleted, gid).run();
    return json({ ok: true, id: gid, deleted_at: nextDeleted }, 200, corsHeaders);
  }
  const adminGroupDelMatch = url.pathname.match(/^\/api\/admin\/groups\/([^/]+)$/);
  if (adminGroupDelMatch && request.method === 'DELETE') {
    await ensureGroupTables(env);
    const gid = decodeURIComponent(adminGroupDelMatch[1]);
    const res = await purgeGroupCompletely(env, gid);
    return json({ ok: true, id: gid, ...res }, 200, corsHeaders);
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
  const adminUserHandleMatch = url.pathname.match(/^\/api\/admin\/users\/([^/]+)\/handle$/);
  if (adminUserHandleMatch && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    return await handleAdminSetUserHandle(env, decodeURIComponent(adminUserHandleMatch[1]), body, corsHeaders);
  }
  const adminUserBadgesMatch = url.pathname.match(/^\/api\/admin\/users\/([^/]+)\/badges$/);
  if (adminUserBadgesMatch && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    return await handleAdminSetUserBadges(env, decodeURIComponent(adminUserBadgesMatch[1]), body, corsHeaders);
  }
  return json({ error: 'Not Found' }, 404, corsHeaders);
}
