/**
 * Spac2 Orbit — Ultra-fast Single Page Application (SPA)
 * Shares unified authentication session with Spac2 Account Center (/account/)
 * and communicates with Cloudflare Worker (D1 + R2).
 */
(() => {
  'use strict';

  const IS_ORBIT_SUBDOMAIN = window.location.hostname === 'orbit.spac2.com';
  const SPAC2_ORIGIN = IS_ORBIT_SUBDOMAIN || window.location.hostname.endsWith('.spac2.com')
    ? 'https://spac2.com'
    : '';

  const CONFIG = {
    // Set your deployed Cloudflare Worker URL here (or override via localStorage.setItem('orbit_worker_url', ...))
    WORKER_URL: localStorage.getItem('orbit_worker_url') || 'https://api.orbit.spac2.com',
    SPAC2_API_URL: 'https://api1.spac2.com',
    SPAC2_HOME_URL: `${SPAC2_ORIGIN}/`,
    ACCOUNT_LOGIN_URL: `${SPAC2_ORIGIN}/account/login.html`,
    ACCOUNT_PROFILE_URL: `${SPAC2_ORIGIN}/account/profile.html`,
  };

  // --- SVG Icons ---
  const ICONS = {
    comment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/></svg>',
    repost: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
    heartFilled: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-6 6-3-3-4 4"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="2.5" y="6" width="14" height="12" rx="2.5"/><path d="m16.5 10 5-3v10l-5-3Z"/></svg>',
  };

  // --- Initial Demo Data (used smoothly when Worker API is not yet deployed) ---
  const DEMO_POSTS = [
    {
      id: 'demo-1',
      user: {
        handle: 'nhatanh',
        name: 'Nhật Anh',
        avatar_url: '',
        bio: 'Đang xây Spac2.',
      },
      content: 'Orbit hôm nay có gì mới? #Spac2 #Orbit',
      media_url: '',
      media_type: '',
      visibility: 'public',
      created_at: Date.now() - 5 * 60 * 1000,
      likes_count: 18,
      comments_count: 3,
      reposts_count: 2,
      liked_by_me: false,
      reposted_by_me: false,
      comments: [
        {
          id: 'c-1',
          user: { handle: 'linhtran', name: 'Linh Trần', avatar_url: '' },
          content: 'Giao diện mượt và nhẹ lắm luôn!',
          created_at: Date.now() - 2 * 60 * 1000,
        },
      ],
    },
    {
      id: 'demo-2',
      user: {
        handle: 'linhtran',
        name: 'Linh Trần',
        avatar_url: '',
        bio: 'Designer tại Sài Gòn.',
      },
      content: 'Sài Gòn vừa tạnh mưa.',
      media_url: 'https://images.unsplash.com/photo-1583417319070-4a69db38a482?auto=format&fit=crop&w=900&q=80',
      media_type: 'image',
      visibility: 'public',
      created_at: Date.now() - 8 * 60 * 1000,
      likes_count: 64,
      comments_count: 9,
      reposts_count: 7,
      liked_by_me: false,
      reposted_by_me: false,
      comments: [],
    },
    {
      id: 'demo-3',
      user: {
        handle: 'nhatanh',
        name: 'Nhật Anh',
        avatar_url: '',
        bio: 'Đang xây Spac2.',
      },
      content: 'Làm việc ở một quán quen.',
      media_url: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=900&q=80',
      media_type: 'image',
      visibility: 'public',
      created_at: Date.now() - 60 * 60 * 1000,
      likes_count: 41,
      comments_count: 4,
      reposts_count: 3,
      liked_by_me: true,
      reposted_by_me: false,
      comments: [],
    },
  ];

  // --- Application State ---
  const state = {
    view: 'feed',
    feedTab: 'latest',
    profileTab: 'posts',
    profileHandle: null,
    activePostId: null,
    searchQuery: '',
    token: null,
    user: null,
    workerOnline: false,
    posts: [],
    notifications: [],
    blockedUsers: [],
    followingHandles: new Set(['linhtran']),
    inlineMediaFile: null,
    inlineMediaPreview: null,
    inlineMediaType: null,
    modalMediaFile: null,
    modalMediaPreview: null,
    modalMediaType: null,
    openMenuPostId: null,
    backgroundUploads: 0,
  };

  // --- Shared Spac2 Session Utilities ---
  function readCookie(name) {
    const match = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/[$()*+./?[\\\]^{|}-]/g, '\\$&') + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : null;
  }

  function loadSharedSpac2Session() {
    const token =
      localStorage.getItem('auth_token') ||
      localStorage.getItem('spac2_jwt') ||
      localStorage.getItem('spac2os_token') ||
      readCookie('auth_token') ||
      readCookie('spac2_jwt') ||
      null;

    let user = null;
    const rawUser =
      localStorage.getItem('spac2_user') ||
      localStorage.getItem('user-profile') ||
      readCookie('user-profile');

    if (rawUser) {
      try {
        user = JSON.parse(rawUser);
      } catch {
        user = null;
      }
    }

    if (user) {
      const exactUsername = (user.username || (user.email ? user.email.split('@')[0] : '') || 'spac2user').trim();
      state.user = {
        id: user.user_id || user.id || 0,
        user_id: user.user_id || user.id || 0,
        username: exactUsername,
        handle: exactUsername,
        name: user.name || exactUsername,
        email: user.email || '',
        avatar_url: user.avatar_url || user.avatar || '',
        banner_url: user.banner_url || '',
        bio: user.bio || '',
        status: user.status || 'online',
        followers_count: user.followers_count || 0,
        following_count: user.following_count || 0,
      };
    } else {
      state.user = null;
    }

    state.token = token;
  }

  function clearSharedSpac2Session() {
    const keys = [
      'auth_token', 'spac2_jwt', 'text2_jwt', 'spac2_user', 'text2_user',
      'user-profile', 'spac2os_token', 'text2os_token', 'spac2os_user_id',
      'text2os_user_id', 'user_id', 'spac2os_username', 'text2os_username',
      'username', 'spac2os_user_email', 'text2os_user_email', 'email',
    ];
    keys.forEach((k) => localStorage.removeItem(k));
    const domainAttr = window.location.hostname.endsWith('.spac2.com') || window.location.hostname === 'spac2.com'
      ? '; domain=.spac2.com'
      : '';
    document.cookie = 'auth_token=; path=/; max-age=0; SameSite=Lax';
    document.cookie = 'spac2_jwt=; path=/; max-age=0; SameSite=Lax';
    document.cookie = 'user-profile=; path=/; max-age=0; SameSite=Lax';
    if (domainAttr) {
      document.cookie = `auth_token=; path=/; max-age=0; SameSite=Lax${domainAttr}`;
      document.cookie = `spac2_jwt=; path=/; max-age=0; SameSite=Lax${domainAttr}`;
      document.cookie = `user-profile=; path=/; max-age=0; SameSite=Lax${domainAttr}`;
    }
    state.token = null;
    state.user = null;
  }

  function redirectToSpac2Login() {
    const redirect = encodeURIComponent(window.location.href);
    window.location.href = `${CONFIG.ACCOUNT_LOGIN_URL}?auto=1&redirect=${redirect}`;
  }

  function requireAuth() {
    if (state.token && state.user) return true;
    showToast('Vui lòng đăng nhập tài khoản Spac2 để tiếp tục.');
    setTimeout(redirectToSpac2Login, 650);
    return false;
  }

  // --- API Client (Cloudflare Worker) ---
  async function apiFetch(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (state.token) {
      headers.set('Authorization', `Bearer ${state.token}`);
    }
    if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(`${CONFIG.WORKER_URL}${path}`, {
      ...options,
      headers,
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `HTTP ${res.status}`);
    }
    return res.json();
  }

  async function refreshSpac2ProfileFromMainApi() {
    if (!state.token) return;
    const base = (localStorage.getItem('server-url') || CONFIG.SPAC2_API_URL).replace(/\/+$/, '');
    try {
      const res = await fetch(`${base}/api/auth/me`, {
        headers: { Authorization: `Bearer ${state.token}` },
      });
      if (!res.ok) return;
      const p = await res.json();
      if (!p || !p.username) return;

      const updatedUser = {
        id: p.user_id || p.id || state.user?.id || 0,
        user_id: p.user_id || p.id || state.user?.user_id || 0,
        username: p.username,
        handle: p.username,
        name: p.name || p.username,
        email: p.email || state.user?.email || '',
        avatar: p.avatar || p.avatar_url || '',
        avatar_url: p.avatar_url || p.avatar || '',
        bio: p.bio ?? state.user?.bio ?? '',
        status: p.status || 'online',
      };

      state.user = { ...state.user, ...updatedUser };
      localStorage.setItem('spac2_user', JSON.stringify(updatedUser));
      localStorage.setItem('user-profile', JSON.stringify(updatedUser));
      renderAll();
    } catch {
      // Keep existing local session if main API is unreachable
    }
  }

  async function syncWithWorker() {
    await refreshSpac2ProfileFromMainApi();
    try {
      const data = await apiFetch(`/api/feed?tab=${state.feedTab}`);
      state.workerOnline = true;
      if (Array.isArray(data.posts)) {
        state.posts = data.posts;
      }
      if (state.token) {
        const me = await apiFetch('/api/auth/sync', {
          method: 'POST',
          body: JSON.stringify({ user: state.user }),
        }).catch(() => null);
        if (me && me.user) {
          state.user = { ...state.user, ...me.user };
        }
        const notifData = await apiFetch('/api/notifications').catch(() => null);
        if (notifData && Array.isArray(notifData.notifications)) {
          state.notifications = notifData.notifications;
        }
      }
    } catch {
      // Worker not deployed/reachable yet: run smoothly with local demo state
      state.workerOnline = false;
      if (state.posts.length === 0) {
        const cached = localStorage.getItem('orbit_demo_posts');
        state.posts = cached ? JSON.parse(cached) : [...DEMO_POSTS];
      }
    }
    renderAll();
  }

  function saveDemoPosts() {
    if (!state.workerOnline) {
      localStorage.setItem('orbit_demo_posts', JSON.stringify(state.posts));
    }
  }

  // --- Helpers ---
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatPostText(text) {
    const safe = escapeHtml(text);
    return safe.replace(/(#[a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF]+)/g, '<span class="hashtag">$1</span>');
  }

  function formatRelativeTime(ts) {
    const diffSec = Math.max(1, Math.floor((Date.now() - Number(ts)) / 1000));
    if (diffSec < 60) return 'vừa xong';
    const min = Math.floor(diffSec / 60);
    if (min < 60) return `${min} phút`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} giờ`;
    const day = Math.floor(hr / 24);
    if (day < 30) return `${day} ngày`;
    return new Date(Number(ts)).toLocaleDateString('vi-VN');
  }

  function renderAvatar(user, sizeClass = 'avatar-md') {
    const name = (user && (user.name || user.handle)) || 'S';
    const initial = escapeHtml(name.trim().charAt(0).toUpperCase());
    if (user && user.avatar_url) {
      return `<div class="avatar ${sizeClass}"><img src="${escapeHtml(user.avatar_url)}" alt="${escapeHtml(name)}" loading="lazy" /></div>`;
    }
    return `<div class="avatar ${sizeClass}">${initial}</div>`;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('orbitToast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2600);
  }

  // --- SPA Navigation (Instant Tab Switching) ---
  function navigate(view, opts = {}) {
    state.view = view;
    if (opts.profileHandle !== undefined) state.profileHandle = opts.profileHandle;
    if (opts.postId !== undefined) state.activePostId = opts.postId;

    // Update URL hash without reload
    let hash = `#${view}`;
    if (view === 'profile' && state.profileHandle) hash = `#profile/${state.profileHandle}`;
    if (view === 'post' && state.activePostId) hash = `#post/${state.activePostId}`;
    if (window.location.hash !== hash) {
      history.pushState(null, '', hash);
    }

    document.querySelectorAll('.spa-view').forEach((el) => el.classList.remove('is-active'));
    const target = document.getElementById(`view-${view}`);
    if (target) target.classList.add('is-active');

    document.querySelectorAll('[data-nav]').forEach((btn) => {
      const isMatch = btn.getAttribute('data-nav') === view;
      btn.classList.toggle('is-active', isMatch);
    });

    window.scrollTo({ top: 0, behavior: 'instant' });
    renderActiveView();
  }

  function parseHashRoute() {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash || hash === 'feed') return navigate('feed');
    if (hash === 'explore') return navigate('explore');
    if (hash === 'notifications') return navigate('notifications');
    if (hash === 'account') return navigate('account');
    if (hash.startsWith('profile/')) {
      return navigate('profile', { profileHandle: hash.slice('profile/'.length) });
    }
    if (hash === 'profile') {
      return navigate('profile', { profileHandle: state.user ? state.user.handle : 'nhatanh' });
    }
    if (hash.startsWith('post/')) {
      return navigate('post', { postId: hash.slice('post/'.length) });
    }
    navigate('feed');
  }

  // --- Render Components ---
  function renderPostCard(post) {
    const u = post.user || { handle: 'spac2', name: 'Spac2' };
    const isOwner = state.user && state.user.handle === u.handle;
    const mediaHtml = post.media_url
      ? `<div class="post-media">${
          post.media_type === 'video'
            ? `<video src="${escapeHtml(post.media_url)}" controls playsinline preload="metadata"></video>`
            : `<img src="${escapeHtml(post.media_url)}" alt="Ảnh bài viết" loading="lazy" />`
        }</div>`
      : '';

    const menuOpen = state.openMenuPostId === post.id;

    return `
      <article class="post-card" data-post-id="${escapeHtml(post.id)}">
        <div class="post-avatar-col" data-open-profile="${escapeHtml(u.handle)}">
          ${renderAvatar(u, 'avatar-md')}
        </div>
        <div class="post-body">
          ${
            post.reposted_by_me
              ? `<div class="post-repost-label">${ICONS.repost}<span>Bạn đã đăng lại</span></div>`
              : ''
          }
          <div class="post-header">
            <div class="post-author-line" data-open-profile="${escapeHtml(u.handle)}">
              <span class="post-name">${escapeHtml(u.name)}</span>
              <span class="post-handle">@${escapeHtml(u.handle)}</span>
              <span class="post-time">· ${formatRelativeTime(post.created_at)}</span>
              ${
                post._uploading
                  ? '<span class="post-status-badge">· Đang xử lý...</span>'
                  : post._uploadError
                  ? `<span class="post-status-badge is-error" title="${escapeHtml(post._uploadError)}">· Lỗi tải lên</span>`
                  : ''
              }
            </div>
            <div class="post-menu-wrap">
              <button type="button" class="icon-btn" data-post-menu="${escapeHtml(post.id)}" aria-label="Tùy chọn">
                ${ICONS.dots}
              </button>
              ${
                menuOpen
                  ? `<div class="post-dropdown">
                      <button type="button" data-copy-link="${escapeHtml(post.id)}">Sao chép liên kết</button>
                      ${
                        isOwner
                          ? `<button type="button" class="danger" data-delete-post="${escapeHtml(post.id)}">Xóa bài viết</button>`
                          : `<button type="button" class="danger" data-block-user="${escapeHtml(u.handle)}">Chặn @${escapeHtml(u.handle)}</button>`
                      }
                    </div>`
                  : ''
              }
            </div>
          </div>
          <p class="post-text">${formatPostText(post.content)}</p>
          ${mediaHtml}
          <div class="post-actions">
            <button type="button" class="action-btn" data-action="comment" data-post-id="${escapeHtml(post.id)}" aria-label="Bình luận">
              ${ICONS.comment}
              <span>${post.comments_count || ''}</span>
            </button>
            <button type="button" class="action-btn ${post.reposted_by_me ? 'is-reposted' : ''}" data-action="repost" data-post-id="${escapeHtml(post.id)}" aria-label="Đăng lại">
              ${ICONS.repost}
              <span>${post.reposts_count || ''}</span>
            </button>
            <button type="button" class="action-btn ${post.liked_by_me ? 'is-liked' : ''}" data-action="like" data-post-id="${escapeHtml(post.id)}" aria-label="Thích">
              ${post.liked_by_me ? ICONS.heartFilled : ICONS.heart}
              <span>${post.likes_count || ''}</span>
            </button>
            <button type="button" class="action-btn" data-action="share" data-post-id="${escapeHtml(post.id)}" aria-label="Chia sẻ">
              ${ICONS.share}
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function renderFeedView() {
    const el = document.getElementById('view-feed');
    const currentUser = state.user || { name: 'Khách', handle: 'guest', avatar_url: '' };

    const visiblePosts = state.posts.filter((p) => {
      const h = p.user?.handle;
      if (state.blockedUsers.includes(h)) return false;
      if (state.feedTab === 'following') {
        return state.followingHandles.has(h) || (state.user && h === state.user.handle);
      }
      return true;
    });

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <div class="brand-logo" data-nav="feed">
            <img class="orbit-mark" src="android-chrome-192x192.png" alt="Spac2 Orbit" />
            <span class="brand-text">
              <span class="brand-spac2">Spac2</span>
              <strong class="brand-orbit">Orbit</strong>
            </span>
          </div>
          <button type="button" data-nav="account" aria-label="Tài khoản">
            ${renderAvatar(currentUser, 'avatar-sm')}
          </button>
        </div>
        <div class="tab-bar">
          <button type="button" class="tab-btn ${state.feedTab === 'latest' ? 'is-active' : ''}" data-feed-tab="latest">Mới nhất</button>
          <button type="button" class="tab-btn ${state.feedTab === 'following' ? 'is-active' : ''}" data-feed-tab="following">Đang theo dõi</button>
        </div>
      </header>

      ${
        !state.user
          ? `<div class="guest-banner">
               <p>Đăng nhập bằng tài khoản <strong>Spac2</strong> để đăng bài, thích và bình luận.</p>
               <button type="button" class="btn-primary btn-sm" id="bannerLoginBtn">Đăng nhập</button>
             </div>`
          : ''
      }

      <div class="inline-composer">
        ${renderAvatar(currentUser, 'avatar-md')}
        <div class="inline-composer-main">
          <textarea id="inlinePostText" class="inline-composer-input" placeholder="Có gì mới vậy?" rows="2" maxlength="500"></textarea>
          ${
            state.inlineMediaPreview
              ? `<div class="inline-media-preview">
                  ${
                    state.inlineMediaType === 'video'
                      ? `<video src="${state.inlineMediaPreview}" controls></video>`
                      : `<img src="${state.inlineMediaPreview}" alt="Xem trước" />`
                  }
                  <button type="button" class="media-remove-btn" id="inlineRemoveMediaBtn" aria-label="Xóa tệp">×</button>
                </div>`
              : ''
          }
          <div class="inline-composer-actions">
            <div class="compose-tools-left">
              <label class="icon-btn" title="Thêm ảnh" aria-label="Thêm ảnh">
                <input type="file" id="inlineImageInput" accept="image/*" hidden />
                ${ICONS.image}
              </label>
              <label class="icon-btn" title="Thêm video" aria-label="Thêm video">
                <input type="file" id="inlineVideoInput" accept="video/*" hidden />
                ${ICONS.video}
              </label>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="upload-status-pill" id="inlineUploadStatus" ${state.backgroundUploads > 0 ? '' : 'hidden'}>
                <span class="mini-spinner" aria-hidden="true"></span>
                <span>Đang xử lý...</span>
              </span>
              <button type="button" class="btn-primary btn-sm" id="inlinePostSubmitBtn" disabled>Đăng</button>
            </div>
          </div>
        </div>
      </div>

      <div class="feed-list">
        ${
          visiblePosts.length
            ? visiblePosts.map(renderPostCard).join('')
            : `<div class="empty-state">
                <h3>Chưa có bài viết nào</h3>
                <p>Hãy theo dõi thêm mọi người hoặc đăng bài viết đầu tiên của bạn.</p>
              </div>`
        }
      </div>
    `;

    // Bind inline composer events
    const textarea = document.getElementById('inlinePostText');
    const submitBtn = document.getElementById('inlinePostSubmitBtn');
    const syncBtn = () => {
      submitBtn.disabled = !textarea.value.trim() && !state.inlineMediaPreview;
    };
    textarea.addEventListener('input', syncBtn);
    syncBtn();

    document.getElementById('inlineImageInput').addEventListener('change', (e) => handleMediaSelect(e, 'inline', 'image'));
    document.getElementById('inlineVideoInput').addEventListener('change', (e) => handleMediaSelect(e, 'inline', 'video'));
    const removeBtn = document.getElementById('inlineRemoveMediaBtn');
    if (removeBtn) {
      removeBtn.addEventListener('click', () => {
        state.inlineMediaFile = null;
        state.inlineMediaPreview = null;
        state.inlineMediaType = null;
        renderFeedView();
      });
    }

    submitBtn.addEventListener('click', async () => {
      if (!requireAuth()) return;
      await publishPost({
        content: textarea.value.trim(),
        file: state.inlineMediaFile,
        previewUrl: state.inlineMediaPreview,
        mediaType: state.inlineMediaType,
        visibility: 'public',
      });
      state.inlineMediaFile = null;
      state.inlineMediaPreview = null;
      state.inlineMediaType = null;
      renderFeedView();
    });

    const bannerLoginBtn = document.getElementById('bannerLoginBtn');
    if (bannerLoginBtn) bannerLoginBtn.addEventListener('click', redirectToSpac2Login);
  }

  function renderExploreView() {
    const el = document.getElementById('view-explore');
    const q = state.searchQuery.trim().toLowerCase();
    const results = q
      ? state.posts.filter(
          (p) =>
            (p.content && p.content.toLowerCase().includes(q)) ||
            (p.user?.name && p.user.name.toLowerCase().includes(q)) ||
            (p.user?.handle && p.user.handle.toLowerCase().includes(q))
        )
      : state.posts;

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <h1 class="topbar-title">Khám phá</h1>
        </div>
        <div style="padding: 0 16px 12px;">
          <div class="search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <input type="search" id="exploreSearchInput" value="${escapeHtml(state.searchQuery)}" placeholder="Tìm kiếm bài viết, @handle, #hashtag..." />
          </div>
        </div>
      </header>
      <div>
        ${
          results.length
            ? results.map(renderPostCard).join('')
            : `<div class="empty-state"><h3>Không tìm thấy kết quả</h3><p>Thử từ khóa khác nhé.</p></div>`
        }
      </div>
    `;

    const input = document.getElementById('exploreSearchInput');
    input.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderExploreView();
      const restored = document.getElementById('exploreSearchInput');
      restored.focus();
      restored.setSelectionRange(restored.value.length, restored.value.length);
    });
  }

  function renderNotificationsView() {
    const el = document.getElementById('view-notifications');
    const list = state.notifications.length
      ? state.notifications
      : [
          {
            id: 'n-demo-1',
            type: 'like',
            actor_name: 'Linh Trần',
            actor_handle: 'linhtran',
            message: 'đã thích bài viết của bạn.',
            created_at: Date.now() - 12 * 60 * 1000,
            is_read: false,
          },
          {
            id: 'n-demo-2',
            type: 'follow',
            actor_name: 'Minh Khôi',
            actor_handle: 'minhkhoi',
            message: 'đã bắt đầu theo dõi bạn.',
            created_at: Date.now() - 3 * 3600 * 1000,
            is_read: true,
          },
        ];

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <div class="topbar-title-group">
            <button type="button" class="icon-btn" data-nav="feed" aria-label="Quay lại">${ICONS.back}</button>
            <h1 class="topbar-title">Thông báo</h1>
          </div>
          <button type="button" class="text-btn" id="markReadNotifBtn">Đánh dấu đã đọc</button>
        </div>
      </header>
      <div>
        ${list
          .map(
            (n) => `
          <div class="notif-item ${n.is_read ? '' : 'is-unread'}" data-open-profile="${escapeHtml(n.actor_handle)}">
            ${renderAvatar({ name: n.actor_name, handle: n.actor_handle }, 'avatar-md')}
            <div>
              <div><strong>${escapeHtml(n.actor_name)}</strong> ${escapeHtml(n.message)}</div>
              <div class="post-time">${formatRelativeTime(n.created_at)}</div>
            </div>
          </div>`
          )
          .join('')}
      </div>
    `;

    const markBtn = document.getElementById('markReadNotifBtn');
    if (markBtn) {
      markBtn.addEventListener('click', async () => {
        state.notifications = state.notifications.map((n) => ({ ...n, is_read: true }));
        if (state.workerOnline && state.token) {
          await apiFetch('/api/notifications/read', { method: 'POST' }).catch(() => null);
        }
        showToast('Đã đánh dấu tất cả thông báo là đã đọc.');
        renderNotificationsView();
      });
    }
  }

  function renderProfileView() {
    const el = document.getElementById('view-profile');
    const targetHandle = state.profileHandle || (state.user ? state.user.handle : 'nhatanh');
    const isMe = state.user && state.user.handle === targetHandle;

    // Resolve profile metadata from state.user or posts
    const samplePost = state.posts.find((p) => p.user && p.user.handle === targetHandle);
    const profile = isMe
      ? state.user
      : (samplePost && samplePost.user) || {
          handle: targetHandle,
          name: targetHandle === 'nhatanh' ? 'Nhật Anh' : targetHandle,
          bio: 'Thành viên Spac2 Orbit.',
          avatar_url: '',
          banner_url: '',
        };

    const userPosts = state.posts.filter((p) => p.user && p.user.handle === targetHandle);
    const mediaPosts = userPosts.filter((p) => p.media_url);
    const isFollowing = state.followingHandles.has(targetHandle);

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <div class="topbar-title-group">
            ${!isMe ? `<button type="button" class="icon-btn" data-nav="feed" aria-label="Quay lại">${ICONS.back}</button>` : ''}
            <h1 class="topbar-title">Hồ sơ</h1>
          </div>
          <button type="button" class="icon-btn" data-nav="account" aria-label="Cài đặt tài khoản">
            ${ICONS.gear}
          </button>
        </div>
      </header>

      <div class="profile-banner">
        ${profile.banner_url ? `<img src="${escapeHtml(profile.banner_url)}" alt="Ảnh bìa" />` : ''}
      </div>

      <div class="profile-info">
        <div class="profile-avatar-row">
          ${renderAvatar(profile, 'avatar-xl')}
          ${
            isMe
              ? `<button type="button" class="btn-secondary btn-sm" id="editProfileBtn">Chỉnh sửa hồ sơ</button>`
              : `<button type="button" class="${isFollowing ? 'btn-secondary' : 'btn-primary'} btn-sm" id="followToggleBtn">${
                  isFollowing ? 'Đang theo dõi' : 'Theo dõi'
                }</button>`
          }
        </div>
        <h2 class="profile-name">${escapeHtml(profile.name)}</h2>
        <div class="profile-handle">@${escapeHtml(profile.handle)}</div>
        <p class="profile-bio">${escapeHtml(profile.bio || 'Chưa có tiểu sử.')}</p>
        <div class="profile-stats">
          <span><strong>${profile.following_count ?? state.followingHandles.size}</strong> Đang theo dõi</span>
          <span><strong>${profile.followers_count ?? 128}</strong> Người theo dõi</span>
        </div>
      </div>

      <div class="tab-bar">
        <button type="button" class="tab-btn ${state.profileTab === 'posts' ? 'is-active' : ''}" data-profile-tab="posts">Bài viết</button>
        <button type="button" class="tab-btn ${state.profileTab === 'media' ? 'is-active' : ''}" data-profile-tab="media">Đa phương tiện</button>
      </div>

      <div>
        ${
          state.profileTab === 'posts'
            ? userPosts.length
              ? userPosts.map(renderPostCard).join('')
              : `<div class="empty-state"><h3>Chưa có bài viết</h3><p>Các bài viết của @${escapeHtml(targetHandle)} sẽ hiển thị tại đây.</p></div>`
            : mediaPosts.length
            ? `<div class="media-grid">
                ${mediaPosts
                  .map(
                    (p) => `
                  <div class="media-grid-item" data-open-post="${escapeHtml(p.id)}">
                    <img src="${escapeHtml(p.media_url)}" alt="Media" loading="lazy" />
                  </div>`
                  )
                  .join('')}
              </div>`
            : `<div class="empty-state"><h3>Chưa có ảnh hoặc video</h3></div>`
        }
      </div>
    `;

    const editBtn = document.getElementById('editProfileBtn');
    if (editBtn) editBtn.addEventListener('click', openEditProfileModal);

    const followBtn = document.getElementById('followToggleBtn');
    if (followBtn) {
      followBtn.addEventListener('click', async () => {
        if (!requireAuth()) return;
        if (state.followingHandles.has(targetHandle)) {
          state.followingHandles.delete(targetHandle);
        } else {
          state.followingHandles.add(targetHandle);
        }
        if (state.workerOnline) {
          await apiFetch(`/api/users/${encodeURIComponent(targetHandle)}/follow`, { method: 'POST' }).catch(() => null);
        }
        renderProfileView();
      });
    }
  }

  function renderAccountView() {
    const el = document.getElementById('view-account');
    const u = state.user || { name: 'Chưa đăng nhập', handle: 'guest', avatar_url: '' };

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <div class="topbar-title-group">
            <button type="button" class="icon-btn" data-nav="profile" aria-label="Quay lại">${ICONS.back}</button>
            <h1 class="topbar-title">Tài khoản</h1>
          </div>
        </div>
      </header>

      <div class="account-hero">
        <div class="brand-logo">
          <img class="orbit-mark" src="android-chrome-192x192.png" alt="Spac2 Orbit" />
          <span class="brand-text">
            <span class="brand-spac2">Spac2</span>
            <strong class="brand-orbit">Orbit</strong>
          </span>
        </div>
        ${renderAvatar(u, 'avatar-lg')}
        <h2 class="account-hero-name">${escapeHtml(u.name)}</h2>
        <div class="account-hero-handle">@${escapeHtml(u.handle)}</div>
      </div>

      <div class="account-menu">
        <a href="${CONFIG.ACCOUNT_PROFILE_URL}" class="account-menu-item">
          <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
          <div class="account-menu-text">
            <span class="account-menu-title">Quản lý tài khoản Spac2</span>
            <span class="account-menu-sub">Tên và ảnh đại diện dùng chung trên Spac2.</span>
          </div>
          <span class="account-menu-chevron">${ICONS.chevron}</span>
        </a>

        <button type="button" class="account-menu-item" data-nav="notifications">
          <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          <div class="account-menu-text">
            <span class="account-menu-title">Thông báo</span>
          </div>
          <span class="account-menu-chevron">${ICONS.chevron}</span>
        </button>

        <button type="button" class="account-menu-item" id="openBlockedBtn">
          <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/></svg>
          <div class="account-menu-text">
            <span class="account-menu-title">Tài khoản đã chặn</span>
          </div>
          <span class="account-menu-chevron">${ICONS.chevron}</span>
        </button>

        <button type="button" class="account-menu-item" id="openHelpBtn">
          <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          <div class="account-menu-text">
            <span class="account-menu-title">Trợ giúp</span>
          </div>
          <span class="account-menu-chevron">${ICONS.chevron}</span>
        </button>

        ${
          state.user
            ? `<button type="button" class="account-menu-item is-danger" id="orbitLogoutBtn">
                <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                <div class="account-menu-text">
                  <span class="account-menu-title">Đăng xuất</span>
                </div>
              </button>`
            : `<button type="button" class="account-menu-item" id="orbitLoginBtn">
                <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
                <div class="account-menu-text">
                  <span class="account-menu-title" style="color: var(--accent);">Đăng nhập tài khoản Spac2</span>
                </div>
              </button>`
        }
      </div>
    `;

    const logoutBtn = document.getElementById('orbitLogoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        clearSharedSpac2Session();
        showToast('Đã đăng xuất khỏi phiên Spac2.');
        renderAll();
      });
    }

    const loginBtn = document.getElementById('orbitLoginBtn');
    if (loginBtn) loginBtn.addEventListener('click', redirectToSpac2Login);

    document.getElementById('openBlockedBtn').addEventListener('click', openBlockedModal);
    document.getElementById('openHelpBtn').addEventListener('click', openHelpModal);
  }

  function renderPostDetailView() {
    const el = document.getElementById('view-post');
    const post = state.posts.find((p) => p.id === state.activePostId);
    if (!post) {
      el.innerHTML = `
        <header class="view-topbar">
          <div class="topbar-row">
            <div class="topbar-title-group">
              <button type="button" class="icon-btn" data-nav="feed">${ICONS.back}</button>
              <h1 class="topbar-title">Bài viết</h1>
            </div>
          </div>
        </header>
        <div class="empty-state"><h3>Không tìm thấy bài viết</h3></div>
      `;
      return;
    }

    const comments = post.comments || [];
    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <div class="topbar-title-group">
            <button type="button" class="icon-btn" data-nav="feed" aria-label="Quay lại">${ICONS.back}</button>
            <h1 class="topbar-title">Bài viết</h1>
          </div>
        </div>
      </header>
      ${renderPostCard(post)}
      <div class="comment-composer">
        ${renderAvatar(state.user || { name: 'K' }, 'avatar-sm')}
        <input type="text" id="commentInput" class="comment-input" placeholder="Viết bình luận..." maxlength="300" />
        <button type="button" class="btn-primary btn-sm" id="commentSubmitBtn">Gửi</button>
      </div>
      <div>
        ${
          comments.length
            ? comments
                .map(
                  (c) => `
              <div class="comment-item">
                ${renderAvatar(c.user, 'avatar-sm')}
                <div class="post-body">
                  <div class="post-author-line">
                    <span class="post-name">${escapeHtml(c.user.name)}</span>
                    <span class="post-handle">@${escapeHtml(c.user.handle)}</span>
                    <span class="post-time">· ${formatRelativeTime(c.created_at)}</span>
                  </div>
                  <p class="post-text">${formatPostText(c.content)}</p>
                </div>
              </div>`
                )
                .join('')
            : `<div class="empty-state"><p>Chưa có bình luận nào. Hãy là người đầu tiên!</p></div>`
        }
      </div>
    `;

    const submitComment = async () => {
      if (!requireAuth()) return;
      const input = document.getElementById('commentInput');
      const text = input.value.trim();
      if (!text) return;

      const newComment = {
        id: `c-${Date.now()}`,
        user: {
          handle: state.user.handle,
          name: state.user.name,
          avatar_url: state.user.avatar_url,
        },
        content: text,
        created_at: Date.now(),
      };
      post.comments = post.comments || [];
      post.comments.push(newComment);
      post.comments_count = (post.comments_count || 0) + 1;
      saveDemoPosts();
      renderPostDetailView();

      if (state.workerOnline) {
        await apiFetch(`/api/posts/${encodeURIComponent(post.id)}/comments`, {
          method: 'POST',
          body: JSON.stringify({ content: text }),
        }).catch(() => null);
      }
    };

    document.getElementById('commentSubmitBtn').addEventListener('click', submitComment);
    document.getElementById('commentInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submitComment();
    });
  }

  function renderSidebars() {
    const sideCard = document.getElementById('sidebarUserCard');
    if (sideCard) {
      const u = state.user || { name: 'Đăng nhập Spac2', handle: 'account', avatar_url: '' };
      sideCard.innerHTML = `
        ${renderAvatar(u, 'avatar-md')}
        <div style="min-width:0; flex:1;">
          <div style="font-weight:700; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(u.name)}</div>
          <div style="color:var(--text-muted); font-size:13px;">@${escapeHtml(u.handle)}</div>
        </div>
      `;
      sideCard.onclick = () => (state.user ? navigate('account') : redirectToSpac2Login());
    }

    const rightAuth = document.getElementById('rightAuthCard');
    if (rightAuth) {
      if (state.user) {
        rightAuth.innerHTML = `
          <h3 class="right-card-title">Tài khoản Spac2</h3>
          <p style="margin:0 0 12px; font-size:13.5px; color:var(--text-muted);">
            Đang dùng chung phiên đăng nhập với trung tâm tài khoản Spac2.
          </p>
          <a href="${CONFIG.ACCOUNT_PROFILE_URL}" class="btn-secondary btn-sm" style="width:100%;">Mở trung tâm tài khoản</a>
        `;
      } else {
        rightAuth.innerHTML = `
          <h3 class="right-card-title">Tham gia Spac2 Orbit</h3>
          <p style="margin:0 0 12px; font-size:13.5px; color:var(--text-muted);">
            Một tài khoản Spac2 duy nhất cho toàn bộ hệ sinh thái.
          </p>
          <button type="button" class="btn-primary btn-sm" style="width:100%;" id="rightLoginBtn">Đăng nhập Spac2</button>
        `;
        const btn = document.getElementById('rightLoginBtn');
        if (btn) btn.addEventListener('click', redirectToSpac2Login);
      }
    }

    const trendList = document.getElementById('trendList');
    if (trendList) {
      const trends = [
        { tag: '#Spac2Orbit', count: '1.2K bài viết' },
        { tag: '#CloudflareD1', count: '540 bài viết' },
        { tag: '#SaiGon', count: '380 bài viết' },
      ];
      trendList.innerHTML = trends
        .map(
          (t) => `
          <div class="trend-item" data-trend="${escapeHtml(t.tag)}">
            <div>
              <strong>${escapeHtml(t.tag)}</strong><br/>
              <span>${escapeHtml(t.count)}</span>
            </div>
          </div>`
        )
        .join('');
    }
  }

  function renderActiveView() {
    switch (state.view) {
      case 'feed':
        renderFeedView();
        break;
      case 'explore':
        renderExploreView();
        break;
      case 'notifications':
        renderNotificationsView();
        break;
      case 'profile':
        renderProfileView();
        break;
      case 'account':
        renderAccountView();
        break;
      case 'post':
        renderPostDetailView();
        break;
    }
  }

  function renderAll() {
    renderSidebars();
    renderActiveView();
  }

  // --- Post & Media Actions (Instant Base64 + Background Worker Compression <= 200KB + R2 Upload) ---
  let imageWorker = null;
  const workerCallbacks = new Map();

  function getImageWorker() {
    if (!imageWorker && typeof Worker !== 'undefined') {
      try {
        imageWorker = new Worker('js/image-worker.js');
        imageWorker.onmessage = (e) => {
          const { id, blob, fallback, error } = e.data || {};
          const cb = workerCallbacks.get(id);
          if (!cb) return;
          workerCallbacks.delete(id);
          if (error) cb.reject(new Error(error));
          else cb.resolve({ blob, fallback });
        };
        imageWorker.onerror = () => {
          imageWorker = null;
        };
      } catch {
        imageWorker = null;
      }
    }
    return imageWorker;
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Không thể đọc ảnh.'));
      reader.readAsDataURL(file);
    });
  }

  async function compressImageFallback(file, maxBytes = 200 * 1024, maxDim = 1600) {
    const dataUrl = await fileToBase64(file);
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Ảnh không hợp lệ.'));
      i.src = dataUrl;
    });

    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w > maxDim || h > maxDim) {
      const ratio = Math.min(maxDim / w, maxDim / h);
      w = Math.max(1, Math.round(w * ratio));
      h = Math.max(1, Math.round(h * ratio));
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    let blob = null;

    for (let pass = 0; pass < 4; pass++) {
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(img, 0, 0, w, h);

      for (const q of [0.85, 0.72, 0.6, 0.48, 0.36]) {
        blob = await new Promise((res) => canvas.toBlob(res, 'image/webp', q));
        if (!blob) blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));
        if (blob && blob.size <= maxBytes) break;
      }
      if (blob && blob.size <= maxBytes) break;
      w = Math.max(320, Math.round(w * 0.78));
      h = Math.max(320, Math.round(h * 0.78));
    }

    return blob || file;
  }

  async function compressImageUnder200KB(file) {
    const maxBytes = 200 * 1024;
    if (!file || !file.type.startsWith('image/') || file.size <= maxBytes) {
      return file;
    }

    const worker = getImageWorker();
    if (worker) {
      try {
        const res = await new Promise((resolve, reject) => {
          const id = `${Date.now()}-${Math.random()}`;
          workerCallbacks.set(id, { resolve, reject });
          worker.postMessage({ id, file, maxBytes, maxDim: 1600 });
        });
        if (res.blob) {
          return new File([res.blob], file.name.replace(/\.[^.]+$/, '') + '.webp', {
            type: res.blob.type || 'image/webp',
          });
        }
      } catch {
        // Fallback to main thread canvas below
      }
    }

    const fallbackBlob = await compressImageFallback(file, maxBytes, 1600);
    return new File([fallbackBlob], file.name.replace(/\.[^.]+$/, '') + '.webp', {
      type: fallbackBlob.type || 'image/webp',
    });
  }

  function updateUploadStatusUI() {
    const isBusy = state.backgroundUploads > 0;
    const inlinePill = document.getElementById('inlineUploadStatus');
    const modalPill = document.getElementById('modalUploadStatus');
    if (inlinePill) inlinePill.hidden = !isBusy;
    if (modalPill) modalPill.hidden = !isBusy;
  }

  async function handleMediaSelect(event, target, mediaType) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    let previewUrl = '';
    if (mediaType === 'image') {
      try {
        previewUrl = await fileToBase64(file);
      } catch {
        previewUrl = URL.createObjectURL(file);
      }
    } else {
      previewUrl = URL.createObjectURL(file);
    }

    if (target === 'inline') {
      state.inlineMediaFile = file;
      state.inlineMediaPreview = previewUrl;
      state.inlineMediaType = mediaType;
      renderFeedView();
    } else {
      state.modalMediaFile = file;
      state.modalMediaPreview = previewUrl;
      state.modalMediaType = mediaType;
      updateComposeModalMedia();
      updateComposeCounter();
    }
  }

  async function uploadMediaToR2(file) {
    if (!file || !state.workerOnline) return null;
    const formData = new FormData();
    formData.append('file', file);
    const res = await apiFetch('/api/media/upload', {
      method: 'POST',
      body: formData,
    });
    return res.url;
  }

  async function publishPost({ content, file, previewUrl, mediaType, visibility }) {
    if (!content && !previewUrl) return;

    // 1. Show post IMMEDIATELY with Base64 / local preview
    const optimisticPost = {
      id: `post-${Date.now()}`,
      user: {
        handle: state.user.handle,
        name: state.user.name,
        avatar_url: state.user.avatar_url,
        bio: state.user.bio,
      },
      content,
      media_url: previewUrl || '',
      media_type: mediaType || '',
      visibility: visibility || 'public',
      created_at: Date.now(),
      likes_count: 0,
      comments_count: 0,
      reposts_count: 0,
      liked_by_me: false,
      reposted_by_me: false,
      comments: [],
      _uploading: Boolean(file && state.workerOnline),
      _uploadError: '',
    };

    state.posts.unshift(optimisticPost);
    saveDemoPosts();
    renderActiveView();

    if (!state.workerOnline) {
      showToast('Đã đăng bài viết!');
      return;
    }

    // 2. Background compression (<200KB) + R2 upload + D1 save without blocking UI
    state.backgroundUploads += 1;
    updateUploadStatusUI();

    (async () => {
      try {
        let finalMediaUrl = previewUrl || '';

        if (file) {
          let fileToUpload = file;
          if (mediaType === 'image') {
            fileToUpload = await compressImageUnder200KB(file);
          }
          const r2Url = await uploadMediaToR2(fileToUpload);
          if (!r2Url) throw new Error('Không nhận được URL từ R2.');
          finalMediaUrl = r2Url;
        }

        const res = await apiFetch('/api/posts', {
          method: 'POST',
          body: JSON.stringify({
            content,
            media_url: finalMediaUrl,
            media_type: mediaType || '',
            visibility: visibility || 'public',
          }),
        });

        if (res && res.post) {
          optimisticPost.id = res.post.id;
          optimisticPost.media_url = res.post.media_url || finalMediaUrl;
        } else {
          optimisticPost.media_url = finalMediaUrl;
        }
        optimisticPost._uploading = false;
        showToast('Đã đăng bài viết thành công!');
      } catch (err) {
        optimisticPost._uploading = false;
        optimisticPost._uploadError = err.message || 'Lỗi xử lý tải lên';
        showToast(`Lỗi đăng bài: ${optimisticPost._uploadError}`);
      } finally {
        state.backgroundUploads = Math.max(0, state.backgroundUploads - 1);
        updateUploadStatusUI();
        renderActiveView();
      }
    })();
  }

  // --- Compose Modal ---
  function openComposeModal() {
    if (!requireAuth()) return;
    const modal = document.getElementById('composeModal');
    const avatarEl = document.getElementById('composeAvatar');
    document.getElementById('composeDisplayName').textContent = state.user.name;
    document.getElementById('composeHandle').textContent = `@${state.user.handle}`;
    avatarEl.outerHTML = renderAvatar(state.user, 'avatar-md').replace('class="avatar', 'id="composeAvatar" class="avatar');

    const textarea = document.getElementById('composeTextarea');
    textarea.value = '';
    state.modalMediaFile = null;
    state.modalMediaPreview = null;
    state.modalMediaType = null;
    updateComposeModalMedia();
    updateComposeCounter();
    modal.hidden = false;
    setTimeout(() => textarea.focus(), 50);
  }

  function closeComposeModal() {
    document.getElementById('composeModal').hidden = true;
  }

  function updateComposeModalMedia() {
    const box = document.getElementById('composeMediaPreview');
    if (!state.modalMediaPreview) {
      box.hidden = true;
      box.innerHTML = '';
    } else {
      box.hidden = false;
      box.innerHTML = `
        ${
          state.modalMediaType === 'video'
            ? `<video src="${state.modalMediaPreview}" controls></video>`
            : `<img src="${state.modalMediaPreview}" alt="Xem trước" />`
        }
        <button type="button" class="media-remove-btn" id="modalRemoveMediaBtn" aria-label="Xóa tệp">×</button>
      `;
      document.getElementById('modalRemoveMediaBtn').onclick = () => {
        state.modalMediaFile = null;
        state.modalMediaPreview = null;
        state.modalMediaType = null;
        updateComposeModalMedia();
        updateComposeCounter();
      };
    }
  }

  function updateComposeCounter() {
    const textarea = document.getElementById('composeTextarea');
    const left = 500 - textarea.value.length;
    document.getElementById('composeCharCount').textContent = String(left);
    document.getElementById('composeSubmitBtn').disabled = !textarea.value.trim() && !state.modalMediaPreview;
  }

  // --- Generic Modals ---
  function openEditProfileModal() {
    const modal = document.getElementById('genericModal');
    const content = document.getElementById('genericModalContent');
    content.innerHTML = `
      <h3>Chỉnh sửa hồ sơ Orbit</h3>
      <div class="form-field">
        <label for="editBioInput">Tiểu sử</label>
        <textarea id="editBioInput" rows="3" maxlength="160">${escapeHtml(state.user?.bio || '')}</textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:10px;">
        <button type="button" class="btn-secondary btn-sm" id="closeGenericModalBtn">Hủy</button>
        <button type="button" class="btn-primary btn-sm" id="saveProfileBtn">Lưu</button>
      </div>
    `;
    modal.hidden = false;
    document.getElementById('closeGenericModalBtn').onclick = () => (modal.hidden = true);
    document.getElementById('saveProfileBtn').onclick = async () => {
      const bio = document.getElementById('editBioInput').value.trim();
      if (state.user) state.user.bio = bio;
      if (state.workerOnline) {
        await apiFetch('/api/users/me', { method: 'PATCH', body: JSON.stringify({ bio }) }).catch(() => null);
      }
      modal.hidden = true;
      showToast('Đã cập nhật hồ sơ.');
      renderProfileView();
    };
  }

  function openBlockedModal() {
    const modal = document.getElementById('genericModal');
    const content = document.getElementById('genericModalContent');
    content.innerHTML = `
      <h3>Tài khoản đã chặn</h3>
      ${
        state.blockedUsers.length
          ? state.blockedUsers
              .map(
                (h) => `
            <div style="display:flex; align-items:center; justify-content:space-between; padding:10px 0; border-bottom:1px solid var(--border);">
              <span>@${escapeHtml(h)}</span>
              <button type="button" class="btn-secondary btn-sm" data-unblock="${escapeHtml(h)}">Bỏ chặn</button>
            </div>`
              )
              .join('')
          : '<p style="color:var(--text-muted); font-size:14px;">Bạn chưa chặn tài khoản nào.</p>'
      }
      <div style="display:flex; justify-content:flex-end; margin-top:16px;">
        <button type="button" class="btn-primary btn-sm" id="closeBlockedBtn">Đóng</button>
      </div>
    `;
    modal.hidden = false;
    document.getElementById('closeBlockedBtn').onclick = () => (modal.hidden = true);
    content.querySelectorAll('[data-unblock]').forEach((btn) => {
      btn.onclick = () => {
        const h = btn.getAttribute('data-unblock');
        state.blockedUsers = state.blockedUsers.filter((x) => x !== h);
        openBlockedModal();
        renderFeedView();
      };
    });
  }

  function openHelpModal() {
    const modal = document.getElementById('genericModal');
    const content = document.getElementById('genericModalContent');
    content.innerHTML = `
      <h3>Trợ giúp Spac2 Orbit</h3>
      <p style="font-size:14px; color:var(--text-muted);">
        Spac2 Orbit sử dụng chung tài khoản và phiên đăng nhập với hệ sinh thái Spac2.
        Mọi thay đổi về tên hiển thị và ảnh đại diện có thể quản lý tại Trung tâm tài khoản Spac2.
      </p>
      <div style="display:flex; justify-content:flex-end; margin-top:16px;">
        <button type="button" class="btn-primary btn-sm" id="closeHelpBtn">Đã hiểu</button>
      </div>
    `;
    modal.hidden = false;
    document.getElementById('closeHelpBtn').onclick = () => (modal.hidden = true);
  }

  // --- Global Event Delegation (Fast, Zero-leak) ---
  function bindEvents() {
    document.addEventListener('click', async (e) => {
      const navTarget = e.target.closest('[data-nav]');
      if (navTarget) {
        const dest = navTarget.getAttribute('data-nav');
        if (dest === 'profile') {
          navigate('profile', { profileHandle: state.user ? state.user.handle : 'nhatanh' });
        } else {
          navigate(dest);
        }
        return;
      }

      const feedTabBtn = e.target.closest('[data-feed-tab]');
      if (feedTabBtn) {
        state.feedTab = feedTabBtn.getAttribute('data-feed-tab');
        renderFeedView();
        return;
      }

      const profTabBtn = e.target.closest('[data-profile-tab]');
      if (profTabBtn) {
        state.profileTab = profTabBtn.getAttribute('data-profile-tab');
        renderProfileView();
        return;
      }

      const trendBtn = e.target.closest('[data-trend]');
      if (trendBtn) {
        state.searchQuery = trendBtn.getAttribute('data-trend');
        navigate('explore');
        return;
      }

      const menuBtn = e.target.closest('[data-post-menu]');
      if (menuBtn) {
        e.stopPropagation();
        const pid = menuBtn.getAttribute('data-post-menu');
        state.openMenuPostId = state.openMenuPostId === pid ? null : pid;
        renderActiveView();
        return;
      }

      const copyBtn = e.target.closest('[data-copy-link]');
      if (copyBtn) {
        e.stopPropagation();
        const pid = copyBtn.getAttribute('data-copy-link');
        navigator.clipboard?.writeText(`${window.location.origin}${window.location.pathname}#post/${pid}`);
        state.openMenuPostId = null;
        showToast('Đã sao chép liên kết bài viết.');
        renderActiveView();
        return;
      }

      const delBtn = e.target.closest('[data-delete-post]');
      if (delBtn) {
        e.stopPropagation();
        const pid = delBtn.getAttribute('data-delete-post');
        state.posts = state.posts.filter((p) => p.id !== pid);
        state.openMenuPostId = null;
        saveDemoPosts();
        if (state.workerOnline) {
          apiFetch(`/api/posts/${encodeURIComponent(pid)}`, { method: 'DELETE' }).catch(() => null);
        }
        showToast('Đã xóa bài viết.');
        renderActiveView();
        return;
      }

      const blockBtn = e.target.closest('[data-block-user]');
      if (blockBtn) {
        e.stopPropagation();
        const h = blockBtn.getAttribute('data-block-user');
        if (!state.blockedUsers.includes(h)) state.blockedUsers.push(h);
        state.openMenuPostId = null;
        showToast(`Đã chặn @${h}.`);
        renderActiveView();
        return;
      }

      // Close open post dropdown if clicking outside
      if (state.openMenuPostId && !e.target.closest('.post-dropdown')) {
        state.openMenuPostId = null;
        renderActiveView();
      }

      const openProfile = e.target.closest('[data-open-profile]');
      if (openProfile) {
        e.stopPropagation();
        navigate('profile', { profileHandle: openProfile.getAttribute('data-open-profile') });
        return;
      }

      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn) {
        e.stopPropagation();
        const action = actionBtn.getAttribute('data-action');
        const pid = actionBtn.getAttribute('data-post-id');
        const post = state.posts.find((p) => p.id === pid);
        if (!post) return;

        if (action === 'comment') {
          navigate('post', { postId: pid });
        } else if (action === 'like') {
          if (!requireAuth()) return;
          post.liked_by_me = !post.liked_by_me;
          post.likes_count = Math.max(0, (post.likes_count || 0) + (post.liked_by_me ? 1 : -1));
          saveDemoPosts();
          renderActiveView();
          if (state.workerOnline) {
            apiFetch(`/api/posts/${encodeURIComponent(pid)}/like`, { method: 'POST' }).catch(() => null);
          }
        } else if (action === 'repost') {
          if (!requireAuth()) return;
          post.reposted_by_me = !post.reposted_by_me;
          post.reposts_count = Math.max(0, (post.reposts_count || 0) + (post.reposted_by_me ? 1 : -1));
          saveDemoPosts();
          renderActiveView();
          if (state.workerOnline) {
            apiFetch(`/api/posts/${encodeURIComponent(pid)}/repost`, { method: 'POST' }).catch(() => null);
          }
        } else if (action === 'share') {
          const url = `${window.location.origin}${window.location.pathname}#post/${pid}`;
          if (navigator.share) {
            navigator.share({ title: 'Spac2 Orbit', url }).catch(() => {});
          } else {
            navigator.clipboard?.writeText(url);
            showToast('Đã sao chép liên kết bài viết.');
          }
        }
        return;
      }

      const postCard = e.target.closest('[data-post-id]');
      if (postCard && state.view !== 'post') {
        navigate('post', { postId: postCard.getAttribute('data-post-id') });
        return;
      }

      const openPostEl = e.target.closest('[data-open-post]');
      if (openPostEl) {
        navigate('post', { postId: openPostEl.getAttribute('data-open-post') });
      }
    });

    // Compose modal bindings
    document.getElementById('openComposeMobileBtn').addEventListener('click', openComposeModal);
    document.getElementById('openComposeSideBtn').addEventListener('click', openComposeModal);
    document.getElementById('composeCancelBtn').addEventListener('click', closeComposeModal);
    document.getElementById('composeTextarea').addEventListener('input', updateComposeCounter);
    document.getElementById('composeImageInput').addEventListener('change', (e) => handleMediaSelect(e, 'modal', 'image'));
    document.getElementById('composeVideoInput').addEventListener('change', (e) => handleMediaSelect(e, 'modal', 'video'));
    document.getElementById('composeSubmitBtn').addEventListener('click', async () => {
      const content = document.getElementById('composeTextarea').value.trim();
      const visibility = document.getElementById('composeVisibility').value;
      closeComposeModal();
      await publishPost({
        content,
        file: state.modalMediaFile,
        previewUrl: state.modalMediaPreview,
        mediaType: state.modalMediaType,
        visibility,
      });
      renderActiveView();
    });

    // Desktop search
    const rightSearch = document.getElementById('rightSearchInput');
    if (rightSearch) {
      rightSearch.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          state.searchQuery = rightSearch.value;
          navigate('explore');
        }
      });
    }

    // Close modals on backdrop click
    document.getElementById('composeModal').addEventListener('click', (e) => {
      if (e.target.id === 'composeModal') closeComposeModal();
    });
    document.getElementById('genericModal').addEventListener('click', (e) => {
      if (e.target.id === 'genericModal') e.target.hidden = true;
    });

    window.addEventListener('hashchange', parseHashRoute);
  }

  // --- Bootstrap ---
  function init() {
    loadSharedSpac2Session();
    bindEvents();
    parseHashRoute();
    renderAll();
    syncWithWorker();
  }

  init();
})();
