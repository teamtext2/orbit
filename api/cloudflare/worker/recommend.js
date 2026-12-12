/**
 * Spac2 Orbit — Feed & For You Recommendation Engine
 * Features:
 * - Stable session-pinned pagination (feed_sessions) with live visibility/block re-checks
 * - Multi-source retrieval (150 newest + 40 popular + 40 active-commented + out-of-network topic match)
 * - Average-rank tie-breaking for equal feedback / popularity signals
 * - Exact whole-hashtag matching & deduplicated post_id interest history
 * - Seen-timestamp-aware comment resurfacing (only resurfaces if a comment arrived AFTER viewer's last view)
 */

import {
  json,
  escapeSqlLike,
  mapPostRows,
  attachQuotePosts,
} from './utils.js';

const FEED_SESSION_TTL_MS = 30 * 60 * 1000;

function hashSeedToUnit(seedStr, postId) {
  const input = `${seedStr}:${postId}`;
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function assignAveragePercentileRanks(items, valueKey, targetKey, { zeroFloor = false } = {}) {
  const n = items.length;
  if (!n) return;
  const sorted = [...items].sort((a, b) => a[valueKey] - b[valueKey]);
  let i = 0;
  while (i < n) {
    let j = i;
    const val = sorted[i][valueKey];
    while (j + 1 < n && Math.abs(sorted[j + 1][valueKey] - val) <= 1e-12) {
      j++;
    }
    const avgIdx = (i + j) / 2;
    const rank = zeroFloor && val <= 0 ? 0 : (n === 1 ? 0.5 : avgIdx / (n - 1));
    for (let k = i; k <= j; k++) {
      sorted[k][targetKey] = rank;
    }
    i = j + 1;
  }
}

function extractExactHashtags(text) {
  const tags = new Set();
  const re = /(?:^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]{2,40})(?![\p{L}\p{N}_])/gu;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    tags.add(m[1].toLowerCase());
  }
  return tags;
}

export async function handleGetFeed(request, env, currentUser, tab, limit, offset, seed, excludeIds, corsHeaders) {
  const viewerId = currentUser ? currentUser.id : -1;

  if (tab === 'foryou') {
    return await handleGetForYouFeed(request, env, currentUser, limit, offset, seed, excludeIds, corsHeaders);
  }

  let sql;
  let params;
  const fetchLimit = limit + 1;

  if (tab === 'following' && currentUser) {
    sql = `
      SELECT p.*, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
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
                EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
                AND (
                  p.visibility = 'followers'
                  OR EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
                )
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
      SELECT p.*, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon,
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

export async function handleGetForYouFeed(request, env, currentUser, limit, offset, seed, excludeIds, corsHeaders) {
  const excludeSet = new Set(Array.isArray(excludeIds) ? excludeIds : []);
  const viewerId = currentUser ? currentUser.id : -1;
  const ip = request.headers.get('CF-Connecting-IP') || 'anon';
  const viewerKey = currentUser ? `u:${currentUser.id}` : `ip:${ip}`;
  const now = Date.now();
  const thirtyDaysAgo = now - 30 * 24 * 3600 * 1000;
  const fourteenDaysAgo = now - 14 * 24 * 3600 * 1000;
  const fortyEightHoursAgo = now - 48 * 3600 * 1000;

  const candidateSelectSql = `
    SELECT p.*, u.handle, u.is_verified, u.badge_country, u.badge_org_name, u.badge_org_icon, COALESCE(u.algo_status, 0) AS author_algo_status,
           COALESCE(NULLIF(op.display_name, ''), u.name) AS name,
           COALESCE(NULLIF(op.avatar_url, ''), u.avatar_url) AS avatar_url,
           COALESCE(NULLIF(op.bio, ''), u.bio) AS bio,
           EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
           EXISTS(SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted_by_me,
           (SELECT pi.created_at FROM post_impressions pi WHERE pi.post_id = p.id AND pi.viewer_key = ? LIMIT 1) AS seen_at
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
            EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id)
            AND (
              p.visibility = 'followers'
              OR EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.user_id AND f1.following_id = ?)
            )
          )
        )
      )
    )
      AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
      AND p.id NOT IN (SELECT post_id FROM hidden_posts WHERE user_id = ?)
  `;

  const cleanSeed = String(seed || '').trim().slice(0, 64);
  const sessionKey = cleanSeed ? `${viewerKey}:${cleanSeed}` : '';
  let sessionExpired = false;

  // Fix 1: Stable pagination — when offset > 0 with an active session seed, read from frozen order & re-verify permissions
  if (offset > 0 && sessionKey) {
    try {
      const sessionRow = await env.DB.prepare(
        `SELECT post_ids, created_at FROM feed_sessions WHERE session_key = ? LIMIT 1`
      ).bind(sessionKey).first();

      if (sessionRow && now - Number(sessionRow.created_at || 0) <= FEED_SESSION_TTL_MS) {
        const savedIds = JSON.parse(sessionRow.post_ids || '[]');
        if (Array.isArray(savedIds) && savedIds.length) {
          const pageIds = savedIds.slice(offset, offset + limit);
          const nextOffset = offset + pageIds.length;
          const hasMore = nextOffset < savedIds.length;
          if (!pageIds.length) {
            return json({ posts: [], has_more: false, next_offset: nextOffset, session_expired: false }, 200, corsHeaders);
          }
          const ph = pageIds.map(() => '?').join(',');
          const pageRes = await env.DB.prepare(
            `${candidateSelectSql} AND p.id IN (${ph})`
          ).bind(
            viewerId, viewerId, viewerKey, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId,
            ...pageIds
          ).all();

          const rowMap = new Map((pageRes.results || []).map((r) => [r.id, r]));
          const orderedPageRows = pageIds.map((id) => rowMap.get(id)).filter(Boolean);
          const posts = await attachQuotePosts(env, mapPostRows(orderedPageRows), viewerId);
          return json({ posts, has_more: hasMore, next_offset: nextOffset, session_expired: false }, 200, corsHeaders);
        }
      } else {
        sessionExpired = true;
      }
    } catch {
      // Fall through to fresh computation if session read fails
    }
  }

  // 1. Multi-source retrieval in parallel:
  //    - 150 newest posts (fastest fresh content)
  //    - 40 most popular posts in last 14d (best/most popular posts)
  //    - 40 recently-commented posts in last 14d (active older discussions resurfacing)
  const [candidatesRes, popularRes, activeCommentedRes] = await Promise.all([
    env.DB.prepare(`${candidateSelectSql} ORDER BY p.created_at DESC LIMIT 150`)
      .bind(viewerId, viewerId, viewerKey, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId)
      .all(),
    env.DB.prepare(
      `${candidateSelectSql}
       AND p.created_at >= ?
       AND (p.likes_count + p.comments_count * 2 + p.reposts_count * 2) > 0
       ORDER BY (p.likes_count + p.comments_count * 2 + p.reposts_count * 2) DESC, p.created_at DESC
       LIMIT 40`
    ).bind(viewerId, viewerId, viewerKey, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, fourteenDaysAgo)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      `SELECT post_id, MAX(created_at) AS last_comment_at
       FROM comments
       WHERE created_at >= ?
       GROUP BY post_id
       ORDER BY last_comment_at DESC
       LIMIT 40`
    ).bind(fourteenDaysAgo).all().catch(() => ({ results: [] })),
  ]);

  const candidates = [];
  const candidateIdSet = new Set();
  for (const row of [...(candidatesRes.results || []), ...(popularRes.results || [])]) {
    if (row && row.id && !candidateIdSet.has(row.id)) {
      candidateIdSet.add(row.id);
      candidates.push(row);
    }
  }

  const missingActiveIds = (activeCommentedRes.results || [])
    .map((r) => r.post_id)
    .filter((pid) => pid && !candidateIdSet.has(pid));

  if (missingActiveIds.length) {
    const ph = missingActiveIds.map(() => '?').join(',');
    const extraRes = await env.DB.prepare(
      `${candidateSelectSql} AND p.id IN (${ph})`
    ).bind(viewerId, viewerId, viewerKey, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, ...missingActiveIds)
      .all()
      .catch(() => ({ results: [] }));
    for (const row of extraRes.results || []) {
      if (!candidateIdSet.has(row.id)) {
        candidateIdSet.add(row.id);
        candidates.push(row);
      }
    }
  }

  if (!candidates.length) {
    return json({ posts: [], has_more: false }, 200, corsHeaders);
  }

  // 2. Relationship signals & viewer top hashtags (Fix 3: deduplicated by post_id before LIMIT 80!)
  const followingIds = new Set();
  const interacted30dIds = new Set();
  const topicTagWeights = new Map();

  if (currentUser) {
    try {
      const [followRows, interactRows, engagedContentRows] = await Promise.all([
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
        env.DB.prepare(
          `SELECT p.content FROM (
             SELECT post_id, MAX(created_at) AS last_at FROM (
               SELECT post_id, created_at FROM likes WHERE user_id = ? AND created_at >= ?
               UNION ALL
               SELECT post_id, created_at FROM comments WHERE user_id = ? AND created_at >= ?
               UNION ALL
               SELECT post_id, created_at FROM reposts WHERE user_id = ? AND created_at >= ?
             )
             GROUP BY post_id
             ORDER BY last_at DESC
             LIMIT 80
           ) act
           JOIN posts p ON p.id = act.post_id`
        ).bind(currentUser.id, thirtyDaysAgo, currentUser.id, thirtyDaysAgo, currentUser.id, thirtyDaysAgo).all(),
      ]);
      (followRows.results || []).forEach((r) => followingIds.add(r.following_id));
      (interactRows.results || []).forEach((r) => interacted30dIds.add(r.author_id));
      for (const row of engagedContentRows.results || []) {
        const postTags = extractExactHashtags(row.content);
        for (const tag of postTags) {
          topicTagWeights.set(tag, (topicTagWeights.get(tag) || 0) + 1);
        }
      }
    } catch {
      // Fallback gracefully without relationship/topic boost
    }
  }

  const topHashtags = Array.from(topicTagWeights.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag]) => tag);
  const topHashtagSet = new Set(topHashtags);

  // 2b. Fix 3: Out-of-network topic retrieval — filter followed authors in SQL, verify whole-hashtag boundary in JS
  if (currentUser && topHashtags.length) {
    try {
      const tagClauses = topHashtags.map(() => `LOWER(p.content) LIKE ?`).join(' OR ');
      const tagParams = topHashtags.map((t) => `%#${escapeSqlLike(t)}%`);
      const topicRes = await env.DB.prepare(
        `${candidateSelectSql}
         AND p.user_id != ?
         AND p.user_id NOT IN (SELECT following_id FROM follows WHERE follower_id = ?)
         AND (${tagClauses})
         ORDER BY p.created_at DESC
         LIMIT 75`
      ).bind(
        viewerId, viewerId, viewerKey, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId,
        currentUser.id, currentUser.id, ...tagParams
      ).all();

      let addedTopic = 0;
      for (const row of topicRes.results || []) {
        if (addedTopic >= 35) break;
        if (candidateIdSet.has(row.id) || followingIds.has(row.user_id)) continue;
        const postTags = extractExactHashtags(row.content);
        let matchesExact = false;
        for (const t of topHashtagSet) {
          if (postTags.has(t)) {
            matchesExact = true;
            break;
          }
        }
        if (!matchesExact) continue;
        candidateIdSet.add(row.id);
        candidates.push(row);
        addedTopic++;
      }
    } catch {
      // Non-critical retrieval fallback
    }
  }

  // 3. Unique engaged users, impression counts & recent comment activity (chunked to eliminate ~200 correlated subqueries)
  const postIds = candidates.map((c) => c.id);
  const engagedMap = new Map();
  const impressionsMap = new Map();
  const commentActivityMap = new Map();
  let totalEngaged = 0;
  let totalImpressions = 0;

  try {
    const CHUNK_SIZE = 30; // 30 * 3 = 90 bound params <= 100 D1 limit
    const chunkPromises = [];
    const commentPromises = [];
    const impressionPromises = [];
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
      commentPromises.push(
        env.DB.prepare(
          `SELECT post_id,
                  MAX(created_at) AS last_comment_at,
                  SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS recent_comments_48h
           FROM comments
           WHERE post_id IN (${placeholders})
           GROUP BY post_id`
        ).bind(fortyEightHoursAgo, ...chunk).all()
      );
      impressionPromises.push(
        env.DB.prepare(
          `SELECT post_id, COUNT(*) AS cnt
           FROM post_impressions
           WHERE post_id IN (${placeholders})
           GROUP BY post_id`
        ).bind(...chunk).all()
      );
    }
    const [chunkResults, commentResults, impressionResults] = await Promise.all([
      Promise.all(chunkPromises),
      Promise.all(commentPromises).catch(() => []),
      Promise.all(impressionPromises).catch(() => []),
    ]);
    for (const res of chunkResults) {
      for (const row of res.results || []) {
        engagedMap.set(row.post_id, row.engaged_users || 0);
        totalEngaged += row.engaged_users || 0;
      }
    }
    for (const res of commentResults) {
      for (const row of res.results || []) {
        commentActivityMap.set(row.post_id, {
          lastCommentAt: Number(row.last_comment_at || 0),
          recent48h: Number(row.recent_comments_48h || 0),
        });
      }
    }
    for (const res of impressionResults) {
      for (const row of res.results || []) {
        const cnt = Number(row.cnt || 0);
        impressionsMap.set(row.post_id, cnt);
        totalImpressions += cnt;
      }
    }
  } catch {
    for (const c of candidates) {
      const approx = (c.likes_count || 0) + (c.comments_count || 0) + (c.reposts_count || 0);
      engagedMap.set(c.id, approx);
      totalEngaged += approx;
    }
  }
  const orbitAvgRate = totalImpressions > 0 ? Math.min(1, totalEngaged / totalImpressions) : 0.05;

  // 4. Compute recency (10h half-life), engagement rate, popularity, and relationship signals
  const enriched = candidates.map((c) => {
    const ageHours = Math.max(0, (now - Number(c.created_at)) / 3600000);
    const recency = Math.pow(2, -ageHours / 10);
    const relationship = followingIds.has(c.user_id)
      ? 1.0
      : interacted30dIds.has(c.user_id)
      ? 0.5
      : 0.0;
    const impressions = impressionsMap.get(c.id) || 0;
    const engaged = engagedMap.get(c.id) || 0;
    const smoothedRate = (engaged + 20 * orbitAvgRate) / (impressions + 20);
    const rawPopularity = Number(c.likes_count || 0) + Number(c.comments_count || 0) * 2 + Number(c.reposts_count || 0) * 2;
    const seenAt = Number(c.seen_at || 0);
    return { row: c, ageHours, impressions, recency, relationship, smoothedRate, rawPopularity, seenAt, seenByMe: seenAt > 0 };
  });

  // Fix 2: Average-rank tie-breaking so equal feedback / popularity signals receive identical scores
  assignAveragePercentileRanks(enriched, 'smoothedRate', 'feedback');
  assignAveragePercentileRanks(enriched, 'rawPopularity', 'popularityScore', { zeroFloor: true });

  // Final score: newest/fastest (0.42) + engagement quality (0.28) + personalization (0.20) + popularity (0.10) + seen-aware comment resurfacing
  for (const item of enriched) {
    const baseScore =
      0.42 * item.recency +
      0.28 * item.feedback +
      0.20 * item.relationship +
      0.10 * item.popularityScore;
    const cAct = commentActivityMap.get(item.row.id);
    const lastCommentAt = cAct ? cAct.lastCommentAt : 0;
    const commentAgeHours = lastCommentAt > 0 ? Math.max(0, (now - lastCommentAt) / 3600000) : Infinity;

    // Fix 4: Only resurface an already-seen post if a new comment arrived AFTER the viewer's last view (seenAt)
    const hasNewCommentSinceSeen = item.seenByMe && lastCommentAt > item.seenAt && commentAgeHours <= 24;
    const allowCommentBoost = !item.seenByMe || lastCommentAt > item.seenAt;
    const commentRecency = allowCommentBoost && Number.isFinite(commentAgeHours) ? Math.pow(2, -commentAgeHours / 12) : 0;
    const commentMomentum = allowCommentBoost && cAct ? Math.min(0.20, 0.05 * cAct.recent48h) : 0;
    const commentBoost = 0.35 * commentRecency + commentMomentum;

    const jitter = hashSeedToUnit(seed, item.row.id);
    const seenPenalty = item.seenByMe ? (hasNewCommentSinceSeen ? 0.08 : 0.25) : 0;
    const excludePenalty = excludeSet.has(item.row.id) ? 0.75 : 0;
    const postAlgo = Number(item.row.algo_status || 0);
    const authorAlgo = Number(item.row.author_algo_status || 0);
    const algoDelta =
      (postAlgo === 1 ? 1.5 : postAlgo === -1 ? -2.0 : 0) +
      (authorAlgo === 1 ? 0.9 : authorAlgo === -1 ? -1.8 : 0);

    const postTags = topHashtagSet.size ? extractExactHashtags(item.row.content) : null;
    let topicMatches = 0;
    if (postTags) {
      for (const t of topHashtagSet) {
        if (postTags.has(t)) topicMatches++;
      }
    }
    item.topicMatches = topicMatches;
    item.jitter = jitter;
    item.score = baseScore + commentBoost + 0.20 * jitter + algoDelta - seenPenalty - excludePenalty;
  }

  // Sort main pool, topic-matched out-of-network pool (slot 5), and broad exploration pool (slot 14)
  const mainPool = [...enriched].sort((a, b) => b.score - a.score);
  const topicExplorePool = topHashtags.length
    ? [...enriched]
        .filter(
          (item) =>
            item.relationship === 0 &&
            item.topicMatches > 0 &&
            Number(item.row.algo_status || 0) >= 0 &&
            Number(item.row.author_algo_status || 0) >= 0
        )
        .sort(
          (a, b) =>
            (excludeSet.has(a.row.id) ? 1 : 0) - (excludeSet.has(b.row.id) ? 1 : 0) ||
            (a.seenByMe ? 1 : 0) - (b.seenByMe ? 1 : 0) ||
            b.topicMatches - a.topicMatches ||
            b.score - a.score
        )
    : [];
  const explorePool = [...enriched]
    .filter(
      (item) =>
        item.relationship === 0 &&
        item.topicMatches === 0 &&
        item.ageHours <= 72 &&
        item.impressions < 25 &&
        Number(item.row.algo_status || 0) >= 0 &&
        Number(item.row.author_algo_status || 0) >= 0
    )
    .sort((a, b) => (excludeSet.has(a.row.id) ? 1 : 0) - (excludeSet.has(b.row.id) ? 1 : 0) || (a.seenByMe ? 1 : 0) - (b.seenByMe ? 1 : 0) || b.jitter - a.jitter);

  // Build ordered list: 2 exploration slots per 20 posts (slot 5 = topic match, slot 14 = broad discovery)
  const ordered = [];
  const usedIds = new Set();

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
    if (posInBlock === 5) {
      picked = pickNextFromPool(topicExplorePool, lastAuthorId) || pickNextFromPool(explorePool, lastAuthorId);
    } else if (posInBlock === 14) {
      picked = pickNextFromPool(explorePool, lastAuthorId) || pickNextFromPool(topicExplorePool, lastAuthorId);
    }
    if (!picked) {
      picked = pickNextFromPool(mainPool, lastAuthorId);
    }
    if (!picked) break;
    usedIds.add(picked.row.id);
    ordered.push(picked.row);
  }

  // Fix 1: Freeze ordered IDs into feed_sessions on initial load (offset === 0) or when renewing an expired session
  if ((offset === 0 || sessionExpired) && sessionKey && ordered.length) {
    const orderedIdsJson = JSON.stringify(ordered.map((r) => r.id));
    const writes = [
      env.DB.prepare(
        `INSERT INTO feed_sessions (session_key, post_ids, created_at)
         VALUES (?, ?, ?)
         ON CONFLICT(session_key) DO UPDATE SET post_ids = excluded.post_ids, created_at = excluded.created_at`
      ).bind(sessionKey, orderedIdsJson, now),
    ];
    // Run expired session cleanup ~10% of the time to cut D1 write volume by ~90%
    if (Math.random() < 0.1) {
      writes.push(env.DB.prepare(`DELETE FROM feed_sessions WHERE created_at < ?`).bind(now - FEED_SESSION_TTL_MS));
    }
    await env.DB.batch(writes).catch(() => null);
  }

  const effectiveOffset = sessionExpired ? 0 : offset;
  const pageRows = ordered.slice(effectiveOffset, effectiveOffset + limit);
  const nextOffset = effectiveOffset + pageRows.length;
  const hasMore = nextOffset < ordered.length;
  const posts = await attachQuotePosts(env, mapPostRows(pageRows), viewerId);
  return json({ posts, has_more: hasMore, next_offset: nextOffset, session_expired: sessionExpired }, 200, corsHeaders);
}

export async function handleTrackImpressions(request, env, currentUser, body, corsHeaders) {
  const rawIds = Array.isArray(body.post_ids) ? body.post_ids : [];
  const postIds = Array.from(
    new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean))
  ).slice(0, 30);
  if (!postIds.length) return json({ recorded: 0, incremented_ids: [] }, 200, corsHeaders);

  const ip = request.headers.get('CF-Connecting-IP') || 'anon';
  const viewerKey = currentUser ? `u:${currentUser.id}` : `ip:${ip}`;
  const now = Date.now();

  const results = await env.DB.batch(
    postIds.map((pid) =>
      env.DB.prepare(
        `INSERT OR IGNORE INTO post_impressions (post_id, viewer_key, created_at)
         SELECT id, ?, ? FROM posts WHERE id = ?`
      ).bind(viewerKey, now, pid)
    )
  );

  const incrementedIds = [];
  for (let i = 0; i < postIds.length; i += 1) {
    if (results[i] && results[i].meta && results[i].meta.changes > 0) {
      incrementedIds.push(postIds[i]);
    }
  }

  if (incrementedIds.length) {
    const placeholders = incrementedIds.map(() => '?').join(',');
    await env.DB.prepare(
      `UPDATE posts SET views_count = COALESCE(views_count, 0) + 1 WHERE id IN (${placeholders})`
    )
      .bind(...incrementedIds)
      .run();
  }

  return json({ recorded: postIds.length, incremented_ids: incrementedIds }, 200, corsHeaders);
}
