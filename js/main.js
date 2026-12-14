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
    SPAC2_API_URL: 'https://sever.spac2.com',
    SPAC2_HOME_URL: `${SPAC2_ORIGIN}/`,
    ACCOUNT_LOGIN_URL: `${SPAC2_ORIGIN}/account/login.html`,
    ACCOUNT_PROFILE_URL: `${SPAC2_ORIGIN}/account/profile.html`,
  };

  const DEFAULT_AVATAR_URL = 'media/default-avatar.svg';

  // --- SVG Icons ---
  const ICONS = {
    comment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/></svg>',
    repost: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
    heartFilled: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>',
    views: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-6 6-3-3-4 4"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="2.5" y="6" width="14" height="12" rx="2.5"/><path d="m16.5 10 5-3v10l-5-3Z"/></svg>',
    verified: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#1D9BF0"/><path d="M9.5 12.6 11.2 14.3 15.2 10.1" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    verifiedOrange: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#FC8424"/><path d="M9.5 12.6 11.2 14.3 15.2 10.1" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    bellActive: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9ZM13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    bellOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
  };

  // --- Application State ---
  const state = {
    view: 'feed',
    navDepth: 0,
    viewScroll: {},
    renderedViews: new Set(),
    feedTab: 'foryou',
    forYouSeed: `${Date.now()}-${Math.floor(Math.random() * 1e9)}`,
    forYouExcludeIds: (() => {
      try {
        const raw = sessionStorage.getItem('orbit_last_foryou_ids');
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr.slice(0, 15) : [];
      } catch {
        return [];
      }
    })(),
    feedAutoLoadBlocked: false,
    feedCache: {},
    feedLoading: true,
    feedHasMore: false,
    feedCursor: 0,
    feedLoadingMore: false,
    feedVisibleCount: 10,
    profileTab: 'posts',
    profilePosts: [],
    profileReposts: [],
    profileUser: null,
    profileLoading: false,
    profileHasMore: false,
    profileLoadingMore: false,
    profileVisibleCount: 20,
    followTab: 'followers',
    followTargetHandle: null,
    followersList: [],
    followingList: [],
    followLoading: false,
    chatThreads: [],
    chatListTab: 'inbox',
    chatActiveHandle: null,
    chatActiveGroupId: null,
    chatActiveGroup: null,
    chatGroupMembers: [],
    chatActivePartner: null,
    chatActiveStreak: null,
    chatMessages: [],
    chatPendingImages: [],
    chatReplyingTo: null,
    chatHasMore: false,
    chatLoadingMore: false,
    chatUnreadCount: 0,
    chatLoading: false,
    chatSending: false,
    chatUserSearchQuery: '',
    chatPickerUsers: [],
    customStickers: [],
    customStickersLoaded: false,
    customStickersLoading: false,
    customStickersHasMore: false,
    customStickersCreating: false,
    profileHandle: null,
    activePostId: null,
    postDetailLoading: false,
    callRoomId: null,
    openRepostMenuPostId: null,
    quotingPost: null,
    searchQuery: '',
    searchTab: 'posts',
    searchResults: null,
    searchUserResults: null,
    searchLoading: false,
    token: null,
    user: null,
    workerOnline: false,
    posts: [],
    notifications: [],
    trends: [],
    blockedUsers: [],
    hiddenPostIds: new Set(),
    revealedNsfwPosts: new Set(),
    replyingTo: null,
    commentMediaItem: null,
    inlineReplyMediaItem: null,
    pushSubscribed: false,
    lastRealtimeTs: Date.now(),
    lastChatSyncTs: Date.now(),
    lastNotifSyncTs: Date.now(),
    lastFeedCheckTs: Date.now(),
    hasNewPostsBanner: false,
    wsConnected: false,
    followingHandles: new Set(),
    followNotifyModes: {},
    openFollowNotifyMenu: false,
    inlineMediaItems: [],
    profileMediaItems: [],
    modalMediaItems: [],
    openMenuPostId: null,
    backgroundUploads: 0,
  };

  // --- Shared Spac2 Session Utilities ---
  function readCookie(name) {
    const match = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/[$()*+./?[\\\]^{|}-]/g, '\\$&') + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : null;
  }

  function decodeJwtExp(token) {
    if (!token || typeof token !== 'string') return null;
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return null;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (parts[1].length % 4)) % 4);
      const payload = JSON.parse(atob(b64));
      return typeof payload.exp === 'number' ? payload.exp : null;
    } catch {
      return null;
    }
  }

  function isTokenExpired(token) {
    const exp = decodeJwtExp(token);
    if (!exp) return false;
    return Math.floor(Date.now() / 1000) >= exp;
  }

  function loadSharedSpac2Session() {
    const cookieToken = readCookie('auth_token') || readCookie('spac2_jwt') || null;

    // On orbit.spac2.com, if shared .spac2.com auth cookies were cleared (logged out on spac2.com),
    // immediately wipe Orbit's stale localStorage session so it never shows the old account!
    if (IS_ORBIT_SUBDOMAIN && !cookieToken && (localStorage.getItem('auth_token') || localStorage.getItem('spac2_jwt') || localStorage.getItem('spac2_user'))) {
      clearSharedSpac2Session();
      return;
    }

    const token =
      cookieToken ||
      localStorage.getItem('auth_token') ||
      localStorage.getItem('spac2_jwt') ||
      localStorage.getItem('spac2os_token') ||
      null;

    if (!token || isTokenExpired(token)) {
      clearSharedSpac2Session();
      return;
    }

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

    if (token && user) {
      const exactUsername = (user.username || (user.email ? user.email.split('@')[0] : '') || 'spac2user').trim();
      state.user = {
        id: user.user_id || user.id || 0,
        user_id: user.user_id || user.id || 0,
        username: exactUsername,
        handle: exactUsername,
        name: user.name || exactUsername,
        email: user.email || '',
        avatar_url: user.avatar_url || user.avatar || DEFAULT_AVATAR_URL,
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

  let sessionExpiredHandling = false;
  function handleSessionExpired(message = 'Phiên đăng nhập đã hết hạn hoặc mật khẩu đã thay đổi. Vui lòng đăng nhập lại.') {
    if (sessionExpiredHandling) return;
    sessionExpiredHandling = true;
    clearSharedSpac2Session();
    try { showToast(message); } catch {}
    setTimeout(redirectToSpac2Login, 500);
  }

  function redirectToSpac2Login() {
    const redirect = encodeURIComponent(window.location.href);
    window.location.href = `${CONFIG.ACCOUNT_LOGIN_URL}?auto=1&redirect=${redirect}`;
  }

  function requireAuth() {
    if (state.token && state.user) return true;
    showToast('Please sign in with your Spac2 account to continue.');
    setTimeout(redirectToSpac2Login, 650);
    return false;
  }

  // --- Top Progress Loader ---
  let topLoaderCount = 0;
  let topLoaderTimer = null;
  let topLoaderPulseTimer = null;

  function isPwaStandaloneMode() {
    try {
      return (
        (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true
      );
    } catch {
      return false;
    }
  }

  function startTopLoader() {
    if (isPwaStandaloneMode()) return;
    topLoaderCount += 1;
    const bar = document.getElementById('orbitTopLoader');
    if (!bar) return;
    clearTimeout(topLoaderTimer);
    bar.classList.remove('is-done');
    bar.classList.add('is-loading');
    if (topLoaderCount === 1) {
      bar.style.width = '28%';
      requestAnimationFrame(() => {
        if (topLoaderCount > 0) bar.style.width = '74%';
      });
      topLoaderTimer = setTimeout(() => {
        if (topLoaderCount > 0) bar.style.width = '88%';
      }, 450);
    }
  }

  function doneTopLoader() {
    topLoaderCount = Math.max(0, topLoaderCount - 1);
    if (topLoaderCount > 0) return;
    const bar = document.getElementById('orbitTopLoader');
    if (!bar) return;
    clearTimeout(topLoaderTimer);
    bar.classList.remove('is-loading');
    bar.classList.add('is-done');
    setTimeout(() => {
      if (topLoaderCount === 0) {
        bar.classList.remove('is-done');
        bar.style.width = '0%';
      }
    }, 360);
  }

  function pulseTopLoader(durationMs = 320) {
    startTopLoader();
    clearTimeout(topLoaderPulseTimer);
    topLoaderPulseTimer = setTimeout(() => {
      doneTopLoader();
    }, durationMs);
  }

  // --- API Client (Cloudflare Worker) ---
  async function apiFetch(path, options = {}) {
    const silent = Boolean(options.silent);
    if (!silent) startTopLoader();
    const headers = new Headers(options.headers || {});
    if (state.token) {
      headers.set('Authorization', `Bearer ${state.token}`);
    }
    if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const timeoutMs = options.timeoutMs || (options.body instanceof FormData ? 45000 : 15000);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timerId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
      const res = await fetch(`${CONFIG.WORKER_URL}${path}`, {
        ...options,
        headers,
        signal: controller ? controller.signal : options.signal,
      });

      if (!res.ok) {
        if (res.status === 401 && state.token) {
          handleSessionExpired();
        }
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
      return await res.json();
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('Request timed out. Please check your connection.');
      }
      throw err;
    } finally {
      if (timerId) clearTimeout(timerId);
      if (!silent) doneTopLoader();
    }
  }

  async function refreshSpac2ProfileFromMainApi() {
    if (!state.token) return;
    const base = (localStorage.getItem('server-url') || CONFIG.SPAC2_API_URL).replace(/\/+$/, '');
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timerId = controller ? setTimeout(() => controller.abort(), 6000) : null;
    try {
      const res = await fetch(`${base}/api/auth/me`, {
        headers: { Authorization: `Bearer ${state.token}` },
        signal: controller ? controller.signal : undefined,
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      if (!res.ok) return;
      const p = await res.json();
      if (!p || !p.username) return;

      const updatedUser = {
        id: p.user_id || p.id || state.user?.id || 0,
        user_id: p.user_id || p.id || state.user?.user_id || 0,
        username: p.username,
        handle: p.username,
        name: state.user?.name || p.name || p.username,
        email: p.email || state.user?.email || '',
        avatar: state.user?.avatar_url || p.avatar || p.avatar_url || DEFAULT_AVATAR_URL,
        avatar_url: state.user?.avatar_url || p.avatar_url || p.avatar || DEFAULT_AVATAR_URL,
        banner_url: state.user?.banner_url || '',
        bio: state.user?.bio !== undefined && state.user?.bio !== '' ? state.user.bio : (p.bio || ''),
        status: p.status || 'online',
      };

      state.user = { ...state.user, ...updatedUser };
      localStorage.setItem('spac2_user', JSON.stringify(state.user));
      localStorage.setItem('user-profile', JSON.stringify(state.user));
      if (state.feedLoading) {
        renderSidebars();
      } else {
        renderAll();
      }
    } catch {
      // Keep existing local session if main API is unreachable
    } finally {
      if (timerId) clearTimeout(timerId);
    }
  }

  let lastSessionVerifyAt = 0;
  async function verifyActiveSessionOrLogout(force = false) {
    if (!state.token) return;
    if (isTokenExpired(state.token)) {
      handleSessionExpired();
      return;
    }
    const now = Date.now();
    if (!force && now - lastSessionVerifyAt < 10000) return;
    lastSessionVerifyAt = now;

    const base = (localStorage.getItem('auth-server-url') || 'https://sever.spac2.com').replace(/\/+$/, '');
    try {
      const res = await fetch(`${base}/api/auth/verify`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${state.token}` },
      });
      if (res.status === 401 || res.status === 403) {
        handleSessionExpired();
        return;
      }
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data && data.valid === false) {
          handleSessionExpired();
        }
      }
    } catch {
      // Keep local session if network is temporarily offline
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      verifyActiveSessionOrLogout(false);
    }
  });
  window.addEventListener('focus', () => verifyActiveSessionOrLogout(false));
  window.addEventListener('storage', (e) => {
    if ((e.key === 'auth_token' || e.key === 'spac2_jwt') && !e.newValue && state.token) {
      handleSessionExpired();
    }
  });
  try {
    const authChannel = new BroadcastChannel('spac2_auth_channel');
    authChannel.onmessage = (ev) => {
      if (ev.data && ev.data.type === 'LOGOUT' && state.token) handleSessionExpired();
    };
  } catch (_) {}
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      loadSharedSpac2Session();
      if (!state.token) renderAll();
      else verifyActiveSessionOrLogout(true);
    }
  });
  setInterval(() => verifyActiveSessionOrLogout(false), 30000);
  if (state.token) verifyActiveSessionOrLogout(true);

  function rotateForYouSeed(currentPosts = state.posts) {
    state.forYouSeed = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
    if (Array.isArray(currentPosts) && currentPosts.length) {
      state.forYouExcludeIds = currentPosts.slice(0, 15).map((p) => p.id).filter(Boolean);
    }
  }

  function rememberForYouPosts(posts) {
    if (!Array.isArray(posts) || !posts.length) return;
    try {
      sessionStorage.setItem(
        'orbit_last_foryou_ids',
        JSON.stringify(posts.slice(0, 10).map((p) => p.id).filter(Boolean))
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  async function fetchFeedWithFallback(tab, limit = 10, offset = 0) {
    let extraParams = '';
    if (tab === 'foryou') {
      extraParams = `&seed=${encodeURIComponent(state.forYouSeed)}`;
      if (state.forYouExcludeIds && state.forYouExcludeIds.length) {
        extraParams += `&exclude=${encodeURIComponent(state.forYouExcludeIds.join(','))}`;
      }
    }
    try {
      return await apiFetch(`/api/feed?tab=${encodeURIComponent(tab)}&limit=${limit}&offset=${offset}${extraParams}`);
    } catch (err) {
      if (tab === 'foryou') {
        return await apiFetch(`/api/feed?tab=latest&limit=${limit}&offset=${offset}`);
      }
      throw err;
    }
  }

  let syncInFlight = null;

  async function syncWithWorker() {
    if (syncInFlight) return syncInFlight;
    syncInFlight = (async () => {
      // Run Spac2 profile refresh in background so it NEVER blocks initial feed loading on new devices
      refreshSpac2ProfileFromMainApi();
      let feedLoaded = false;
      try {
        let data = null;
        const retryDelays = [600, 1400];
        for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
          try {
            data = await fetchFeedWithFallback(state.feedTab, 10, 0);
            break;
          } catch (err) {
            if (attempt >= retryDelays.length) throw err;
            await new Promise((r) => setTimeout(r, retryDelays[attempt]));
          }
        }
        state.workerOnline = true;
        feedLoaded = true;
        if (data && Array.isArray(data.posts)) {
          state.posts = data.posts;
          state.feedHasMore = Boolean(data.has_more);
          state.feedCursor = Number.isFinite(Number(data.next_offset)) ? Number(data.next_offset) : data.posts.length;
          state.feedCache[state.feedTab] = { posts: data.posts, hasMore: state.feedHasMore, cursor: state.feedCursor };
          if (state.feedTab === 'foryou') rememberForYouPosts(data.posts);
        }
      } catch {
        state.workerOnline = false;
      } finally {
        state.feedLoading = false;
      }

      // Load auth sync, notifications & trends independently so feed errors never block them
      const auxTasks = [
        apiFetch('/api/trends')
          .then((trendsData) => {
            if (trendsData && Array.isArray(trendsData.trends)) {
              state.trends = trendsData.trends;
              state.workerOnline = true;
            }
          })
          .catch(() => null),
      ];

      if (state.token) {
        auxTasks.push(
          apiFetch('/api/auth/sync', {
            method: 'POST',
            body: JSON.stringify({ user: state.user }),
          })
            .then((me) => {
              if (me && me.user) {
                state.user = { ...state.user, ...me.user };
                localStorage.setItem('spac2_user', JSON.stringify(state.user));
                localStorage.setItem('user-profile', JSON.stringify(state.user));
                state.workerOnline = true;
              }
            })
            .catch(() => null),
          apiFetch('/api/notifications')
            .then((notifData) => {
              if (notifData && Array.isArray(notifData.notifications)) {
                state.notifications = notifData.notifications.slice(0, 10);
                if (state.view === 'notifications') {
                  markNotificationsReadAndUpdateBadges();
                }
              }
            })
            .catch(() => null),
          apiFetch('/api/chat/threads', { silent: true })
            .then((chatData) => {
              if (chatData && Array.isArray(chatData.threads)) {
                state.chatThreads = chatData.threads;
                state.chatUnreadCount = Number(chatData.total_unread || 0);
                updateChatBadges();
              }
            })
            .catch(() => null)
        );
      }

      await Promise.all(auxTasks);

      // If feed failed on cold start but auxTasks proved Worker is online, recover the feed automatically
      if (!feedLoaded && state.workerOnline) {
        try {
          const recovered = await fetchFeedWithFallback(state.feedTab, 10, 0);
          if (recovered && Array.isArray(recovered.posts)) {
            state.posts = recovered.posts;
            state.feedHasMore = Boolean(recovered.has_more);
            state.feedCache[state.feedTab] = { posts: recovered.posts, hasMore: state.feedHasMore };
            if (state.feedTab === 'foryou') rememberForYouPosts(recovered.posts);
          }
        } catch {
          // Keep existing state if recovery fails
        }
      }

      await syncPushStatus();
      renderAll();
      setTimeout(maybeShowPushPrompt, 1200);
      if (state.workerOnline) {
        if (state.view === 'profile') {
          const targetHandle = state.profileHandle || (state.user ? state.user.handle : null);
          if (targetHandle && (!state.profileUser || state.profileUser.handle !== targetHandle) && !state.profileLoading) {
            loadProfilePage(targetHandle, 0);
          }
        } else if (state.view === 'post' && state.activePostId) {
          if (!state.posts.some((p) => p.id === state.activePostId)) {
            loadPostDetail(state.activePostId);
          }
        } else if (state.view === 'follow') {
          if (!state.followLoading && !state.followersList.length && !state.followingList.length) {
            loadFollowLists(state.followTargetHandle || (state.user ? state.user.handle : null));
          }
        }
      }
      startRealtimeSync();
    })().finally(() => {
      syncInFlight = null;
    });
    return syncInFlight;
  }

  let realtimeTimer = null;
  let realtimeBusy = false;
  let userWs = null;
  let wsReconnectTimer = null;
  let wsPingTimer = null;
  let wsFallbackTimer = null;
  let feedCheckTimer = null;
  let wsBackoffMs = 1500;
  let catchUpInFlight = null;

  function isWsPilotUser() {
    return Boolean(state.token && state.user && state.user.ws_enabled);
  }

  function applyIncomingChatMessages(list, clientIdHint = '') {
    if (!Array.isArray(list) || !list.length) return;
    const existingMids = new Set(state.chatMessages.map((m) => m.id));
    let appendedToActive = false;
    let updatedExisting = false;
    let latestIncomingOther = null;
    for (const m of list) {
      if (!m || !m.id) continue;
      const isInThisRoom =
        state.view === 'chat' &&
        state.chatActiveHandle &&
        m.partner_handle &&
        m.partner_handle.toLowerCase() === state.chatActiveHandle.toLowerCase();
      if (isInThisRoom) {
        if (m.is_mine && !existingMids.has(m.id)) {
          const pendingIdx = state.chatMessages.findIndex(
            (x) =>
              x.is_mine &&
              x._sending &&
              ((clientIdHint && x.id === clientIdHint) ||
                (!clientIdHint && x.content === m.content && (x.shared_post_id || '') === (m.shared_post_id || '')))
          );
          if (pendingIdx !== -1) {
            const oldTmpId = state.chatMessages[pendingIdx].id;
            const domNode = document.querySelector(`#chatMessagesList > [data-chat-msg-id="${CSS.escape(oldTmpId)}"]`);
            if (domNode) domNode.setAttribute('data-chat-msg-id', m.id);
            state.chatMessages[pendingIdx] = m;
            existingMids.delete(oldTmpId);
            existingMids.add(m.id);
            updatedExisting = true;
            continue;
          }
        }
        if (!existingMids.has(m.id)) {
          state.chatMessages.push(m);
          existingMids.add(m.id);
          appendedToActive = true;
        }
      } else if (!m.is_mine) {
        latestIncomingOther = m;
      }
    }
    if (appendedToActive) {
      state.chatMessages.sort((a, b) => Number(a.created_at || 0) - Number(b.created_at || 0));
    }
    if (latestIncomingOther) {
      notifyIncomingChatMessage(latestIncomingOther);
    }
    if (state.view === 'chat' && !state.chatActiveHandle) {
      loadChatThreads();
    } else if (appendedToActive || updatedExisting) {
      renderChatView();
      if (appendedToActive) scrollChatToBottom(false, true);
      if (appendedToActive && state.chatActiveHandle && !document.hidden) {
        apiFetch(`/api/chat/messages/${encodeURIComponent(state.chatActiveHandle)}?limit=1`, { silent: true }).catch(() => null);
      }
    }
  }

  function applyIncomingChatReceipts(receipts) {
    if (!Array.isArray(receipts) || !receipts.length || state.view !== 'chat' || !state.chatActiveHandle) return false;
    const receiptMap = new Map(receipts.map((r) => [r.id, r]));
    let receiptChanged = false;
    state.chatMessages = state.chatMessages.map((m) => {
      const r = receiptMap.get(m.id);
      if (!r) return m;
      const nextDelivered = r.is_delivered !== undefined ? Boolean(r.is_delivered) : Boolean(m.is_delivered);
      const nextRead = r.is_read !== undefined ? Boolean(r.is_read) : Boolean(m.is_read);
      const nextPinned = r.is_pinned !== undefined ? Boolean(r.is_pinned) : Boolean(m.is_pinned);
      const nextDeleted = r.is_deleted !== undefined ? Boolean(r.is_deleted) : Boolean(m.is_deleted);
      const nextLikes = r.likes_count !== undefined ? Number(r.likes_count || 0) : Number(m.likes_count || 0);
      const nextLikedMe = r.liked_by_me !== undefined ? Boolean(r.liked_by_me) : Boolean(m.liked_by_me);
      const nextMyRx = r.my_reaction !== undefined ? String(r.my_reaction || '') : String(m.my_reaction || '');
      const nextRx = Array.isArray(r.reactions) ? r.reactions : (m.reactions || []);
      if (
        Boolean(m.is_delivered) !== nextDelivered ||
        Boolean(m.is_read) !== nextRead ||
        Boolean(m.is_pinned) !== nextPinned ||
        Boolean(m.is_deleted) !== nextDeleted ||
        Number(m.likes_count || 0) !== nextLikes ||
        Boolean(m.liked_by_me) !== nextLikedMe ||
        String(m.my_reaction || '') !== nextMyRx ||
        JSON.stringify(m.reactions || []) !== JSON.stringify(nextRx)
      ) {
        receiptChanged = true;
        return {
          ...m,
          is_delivered: nextDelivered,
          is_read: nextRead,
          is_pinned: nextPinned,
          is_deleted: nextDeleted,
          ...(nextDeleted ? { content: '', media_urls: [], shared_post_id: '', is_pinned: false } : {}),
          likes_count: nextLikes,
          liked_by_me: nextLikedMe,
          my_reaction: nextMyRx,
          reactions: nextRx,
        };
      }
      return m;
    });
    if (receiptChanged) renderChatView();
    return receiptChanged;
  }

  function applyIncomingNotifications(list) {
    if (!Array.isArray(list) || !list.length) return false;
    const existingNids = new Set(state.notifications.map((n) => n.id));
    const freshNotifs = list.filter((n) => n && n.id && !existingNids.has(n.id));
    if (!freshNotifs.length) return false;
    state.notifications = [...freshNotifs, ...state.notifications];
    const latest = freshNotifs[0];
    if (latest && latest.actor_name && latest.type !== 'message') {
      showInAppPopup({
        avatar: latest.actor_avatar || '',
        name: latest.actor_name,
        handle: latest.actor_handle,
        text: latest.message || '',
        onClick: () => {
          if (latest.post_id) navigate('post', { postId: latest.post_id, commentId: latest.comment_id || '' });
          else if (latest.actor_handle) navigate('profile', { profileHandle: latest.actor_handle });
        },
      });
    }
    return true;
  }

  function updateGroupThreadInPlace(groupId, msg, { incrementUnread = false } = {}) {
    if (!groupId || !Array.isArray(state.chatThreads)) return false;
    const idx = state.chatThreads.findIndex((t) => t.is_group && t.group && t.group.id === groupId);
    if (idx === -1) return false;
    const thread = state.chatThreads[idx];
    const nextThread = {
      ...thread,
      last_message: msg
        ? {
            id: msg.id,
            content: msg.content || '',
            msg_type: msg.msg_type || 'text',
            sender_name: msg.sender_name || msg.sender_handle || '',
            sender_handle: msg.sender_handle || '',
            shared_post_id: msg.shared_post_id || '',
            media_count: Array.isArray(msg.media_urls) ? msg.media_urls.length : 0,
            created_at: msg.created_at || Date.now(),
          }
        : thread.last_message,
      unread_count: incrementUnread ? Number(thread.unread_count || 0) + 1 : 0,
    };
    const rest = state.chatThreads.filter((_, i) => i !== idx);
    state.chatThreads = [nextThread, ...rest];
    state.chatThreads.sort((a, b) => {
      const aPin = a.is_pinned ? 1 : 0;
      const bPin = b.is_pinned ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      return Number(b.last_message?.created_at || 0) - Number(a.last_message?.created_at || 0);
    });
    return true;
  }

  function applyIncomingGroupMessages(groupId, messages) {
    if (!groupId || !Array.isArray(messages) || !messages.length) return false;
    if (state.view !== 'chat' || state.chatActiveGroupId !== groupId) return false;
    const existingIds = new Set(state.chatMessages.map((m) => m.id));
    const fresh = messages.filter((m) => m && m.id && !existingIds.has(m.id));
    if (!fresh.length) return false;
    state.chatMessages = [...state.chatMessages, ...fresh];
    updateGroupThreadInPlace(groupId, fresh[fresh.length - 1], { incrementUnread: false });
    renderChatView();
    scrollChatToBottom(false, true);
    if (!document.hidden) {
      apiFetch(`/api/groups/${encodeURIComponent(groupId)}/messages?limit=1`, { silent: true }).catch(() => null);
    }
    return true;
  }

  function applyIncomingGroupReceipts(groupId, receipts) {
    if (!groupId || !Array.isArray(receipts) || !receipts.length) return false;
    if (state.view !== 'chat' || state.chatActiveGroupId !== groupId) return false;
    const rMap = new Map(receipts.map((r) => [r.id, r]));
    let changed = false;
    state.chatMessages = state.chatMessages.map((m) => {
      const r = rMap.get(m.id);
      if (!r) return m;
      if (
        Boolean(m.is_pinned) !== Boolean(r.is_pinned) ||
        Boolean(m.is_deleted) !== Boolean(r.is_deleted) ||
        Number(m.likes_count || 0) !== Number(r.likes_count || 0) ||
        Boolean(m.liked_by_me) !== Boolean(r.liked_by_me) ||
        String(m.my_reaction || '') !== String(r.my_reaction || '') ||
        JSON.stringify(m.reactions || []) !== JSON.stringify(r.reactions || [])
      ) {
        changed = true;
        return {
          ...m,
          is_pinned: Boolean(r.is_pinned),
          is_deleted: Boolean(r.is_deleted),
          ...(r.is_deleted ? { content: '', media_urls: [], shared_post_id: '', is_pinned: false } : {}),
          likes_count: Number(r.likes_count || 0),
          liked_by_me: Boolean(r.liked_by_me),
          my_reaction: r.my_reaction || '',
          reactions: Array.isArray(r.reactions) ? r.reactions : [],
        };
      }
      return m;
    });
    if (changed) renderChatView();
    return changed;
  }

  function runCatchUpSync() {
    if (!isWsPilotUser() || !state.workerOnline) return Promise.resolve();
    if (catchUpInFlight) return catchUpInFlight;
    catchUpInFlight = (async () => {
      try {
        for (let page = 0; page < 5; page += 1) {
          const chatParam = state.view === 'chat' && state.chatActiveHandle
            ? `&chat_partner=${encodeURIComponent(state.chatActiveHandle)}`
            : '';
          const groupParam = state.view === 'chat' && state.chatActiveGroupId
            ? `&chat_group_id=${encodeURIComponent(state.chatActiveGroupId)}`
            : '';
          const data = await apiFetch(
            `/api/realtime?scope=personal&since=${state.lastChatSyncTs}${chatParam}${groupParam}`,
            { silent: true }
          );
          if (!data) break;
          if (data.server_ts) {
            state.lastChatSyncTs = data.server_ts;
            state.lastNotifSyncTs = data.server_ts;
          }
          if (typeof data.unread_chat_count === 'number') {
            state.chatUnreadCount = data.unread_chat_count;
            updateChatBadges();
          }
          if (Array.isArray(data.chat_receipts) && data.chat_receipts.length) {
            applyIncomingChatReceipts(data.chat_receipts);
          }
          if (Array.isArray(data.new_chat_messages) && data.new_chat_messages.length) {
            applyIncomingChatMessages(data.new_chat_messages);
            const lastMsgTs = Number(data.new_chat_messages[data.new_chat_messages.length - 1].created_at || 0);
            if (data.has_more_chat && lastMsgTs > 0) {
              state.lastChatSyncTs = lastMsgTs;
              continue;
            }
          }
          if (state.view === 'chat' && state.chatActiveGroupId) {
            if (Array.isArray(data.group_receipts) && data.group_receipts.length) {
              applyIncomingGroupReceipts(state.chatActiveGroupId, data.group_receipts);
            }
            if (Array.isArray(data.new_group_messages) && data.new_group_messages.length) {
              applyIncomingGroupMessages(state.chatActiveGroupId, data.new_group_messages);
            }
          }
          if (data.group_sync_needed && state.view === 'chat' && !state.chatActiveHandle && !state.chatActiveGroupId) {
            loadChatThreads();
          }
          if (Array.isArray(data.new_notifications) && data.new_notifications.length) {
            if (applyIncomingNotifications(data.new_notifications)) {
              updateNotifBadges();
            }
          }
          break;
        }
      } catch {
        // Ignore transient catch-up errors
      } finally {
        catchUpInFlight = null;
      }
    })();
    return catchUpInFlight;
  }

  function stopWsFallbackPoll() {
    if (wsFallbackTimer) {
      clearInterval(wsFallbackTimer);
      wsFallbackTimer = null;
    }
  }

  function startWsFallbackPoll() {
    if (wsFallbackTimer || !isWsPilotUser()) return;
    if (!document.hidden && (!userWs || userWs.readyState !== WebSocket.OPEN)) {
      runCatchUpSync();
    }
    wsFallbackTimer = setInterval(() => {
      if (!document.hidden && (!userWs || userWs.readyState !== WebSocket.OPEN)) {
        runCatchUpSync();
      }
    }, 2500);
  }

  function disconnectUserWebSocket() {
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
    if (wsPingTimer) {
      clearInterval(wsPingTimer);
      wsPingTimer = null;
    }
    stopWsFallbackPoll();
    if (userWs) {
      try {
        userWs.onopen = null;
        userWs.onmessage = null;
        userWs.onclose = null;
        userWs.onerror = null;
        userWs.close(1000, 'Reset');
      } catch {}
      userWs = null;
    }
    state.wsConnected = false;
  }

  function scheduleWsReconnect() {
    if (wsReconnectTimer || document.hidden || !isWsPilotUser()) return;
    const delay = wsBackoffMs;
    wsBackoffMs = Math.min(15000, Math.round(wsBackoffMs * 1.8));
    wsReconnectTimer = setTimeout(() => {
      wsReconnectTimer = null;
      connectUserWebSocket();
    }, delay);
  }

  function connectUserWebSocket() {
    if (!isWsPilotUser() || !state.workerOnline || document.hidden) return;
    if (userWs && (userWs.readyState === WebSocket.OPEN || userWs.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const base = getApiBase();
    const wsBase = base.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
    const wsUrl = `${wsBase}/api/ws?token=${encodeURIComponent(state.token)}`;
    try {
      userWs = new WebSocket(wsUrl);
    } catch {
      startWsFallbackPoll();
      scheduleWsReconnect();
      return;
    }

    userWs.onopen = () => {
      state.wsConnected = true;
      wsBackoffMs = 1500;
      stopWsFallbackPoll();
      runCatchUpSync();
      if (wsPingTimer) clearInterval(wsPingTimer);
      wsPingTimer = setInterval(() => {
        if (userWs && userWs.readyState === WebSocket.OPEN && !document.hidden) {
          try {
            userWs.send('ping');
          } catch {}
        }
      }, 25000);
    };

    userWs.onmessage = (ev) => {
      let payload = null;
      try {
        payload = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (!payload || !payload.type) return;
      if (payload.server_ts && payload.type !== 'hello' && payload.type !== 'pong') {
        state.lastChatSyncTs = Math.max(state.lastChatSyncTs || 0, Number(payload.server_ts) || 0);
      }
      if (payload.type === 'chat_message' && payload.message) {
        if (payload.streak && state.view === 'chat' && state.chatActiveHandle && payload.message.partner_handle?.toLowerCase() === state.chatActiveHandle.toLowerCase()) {
          state.chatActiveStreak = payload.streak;
        }
        const incoming = payload.milestone_message ? [payload.message, payload.milestone_message] : [payload.message];
        applyIncomingChatMessages(incoming, payload.client_id || '');
        if (!payload.message.is_mine && !(state.view === 'chat' && state.chatActiveHandle && payload.message.partner_handle?.toLowerCase() === state.chatActiveHandle.toLowerCase())) {
          state.chatUnreadCount = Number(state.chatUnreadCount || 0) + 1;
          updateChatBadges();
        }
      } else if (payload.type === 'chat_read') {
        if (
          state.view === 'chat' &&
          state.chatActiveHandle &&
          payload.partner_handle &&
          payload.partner_handle.toLowerCase() === state.chatActiveHandle.toLowerCase()
        ) {
          let changed = false;
          state.chatMessages = state.chatMessages.map((m) => {
            if (m.is_mine && !m.is_read) {
              changed = true;
              return { ...m, is_delivered: true, is_read: true };
            }
            return m;
          });
          if (changed) renderChatView();
        }
      } else if (payload.type === 'chat_receipt' && payload.receipt) {
        applyIncomingChatReceipts([payload.receipt]);
      } else if (payload.type === 'group_message' && payload.message) {
        const gid = payload.group_id;
        const inThisGroup = state.view === 'chat' && state.chatActiveGroupId === gid;
        if (inThisGroup) {
          if (!state.chatMessages.some((m) => m.id === payload.message.id)) {
            state.chatMessages = [...state.chatMessages, payload.message];
            updateGroupThreadInPlace(gid, payload.message, { incrementUnread: false });
            renderChatView();
            scrollChatToBottom(false, true);
          }
          apiFetch(`/api/groups/${encodeURIComponent(gid)}/messages?limit=1`, { silent: true }).catch(() => null);
        } else {
          const gm = payload.message;
          const callMatch = String(gm.content || '').match(/#call\/([a-zA-Z0-9_-]+)/);
          if (callMatch && !/\[ended\]/i.test(String(gm.content || ''))) {
            showIncomingCallBanner({
              avatar: payload.group_avatar || gm.sender_avatar || '',
              name: `${payload.group_name || 'Nhóm'} · ${gm.sender_name || gm.sender_handle}`,
              handle: gm.sender_handle,
              roomId: callMatch[1],
            });
          } else {
            const grpThread = state.chatThreads.find((t) => t.is_group && t.group?.id === gid);
            const nMode = grpThread?.group?.notify_mode || 'all';
            const myH = String(state.user?.handle || '').toLowerCase();
            const txt = String(gm.content || '').toLowerCase();
            const shouldPopup =
              nMode === 'all' ||
              (nMode === 'mentions' && (txt.includes(`@${myH}`) || /\B@all\b/.test(txt)));
            if (shouldPopup) {
              showInAppPopup({
                avatar: payload.group_avatar || gm.sender_avatar || '',
                name: payload.group_name || 'Nhóm chat',
                handle: gm.sender_handle,
                text: `${gm.sender_name || gm.sender_handle}: ${getChatMessagePreview(gm)}`,
                onClick: () => navigate('chat', { chatGroupId: gid, chatHandle: null }),
              });
            }
          }
          const updatedInPlace = updateGroupThreadInPlace(gid, gm, { incrementUnread: true });
          if (updatedInPlace) {
            if (state.view === 'chat' && !state.chatActiveHandle && !state.chatActiveGroupId) {
              renderChatView();
            }
          } else {
            loadChatThreads();
          }
        }
      } else if (payload.type === 'group_reaction' && payload.message_id) {
        if (state.view === 'chat' && state.chatActiveGroupId === payload.group_id) {
          let changed = false;
          state.chatMessages = state.chatMessages.map((m) => {
            if (m.id !== payload.message_id) return m;
            changed = true;
            return {
              ...m,
              reactions: Array.isArray(payload.reactions) ? payload.reactions : [],
              likes_count: Number(payload.likes_count || 0),
              liked_by_me: Boolean(m.my_reaction),
            };
          });
          if (changed) renderChatView();
        }
      } else if (payload.type === 'group_pin' && payload.message_id) {
        if (state.view === 'chat' && state.chatActiveGroupId === payload.group_id) {
          let changed = false;
          state.chatMessages = state.chatMessages.map((m) => {
            if (m.id !== payload.message_id) return m;
            changed = true;
            return { ...m, is_pinned: Boolean(payload.is_pinned) };
          });
          if (changed) renderChatView();
        }
      } else if (payload.type === 'group_message_deleted' && payload.message_id) {
        if (state.view === 'chat' && state.chatActiveGroupId === payload.group_id) {
          let changed = false;
          state.chatMessages = state.chatMessages.map((m) => {
            if (m.id !== payload.message_id) return m;
            changed = true;
            return { ...m, is_deleted: true, content: '', media_urls: [], shared_post_id: '', is_pinned: false };
          });
          if (changed) renderChatView();
        }
      } else if (payload.type === 'group_update') {
        if (payload.action === 'added') {
          showToast('Bạn vừa được thêm vào một nhóm chat mới');
          loadChatThreads();
        } else if (state.view === 'chat' && state.chatActiveGroupId === payload.group_id) {
          loadGroupChat(payload.group_id, { silent: true });
        } else {
          loadChatThreads();
        }
      } else if (payload.type === 'group_deleted') {
        if (Array.isArray(state.chatThreads)) {
          state.chatThreads = state.chatThreads.filter((t) => !(t.is_group && t.group?.id === payload.group_id));
        }
        if (state.view === 'chat' && state.chatActiveGroupId === payload.group_id) {
          showToast('Bạn đã rời nhóm hoặc nhóm đã bị giải tán.');
          navigate('chat', { chatGroupId: null, chatHandle: null });
        } else if (state.view === 'chat' && !state.chatActiveHandle && !state.chatActiveGroupId) {
          renderChatView();
        }
      } else if (payload.type === 'notification' && payload.notification) {
        if (applyIncomingNotifications([payload.notification])) {
          state.lastNotifSyncTs = Math.max(state.lastNotifSyncTs || 0, Number(payload.server_ts) || 0);
          if (state.view === 'notifications') renderAll();
          else updateNotifBadges();
        }
      }
    };

    userWs.onclose = () => {
      state.wsConnected = false;
      if (wsPingTimer) {
        clearInterval(wsPingTimer);
        wsPingTimer = null;
      }
      if (isWsPilotUser() && !document.hidden) {
        startWsFallbackPoll();
        scheduleWsReconnect();
      }
    };

    userWs.onerror = () => {
      state.wsConnected = false;
      if (isWsPilotUser() && !document.hidden) {
        startWsFallbackPoll();
      }
    };
  }

  async function checkFeedNewPostsOnce() {
    if (
      !isWsPilotUser() ||
      !state.workerOnline ||
      document.hidden ||
      state.view !== 'feed' ||
      (state.feedTab !== 'latest' && state.feedTab !== 'following') ||
      state.hasNewPostsBanner
    ) {
      return;
    }
    try {
      const data = await apiFetch(
        `/api/realtime?scope=feed_check&since=${state.lastFeedCheckTs}&tab=${encodeURIComponent(state.feedTab)}`,
        { silent: true }
      );
      if (data && data.has_new_posts) {
        state.hasNewPostsBanner = true;
        const wrap = document.getElementById('feedNewPostsWrap');
        if (wrap) wrap.hidden = false;
      }
    } catch {
      // Ignore transient feed check errors
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      if (isWsPilotUser()) {
        connectUserWebSocket();
        runCatchUpSync();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!isWsPilotUser()) return;
      if (document.hidden) {
        stopWsFallbackPoll();
      } else {
        connectUserWebSocket();
        runCatchUpSync();
      }
    });
  }

  async function pollRealtimeOnce() {
    if (realtimeBusy || !state.workerOnline || document.hidden) return;
    realtimeBusy = true;
    try {
      const postParam = state.view === 'post' && state.activePostId
        ? `&post_id=${encodeURIComponent(state.activePostId)}`
        : '';
      const chatParam = state.view === 'chat' && state.chatActiveHandle
        ? `&chat_partner=${encodeURIComponent(state.chatActiveHandle)}`
        : '';
      const groupParam = state.view === 'chat' && state.chatActiveGroupId
        ? `&chat_group_id=${encodeURIComponent(state.chatActiveGroupId)}`
        : '';
      const data = await apiFetch(
        `/api/realtime?since=${state.lastRealtimeTs}&tab=${encodeURIComponent(state.feedTab)}${postParam}${chatParam}${groupParam}`,
        { silent: true }
      );
      if (data.server_ts) {
        state.lastRealtimeTs = data.server_ts;
      }

      let shouldRenderFeed = false;
      let shouldRenderPost = false;
      let shouldRenderNotifs = false;

      if (Array.isArray(data.new_posts) && data.new_posts.length) {
        const existingIds = new Set(state.posts.map((p) => p.id));
        const freshPosts = data.new_posts.filter((p) => !existingIds.has(p.id));
        if (freshPosts.length) {
          state.posts = [...freshPosts, ...state.posts];
          shouldRenderFeed = state.view === 'feed';
        }
      }

      if (state.view === 'post' && state.activePostId && Array.isArray(data.new_comments) && data.new_comments.length) {
        const post = state.posts.find((p) => p.id === state.activePostId);
        if (post) {
          post.comments = post.comments || [];
          const existingCids = new Set(post.comments.map((c) => c.id));
          const freshComments = data.new_comments.filter((c) => !existingCids.has(c.id));
          if (freshComments.length) {
            post.comments.push(...freshComments);
            post.comments_count = (post.comments_count || 0) + freshComments.length;
            shouldRenderPost = true;
          }
        }
      }

      if (Array.isArray(data.new_notifications) && data.new_notifications.length) {
        const existingNids = new Set(state.notifications.map((n) => n.id));
        const freshNotifs = data.new_notifications.filter((n) => !existingNids.has(n.id));
        if (freshNotifs.length) {
          state.notifications = [...freshNotifs, ...state.notifications];
          shouldRenderNotifs = true;
          const latest = freshNotifs[0];
          if (latest && latest.actor_name && latest.type !== 'message') {
            showInAppPopup({
              avatar: latest.actor_avatar || '',
              name: latest.actor_name,
              handle: latest.actor_handle,
              text: latest.message || '',
              onClick: () => {
                if (latest.post_id) navigate('post', { postId: latest.post_id, commentId: latest.comment_id || '' });
                else if (latest.actor_handle) navigate('profile', { profileHandle: latest.actor_handle });
              },
            });
          }
        }
      }

      if (typeof data.unread_chat_count === 'number') {
        state.chatUnreadCount = data.unread_chat_count;
        updateChatBadges();
      }
      if (Array.isArray(data.chat_receipts) && data.chat_receipts.length && state.view === 'chat' && state.chatActiveHandle) {
        const receiptMap = new Map(data.chat_receipts.map((r) => [r.id, r]));
        let receiptChanged = false;
        state.chatMessages = state.chatMessages.map((m) => {
          const r = receiptMap.get(m.id);
          if (
            r &&
            (Boolean(m.is_delivered) !== Boolean(r.is_delivered) ||
              Boolean(m.is_read) !== Boolean(r.is_read) ||
              Boolean(m.is_pinned) !== Boolean(r.is_pinned) ||
              Boolean(m.is_deleted) !== Boolean(r.is_deleted) ||
              Number(m.likes_count || 0) !== Number(r.likes_count || 0) ||
              Boolean(m.liked_by_me) !== Boolean(r.liked_by_me) ||
              String(m.my_reaction || '') !== String(r.my_reaction || '') ||
              JSON.stringify(m.reactions || []) !== JSON.stringify(r.reactions || []))
          ) {
            receiptChanged = true;
            return {
              ...m,
              is_delivered: Boolean(r.is_delivered),
              is_read: Boolean(r.is_read),
              is_pinned: Boolean(r.is_pinned),
              is_deleted: Boolean(r.is_deleted),
              ...(r.is_deleted ? { content: '', media_urls: [], shared_post_id: '', is_pinned: false } : {}),
              likes_count: Number(r.likes_count || 0),
              liked_by_me: Boolean(r.liked_by_me),
              my_reaction: r.my_reaction || '',
              reactions: Array.isArray(r.reactions) ? r.reactions : [],
            };
          }
          return m;
        });
        if (receiptChanged) {
          renderChatView();
        }
      }
      if (Array.isArray(data.new_chat_messages) && data.new_chat_messages.length) {
        const existingMids = new Set(state.chatMessages.map((m) => m.id));
        let appendedToActive = false;
        let latestIncomingOther = null;
        for (const m of data.new_chat_messages) {
          const isInThisRoom =
            state.view === 'chat' &&
            state.chatActiveHandle &&
            m.partner_handle &&
            m.partner_handle.toLowerCase() === state.chatActiveHandle.toLowerCase();
          if (isInThisRoom) {
            if (!existingMids.has(m.id)) {
              state.chatMessages.push(m);
              existingMids.add(m.id);
              appendedToActive = true;
            }
          } else if (!m.is_mine) {
            latestIncomingOther = m;
          }
        }
        if (latestIncomingOther) {
          notifyIncomingChatMessage(latestIncomingOther);
        }
        if (state.view === 'chat' && !state.chatActiveHandle && !state.chatActiveGroupId) {
          loadChatThreads();
        } else if (appendedToActive) {
          renderChatView();
          scrollChatToBottom(false, true);
          if (state.chatActiveHandle && !document.hidden) {
            apiFetch(`/api/chat/messages/${encodeURIComponent(state.chatActiveHandle)}?limit=1`, { silent: true }).catch(() => null);
          }
        }
      }

      if (state.view === 'chat' && state.chatActiveGroupId) {
        if (Array.isArray(data.group_receipts) && data.group_receipts.length) {
          applyIncomingGroupReceipts(state.chatActiveGroupId, data.group_receipts);
        }
        if (Array.isArray(data.new_group_messages) && data.new_group_messages.length) {
          applyIncomingGroupMessages(state.chatActiveGroupId, data.new_group_messages);
        }
      }
      if (data.group_sync_needed && state.view === 'chat' && !state.chatActiveHandle && !state.chatActiveGroupId) {
        loadChatThreads();
      }

      if (shouldRenderNotifs) {
        renderAll();
      } else if (shouldRenderFeed) {
        renderFeedView();
      } else if (shouldRenderPost) {
        renderPostDetailView();
      }
    } catch {
      // Ignore transient realtime poll errors
    } finally {
      realtimeBusy = false;
    }
  }

  function startRealtimeSync() {
    if (realtimeTimer) {
      clearInterval(realtimeTimer);
      realtimeTimer = null;
    }
    if (feedCheckTimer) {
      clearInterval(feedCheckTimer);
      feedCheckTimer = null;
    }
    if (isWsPilotUser()) {
      connectUserWebSocket();
      feedCheckTimer = setInterval(checkFeedNewPostsOnce, 40000);
      return;
    }
    disconnectUserWebSocket();
    realtimeTimer = setInterval(pollRealtimeOnce, 2500);
  }

  // --- Web Push Notifications (iOS 16.4+ PWA, Android, Desktop) ---
  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  function isIosNonStandalone() {
    const ua = navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    return isIos && !isStandalone;
  }

  async function syncPushStatus() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      state.pushSubscribed = Boolean(existing);
      if (existing && state.workerOnline && state.token) {
        await apiFetch('/api/push/subscribe', {
          method: 'POST',
          body: JSON.stringify(existing.toJSON()),
        }).catch(() => null);
      }
    } catch {
      state.pushSubscribed = false;
    }
  }

  async function togglePushNotifications() {
    if (isIosNonStandalone()) {
      showToast('On iOS, tap Share → Add to Home Screen first to enable Push.');
      return;
    }
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      showToast('Push notifications are not supported on this browser.');
      return;
    }
    if (!requireAuth()) return;

    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();

      if (existing && state.pushSubscribed) {
        await existing.unsubscribe();
        if (state.workerOnline) {
          await apiFetch('/api/push/unsubscribe', {
            method: 'POST',
            body: JSON.stringify({ endpoint: existing.endpoint }),
          }).catch(() => null);
        }
        state.pushSubscribed = false;
        showToast('Push notifications turned off.');
        renderActiveView();
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        showToast('Notification permission denied.');
        return;
      }

      if (!state.workerOnline) {
        showToast('Push notifications require an active Worker connection.');
        return;
      }

      const { publicKey } = await apiFetch('/api/push/vapid-public-key');
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      await apiFetch('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify(sub.toJSON()),
      });

      state.pushSubscribed = true;
      showToast('Push notifications enabled!');
      renderActiveView();
    } catch (err) {
      showToast(`Push setup failed: ${err.message || 'Unknown error'}`);
    }
  }

  function maybeShowPushPrompt() {
    if (!state.token || !state.user) return;
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
    if (isIosNonStandalone()) return;
    if (Notification.permission !== 'default' || state.pushSubscribed) return;

    try {
      if (sessionStorage.getItem('orbit_push_prompt_shown')) return;
      const dismissedAt = Number(localStorage.getItem('orbit_push_prompt_dismissed_at') || 0);
      if (dismissedAt && Date.now() - dismissedAt < 3 * 24 * 60 * 60 * 1000) return;
    } catch {
      // Ignore storage errors
    }

    const composeModal = document.getElementById('composeModal');
    const genericModal = document.getElementById('genericModal');
    if ((composeModal && !composeModal.hidden) || (genericModal && !genericModal.hidden)) return;

    openPushPermissionPrompt();
  }

  function openPushPermissionPrompt() {
    const modal = document.getElementById('genericModal');
    const box = document.getElementById('genericModalContent');
    if (!modal || !box) return;

    try {
      sessionStorage.setItem('orbit_push_prompt_shown', '1');
    } catch {
      // Ignore storage errors
    }

    box.innerHTML = `
      <div class="push-prompt-card">
        <div class="push-prompt-icon" aria-hidden="true">${ICONS.bellActive}</div>
        <h3>Turn on notifications?</h3>
        <p>Get notified right away when someone likes, comments, reposts, or mentions you on Orbit.</p>
        <div class="push-prompt-actions">
          <button type="button" class="btn-secondary" id="pushPromptLaterBtn">Not now</button>
          <button type="button" class="btn-primary" id="pushPromptEnableBtn">Enable notifications</button>
        </div>
      </div>
    `;
    modal.hidden = false;

    document.getElementById('pushPromptLaterBtn')?.addEventListener('click', () => {
      try {
        localStorage.setItem('orbit_push_prompt_dismissed_at', String(Date.now()));
      } catch {
        // Ignore storage errors
      }
      modal.hidden = true;
    });

    document.getElementById('pushPromptEnableBtn')?.addEventListener('click', async () => {
      modal.hidden = true;
      await togglePushNotifications();
    });
  }

  function saveDemoPosts() {
    // No-op: demo preview data removed; posts persist via Cloudflare Worker D1
  }

  function updateNotifBadges() {
    const unreadCount = state.notifications.filter((n) => !n.is_read).length;
    const sideBadge = document.getElementById('sideNotifBadge');
    const mobileBadge = document.getElementById('mobileNotifBadge');
    if (sideBadge) {
      sideBadge.hidden = unreadCount === 0;
      sideBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    }
    if (mobileBadge) {
      mobileBadge.hidden = unreadCount === 0;
    }
  }

  function updateChatBadges() {
    const count = Number(state.chatUnreadCount || 0);
    const sideBadge = document.getElementById('sideChatBadge');
    const mobileBadge = document.getElementById('mobileChatBadge');
    if (sideBadge) {
      sideBadge.hidden = count === 0;
      sideBadge.textContent = count > 99 ? '99+' : String(count);
    }
    if (mobileBadge) {
      mobileBadge.hidden = count === 0;
    }
  }

  function dismissPushNotifications(criteria = {}) {
    if (!('serviceWorker' in navigator)) return;
    const send = (target) => {
      if (!target) return;
      try {
        target.postMessage({ type: 'DISMISS_NOTIFICATIONS', ...criteria });
      } catch {}
    };
    if (navigator.serviceWorker.controller) {
      send(navigator.serviceWorker.controller);
    } else {
      navigator.serviceWorker.ready.then((reg) => send(reg && reg.active)).catch(() => {});
    }
  }

  function dismissPostPushNotifications(postId) {
    if (!postId) return;
    dismissPushNotifications({
      tags: [
        `post-${postId}`,
        `like-${postId}`,
        `highlight-${postId}`,
        `reply-${postId}`,
        `comment-${postId}`,
        `mention-${postId}`,
      ],
      urlPrefixes: [`/#post/${postId}`],
    });
  }

  function dismissChatPushNotifications(handle) {
    if (!handle) return;
    dismissPushNotifications({
      tags: [`chat-${handle}`],
      urlPrefixes: [`/#chat/${handle}`],
    });
  }

  function markNotificationsReadAndUpdateBadges() {
    const hadUnread = state.notifications.some((n) => !n.is_read);
    state.notifications = state.notifications.slice(0, 10).map((n) => ({ ...n, is_read: true }));
    updateNotifBadges();
    dismissPushNotifications({ excludeChat: true });
    if (hadUnread && state.workerOnline && state.token) {
      apiFetch('/api/notifications/read', { method: 'POST' }).catch(() => null);
    }
  }
  function playHeartBurst(btn) {
    if (!btn) return;
    btn.classList.remove('is-heart-popping');
    void btn.offsetWidth;
    btn.classList.add('is-heart-popping');

    const plus = document.createElement('span');
    plus.className = 'heart-plus-one';
    plus.textContent = '+1';
    btn.appendChild(plus);

    const angles = [0, 60, 120, 180, 240, 300];
    const dots = angles.map((deg) => {
      const rad = (deg * Math.PI) / 180;
      const dist = 18;
      const dot = document.createElement('span');
      dot.className = 'heart-burst-dot';
      dot.style.setProperty('--bx', `${Math.round(Math.cos(rad) * dist)}px`);
      dot.style.setProperty('--by', `${Math.round(Math.sin(rad) * dist)}px`);
      btn.appendChild(dot);
      return dot;
    });

    setTimeout(() => {
      btn.classList.remove('is-heart-popping');
      plus.remove();
      dots.forEach((d) => d.remove());
    }, 680);
  }

  function updateHeartButtonUI(btn, liked, count) {
    if (!btn) return;
    btn.classList.toggle('is-liked', liked);
    const svg = btn.querySelector('svg');
    if (svg) svg.outerHTML = liked ? ICONS.heartFilled : ICONS.heart;
    const countSpan = btn.querySelector('span');
    if (countSpan) countSpan.textContent = count || '';
    if (liked) playHeartBurst(btn);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeSafeUrl(raw, { allowDataImage = false, allowBlob = false } = {}) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    if (/^\/[^/]/.test(s) || /^media\//i.test(s)) return s;
    if (allowBlob && /^blob:/i.test(s)) return s;
    if (allowDataImage && /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(s)) return s;
    return '';
  }

  const COUNTRY_BADGE_LABELS = {
    VN: 'Việt Nam',
    US: 'Hoa Kỳ',
    JP: 'Nhật Bản',
    KR: 'Hàn Quốc',
    GB: 'Anh',
    SG: 'Singapore',
    TH: 'Thái Lan',
    FR: 'Pháp',
    DE: 'Đức',
    CN: 'Trung Quốc',
    TW: 'Đài Loan',
    AU: 'Úc',
    CA: 'Canada',
    ID: 'Indonesia',
    MY: 'Malaysia',
    PH: 'Philippines',
    RU: 'Nga',
    IT: 'Ý',
    ES: 'Tây Ban Nha',
    BR: 'Brazil',
  };

  function renderVerifiedBadge(user) {
    if (!user) return '';
    let html = '';
    const vLevel = Number(user.is_verified || 0);
    if (vLevel === 2) {
      html += `<span class="verified-badge is-orange" title="Admin / Tổ chức chính thức" aria-label="Verified Admin">${ICONS.verifiedOrange}</span>`;
    } else if (vLevel === 1) {
      html += `<span class="verified-badge" title="Verified account" aria-label="Verified">${ICONS.verified}</span>`;
    }
    const orgIcon = sanitizeSafeUrl(user.badge_org_icon || '', { allowDataImage: true });
    const orgName = String(user.badge_org_name || '').trim();
    if (orgIcon) {
      html += `<span class="user-org-badge" title="${escapeHtml(orgName || 'Verified Organization')}"><img src="${escapeHtml(orgIcon)}" alt="${escapeHtml(orgName || 'Org')}" loading="lazy" /></span>`;
    } else if (orgName) {
      html += `<span class="user-org-pill" title="${escapeHtml(orgName)}">${escapeHtml(orgName)}</span>`;
    }
    const cc = String(user.badge_country || '').trim().toUpperCase();
    if (/^[A-Z]{2,4}$/.test(cc)) {
      const label = COUNTRY_BADGE_LABELS[cc] || cc;
      html += `<span class="user-country-tag" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${escapeHtml(cc.toLowerCase())}</span>`;
    }
    return html;
  }

  function formatPostText(text) {
    const safe = escapeHtml(text);
    const linkTokens = [];
    const tokenized = safe.replace(
      /(https?:\/\/[^\s<>"']+)/gi,
      (rawUrl) => {
        const clean = rawUrl.replace(/[.,!?;:)\]]+$/, '');
        const trailing = rawUrl.slice(clean.length);
        const token = `\u0000L${linkTokens.length}\u0000`;
        linkTokens.push(
          `<a href="${clean}" class="post-ext-link" target="_blank" rel="nofollow ugc noopener noreferrer" referrerpolicy="no-referrer" onclick="event.stopPropagation()">${clean}</a>`
        );
        return `${token}${trailing}`;
      }
    );
    return tokenized
      .replace(
        /(#[a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF]+)/g,
        '<span class="hashtag" role="button" tabindex="0" data-trend="$1">$1</span>'
      )
      .replace(
        /(^|[^a-zA-Z0-9_.-])@([a-zA-Z0-9_.-]{2,40})/g,
        '$1<span class="mention" role="button" tabindex="0" data-open-profile="$2">@$2</span>'
      )
      .replace(/\u0000L(\d+)\u0000/g, (_, idx) => linkTokens[Number(idx)] || '');
  }

  function computeTrendingTags(posts = state.posts) {
    const tagMap = new Map();
    const hashtagRe = /(#[a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF]+)/g;
    for (const p of posts) {
      if (!p || !p.content) continue;
      if (state.blockedUsers.includes(p.user?.handle)) continue;
      const matches = String(p.content).match(hashtagRe);
      if (!matches) continue;
      const seenInPost = new Set();
      const engagement = (p.likes_count || 0) + (p.comments_count || 0) * 2 + (p.reposts_count || 0) * 2;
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
    return Array.from(tagMap.values())
      .sort((a, b) => b.count - a.count || b.score - a.score)
      .slice(0, 6)
      .map(({ tag, count }) => ({ tag, count }));
  }

  function getActiveTrends() {
    const localTrends = computeTrendingTags(state.posts);
    if (state.workerOnline && state.trends.length) {
      return state.trends;
    }
    return localTrends.length ? localTrends : state.trends;
  }

  function formatRelativeTime(ts) {
    const diffSec = Math.max(1, Math.floor((Date.now() - Number(ts)) / 1000));
    if (diffSec < 60) return 'just now';
    const min = Math.floor(diffSec / 60);
    if (min < 60) return `${min}m`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h`;
    const day = Math.floor(hr / 24);
    if (day < 30) return `${day}d`;
    return new Date(Number(ts)).toLocaleDateString('en-US');
  }

  function renderAvatar(user, sizeClass = 'avatar-md') {
    const name = (user && (user.name || user.handle)) || 'S';
    const avatarSrc = (user && sanitizeSafeUrl(user.avatar_url, { allowDataImage: true, allowBlob: true })) || DEFAULT_AVATAR_URL;
    return `<div class="avatar ${sizeClass}"><img src="${escapeHtml(avatarSrc)}" alt="${escapeHtml(name)}" loading="lazy" onerror="this.onerror=null;this.src='${DEFAULT_AVATAR_URL}'" /></div>`;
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

  let inAppPopupTimer = null;
  function showInAppPopup({ avatar = '', name = '', handle = '', text = '', onClick = null }) {
    const el = document.getElementById('orbitInAppPopup');
    if (!el) return;
    el.innerHTML = `
      ${renderAvatar({ name, handle, avatar_url: avatar }, 'avatar-sm')}
      <div class="inapp-notif-meta">
        <strong>${escapeHtml(name || handle || 'Orbit')}</strong>
        <span>${escapeHtml(text)}</span>
      </div>
      <button type="button" class="inapp-notif-close" aria-label="Close">×</button>
    `;
    el.hidden = false;
    clearTimeout(inAppPopupTimer);
    inAppPopupTimer = setTimeout(() => {
      el.hidden = true;
    }, 4500);

    el.onclick = (e) => {
      if (e.target.closest('.inapp-notif-close')) {
        el.hidden = true;
        clearTimeout(inAppPopupTimer);
        return;
      }
      el.hidden = true;
      clearTimeout(inAppPopupTimer);
      if (typeof onClick === 'function') onClick();
    };
  }

  // --- Incoming Call Ringtone (Web Audio API) & Top Banner ---
  const OrbitRingtone = (() => {
    let audioCtx = null;
    let ringTimer = null;
    let isPlaying = false;

    const ensureCtx = () => {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    };

    const unlock = () => {
      ensureCtx();
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });

    const playBurst = () => {
      const ctx = ensureCtx();
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const notes = [
        { freq: 659.25, start: 0, dur: 0.16 },
        { freq: 783.99, start: 0.14, dur: 0.18 },
        { freq: 987.77, start: 0.28, dur: 0.26 },
        { freq: 659.25, start: 0.62, dur: 0.16 },
        { freq: 783.99, start: 0.76, dur: 0.18 },
        { freq: 987.77, start: 0.9, dur: 0.3 },
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, now + n.start);
        gain.gain.setValueAtTime(0.0001, now + n.start);
        gain.gain.exponentialRampToValueAtTime(0.14, now + n.start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.dur + 0.02);
      }
      if (navigator.vibrate) {
        try { navigator.vibrate([260, 140, 260]); } catch {}
      }
    };

    return {
      start() {
        if (isPlaying) return;
        isPlaying = true;
        playBurst();
        ringTimer = setInterval(playBurst, 2200);
      },
      stop() {
        isPlaying = false;
        if (ringTimer) {
          clearInterval(ringTimer);
          ringTimer = null;
        }
        if (navigator.vibrate) {
          try { navigator.vibrate(0); } catch {}
        }
      },
    };
  })();

  let incomingCallTimer = null;
  let activeIncomingCallRoomId = '';
  const handledIncomingCallIds = new Set();

  function dismissIncomingCallBanner(roomId = '') {
    if (roomId && activeIncomingCallRoomId && roomId !== activeIncomingCallRoomId) return;
    OrbitRingtone.stop();
    clearTimeout(incomingCallTimer);
    incomingCallTimer = null;
    activeIncomingCallRoomId = '';
    const banner = document.getElementById('orbitIncomingCallBanner');
    if (banner) {
      banner.hidden = true;
      banner.innerHTML = '';
    }
  }

  function showIncomingCallBanner({ avatar = '', name = '', handle = '', roomId = '' }) {
    if (!roomId || handledIncomingCallIds.has(roomId)) return;
    if (state.view === 'call' && state.callRoomId === roomId) return;
    handledIncomingCallIds.add(roomId);
    activeIncomingCallRoomId = roomId;

    const banner = document.getElementById('orbitIncomingCallBanner');
    if (!banner) return;

    const inAppToast = document.getElementById('orbitInAppPopup');
    if (inAppToast) inAppToast.hidden = true;

    const displayName = name || handle || 'Orbit';
    banner.innerHTML = `
      <div class="incoming-call-avatar-wrap">
        ${renderAvatar({ name: displayName, handle, avatar_url: avatar }, 'avatar-md')}
      </div>
      <div class="incoming-call-meta">
        <strong>${escapeHtml(displayName)}</strong>
        <div class="incoming-call-sub">
          <span class="incoming-call-dot" aria-hidden="true"></span>
          <span>Cuộc gọi video đến...</span>
        </div>
      </div>
      <div class="incoming-call-actions">
        <button type="button" class="incoming-call-btn is-decline" id="incomingCallDeclineBtn" title="Từ chối" aria-label="Tắt cuộc gọi">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/><line x1="23" y1="1" x2="1" y2="23"/></svg>
        </button>
        <button type="button" class="incoming-call-btn is-accept" id="incomingCallAcceptBtn" title="Bắt máy" aria-label="Bắt máy">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
        </button>
      </div>
    `;
    banner.hidden = false;
    OrbitRingtone.start();

    clearTimeout(incomingCallTimer);
    incomingCallTimer = setTimeout(() => {
      dismissIncomingCallBanner(roomId);
    }, 35000);

    document.getElementById('incomingCallAcceptBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissIncomingCallBanner(roomId);
      dismissPushNotifications({
        tags: [`call-${roomId}`],
        urlPrefixes: [`/#call/${roomId}`],
      });
      navigate('call', { callRoomId: roomId });
    });

    document.getElementById('incomingCallDeclineBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissIncomingCallBanner(roomId);
      dismissPushNotifications({
        tags: [`call-${roomId}`],
        urlPrefixes: [`/#call/${roomId}`],
      });
      if (state.token) {
        fetch(`${CONFIG.WORKER_URL}/api/call/room/${encodeURIComponent(roomId)}/signal`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${state.token}`,
          },
          body: JSON.stringify({
            peer_id: `decliner-${Date.now()}`,
            type: 'hangup',
            payload: { declined: true },
          }),
        }).catch(() => null);
      }
    });
  }

  function notifyIncomingChatMessage(msg) {
    if (!msg) return;
    const rawContent = String(msg.content || '');
    const callMatch = rawContent.match(/#call\/([a-zA-Z0-9_-]+)/);
    if (callMatch) {
      const roomId = callMatch[1];
      if (/\[ended\]/i.test(rawContent)) {
        dismissIncomingCallBanner(roomId);
        return;
      }
      const ageMs = Date.now() - Number(msg.created_at || Date.now());
      if (ageMs < 90000) {
        showIncomingCallBanner({
          avatar: msg.sender_avatar || '',
          name: msg.sender_name || msg.sender_handle,
          handle: msg.sender_handle,
          roomId,
        });
        return;
      }
    }
    const isStickerMsg =
      rawContent.startsWith('__ORBIT_STICKER__:') || rawContent.startsWith('__ORBIT_STICKER_URL__:');
    const previewText = callMatch
      ? '📹 Đã mời bạn tham gia cuộc gọi Video P2P'
      : isStickerMsg
      ? 'Sticker'
      : msg.shared_post_id && !rawContent
      ? 'Đã chia sẻ một bài viết với bạn'
      : rawContent || 'Tin nhắn mới';
    showInAppPopup({
      avatar: msg.sender_avatar || '',
      name: msg.sender_name || msg.sender_handle,
      handle: msg.sender_handle,
      text: previewText,
      onClick: () => {
        if (callMatch) navigate('call', { callRoomId: callMatch[1] });
        else navigate('chat', { chatHandle: msg.partner_handle });
      },
    });
  }

  // --- SPA Navigation (Instant Tab Switching + Scroll Restoration) ---
  function getScrollKey(view = state.view) {
    if (view === 'feed') return `feed:${state.feedTab}`;
    if (view === 'profile') return `profile:${state.profileHandle || (state.user ? state.user.handle : 'me')}`;
    return view;
  }

  function getWindowScrollTop() {
    return window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
  }

  function saveCurrentViewScroll() {
    if (!state.view) return;
    state.viewScroll[getScrollKey(state.view)] = getWindowScrollTop();
  }

  function restoreViewScroll(key) {
    const savedY = state.viewScroll[key] || 0;
    window.scrollTo({ top: savedY, behavior: 'instant' });
    requestAnimationFrame(() => {
      window.scrollTo({ top: savedY, behavior: 'instant' });
    });
  }

  function goBackInApp(fallbackView = 'feed') {
    if (state.navDepth > 0 && window.history.length > 1) {
      window.history.back();
    } else {
      navigate(fallbackView);
    }
  }

  function navigate(view, opts = {}) {
    const prevView = state.view;
    const prevKey = getScrollKey(prevView);
    const isSameView = prevView === view;
    if (!opts.fromHistory || !isSameView) {
      pulseTopLoader(240);
    }

    // Save scroll position of the view we are leaving
    if (!isSameView || opts.postId !== undefined || opts.profileHandle !== undefined) {
      state.viewScroll[prevKey] = getWindowScrollTop();
    }

    // Keep active call alive when navigating away; toggle floating PiP popup
    if (prevView === 'call' && view !== 'call' && callState.roomId) {
      updateFloatingCallPip();
    }

    state.view = view;
    if (opts.profileHandle !== undefined) state.profileHandle = opts.profileHandle;
    if (opts.postId !== undefined) state.activePostId = opts.postId;
    if (opts.commentId !== undefined) state.targetCommentId = opts.commentId || null;
    else if (view !== 'post') state.targetCommentId = null;
    if (opts.followTab !== undefined) state.followTab = opts.followTab;
    if (opts.followTargetHandle !== undefined) state.followTargetHandle = opts.followTargetHandle;
    if (opts.chatHandle !== undefined) state.chatActiveHandle = opts.chatHandle;
    else if (view === 'chat' && !opts.keepChatHandle) state.chatActiveHandle = null;
    if (opts.chatGroupId !== undefined) state.chatActiveGroupId = opts.chatGroupId;
    else if (view === 'chat' && !opts.keepChatGroup) state.chatActiveGroupId = null;
    if (opts.callRoomId !== undefined) state.callRoomId = opts.callRoomId;

    // Update URL hash without reload (skip pushState when triggered by popstate/hashchange)
    let hash = `#${view}`;
    if (view === 'profile' && state.profileHandle) hash = `#profile/${state.profileHandle}`;
    if (view === 'post' && state.activePostId) {
      hash = state.targetCommentId
        ? `#post/${state.activePostId}?comment=${encodeURIComponent(state.targetCommentId)}`
        : `#post/${state.activePostId}`;
      dismissPostPushNotifications(state.activePostId);
    }
    if (view === 'chat' && state.chatActiveGroupId) {
      hash = `#group/${state.chatActiveGroupId}`;
      dismissPushNotifications({
        tags: [`group-${state.chatActiveGroupId}`],
        urlPrefixes: [`/#group/${state.chatActiveGroupId}`],
      });
    } else if (view === 'chat' && state.chatActiveHandle) {
      hash = `#chat/${state.chatActiveHandle}`;
      dismissChatPushNotifications(state.chatActiveHandle);
    }
    if (view === 'call' && state.callRoomId) {
      hash = `#call/${state.callRoomId}`;
      dismissPushNotifications({
        tags: [`call-${state.callRoomId}`],
        urlPrefixes: [`/#call/${state.callRoomId}`],
      });
    }
    if (view === 'notifications') {
      markNotificationsReadAndUpdateBadges();
    }
    if (view === 'follow') {
      hash = state.followTargetHandle
        ? `#follow/${state.followTargetHandle}/${state.followTab}`
        : `#follow/${state.followTab}`;
    }
    if (!opts.fromHistory && window.location.hash !== hash) {
      history.pushState({ view, hash }, '', hash);
      state.navDepth += 1;
    }

    document.querySelectorAll('.spa-view').forEach((el) => el.classList.remove('is-active'));
    const target = document.getElementById(`view-${view}`);
    if (target) target.classList.add('is-active');

    document.body.classList.toggle('is-chat-view', view === 'chat');
    document.body.classList.toggle('is-chat-room', view === 'chat' && Boolean(state.chatActiveHandle || state.chatActiveGroupId));
    document.body.classList.toggle('is-call-view', view === 'call');

    document.querySelectorAll('[data-nav]').forEach((btn) => {
      const isMatch = btn.getAttribute('data-nav') === view;
      btn.classList.toggle('is-active', isMatch);
    });

    const robotsMeta = document.querySelector('meta[name="robots"]');
    if (robotsMeta) {
      robotsMeta.setAttribute(
        'content',
        view === 'feed'
          ? 'index, follow, noimageindex, max-snippet:-1'
          : 'noindex, nofollow, noimageindex'
      );
    }

    const nextKey = getScrollKey(view);
    const returningToFeed = view === 'feed' && state.renderedViews.has('feed') && state.posts.length > 0;
    const returningToExplore = view === 'explore' && state.renderedViews.has('explore') && !opts.forceRender;

    if (view === 'notifications') {
      markNotificationsReadAndUpdateBadges();
    }
    if (view === 'follow') {
      loadFollowLists(state.followTargetHandle || (state.user ? state.user.handle : null));
    }
    if (view === 'chat') {
      if (state.chatActiveGroupId) {
        loadGroupChat(state.chatActiveGroupId);
      } else if (state.chatActiveHandle) {
        loadChatMessages(state.chatActiveHandle);
      } else {
        loadChatThreads();
      }
    }
    if (view === 'call' && state.callRoomId) {
      startCallRoom(state.callRoomId);
    }
    if (view === 'profile') {
      const targetHandle = state.profileHandle || (state.user ? state.user.handle : null);
      const alreadyLoadedSameProfile =
        opts.fromHistory &&
        state.renderedViews.has('profile') &&
        state.profileUser &&
        state.profileUser.handle === targetHandle;
      if (!alreadyLoadedSameProfile) {
        state.profileVisibleCount = 20;
        loadProfilePage(targetHandle, 0);
      }
    }
    if (view === 'post' && state.activePostId) {
      state.replyingTo = null;
      state.commentMediaItem = null;
      state.inlineReplyMediaItem = null;
      loadPostDetail(state.activePostId);
    }

    if (returningToFeed || returningToExplore) {
      // Keep existing DOM intact for zero-flicker, instant scroll restoration
      restoreViewScroll(nextKey);
      return;
    }

    renderActiveView();
    state.renderedViews.add(view);

    if (opts.fromHistory && state.viewScroll[nextKey] > 0) {
      restoreViewScroll(nextKey);
    } else if (!isSameView || view === 'post') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  async function loadFeedTab(tab) {
    state.feedTab = tab;
    state.feedVisibleCount = 10;
    state.feedAutoLoadBlocked = false;
    state.hasNewPostsBanner = false;
    if (tab === 'foryou') {
      rotateForYouSeed();
    }
    const cached = state.feedCache[tab];
    if (cached && Array.isArray(cached.posts) && cached.posts.length > 0) {
      state.posts = cached.posts;
      state.feedHasMore = Boolean(cached.hasMore);
      state.feedCursor = Number.isFinite(Number(cached.cursor)) ? Number(cached.cursor) : cached.posts.length;
      state.feedLoading = false;
      renderFeedView();
    } else {
      state.feedLoading = true;
      state.posts = [];
      state.feedCursor = 0;
      renderFeedView();
    }
    try {
      const data = await fetchFeedWithFallback(tab, 10, 0);
      state.workerOnline = true;
      if (Array.isArray(data.reposts)) {
        state.profileReposts = data.reposts;
      }
      if (Array.isArray(data.posts)) {
        state.posts = data.posts;
        state.feedHasMore = Boolean(data.has_more);
        state.feedCursor = Number.isFinite(Number(data.next_offset)) ? Number(data.next_offset) : data.posts.length;
        state.feedCache[tab] = { posts: data.posts, hasMore: state.feedHasMore, cursor: state.feedCursor };
        if (tab === 'foryou') rememberForYouPosts(data.posts);
        state.lastFeedCheckTs = Date.now();
      }
    } catch {
      // Keep existing/cached posts on error
    } finally {
      state.feedLoading = false;
    }
    if (state.feedTab === tab && state.view === 'feed') {
      renderFeedView();
    }
  }

  async function refreshCurrentFeed() {
    state.feedAutoLoadBlocked = false;
    if (state.feedTab === 'foryou') {
      rotateForYouSeed();
    }
    try {
      const data = await fetchFeedWithFallback(state.feedTab, 10, 0);
      state.workerOnline = true;
      if (Array.isArray(data.reposts) && offset === 0) {
        state.profileReposts = data.reposts;
      }
      if (Array.isArray(data.posts)) {
        state.posts = data.posts;
        state.feedHasMore = Boolean(data.has_more);
        state.feedCursor = Number.isFinite(Number(data.next_offset)) ? Number(data.next_offset) : data.posts.length;
        state.feedCache[state.feedTab] = { posts: data.posts, hasMore: state.feedHasMore, cursor: state.feedCursor };
        if (state.feedTab === 'foryou') rememberForYouPosts(data.posts);
        if (state.view === 'feed') renderFeedView();
      }
    } catch {
      showToast('Could not refresh feed.');
    }
  }

  async function loadMoreFeed() {
    if (state.feedLoadingMore) return;
    if (!state.workerOnline) {
      if (state.feedVisibleCount < state.posts.length) {
        state.feedVisibleCount += 10;
        renderFeedView();
      }
      return;
    }
    if (!state.feedHasMore) return;
    state.feedLoadingMore = true;
    const slot = document.getElementById('feedLoadMoreSlot');
    if (slot) {
      slot.innerHTML = `<div class="loading-more-row"><span class="mini-spinner" aria-hidden="true"></span><span>Loading more posts...</span></div>`;
    }
    try {
      const reqOffset = Number.isFinite(Number(state.feedCursor)) && state.feedCursor > 0
        ? Number(state.feedCursor)
        : state.posts.length;
      const data = await fetchFeedWithFallback(state.feedTab, 10, reqOffset);
      if (data && data.session_expired) {
        rotateForYouSeed(data.posts || state.posts);
        showToast('Bắt đầu lượt lướt mới.');
      }
      if (Array.isArray(data.posts)) {
        const existingIds = new Set(state.posts.map((p) => p.id));
        const fresh = data.posts.filter((p) => !existingIds.has(p.id));
        if (fresh.length) {
          state.posts = [...state.posts, ...fresh];
          if (slot && state.view === 'feed') {
            slot.insertAdjacentHTML('beforebegin', fresh.map(renderPostCard).join(''));
            observePostImpressions();
          }
        }
        state.feedCursor = Number.isFinite(Number(data.next_offset))
          ? Number(data.next_offset)
          : reqOffset + data.posts.length;
        state.feedHasMore = Boolean(data.has_more);
        state.feedCache[state.feedTab] = { posts: state.posts, hasMore: state.feedHasMore, cursor: state.feedCursor };
      } else {
        state.feedHasMore = false;
      }
    } catch {
      state.feedAutoLoadBlocked = true;
    } finally {
      state.feedLoadingMore = false;
      if (slot && state.view === 'feed') {
        slot.innerHTML = state.feedHasMore
          ? `<div style="padding:16px; text-align:center;"><button type="button" class="btn-secondary btn-sm" id="loadMoreFeedBtn">Load more</button></div>`
          : '';
        const btn = document.getElementById('loadMoreFeedBtn');
        if (btn) btn.addEventListener('click', loadMoreFeed);
      }
    }
  }

  async function loadProfilePage(handle, offset = 0) {
    if (!handle) return;
    if (offset > 0 && (!state.workerOnline || state.profileLoadingMore || !state.profileHasMore)) return;
    const isSameProfileWithData =
      offset === 0 &&
      state.profileUser &&
      state.profileUser.handle === handle &&
      state.profilePosts.length > 0;
    state.profileLoading = offset === 0 && !isSameProfileWithData;
    state.profileLoadingMore = offset > 0;
    const slot = document.getElementById('profileLoadMoreSlot');
    if (offset === 0 && !isSameProfileWithData) {
      state.profilePosts = [];
      state.profileReposts = [];
      state.profileHasMore = false;
      if (state.view === 'profile') renderProfileView();
    } else if (offset > 0 && slot && state.view === 'profile') {
      slot.innerHTML = `<div class="loading-more-row"><span class="mini-spinner" aria-hidden="true"></span><span>Loading more posts...</span></div>`;
    }
    try {
      const data = await apiFetch(
        `/api/users/${encodeURIComponent(handle)}?limit=20&offset=${offset}`
      );
      state.workerOnline = true;
      if (data.user) {
        state.profileUser = data.user;
        if (data.is_following) {
          state.followingHandles.add(data.user.handle);
          state.followNotifyModes[data.user.handle] = data.follow_notify_mode || 'highlights';
        } else if (state.user && data.user.handle !== state.user.handle) {
          state.followingHandles.delete(data.user.handle);
        }
      }
      if (Array.isArray(data.reposts) && offset === 0) {
        state.profileReposts = data.reposts;
      }
      if (Array.isArray(data.posts)) {
        if (offset === 0) {
          state.profilePosts = data.posts;
          state.profileHasMore = Boolean(data.has_more);
        } else {
          const existingIds = new Set(state.profilePosts.map((p) => p.id));
          const fresh = data.posts.filter((p) => !existingIds.has(p.id));
          state.profilePosts = [...state.profilePosts, ...fresh];
          state.profileHasMore = fresh.length > 0 && Boolean(data.has_more);
          if (slot && fresh.length && state.view === 'profile' && state.profileTab === 'posts') {
            slot.insertAdjacentHTML('beforebegin', fresh.map(renderPostCard).join(''));
            observePostImpressions();
          }
        }
      } else if (offset > 0) {
        state.profileHasMore = false;
      }
    } catch {
      // Fallback to local posts
    } finally {
      state.profileLoading = false;
      state.profileLoadingMore = false;
      if (offset === 0 && state.view === 'profile') {
        renderProfileView();
      } else if (slot && state.view === 'profile') {
        slot.innerHTML = state.profileHasMore
          ? `<div style="padding:16px; text-align:center;"><button type="button" class="btn-secondary btn-sm" id="loadMoreProfileBtn">Load more</button></div>`
          : '';
        const btn = document.getElementById('loadMoreProfileBtn');
        if (btn) btn.addEventListener('click', () => loadProfilePage(handle, state.profilePosts.length));
      }
    }
  }

  // Viewport Impression Tracking (batches unique post_ids)
  const sentImpressions = new Set();
  const queuedImpressions = new Set();
  let impressionFlushTimer = null;
  let impressionObserver = null;

  function formatCompactCount(num) {
    const n = Number(num || 0);
    if (!Number.isFinite(n) || n <= 0) return '';
    if (n < 1000) return String(Math.floor(n));
    if (n < 1000000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')}K`;
    return `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  }

  function formatViewsCount(num) {
    const n = Number(num || 0);
    if (!Number.isFinite(n) || n <= 0) return '0';
    return formatCompactCount(n) || '0';
  }

  function flushImpressions(useKeepalive = false) {
    if (impressionFlushTimer) {
      clearTimeout(impressionFlushTimer);
      impressionFlushTimer = null;
    }
    if (!queuedImpressions.size) return;
    if (!state.workerOnline) {
      impressionFlushTimer = setTimeout(() => flushImpressions(false), 2000);
      return;
    }
    const batch = Array.from(queuedImpressions).slice(0, 30);
    batch.forEach((id) => {
      queuedImpressions.delete(id);
      sentImpressions.add(id);
    });
    apiFetch('/api/events/impression', {
      method: 'POST',
      keepalive: useKeepalive,
      silent: true,
      body: JSON.stringify({ post_ids: batch }),
    })
      .then((res) => {
        const incIds = Array.isArray(res?.incremented_ids) ? res.incremented_ids : [];
        if (!incIds.length) return;
        const incSet = new Set(incIds);
        state.posts.forEach((p) => {
          if (p && incSet.has(p.id)) {
            p.views_count = Number(p.views_count || 0) + 1;
            document.querySelectorAll(`[data-views-count-for="${CSS.escape(p.id)}"]`).forEach((span) => {
              span.textContent = formatViewsCount(p.views_count);
            });
          }
        });
      })
      .catch(() => null);
  }

  function queuePostView(postId) {
    if (!postId || sentImpressions.has(postId)) return;
    queuedImpressions.add(postId);
    if (queuedImpressions.size >= 15) {
      flushImpressions(false);
    } else if (!impressionFlushTimer) {
      impressionFlushTimer = setTimeout(() => flushImpressions(false), 1800);
    }
  }

  function observePostImpressions() {
    if (typeof IntersectionObserver === 'undefined') return;
    if (!impressionObserver) {
      impressionObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
              const pid = entry.target.getAttribute('data-post-id');
              queuePostView(pid);
              impressionObserver.unobserve(entry.target);
            }
          }
        },
        { threshold: 0.5 }
      );
    }
    document.querySelectorAll('.post-card[data-post-id]').forEach((card) => {
      const pid = card.getAttribute('data-post-id');
      if (pid && !sentImpressions.has(pid)) {
        impressionObserver.observe(card);
      }
    });
  }

  window.addEventListener('pagehide', () => flushImpressions(true));

  async function loadPostDetail(postId) {
    if (!postId) return;
    queuePostView(postId);
    const hasLocal = state.posts.some((p) => p.id === postId);
    state.postDetailLoading = !hasLocal;
    if (!hasLocal && state.view === 'post' && state.activePostId === postId) {
      renderPostDetailView();
    }
    try {
      const data = await apiFetch(`/api/posts/${encodeURIComponent(postId)}`);
      state.workerOnline = true;
      if (data && data.post) {
        const idx = state.posts.findIndex((p) => p.id === postId);
        if (idx >= 0) {
          state.posts[idx] = { ...state.posts[idx], ...data.post };
        } else {
          state.posts.unshift(data.post);
        }
      }
    } catch {
      // Keep local post data if fetch fails
    } finally {
      state.postDetailLoading = false;
      if (state.view === 'post' && state.activePostId === postId) {
        renderPostDetailView();
      }
    }
  }

  function parseHashRoute(fromHistory = false) {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) {
      const params = new URLSearchParams(window.location.search);
      const queryUser = (params.get('u') || params.get('profile') || '').replace(/^@+/, '').trim();
      if (queryUser) {
        return navigate('profile', { profileHandle: queryUser, fromHistory });
      }
      const queryPost = (params.get('p') || params.get('post') || '').trim();
      if (queryPost) {
        const queryComment = (params.get('comment') || params.get('c') || '').trim();
        return navigate('post', { postId: queryPost, commentId: queryComment || null, fromHistory });
      }
    }
    if (!hash || hash === 'feed') return navigate('feed', { fromHistory });
    if (hash === 'explore') return navigate('explore', { fromHistory });
    if (hash === 'notifications') return navigate('notifications', { fromHistory });
    if (hash === 'follow') return navigate('follow', { followTab: 'followers', followTargetHandle: null, fromHistory });
    if (hash.startsWith('follow/')) {
      const parts = hash.slice('follow/'.length).split('/').filter(Boolean);
      if (parts.length === 1 && (parts[0] === 'followers' || parts[0] === 'following')) {
        return navigate('follow', { followTab: parts[0], followTargetHandle: null, fromHistory });
      }
      if (parts.length >= 1) {
        return navigate('follow', {
          followTargetHandle: parts[0],
          followTab: parts[1] === 'following' ? 'following' : 'followers',
          fromHistory,
        });
      }
    }
    if (hash === 'account') return navigate('account', { fromHistory });
    if (hash === 'chat') return navigate('chat', { chatHandle: null, chatGroupId: null, fromHistory });
    if (hash.startsWith('chat/')) {
      return navigate('chat', { chatHandle: hash.slice('chat/'.length).replace(/^@+/, ''), chatGroupId: null, fromHistory });
    }
    if (hash.startsWith('group/')) {
      return navigate('chat', { chatGroupId: hash.slice('group/'.length), chatHandle: null, fromHistory });
    }
    if (hash.startsWith('join-group/')) {
      const code = hash.slice('join-group/'.length).trim();
      if (code && state.token) {
        apiFetch(`/api/groups/join/${encodeURIComponent(code)}`, { method: 'POST' })
          .then((res) => {
            if (res && res.group_id) {
              showToast(res.already_member ? 'Bạn đã ở trong nhóm này' : 'Đã tham gia nhóm!');
              loadChatThreads();
              navigate('chat', { chatGroupId: res.group_id, chatHandle: null });
            }
          })
          .catch((err) => {
            showToast(err?.message || 'Không thể tham gia nhóm');
            navigate('chat', { chatHandle: null, chatGroupId: null });
          });
      }
      return navigate('chat', { chatHandle: null, chatGroupId: null, fromHistory });
    }
    if (hash.startsWith('profile/')) {
      return navigate('profile', { profileHandle: hash.slice('profile/'.length), fromHistory });
    }
    if (hash === 'profile') {
      return navigate('profile', { profileHandle: state.user ? state.user.handle : null, fromHistory });
    }
    if (hash.startsWith('post/')) {
      const rawPostPart = hash.slice('post/'.length);
      const qIdx = rawPostPart.indexOf('?');
      const postId = qIdx !== -1 ? rawPostPart.slice(0, qIdx) : rawPostPart;
      const cParams = qIdx !== -1 ? new URLSearchParams(rawPostPart.slice(qIdx + 1)) : null;
      const commentId = cParams ? (cParams.get('comment') || cParams.get('c') || '').trim() : '';
      return navigate('post', { postId, commentId: commentId || null, fromHistory });
    }
    if (hash.startsWith('call/')) {
      const rid = hash.slice('call/'.length).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
      if (rid) return navigate('call', { callRoomId: rid, fromHistory });
    }
    navigate('feed', { fromHistory });
  }

  function renderPostSkeletons(count = 3, withMedia = true) {
    return Array.from({ length: count })
      .map(
        (_, i) => `
      <div class="skeleton-card" aria-hidden="true">
        <div class="skeleton-box skeleton-avatar"></div>
        <div class="skeleton-body">
          <div class="skeleton-box skeleton-line w-40"></div>
          <div class="skeleton-box skeleton-line w-90"></div>
          <div class="skeleton-box skeleton-line w-70"></div>
          ${withMedia && i === 0 ? '<div class="skeleton-box skeleton-media"></div>' : ''}
        </div>
      </div>`
      )
      .join('');
  }

  // --- Render Components ---
  function extractFirstHttpUrl(rawInput) {
    const match = String(rawInput || '').trim().match(/https?:\/\/[^\s<>"']+/i);
    if (!match) return '';
    return match[0].replace(/[.,!?;:)\]]+$/, '');
  }

  function parseSupportedVideoUrl(rawInput) {
    const trimmed = extractFirstHttpUrl(rawInput);
    if (!trimmed) return null;
    let u;
    try {
      u = new URL(trimmed);
    } catch {
      return null;
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const cleanUrl = u.toString();

    // 1. YouTube
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      let vid = '';
      if (host === 'youtu.be') {
        vid = u.pathname.split('/').filter(Boolean)[0] || '';
      } else if (u.pathname.startsWith('/watch')) {
        vid = u.searchParams.get('v') || '';
      } else {
        const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{6,})/);
        if (m) vid = m[1];
      }
      if (/^[A-Za-z0-9_-]{6,}$/.test(vid)) {
        return {
          platform: 'YouTube',
          originalUrl: cleanUrl,
          embedUrl: `https://www.youtube.com/embed/${vid}?rel=0`,
          aspect: 'landscape',
        };
      }
      return null;
    }

    // 2. Facebook (resolve fb.watch, fb.com, l.facebook.com, or facebook.com/share/* short links)
    if (host === 'facebook.com' || host === 'm.facebook.com' || host === 'web.facebook.com' || host === 'fb.watch' || host === 'fb.com' || host === 'l.facebook.com') {
      if (host === 'l.facebook.com' && u.pathname === '/l.php' && u.searchParams.get('u')) {
        return parseSupportedVideoUrl(u.searchParams.get('u'));
      }
      if (host === 'fb.watch' || host === 'fb.com' || u.pathname.startsWith('/share/')) {
        return { needsResolve: true, url: cleanUrl };
      }
      return {
        platform: 'Facebook',
        originalUrl: cleanUrl,
        embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(cleanUrl)}&show_text=false&width=560`,
        aspect: 'landscape',
      };
    }

    // 3. TikTok (resolve vt.tiktok.com / vm.tiktok.com / tiktok.com/t/* mobile share links)
    if (host === 'tiktok.com' || host === 'm.tiktok.com' || host === 'vt.tiktok.com' || host === 'vm.tiktok.com') {
      const m = u.pathname.match(/\/(?:video|photo)\/(\d+)/);
      if (m) {
        return {
          platform: 'TikTok',
          originalUrl: `${u.origin}${u.pathname}`,
          embedUrl: `https://www.tiktok.com/embed/v2/${m[1]}`,
          aspect: 'portrait',
        };
      }
      if (host === 'vt.tiktok.com' || host === 'vm.tiktok.com' || u.pathname.startsWith('/t/')) {
        return { needsResolve: true, url: cleanUrl };
      }
      return { error: 'Please paste a valid TikTok video link.' };
    }

    // 4. X / Twitter (support x.com, twitter.com, fxtwitter, vxtwitter, t.co)
    if (host === 'x.com' || host === 'twitter.com' || host === 'mobile.twitter.com' || host === 't.co' || host === 'fxtwitter.com' || host === 'vxtwitter.com' || host === 'fixupx.com') {
      if (host === 't.co') {
        return { needsResolve: true, url: cleanUrl };
      }
      const m = u.pathname.match(/\/status\/(\d+)/);
      if (m) {
        return {
          platform: 'X',
          originalUrl: `https://x.com${u.pathname}`,
          embedUrl: `https://platform.twitter.com/embed/Tweet.html?id=${m[1]}`,
          aspect: 'tweet',
        };
      }
      return null;
    }

    return null;
  }

  function renderVideoEmbedHtml(rawUrl, isPreview = false) {
    const parsed = parseSupportedVideoUrl(rawUrl);
    if (!parsed || parsed.error) return '';
    const frameClass =
      parsed.aspect === 'portrait'
        ? 'post-video-frame is-portrait'
        : parsed.aspect === 'tweet'
        ? 'post-video-frame is-tweet'
        : 'post-video-frame';
    return `
      <div class="post-video-embed" onclick="event.stopPropagation()">
        <div class="${frameClass}">
          <iframe
            src="${escapeHtml(parsed.embedUrl)}"
            title="${escapeHtml(parsed.platform)} video"
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowfullscreen
            referrerpolicy="strict-origin-when-cross-origin"
          ></iframe>
        </div>
        ${
          isPreview
            ? ''
            : `<div class="post-video-meta">
                <span class="post-video-platform">${escapeHtml(parsed.platform)}</span>
                <a href="${escapeHtml(parsed.originalUrl)}" target="_blank" rel="nofollow ugc noopener noreferrer" class="post-video-ext">Open on ${escapeHtml(parsed.platform)} ↗</a>
              </div>`
        }
      </div>
    `;
  }

  function parseLinkPreviewMeta(raw) {
    if (!raw) return null;
    let obj = raw;
    if (typeof raw === 'string') {
      try {
        obj = JSON.parse(raw);
      } catch {
        return null;
      }
    }
    if (!obj || typeof obj !== 'object') return null;
    const safeUrl = sanitizeSafeUrl(obj.url || '');
    if (!safeUrl || !/^https?:\/\//i.test(safeUrl)) return null;
    let domain = String(obj.domain || '').trim();
    if (!domain) {
      try {
        domain = new URL(safeUrl).hostname.replace(/^www\./i, '');
      } catch {
        domain = '';
      }
    }
    const safeImage = sanitizeSafeUrl(obj.image || '');
    return {
      url: safeUrl,
      domain,
      title: String(obj.title || domain || safeUrl).trim(),
      description: String(obj.description || '').trim(),
      image: safeImage && /^https?:\/\//i.test(safeImage) ? safeImage : '',
      site_name: String(obj.site_name || domain).trim(),
    };
  }

  function renderLinkPreviewCard(meta, isCompose = false) {
    const parsed = parseLinkPreviewMeta(meta);
    if (!parsed) return '';
    return `
      <a class="post-og-card${isCompose ? ' is-compose' : ''}" href="${escapeHtml(parsed.url)}" target="_blank" rel="nofollow ugc noopener noreferrer" referrerpolicy="no-referrer" onclick="event.stopPropagation()">
        ${
          parsed.image
            ? `<div class="post-og-thumb"><img src="${escapeHtml(parsed.image)}" alt="${escapeHtml(parsed.title)}" loading="lazy" referrerpolicy="no-referrer" /></div>`
            : ''
        }
        <div class="post-og-body">
          <div class="post-og-domain">${escapeHtml(parsed.site_name || parsed.domain)} · ${escapeHtml(parsed.domain)}</div>
          <div class="post-og-title">${escapeHtml(parsed.title)}</div>
          ${parsed.description ? `<div class="post-og-desc">${escapeHtml(parsed.description)}</div>` : ''}
        </div>
      </a>
    `;
  }

  function renderPostMedia(post) {
    const rawMediaUrls = Array.isArray(post.media_urls) && post.media_urls.length
      ? post.media_urls
      : post.media_url
      ? [post.media_url]
      : [];
    const isLockedNsfw = Boolean(post.is_nsfw && !state.revealedNsfwPosts.has(post.id));
    const nsfwOverlayHtml = isLockedNsfw
      ? `<div class="nsfw-overlay">
           <span class="nsfw-pill">18+</span>
           <span class="nsfw-title">Sensitive Content (18+)</span>
           <button type="button" class="nsfw-reveal-btn" data-reveal-nsfw="${escapeHtml(post.id)}">Show Image</button>
         </div>`
      : '';
    const nsfwClass = isLockedNsfw ? ' is-nsfw-locked' : '';

    if (post.media_type === 'link_preview') {
      const ogMeta = parseLinkPreviewMeta(rawMediaUrls[0] || post.media_url);
      if (ogMeta) {
        return `<div class="post-media post-media-og${nsfwClass}">${renderLinkPreviewCard(ogMeta, false)}${nsfwOverlayHtml}</div>`;
      }
      return '';
    }

    const mediaUrls = rawMediaUrls
      .map((u) => sanitizeSafeUrl(u, { allowDataImage: true, allowBlob: true }))
      .filter(Boolean);
    if (!mediaUrls.length) return '';

    if (post.media_type === 'video_embed' || (post.media_type === 'video' && parseSupportedVideoUrl(mediaUrls[0]))) {
      const embedHtml = renderVideoEmbedHtml(mediaUrls[0], false);
      if (embedHtml) {
        return `<div class="post-media${nsfwClass}">${embedHtml}${nsfwOverlayHtml}</div>`;
      }
    }

    if (post.media_type === 'video') {
      return `<div class="post-media${nsfwClass}"><video src="${escapeHtml(mediaUrls[0])}" controls playsinline preload="metadata"></video>${nsfwOverlayHtml}</div>`;
    }
    if (mediaUrls.length === 1) {
      return `<div class="post-media${nsfwClass}"><img src="${escapeHtml(mediaUrls[0])}" alt="Post image" loading="lazy" data-open-gallery="${escapeHtml(post.id)}" data-gallery-index="0" />${nsfwOverlayHtml}</div>`;
    }
    return `
      <div class="post-media post-media-carousel-wrap${nsfwClass}">
        <div class="post-media-carousel">
          ${mediaUrls
            .map(
              (url, idx) => `<div class="post-media-slide">
                <img src="${escapeHtml(url)}" alt="Post image ${idx + 1}" loading="lazy" data-open-gallery="${escapeHtml(post.id)}" data-gallery-index="${idx}" />
              </div>`
            )
            .join('')}
        </div>
        ${nsfwOverlayHtml}
      </div>
    `;
  }

  function renderQuotedPostCard(quotedPost, quotePostId = '', isInsideCompose = false) {
    if (!quotedPost) {
      if (!quotePostId) return '';
      return `<div class="quoted-post-card is-unavailable">Original post is unavailable.</div>`;
    }
    const qu = quotedPost.user || { handle: 'spac2', name: 'Spac2 User', avatar_url: '' };
    const qUrls = (Array.isArray(quotedPost.media_urls) && quotedPost.media_urls.length
      ? quotedPost.media_urls
      : quotedPost.media_url
      ? [quotedPost.media_url]
      : []
    )
      .map((u) => sanitizeSafeUrl(u, { allowDataImage: true, allowBlob: true }))
      .filter(Boolean);
    let qMediaHtml = '';
    if (quotedPost.is_nsfw && qUrls.length) {
      qMediaHtml = `<div class="quoted-post-media-badge">18+ Sensitive media</div>`;
    } else if (quotedPost.media_type === 'video_embed' && qUrls[0]) {
      qMediaHtml = `<div class="quoted-post-media-badge">Attached video link</div>`;
    } else if (quotedPost.media_type === 'video' && qUrls[0]) {
      qMediaHtml = `<div class="quoted-post-media"><video src="${escapeHtml(qUrls[0])}" muted playsinline preload="metadata"></video></div>`;
    } else if (qUrls[0]) {
      qMediaHtml = `<div class="quoted-post-media"><img src="${escapeHtml(qUrls[0])}" alt="Quoted media" loading="lazy" /></div>`;
    }
    const clickAttr = isInsideCompose ? '' : `data-open-quoted-post="${escapeHtml(quotedPost.id)}"`;
    return `
      <div class="quoted-post-card" ${clickAttr}>
        <div class="quoted-post-header">
          ${renderAvatar(qu, 'avatar-sm')}
          <span class="quoted-post-name">${escapeHtml(qu.name)}${renderVerifiedBadge(qu)}</span>
          <span class="quoted-post-handle">@${escapeHtml(qu.handle)}</span>
          <span class="quoted-post-time">· ${formatRelativeTime(quotedPost.created_at)}</span>
        </div>
        ${quotedPost.content ? `<p class="quoted-post-text">${formatPostText(quotedPost.content)}</p>` : ''}
        ${qMediaHtml}
      </div>
    `;
  }

  function renderVisibilityBadge(visibility) {
    if (visibility === 'friends' || visibility === 'followers') {
      return '<span class="post-vis-badge is-friends" title="Friends (mutual followers only)">Friends</span>';
    }
    if (visibility === 'private') {
      return '<span class="post-vis-badge is-private" title="Only me">Only me</span>';
    }
    return '<span class="post-vis-badge is-public" title="Public: visible to everyone">Public</span>';
  }

  function renderPostCard(post, { fullText = false } = {}) {
    const u = post.user || { handle: 'spac2', name: 'Spac2' };
    const isOwner = state.user && state.user.handle === u.handle;
    const mediaHtml = renderPostMedia(post);
    const rawContent = String(post.content || '');
    const isTruncated = !fullText && rawContent.length > 500;
    const displayContent = isTruncated ? `${rawContent.slice(0, 500).trimEnd()}...` : rawContent;

    const menuOpen = state.openMenuPostId === post.id;
    const repostMenuOpen = state.openRepostMenuPostId === post.id;
    const postImageUrls =
      post.media_type !== 'video' &&
      post.media_type !== 'video_embed' &&
      !(post.is_nsfw && !state.revealedNsfwPosts.has(post.id))
        ? (Array.isArray(post.media_urls) && post.media_urls.length
            ? post.media_urls
            : post.media_url
            ? [post.media_url]
            : []
          )
            .map((mu) => sanitizeSafeUrl(mu, { allowDataImage: true, allowBlob: true }))
            .filter(Boolean)
        : [];
    const quotedHtml = (post.quoted_post || post.quote_post_id)
      ? renderQuotedPostCard(post.quoted_post, post.quote_post_id, false)
      : '';

    return `
      <article class="post-card" data-post-id="${escapeHtml(post.id)}">
        <div class="post-avatar-col">
          <span class="post-avatar-link" data-open-profile="${escapeHtml(u.handle)}">${renderAvatar(u, 'avatar-md')}</span>
        </div>
        <div class="post-body">
          ${
            post.reposted_by_me
              ? `<div class="post-repost-label">${ICONS.repost}<span>You reposted</span></div>`
              : ''
          }
          <div class="post-header">
            <div class="post-author-line">
              <span class="post-name" data-open-profile="${escapeHtml(u.handle)}">${escapeHtml(u.name)}${renderVerifiedBadge(u)}</span>
              <span class="post-handle">@${escapeHtml(u.handle)}</span>
              <span class="post-time">· ${formatRelativeTime(post.created_at)}</span>
              ${renderVisibilityBadge(post.visibility)}
              ${
                post._uploading
                  ? '<span class="post-status-badge">· Processing...</span>'
                  : post._uploadError
                  ? `<span class="post-status-badge is-error" title="${escapeHtml(post._uploadError)}">· Upload failed</span>`
                  : ''
              }
            </div>
            <div class="post-menu-wrap">
              <button type="button" class="icon-btn" data-post-menu="${escapeHtml(post.id)}" aria-label="Options">
                ${ICONS.dots}
              </button>
              ${
                menuOpen
                  ? `<div class="post-dropdown">
                      <button type="button" data-copy-link="${escapeHtml(post.id)}">Copy link</button>
                      ${
                        rawContent.trim()
                          ? `<button type="button" data-copy-post-text="${escapeHtml(post.id)}">Sao chép nội dung</button>`
                          : ''
                      }
                      ${
                        postImageUrls.length
                          ? `<button type="button" data-download-post-images="${escapeHtml(post.id)}">${
                              postImageUrls.length > 1 ? `Tải ${postImageUrls.length} ảnh về` : 'Tải ảnh về'
                            }</button>`
                          : ''
                      }
                      ${
                        isOwner
                          ? `<button type="button" class="danger" data-delete-post="${escapeHtml(post.id)}">Delete post</button>`
                          : `<button type="button" data-hide-post="${escapeHtml(post.id)}">Hide post</button>
                             <button type="button" data-report-post="${escapeHtml(post.id)}">Report post</button>
                             <button type="button" class="danger" data-block-user="${escapeHtml(u.handle)}">Block @${escapeHtml(u.handle)}</button>`
                      }
                    </div>`
                  : ''
              }
            </div>
          </div>
          <p class="post-text">${formatPostText(displayContent)}${
            isTruncated ? ' <span class="post-read-more">See more</span>' : ''
          }</p>
          ${mediaHtml}
          ${quotedHtml}
          <div class="post-actions">
            <button type="button" class="action-btn" data-action="comment" data-post-id="${escapeHtml(post.id)}" aria-label="Comment">
              ${ICONS.comment}
              <span>${post.comments_count || ''}</span>
            </button>
            <div class="repost-menu-wrap">
              <button type="button" class="action-btn ${post.reposted_by_me ? 'is-reposted' : ''}" data-action="repost" data-post-id="${escapeHtml(post.id)}" aria-label="Repost">
                ${ICONS.repost}
                <span>${post.reposts_count || ''}</span>
              </button>
              ${
                repostMenuOpen
                  ? `<div class="repost-dropdown">
                      <button type="button" data-repost-direct="${escapeHtml(post.id)}">
                        ${ICONS.repost}
                        <span>${post.reposted_by_me ? 'Undo repost' : 'Repost'}</span>
                      </button>
                      <button type="button" data-repost-quote="${escapeHtml(post.id)}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                        <span>Quote post</span>
                      </button>
                    </div>`
                  : ''
              }
            </div>
            <button type="button" class="action-btn ${post.liked_by_me ? 'is-liked' : ''}" data-action="like" data-post-id="${escapeHtml(post.id)}" aria-label="Like">
              ${post.liked_by_me ? ICONS.heartFilled : ICONS.heart}
              <span>${post.likes_count || ''}</span>
            </button>
            <span class="action-btn post-views-stat" title="${Number(post.views_count || 0).toLocaleString()} lượt xem" aria-label="Views">
              ${ICONS.views}
              <span data-views-count-for="${escapeHtml(post.id)}">${formatViewsCount(post.views_count)}</span>
            </span>
            <button type="button" class="action-btn" data-action="share" data-post-id="${escapeHtml(post.id)}" aria-label="Share">
              ${ICONS.share}
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function renderFeedView() {
    const el = document.getElementById('view-feed');
    const currentUser = state.user || { name: 'Guest', handle: 'guest', avatar_url: '' };

    const filteredPosts = state.posts.filter((p) => {
      if (state.hiddenPostIds.has(p.id)) return false;
      const h = p.user?.handle;
      if (state.blockedUsers.includes(h)) return false;
      if (!state.workerOnline && state.feedTab === 'following') {
        return state.followingHandles.has(h) || (state.user && h === state.user.handle);
      }
      return true;
    });

    const visiblePosts = state.workerOnline
      ? filteredPosts
      : filteredPosts.slice(0, state.feedVisibleCount);
    const hasMore = state.workerOnline
      ? state.feedHasMore
      : filteredPosts.length > state.feedVisibleCount;

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <div class="brand-logo" data-nav="feed">
            <img class="orbit-mark" src="android-chrome-192x192.png?v=7" alt="Spac2 Orbit" />
            <span class="brand-text">
              <span class="brand-spac2">Spac2</span>
              <strong class="brand-orbit">Orbit</strong>
            </span>
          </div>
          <div class="topbar-actions">
            <button type="button" class="icon-btn topbar-notif-btn" data-nav="notifications" aria-label="Notifications">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
              <span class="bottom-nav-badge" id="mobileNotifBadge" ${state.notifications.some((n) => !n.is_read) ? '' : 'hidden'}></span>
            </button>
            <button type="button" data-nav="account" aria-label="Account">
              ${renderAvatar(currentUser, 'avatar-sm')}
            </button>
          </div>
        </div>
        <div class="tab-bar">
          <button type="button" class="tab-btn ${state.feedTab === 'foryou' ? 'is-active' : ''}" data-feed-tab="foryou">For You</button>
          <button type="button" class="tab-btn ${state.feedTab === 'latest' ? 'is-active' : ''}" data-feed-tab="latest">Latest</button>
          <button type="button" class="tab-btn ${state.feedTab === 'following' ? 'is-active' : ''}" data-feed-tab="following">Following</button>
        </div>
      </header>

      ${
        !state.user
          ? `<div class="guest-banner">
               <p>Sign in with your <strong>Spac2</strong> account to post, like, and comment.</p>
               <button type="button" class="btn-primary btn-sm" id="bannerLoginBtn">Sign in</button>
             </div>`
          : ''
      }

      <div class="inline-composer composer-launch-bar" data-open-compose>
        ${renderAvatar(currentUser, 'avatar-md')}
        <button type="button" class="composer-launch-prompt" data-open-compose>What's new?</button>
        <div class="composer-launch-tools">
          <button type="button" class="icon-btn" data-open-compose-action="image" title="Add photos" aria-label="Add photos">
            ${ICONS.image}
          </button>
          <button type="button" class="icon-btn" data-open-compose-action="camera" title="Take photo" aria-label="Take photo">
            ${ICONS.camera}
          </button>
          <button type="button" class="btn-primary btn-sm" data-open-compose>Post</button>
        </div>
      </div>

      <div class="feed-new-posts-wrap" id="feedNewPostsWrap"${state.hasNewPostsBanner && (state.feedTab === 'latest' || state.feedTab === 'following') ? '' : ' hidden'}>
        <button type="button" class="feed-new-posts-pill" id="feedNewPostsBtn">↑ Có bài viết mới</button>
      </div>

      <div class="ptr-indicator" id="ptrIndicator" aria-hidden="true"></div>
      <div class="feed-list">
        ${
          state.feedLoading && visiblePosts.length === 0
            ? renderPostSkeletons(3, true)
            : visiblePosts.length
            ? visiblePosts.map(renderPostCard).join('')
            : !state.workerOnline
            ? `<div class="empty-state">
                <h3>Unable to load feed</h3>
                <p>Could not reach Orbit servers. Please try again.</p>
                <button type="button" class="btn-primary btn-sm" id="retryFeedBtn" style="margin-top:10px;">Retry</button>
              </div>`
            : `<div class="empty-state">
                <h3>No posts yet</h3>
                <p>Follow more people or publish your first post.</p>
              </div>`
        }
        <div id="feedLoadMoreSlot">
          ${
            state.feedLoadingMore
              ? `<div class="loading-more-row"><span class="mini-spinner" aria-hidden="true"></span><span>Loading more posts...</span></div>`
              : hasMore
              ? `<div style="padding:16px; text-align:center;">
                  <button type="button" class="btn-secondary btn-sm" id="loadMoreFeedBtn">Load more</button>
                </div>`
              : ''
          }
        </div>
      </div>
    `;
    const loadMoreBtn = document.getElementById('loadMoreFeedBtn');
    if (loadMoreBtn) loadMoreBtn.addEventListener('click', loadMoreFeed);
    const retryFeedBtn = document.getElementById('retryFeedBtn');
    if (retryFeedBtn) {
      retryFeedBtn.addEventListener('click', () => {
        state.feedLoading = true;
        renderFeedView();
        syncWithWorker();
      });
    }
    observePostImpressions();

    el.querySelectorAll('[data-open-compose]').forEach((node) => {
      node.addEventListener('click', (e) => {
        if (e.target.closest('[data-open-compose-action]')) return;
        e.stopPropagation();
        openComposeModal();
      });
    });
    el.querySelectorAll('[data-open-compose-action]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openComposeModal(btn.getAttribute('data-open-compose-action'));
      });
    });

    const bannerLoginBtn = document.getElementById('bannerLoginBtn');
    if (bannerLoginBtn) bannerLoginBtn.addEventListener('click', redirectToSpac2Login);

    const feedNewPostsBtn = document.getElementById('feedNewPostsBtn');
    if (feedNewPostsBtn) {
      feedNewPostsBtn.addEventListener('click', () => {
        state.hasNewPostsBanner = false;
        const wrap = document.getElementById('feedNewPostsWrap');
        if (wrap) wrap.hidden = true;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        loadFeedTab(state.feedTab);
      });
    }
  }

  let exploreSearchTimer = null;

  const searchResultCache = new Map();
  let exploreSearchAbortCtrl = null;

  async function runExploreSearch(query) {
    const q = String(query || '').trim();
    const tab = state.searchTab === 'users' ? 'users' : 'posts';
    if (!q || q.length < 2) {
      if (exploreSearchAbortCtrl) {
        try { exploreSearchAbortCtrl.abort(); } catch { /* ignore */ }
      }
      if (tab === 'users') state.searchUserResults = null;
      else state.searchResults = null;
      state.searchLoading = false;
      renderExploreResults();
      return;
    }
    if (!state.workerOnline) {
      if (tab === 'users') state.searchUserResults = null;
      else state.searchResults = null;
      state.searchLoading = false;
      renderExploreResults();
      return;
    }

    const cacheKey = `${tab}:${q.toLowerCase()}`;
    const cached = searchResultCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 30000) {
      if (tab === 'users') state.searchUserResults = cached.data;
      else state.searchResults = cached.data;
      state.searchLoading = false;
      if (state.view === 'explore') renderExploreResults();
      return;
    }

    if (exploreSearchAbortCtrl) {
      try { exploreSearchAbortCtrl.abort(); } catch { /* ignore */ }
    }
    exploreSearchAbortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;

    state.searchLoading = true;
    renderExploreResults();
    try {
      const endpoint = tab === 'users'
        ? `/api/users/search?q=${encodeURIComponent(q)}`
        : `/api/search?type=posts&q=${encodeURIComponent(q)}`;
      const data = await apiFetch(endpoint, {
        silent: true,
        ...(exploreSearchAbortCtrl ? { signal: exploreSearchAbortCtrl.signal } : {}),
      });
      if (state.searchQuery.trim() === q && state.searchTab === tab) {
        const list = tab === 'users'
          ? (Array.isArray(data.users) ? data.users : [])
          : (Array.isArray(data.posts) ? data.posts : []);
        searchResultCache.set(cacheKey, { ts: Date.now(), data: list });
        if (searchResultCache.size > 40) {
          const oldestKey = searchResultCache.keys().next().value;
          searchResultCache.delete(oldestKey);
        }
        if (tab === 'users') state.searchUserResults = list;
        else state.searchResults = list;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (tab === 'users') state.searchUserResults = null;
      else state.searchResults = null;
    } finally {
      state.searchLoading = false;
      if (state.view === 'explore') renderExploreResults();
    }
  }

  function renderExploreResults() {
    const resultsEl = document.getElementById('exploreResults');
    if (!resultsEl) return;
    const rawQ = state.searchQuery.trim();
    const q = rawQ.toLowerCase();
    const tab = state.searchTab === 'users' ? 'users' : 'posts';

    document.querySelectorAll('#exploreTrendsRow .trend-chip').forEach((chip) => {
      const tag = (chip.getAttribute('data-trend') || '').toLowerCase();
      chip.classList.toggle('is-active', Boolean(q && q === tag));
    });

    if (state.searchLoading) {
      resultsEl.innerHTML = renderPostSkeletons(2, false);
      return;
    }

    if (rawQ.length === 1) {
      resultsEl.innerHTML = `<div class="empty-state"><h3>Nhập thêm ký tự</h3><p>Vui lòng nhập ít nhất 2 ký tự để tìm kiếm.</p></div>`;
      return;
    }

    if (tab === 'users') {
      let users = [];
      if (q && state.workerOnline && Array.isArray(state.searchUserResults)) {
        users = state.searchUserResults;
      } else {
        const seen = new Set();
        for (const p of state.posts) {
          if (p.user && p.user.handle && !seen.has(p.user.handle)) {
            seen.add(p.user.handle);
            users.push(p.user);
          }
        }
        if (q) {
          const cleanQ = q.replace(/^@+/, '');
          users = users.filter(
            (u) =>
              (u.handle && u.handle.toLowerCase().includes(cleanQ)) ||
              (u.name && u.name.toLowerCase().includes(cleanQ))
          );
        }
      }
      users = users.filter((u) => u && !state.blockedUsers.includes(u.handle));
      resultsEl.innerHTML = users.length
        ? `<div class="search-profile-list">
            ${users
              .map(
                (u) => `
              <div class="search-profile-card" data-open-profile="${escapeHtml(u.handle)}">
                ${renderAvatar(u, 'avatar-md')}
                <div class="search-profile-meta">
                  <div class="search-profile-name-row">
                    <span>${escapeHtml(u.name || u.handle)}</span>${renderVerifiedBadge(u)}
                  </div>
                  <div class="search-profile-handle">@${escapeHtml(u.handle)}${
                    typeof u.followers_count === 'number' ? ` · ${u.followers_count} followers` : ''
                  }</div>
                  ${u.bio ? `<div class="search-profile-bio">${escapeHtml(u.bio)}</div>` : ''}
                </div>
                <button type="button" class="btn-secondary btn-sm" data-open-profile="${escapeHtml(u.handle)}">Xem trang</button>
              </div>`
              )
              .join('')}
          </div>`
        : `<div class="empty-state"><h3>Không tìm thấy hồ sơ</h3><p>${q ? 'Thử tìm với tên hoặc @handle khác.' : 'Nhập tên hoặc @handle để tìm mọi người.'}</p></div>`;
      return;
    }

    const baseList = q && state.workerOnline && Array.isArray(state.searchResults)
      ? state.searchResults
      : state.posts;

    const results = q && !Array.isArray(state.searchResults)
      ? baseList.filter(
          (p) =>
            !state.hiddenPostIds.has(p.id) &&
            !state.blockedUsers.includes(p.user?.handle) &&
            ((p.content && p.content.toLowerCase().includes(q)) ||
              (p.user?.name && p.user.name.toLowerCase().includes(q)) ||
              (p.user?.handle && p.user.handle.toLowerCase().includes(q)))
        )
      : baseList.filter(
          (p) => !state.hiddenPostIds.has(p.id) && !state.blockedUsers.includes(p.user?.handle)
        );

    resultsEl.innerHTML = results.length
      ? results.map(renderPostCard).join('')
      : `<div class="empty-state"><h3>Không tìm thấy bài viết</h3><p>Thử từ khóa hoặc hashtag khác.</p></div>`;
    observePostImpressions();
  }

  function renderExploreView() {
    const el = document.getElementById('view-explore');
    const q = state.searchQuery.trim().toLowerCase();
    const trends = getActiveTrends();
    const isUsersTab = state.searchTab === 'users';

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <h1 class="topbar-title">Explore</h1>
        </div>
        <div style="padding: 0 16px 10px;">
          <div class="search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <input type="search" id="exploreSearchInput" value="${escapeHtml(state.searchQuery)}" placeholder="${
              isUsersTab ? 'Tìm kiếm hồ sơ (@handle, tên)...' : 'Tìm kiếm bài viết, #hashtag...'
            }" autocomplete="off" maxlength="60" />
          </div>
        </div>
        <div class="feed-tabs">
          <button type="button" class="tab-btn ${!isUsersTab ? 'is-active' : ''}" data-search-tab="posts">Bài viết</button>
          <button type="button" class="tab-btn ${isUsersTab ? 'is-active' : ''}" data-search-tab="users">Hồ sơ</button>
        </div>
        ${
          !isUsersTab && trends.length
            ? `<div class="explore-trends" id="exploreTrendsRow" aria-label="Trending hashtags">
                ${trends
                  .map((t) => {
                    const isActive = q === t.tag.toLowerCase();
                    return `
                      <button type="button" class="trend-chip ${isActive ? 'is-active' : ''}" data-trend="${escapeHtml(t.tag)}">
                        <span>${escapeHtml(t.tag)}</span>
                        <span class="trend-chip-count">${t.count}</span>
                      </button>
                    `;
                  })
                  .join('')}
              </div>`
            : ''
        }
      </header>
      <div id="exploreResults"></div>
    `;

    renderExploreResults();
    if (q.length >= 2 && state.workerOnline && !state.searchLoading) {
      const hasCached = isUsersTab ? state.searchUserResults !== null : state.searchResults !== null;
      if (!hasCached) runExploreSearch(state.searchQuery);
    }

    el.querySelectorAll('[data-search-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.getAttribute('data-search-tab') === 'users' ? 'users' : 'posts';
        if (state.searchTab === nextTab) return;
        state.searchTab = nextTab;
        renderExploreView();
      });
    });

    const input = document.getElementById('exploreSearchInput');
    input.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      state.searchResults = null;
      state.searchUserResults = null;
      renderExploreResults();
      clearTimeout(exploreSearchTimer);
      exploreSearchTimer = setTimeout(() => runExploreSearch(state.searchQuery), 420);
    });
  }

  function renderNotificationsView() {
    const el = document.getElementById('view-notifications');
    const list = state.notifications;

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <div class="topbar-title-group">
            <button type="button" class="icon-btn" data-nav="feed" aria-label="Back">${ICONS.back}</button>
            <h1 class="topbar-title">Notifications</h1>
          </div>
          <button type="button" class="text-btn" id="markReadNotifBtn">Mark all read</button>
        </div>
      </header>
      <div class="push-banner">
        <p>${
          isIosNonStandalone()
            ? 'On iOS, tap <strong>Share → Add to Home Screen</strong> to receive Push Notifications.'
            : state.pushSubscribed
            ? 'Push notifications are enabled on this device.'
            : 'Enable Push Notifications for new posts, comments & replies.'
        }</p>
        <button type="button" class="${state.pushSubscribed ? 'btn-secondary' : 'btn-primary'} btn-sm" id="notifPushToggleBtn">
          ${state.pushSubscribed ? 'Push On' : 'Enable Push'}
        </button>
      </div>
      <div>
        ${
          list.length
            ? list
                .map(
                  (n) => `
          <div class="notif-item ${n.is_read ? '' : 'is-unread'}" ${
                    n.type === 'message'
                      ? `data-open-chat="${escapeHtml(n.actor_handle)}"`
                      : n.post_id
                      ? `data-open-post="${escapeHtml(n.post_id)}"${n.comment_id ? ` data-open-comment="${escapeHtml(n.comment_id)}"` : ''}`
                      : `data-open-profile="${escapeHtml(n.actor_handle)}"`
                  }>
            ${renderAvatar({ name: n.actor_name, handle: n.actor_handle, avatar_url: n.actor_avatar || '' }, 'avatar-md')}
            <div>
              <div><strong>${escapeHtml(n.actor_name)}</strong> ${escapeHtml(n.message)}</div>
              <div class="post-time">${formatRelativeTime(n.created_at)}</div>
            </div>
          </div>`
                )
                .join('')
            : `<div class="empty-state"><h3>No notifications yet</h3><p>Likes, comments, replies, and new followers will appear here.</p></div>`
        }
      </div>
    `;

    const pushBtn = document.getElementById('notifPushToggleBtn');
    if (pushBtn) pushBtn.addEventListener('click', togglePushNotifications);

    const markBtn = document.getElementById('markReadNotifBtn');
    if (markBtn) {
      markBtn.addEventListener('click', async () => {
        state.notifications = state.notifications.map((n) => ({ ...n, is_read: true }));
        if (state.workerOnline && state.token) {
          await apiFetch('/api/notifications/read', { method: 'POST' }).catch(() => null);
        }
        showToast('All notifications marked as read.');
        renderAll();
      });
    }
  }

  async function loadFollowLists(targetHandle) {
    const handle = targetHandle || (state.user ? state.user.handle : null);
    if (!handle) {
      state.followersList = [];
      state.followingList = [];
      state.followLoading = false;
      if (state.view === 'follow') renderFollowView();
      return;
    }

    state.followLoading = true;
    if (state.view === 'follow') renderFollowView();

    try {
      const [followersRes, followingRes] = await Promise.all([
        apiFetch(`/api/users/${encodeURIComponent(handle)}/followers`),
        apiFetch(`/api/users/${encodeURIComponent(handle)}/following`),
      ]);
      state.workerOnline = true;
      state.followersList = Array.isArray(followersRes.users) ? followersRes.users : [];
      state.followingList = Array.isArray(followingRes.users) ? followingRes.users : [];
      state.followingList.forEach((u) => {
        if (u.is_following) state.followingHandles.add(u.handle);
      });
    } catch {
      state.followersList = [];
      state.followingList = [];
    } finally {
      state.followLoading = false;
      if (state.view === 'follow') renderFollowView();
    }
  }

  function renderFollowView() {
    const el = document.getElementById('view-follow');
    if (!el) return;

    const myHandle = state.user ? state.user.handle : null;
    const targetHandle = state.followTargetHandle || myHandle;
    const isMe = !myHandle || targetHandle === myHandle;

    if (!targetHandle) {
      el.innerHTML = `
        <header class="view-topbar">
          <div class="topbar-row">
            <h1 class="topbar-title">Follow</h1>
          </div>
        </header>
        <div class="empty-state">
          <h3>Sign in to see your followers</h3>
          <p>Sign in with your Spac2 account to view who follows you and who you follow.</p>
          <button type="button" class="btn-primary btn-sm" id="followLoginBtn" style="margin-top:12px;">Sign in with Spac2</button>
        </div>
      `;
      document.getElementById('followLoginBtn')?.addEventListener('click', redirectToSpac2Login);
      return;
    }

    const activeList = state.followTab === 'followers' ? state.followersList : state.followingList;

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <div class="topbar-title-group">
            ${!isMe ? `<button type="button" class="icon-btn" data-open-profile="${escapeHtml(targetHandle)}" aria-label="Back">${ICONS.back}</button>` : ''}
            <h1 class="topbar-title">${isMe ? 'Follow' : `@${escapeHtml(targetHandle)}`}</h1>
          </div>
        </div>
        <div class="tab-bar">
          <button type="button" class="tab-btn ${state.followTab === 'followers' ? 'is-active' : ''}" data-follow-tab="followers">
            Followers (${state.followersList.length})
          </button>
          <button type="button" class="tab-btn ${state.followTab === 'following' ? 'is-active' : ''}" data-follow-tab="following">
            Following (${state.followingList.length})
          </button>
        </div>
      </header>

      <div>
        ${
          state.followLoading
            ? `<div class="empty-state"><p>Loading...</p></div>`
            : activeList.length
            ? activeList
                .map((u) => {
                  const isSelf = myHandle && u.handle === myHandle;
                  const isFollowing = state.followingHandles.has(u.handle) || u.is_following;
                  const btnLabel = isFollowing ? 'Following' : u.follows_me ? 'Follow back' : 'Follow';
                  return `
                    <div class="follow-user-item">
                      <div class="follow-user-left">
                        <span class="post-avatar-link" data-open-profile="${escapeHtml(u.handle)}">${renderAvatar(u, 'avatar-md')}</span>
                        <div class="follow-user-meta">
                          <div class="follow-user-name-row">
                            <span class="follow-user-name" data-open-profile="${escapeHtml(u.handle)}">${escapeHtml(u.name || u.handle)}${renderVerifiedBadge(u)}</span>
                            <span class="follow-user-handle">@${escapeHtml(u.handle)}</span>
                            ${u.follows_me ? '<span class="follow-badge">Follows you</span>' : ''}
                          </div>
                          ${u.bio ? `<p class="follow-user-bio">${escapeHtml(u.bio)}</p>` : ''}
                        </div>
                      </div>
                      ${
                        !isSelf
                          ? `<button type="button" class="${isFollowing ? 'btn-secondary' : 'btn-primary'} btn-sm" data-toggle-follow="${escapeHtml(u.handle)}">${btnLabel}</button>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')
            : `<div class="empty-state">
                <h3>${state.followTab === 'followers' ? 'No followers yet' : 'Not following anyone yet'}</h3>
                <p>${
                  state.followTab === 'followers'
                    ? 'When someone follows you, they will appear here.'
                    : 'Accounts you follow will appear here.'
                }</p>
              </div>`
        }
      </div>
    `;
  }

  // --- Direct Chat (Text + Shared Posts + Encrypted Images) ---
  const chatMediaBlobCache = new Map();
  const chatMediaInflight = new Map();

  async function resolveEncryptedChatMediaUrl(rawUrl) {
    if (!rawUrl || !String(rawUrl).startsWith('/api/chat/media/')) return rawUrl;
    if (chatMediaBlobCache.has(rawUrl)) return chatMediaBlobCache.get(rawUrl);
    if (chatMediaInflight.has(rawUrl)) return chatMediaInflight.get(rawUrl);

    const p = (async () => {
      try {
        const res = await fetch(`${CONFIG.WORKER_URL}${rawUrl}`, {
          headers: state.token ? { Authorization: `Bearer ${state.token}` } : {},
        });
        if (!res.ok) return '';
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        chatMediaBlobCache.set(rawUrl, blobUrl);
        return blobUrl;
      } catch {
        return '';
      } finally {
        chatMediaInflight.delete(rawUrl);
      }
    })();
    chatMediaInflight.set(rawUrl, p);
    return p;
  }

  function hydrateChatEncryptedImages(container) {
    if (!container) return;
    container.querySelectorAll('img[data-chat-enc-src]').forEach(async (img) => {
      const rawUrl = img.getAttribute('data-chat-enc-src');
      if (!rawUrl) return;
      const resolved = await resolveEncryptedChatMediaUrl(rawUrl);
      if (resolved && document.body.contains(img)) {
        img.addEventListener('load', () => {
          const list = document.getElementById('chatMessagesList');
          if (list && (list.scrollHeight - list.scrollTop - list.clientHeight < 48 || Date.now() < (state.chatPinBottomUntil || 0))) {
            list.scrollTop = list.scrollHeight;
          }
        }, { once: true });
        img.src = resolved;
        img.removeAttribute('data-chat-enc-src');
        if (img.complete) {
          const list = document.getElementById('chatMessagesList');
          if (list && (list.scrollHeight - list.scrollTop - list.clientHeight < 48 || Date.now() < (state.chatPinBottomUntil || 0))) {
            list.scrollTop = list.scrollHeight;
          }
        }
      }
    });
  }

  function addChatPendingImages(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && f.type && f.type.startsWith('image/'));
    if (!files.length) return;
    const room = Math.max(0, 12 - state.chatPendingImages.length);
    const chosen = files.slice(0, room);
    for (const file of chosen) {
      state.chatPendingImages.push({
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (files.length > room) {
      showToast('Tối đa 12 ảnh mỗi tin nhắn.');
    }
    updateChatMediaPreviewBar();
  }

  function updateChatMediaPreviewBar() {
    const bar = document.getElementById('chatMediaPreviewBar');
    const sendBtn = document.getElementById('chatSendBtn');
    const input = document.getElementById('chatMessageInput');
    if (bar) {
      if (!state.chatPendingImages.length) {
        bar.hidden = true;
        bar.innerHTML = '';
      } else {
        bar.hidden = false;
        bar.innerHTML = state.chatPendingImages
          .map(
            (item, idx) => `
          <div class="chat-preview-thumb">
            <img src="${escapeHtml(item.previewUrl)}" alt="Preview" />
            <button type="button" class="chat-preview-remove" data-chat-remove-img="${idx}" aria-label="Remove image">×</button>
          </div>`
          )
          .join('');
        bar.querySelectorAll('[data-chat-remove-img]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = Number(btn.getAttribute('data-chat-remove-img'));
            const removed = state.chatPendingImages.splice(idx, 1)[0];
            if (removed && removed.previewUrl) {
              try { URL.revokeObjectURL(removed.previewUrl); } catch { /* ignore */ }
            }
            updateChatMediaPreviewBar();
          });
        });
      }
    }
    if (sendBtn && input) {
      sendBtn.disabled = (!input.value.trim() && state.chatPendingImages.length === 0) || state.chatSending;
    }
  }

  async function openChatMiniCamera(toHandle) {
    if (!toHandle || !requireAuth()) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const fallbackInput = document.createElement('input');
      fallbackInput.type = 'file';
      fallbackInput.accept = 'image/*';
      fallbackInput.capture = 'environment';
      fallbackInput.onchange = () => {
        const f = fallbackInput.files && fallbackInput.files[0];
        if (f) {
          sendChatMessage(toHandle, '', '', [{ file: f, previewUrl: URL.createObjectURL(f) }]);
        }
      };
      fallbackInput.click();
      return;
    }

    let facingMode = 'environment';
    let stream = null;

    let backdrop = document.getElementById('chatMiniCamBackdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'chatMiniCamBackdrop';
      backdrop.className = 'chat-mini-cam-backdrop';
      backdrop.innerHTML = `
        <div class="chat-mini-cam-card" id="chatMiniCamCard">
          <video class="chat-mini-cam-video" id="chatMiniCamVideo" autoplay playsinline muted></video>
          <div class="chat-mini-cam-top">
            <button type="button" class="chat-mini-cam-icon" id="chatMiniCamClose" aria-label="Close camera">×</button>
            <button type="button" class="chat-mini-cam-icon" id="chatMiniCamFlip" aria-label="Switch camera" title="Đổi camera">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5l2-2h4l2 2h3a2 2 0 0 1 2 2v4"/><path d="m17 17 2 2 2-2"/><path d="M19 19v-6"/><path d="m15 15-2-2-2 2"/><path d="M13 13v6"/></svg>
            </button>
          </div>
          <div class="chat-mini-cam-bottom">
            <button type="button" class="chat-mini-shutter" id="chatMiniCamShutter" aria-label="Capture and send">
              <span class="chat-mini-shutter-inner"></span>
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);
    }

    const card = document.getElementById('chatMiniCamCard');
    const video = document.getElementById('chatMiniCamVideo');
    const closeBtn = document.getElementById('chatMiniCamClose');
    const flipBtn = document.getElementById('chatMiniCamFlip');
    const shutterBtn = document.getElementById('chatMiniCamShutter');

    const stopCamStream = () => {
      if (stream) {
        stream.getTracks().forEach((t) => {
          try { t.stop(); } catch { /* ignore */ }
        });
        stream = null;
      }
      if (video) video.srcObject = null;
    };

    const closeMiniCam = () => {
      stopCamStream();
      backdrop.hidden = true;
    };

    const startCamStream = async () => {
      stopCamStream();
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode },
          audio: false,
        });
      } catch {
        facingMode = 'user';
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      if (card) card.classList.toggle('is-mirrored', facingMode === 'user');
      if (video) {
        video.srcObject = stream;
        video.play().catch(() => null);
      }
    };

    backdrop.hidden = false;
    try {
      await startCamStream();
    } catch {
      closeMiniCam();
      showToast('Không thể mở camera.');
      return;
    }

    closeBtn.onclick = closeMiniCam;
    backdrop.onclick = (e) => {
      if (e.target === backdrop) closeMiniCam();
    };
    flipBtn.onclick = async () => {
      facingMode = facingMode === 'environment' ? 'user' : 'environment';
      try {
        await startCamStream();
      } catch {
        showToast('Không thể đổi camera.');
      }
    };
    shutterBtn.onclick = () => {
      if (!video || !video.videoWidth || !video.videoHeight) return;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (facingMode === 'user') {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      closeMiniCam();
      canvas.toBlob(
        (blob) => {
          if (!blob) return;
          const file = new File([blob], `orbit-cam-${Date.now()}.jpg`, { type: 'image/jpeg' });
          const previewUrl = URL.createObjectURL(blob);
          sendChatMessage(toHandle, '', '', [{ file, previewUrl }]);
        },
        'image/jpeg',
        0.92
      );
    };
  }

  function syncChatViewport() {
    const vv = window.visualViewport;
    const h = vv ? vv.height : window.innerHeight;
    const top = vv ? vv.offsetTop : 0;
    document.documentElement.style.setProperty('--chat-vh', `${Math.round(h)}px`);
    document.documentElement.style.setProperty('--chat-top', `${Math.round(top)}px`);
  }

  function scrollChatToBottom(force = true, smooth = false) {
    const apply = () => {
      const list = document.getElementById('chatMessagesList');
      if (!list) return;
      const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 64;
      if (force || nearBottom || Date.now() < (state.chatPinBottomUntil || 0)) {
        if (smooth && typeof list.scrollTo === 'function') {
          list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
        } else {
          list.scrollTop = list.scrollHeight;
        }
      }
    };
    apply();
    if (force) requestAnimationFrame(apply);
  }

  async function loadChatThreads() {
    if (!state.token) {
      state.chatThreads = [];
      state.chatUnreadCount = 0;
      state.chatLoading = false;
      updateChatBadges();
      if (state.view === 'chat') renderChatView();
      return;
    }
    state.chatLoading = true;
    const isInbox = state.view === 'chat' && !state.chatActiveHandle && !state.chatActiveGroupId;
    if (isInbox) renderChatView();
    try {
      const [threadsRes, groupsRes, usersRes] = await Promise.allSettled([
        apiFetch('/api/chat/threads'),
        apiFetch('/api/groups', { silent: true }),
        apiFetch(`/api/chat/users?q=${encodeURIComponent(state.chatUserSearchQuery || '')}`, { silent: true }),
      ]);
      state.workerOnline = true;
      const dmThreads = threadsRes.status === 'fulfilled' && Array.isArray(threadsRes.value?.threads)
        ? threadsRes.value.threads
        : [];
      const grpThreads = groupsRes.status === 'fulfilled' && Array.isArray(groupsRes.value?.groups)
        ? groupsRes.value.groups
        : [];
      const merged = [...dmThreads, ...grpThreads].sort(
        (a, b) =>
          (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0) ||
          Number(b.last_message?.created_at || 0) - Number(a.last_message?.created_at || 0)
      );
      state.chatThreads = merged;
      state.chatUnreadCount = merged
        .filter((t) => !t.is_archived)
        .reduce((sum, t) => sum + Number(t.unread_count || 0), 0);
      state.chatPickerUsers =
        usersRes.status === 'fulfilled' && Array.isArray(usersRes.value?.users) ? usersRes.value.users : [];
      updateChatBadges();
    } catch {
      // Keep existing threads
    } finally {
      state.chatLoading = false;
      if (state.view === 'chat' && !state.chatActiveHandle && !state.chatActiveGroupId) renderChatView();
    }
  }

  async function loadGroupChat(groupId, { silent = false } = {}) {
    if (!state.token || !groupId) return;
    if (!silent) {
      state.chatLoading = true;
      state.chatLoadingMore = false;
      state.chatHasMore = false;
      state.chatMessages = [];
      state.chatActiveGroup = state.chatThreads.find((t) => t.is_group && t.group?.id === groupId)?.group || {
        id: groupId,
        name: 'Nhóm chat',
        avatar_url: '',
        member_count: 1,
        my_role: 'member',
      };
      state.chatGroupMembers = [];
      if (state.view === 'chat') renderChatView();
    }
    try {
      const [detailRes, msgRes] = await Promise.all([
        apiFetch(`/api/groups/${encodeURIComponent(groupId)}`, { silent: true }),
        apiFetch(`/api/groups/${encodeURIComponent(groupId)}/messages?limit=30`, { silent: true }),
      ]);
      state.workerOnline = true;
      if (detailRes && detailRes.group) state.chatActiveGroup = detailRes.group;
      if (detailRes && Array.isArray(detailRes.members)) state.chatGroupMembers = detailRes.members;
      if (msgRes && Array.isArray(msgRes.messages)) {
        state.chatMessages = msgRes.messages;
        state.chatHasMore = Boolean(msgRes.has_more);
      }
      state.chatThreads = state.chatThreads.map((t) =>
        t.is_group && t.group?.id === groupId ? { ...t, unread_count: 0, group: state.chatActiveGroup } : t
      );
      state.chatUnreadCount = state.chatThreads
        .filter((t) => !t.is_archived)
        .reduce((sum, t) => sum + Number(t.unread_count || 0), 0);
      updateChatBadges();
    } catch (err) {
      if (!silent) showToast(err.message || 'Không thể tải nhóm chat.');
    } finally {
      state.chatLoading = false;
      if (state.view === 'chat' && state.chatActiveGroupId === groupId) {
        renderChatView();
        if (!silent) scrollChatToBottom(true);
      }
    }
  }

  async function loadOlderGroupMessages() {
    const groupId = state.chatActiveGroupId;
    if (!state.token || !groupId || !state.chatHasMore || state.chatLoadingMore || state.chatLoading) return;
    const oldest = state.chatMessages[0];
    if (!oldest || !oldest.created_at) return;
    const list = document.getElementById('chatMessagesList');
    const prevScrollHeight = list ? list.scrollHeight : 0;
    const prevScrollTop = list ? list.scrollTop : 0;
    state.chatLoadingMore = true;
    renderChatView();
    try {
      const data = await apiFetch(
        `/api/groups/${encodeURIComponent(groupId)}/messages?limit=30&before=${encodeURIComponent(oldest.created_at)}`,
        { silent: true }
      );
      const older = Array.isArray(data.messages) ? data.messages : [];
      const existingIds = new Set(state.chatMessages.map((m) => m.id));
      state.chatMessages = [...older.filter((m) => !existingIds.has(m.id)), ...state.chatMessages];
      state.chatHasMore = Boolean(data.has_more);
    } catch {
      // keep existing
    } finally {
      state.chatLoadingMore = false;
      if (state.view === 'chat' && state.chatActiveGroupId === groupId) {
        renderChatView();
        const nextList = document.getElementById('chatMessagesList');
        if (nextList) nextList.scrollTop = Math.max(0, nextList.scrollHeight - prevScrollHeight + prevScrollTop);
      }
    }
  }

  async function loadChatMessages(handle) {
    if (!state.token || !handle) {
      state.chatMessages = [];
      state.chatHasMore = false;
      state.chatLoadingMore = false;
      state.chatActivePartner = null;
      state.chatLoading = false;
      if (state.view === 'chat') renderChatView();
      return;
    }
    state.chatLoading = true;
    state.chatLoadingMore = false;
    state.chatHasMore = false;
    state.chatMessages = [];
    state.chatActiveStreak = null;
    state.chatActivePartner = { handle, name: handle, avatar_url: '' };
    if (state.view === 'chat') renderChatView();
    try {
      const data = await apiFetch(`/api/chat/messages/${encodeURIComponent(handle)}?limit=20`);
      state.workerOnline = true;
      if (data.partner) state.chatActivePartner = data.partner;
      if (data.streak) state.chatActiveStreak = data.streak;
      state.chatMessages = Array.isArray(data.messages) ? data.messages : [];
      state.chatHasMore = Boolean(data.has_more);
      // Recalculate unread count after marking this thread read
      state.chatThreads = state.chatThreads.map((t) =>
        t.user.handle.toLowerCase() === handle.toLowerCase() ? { ...t, unread_count: 0 } : t
      );
      state.chatUnreadCount = state.chatThreads.reduce((sum, t) => sum + (t.unread_count || 0), 0);
      updateChatBadges();
      dismissChatPushNotifications(handle);
    } catch (err) {
      showToast(err.message || 'Could not load chat.');
    } finally {
      state.chatLoading = false;
      state.chatPinBottomUntil = Date.now() + 2200;
      if (state.view === 'chat') {
        renderChatView();
        scrollChatToBottom(true, false);
      }
    }
  }

  async function loadOlderChatMessages() {
    const handle = state.chatActiveHandle;
    if (!state.token || !handle || !state.chatHasMore || state.chatLoadingMore || state.chatLoading) return;
    const oldest = state.chatMessages[0];
    if (!oldest || !oldest.created_at) return;

    const list = document.getElementById('chatMessagesList');
    const prevScrollHeight = list ? list.scrollHeight : 0;
    const prevScrollTop = list ? list.scrollTop : 0;

    state.chatLoadingMore = true;
    renderChatView();
    try {
      const data = await apiFetch(
        `/api/chat/messages/${encodeURIComponent(handle)}?limit=20&before=${encodeURIComponent(oldest.created_at)}`,
        { silent: true }
      );
      const older = Array.isArray(data.messages) ? data.messages : [];
      const existingIds = new Set(state.chatMessages.map((m) => m.id));
      const freshOlder = older.filter((m) => !existingIds.has(m.id));
      state.chatMessages = [...freshOlder, ...state.chatMessages];
      state.chatHasMore = Boolean(data.has_more);
    } catch {
      // Keep current messages on transient error
    } finally {
      state.chatLoadingMore = false;
      if (state.view === 'chat' && state.chatActiveHandle === handle) {
        renderChatView();
        const nextList = document.getElementById('chatMessagesList');
        if (nextList) {
          nextList.scrollTop = Math.max(0, nextList.scrollHeight - prevScrollHeight + prevScrollTop);
        }
      }
    }
  }

  async function sendChatMessage(toHandle, content, sharedPostId = '', mediaItems = [], replyTo = null) {
    const cleanText = String(content || '').trim();
    const images = Array.isArray(mediaItems) ? mediaItems : [];
    const activeGroupId = state.chatActiveGroupId && (!toHandle || toHandle === `__group__:${state.chatActiveGroupId}`)
      ? state.chatActiveGroupId
      : null;
    if ((!cleanText && !sharedPostId && !images.length) || (!toHandle && !activeGroupId) || state.chatSending) return;
    if (!requireAuth()) return;

    const reply = replyTo || state.chatReplyingTo;
    state.chatReplyingTo = null;
    updateChatReplyPreviewBar();

    state.chatSending = true;
    const clientMsgId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimisticMsg = {
      id: clientMsgId,
      content: cleanText,
      shared_post_id: sharedPostId,
      shared_post: null,
      media_urls: images.map((i) => i.previewUrl),
      reply_to_id: reply ? reply.id : '',
      reply_to_preview: reply ? reply.preview : '',
      reply_to_sender: reply ? reply.sender : '',
      reply_to_media: reply ? (reply.mediaUrl || '') : '',
      is_pinned: false,
      is_deleted: false,
      _sending: true,
      is_delivered: false,
      is_read: false,
      likes_count: 0,
      liked_by_me: false,
      is_mine: true,
      created_at: Date.now(),
    };
    state.chatMessages = [...state.chatMessages, optimisticMsg];
    renderChatView();
    scrollChatToBottom(true);

    try {
      let uploadedUrls = [];
      if (images.length) {
        uploadedUrls = await Promise.all(
          images.map(async (item) => {
            const compressed = await compressImageUnder200KB(item.file);
            const fd = new FormData();
            fd.append('file', compressed);
            if (!activeGroupId) fd.append('to_handle', toHandle);
            else fd.append('folder', 'orbit');
            const upRes = await apiFetch(activeGroupId ? '/api/media/upload' : '/api/chat/media/upload', {
              method: 'POST',
              body: fd,
              silent: true,
            });
            if (!upRes || !upRes.url) throw new Error('Image upload failed');
            if (item.previewUrl && !activeGroupId) {
              chatMediaBlobCache.set(upRes.url, item.previewUrl);
            }
            return upRes.url;
          })
        );
      }

      const endpoint = activeGroupId
        ? `/api/groups/${encodeURIComponent(activeGroupId)}/messages`
        : '/api/chat/messages';
      const payloadBody = activeGroupId
        ? {
            content: cleanText,
            shared_post_id: sharedPostId,
            media_urls: uploadedUrls,
            reply_to_id: reply ? reply.id : '',
            reply_to_preview: reply ? reply.preview : '',
            reply_to_sender: reply ? reply.sender : '',
          }
        : {
            client_id: clientMsgId,
            to_handle: toHandle,
            content: cleanText,
            shared_post_id: sharedPostId,
            media_urls: uploadedUrls,
            reply_to_id: reply ? reply.id : '',
            reply_to_preview: reply ? reply.preview : '',
            reply_to_sender: reply ? reply.sender : '',
          };

      const res = await apiFetch(endpoint, {
        method: 'POST',
        silent: true,
        body: JSON.stringify(payloadBody),
      });
      if (res && res.message) {
        const realId = res.message.id;
        const domNode = document.querySelector(`#chatMessagesList > [data-chat-msg-id="${CSS.escape(optimisticMsg.id)}"]`);
        if (domNode) domNode.setAttribute('data-chat-msg-id', realId);
        const alreadyUpgraded = state.chatMessages.some((m) => m.id === realId);
        if (alreadyUpgraded) {
          state.chatMessages = state.chatMessages
            .filter((m) => m.id !== optimisticMsg.id)
            .map((m) => (m.id === realId ? res.message : m));
        } else {
          state.chatMessages = state.chatMessages.map((m) => (m.id === optimisticMsg.id ? res.message : m));
        }
        if (res.milestone_message && !state.chatMessages.some((m) => m.id === res.milestone_message.id)) {
          state.chatMessages = [...state.chatMessages, res.milestone_message];
        }
        if (res.streak) {
          state.chatActiveStreak = res.streak;
          state.chatThreads = state.chatThreads.map((t) =>
            t.user && t.user.handle.toLowerCase() === toHandle.toLowerCase()
              ? { ...t, streak: res.streak }
              : t
          );
        }
      }
    } catch (err) {
      state.chatMessages = state.chatMessages.filter((m) => m.id !== optimisticMsg.id);
      showToast(err.message || 'Failed to send message');
    } finally {
      state.chatSending = false;
      if (state.view === 'chat') {
        renderChatView();
        scrollChatToBottom(false);
        updateChatMediaPreviewBar();
      }
    }
  }

  const CHAT_REACTIONS = ['❤️', '😂', '😮', '😢', '😡', '👍'];

  function closeChatReactionPopover() {
    document.getElementById('orbitChatReactionPopover')?.remove();
  }

  function openChatReactionPicker(anchorEl, msgId) {
    closeChatReactionPopover();
    const msg = state.chatMessages.find((m) => m.id === msgId);
    if (!msg || msg._sending || msg.is_deleted || !anchorEl) return;

    const pop = document.createElement('div');
    pop.id = 'orbitChatReactionPopover';
    pop.className = 'chat-reaction-popover';
    const current = msg.my_reaction || (msg.liked_by_me ? '❤️' : '');
    pop.innerHTML = CHAT_REACTIONS.map(
      (emoji) => `<button type="button" class="chat-reaction-emoji-btn ${current === emoji ? 'is-active' : ''}" data-pick-emoji="${emoji}" aria-label="React ${emoji}">${emoji}</button>`
    ).join('');
    document.body.appendChild(pop);

    const rect = anchorEl.getBoundingClientRect();
    const popW = pop.offsetWidth || 268;
    const popH = pop.offsetHeight || 52;
    const left = Math.max(10, Math.min(window.innerWidth - popW - 10, rect.left + rect.width / 2 - popW / 2));
    const top = rect.top - popH - 8 >= 12 ? rect.top - popH - 8 : Math.min(window.innerHeight - popH - 12, rect.bottom + 8);
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;

    pop.querySelectorAll('[data-pick-emoji]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const emoji = btn.getAttribute('data-pick-emoji') || '❤️';
        closeChatReactionPopover();
        toggleChatMessageLike(msgId, emoji);
      });
    });

    setTimeout(() => {
      const dismiss = (ev) => {
        if (!pop.contains(ev.target)) {
          closeChatReactionPopover();
          document.removeEventListener('pointerdown', dismiss, true);
        }
      };
      document.addEventListener('pointerdown', dismiss, true);
    }, 0);
  }

  async function toggleChatMessageLike(msgId, emoji = '❤️') {
    if (!msgId || String(msgId).startsWith('tmp-')) return;
    if (!requireAuth()) return;
    const target = state.chatMessages.find((m) => m.id === msgId);
    if (!target) return;

    const chosen = CHAT_REACTIONS.includes(emoji) ? emoji : '❤️';
    const prevLiked = Boolean(target.liked_by_me);
    const prevCount = Number(target.likes_count || 0);
    const prevReaction = target.my_reaction || (prevLiked ? '❤️' : '');
    const prevReactions = Array.isArray(target.reactions) ? target.reactions.map((r) => ({ ...r })) : [];

    // Optimistic update
    const nextMap = new Map(prevReactions.map((r) => [r.emoji, r.count]));
    if (prevReaction) {
      const c = (nextMap.get(prevReaction) || 1) - 1;
      if (c > 0) nextMap.set(prevReaction, c);
      else nextMap.delete(prevReaction);
    }
    if (prevReaction === chosen) {
      target.my_reaction = '';
      target.liked_by_me = false;
      target.likes_count = Math.max(0, prevCount - 1);
    } else {
      nextMap.set(chosen, (nextMap.get(chosen) || 0) + 1);
      target.my_reaction = chosen;
      target.liked_by_me = true;
      target.likes_count = prevReaction ? prevCount : prevCount + 1;
    }
    target.reactions = Array.from(nextMap.entries()).map(([e, count]) => ({ emoji: e, count }));
    if (state.view === 'chat') renderChatView();

    try {
      const reactEndpoint = state.chatActiveGroupId
        ? `/api/groups/${encodeURIComponent(state.chatActiveGroupId)}/messages/${encodeURIComponent(msgId)}/react`
        : `/api/chat/messages/${encodeURIComponent(msgId)}/like`;
      const res = await apiFetch(reactEndpoint, {
        method: 'POST',
        body: JSON.stringify({ emoji: chosen }),
        silent: true,
      });
      if (res && typeof res.likes_count === 'number') {
        target.likes_count = res.likes_count;
        target.liked_by_me = Boolean(res.liked_by_me);
        target.my_reaction = res.my_reaction || '';
        target.reactions = Array.isArray(res.reactions) ? res.reactions : [];
        if (state.view === 'chat') renderChatView();
      }
    } catch {
      target.liked_by_me = prevLiked;
      target.likes_count = prevCount;
      target.my_reaction = prevReaction;
      target.reactions = prevReactions;
      if (state.view === 'chat') renderChatView();
    }
  }

  async function toggleChatThreadPref(handle, action) {
    if (!handle || !requireAuth()) return;
    try {
      const res = await apiFetch(`/api/chat/threads/${encodeURIComponent(handle)}/${action}`, {
        method: 'POST',
        silent: true,
      });
      state.chatThreads = state.chatThreads
        .map((t) =>
          t.user && t.user.handle.toLowerCase() === handle.toLowerCase()
            ? { ...t, is_pinned: Boolean(res.is_pinned), is_archived: Boolean(res.is_archived) }
            : t
        )
        .sort(
          (a, b) =>
            (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0) ||
            Number(b.last_message?.created_at || 0) - Number(a.last_message?.created_at || 0)
        );
      state.chatUnreadCount = state.chatThreads
        .filter((t) => !t.is_archived)
        .reduce((sum, t) => sum + (t.unread_count || 0), 0);
      updateChatBadges();
      if (state.view === 'chat' && !state.chatActiveHandle) renderChatView();
      if (action === 'pin') {
        showToast(res.is_pinned ? 'Đã ghim đoạn chat.' : 'Đã bỏ ghim đoạn chat.');
      } else if (action === 'archive') {
        showToast(res.is_archived ? 'Đã chuyển vào Lưu trữ.' : 'Đã bỏ lưu trữ đoạn chat.');
      }
    } catch (err) {
      showToast(err.message || 'Không thể cập nhật đoạn chat.');
    }
  }

  const STREAK_CARD_PREFIX = '__ORBIT_STREAK_MILESTONE__:';
  const streakCardBlobCache = new Map();

  function getChatStreakTier(days) {
    const d = Number(days || 0);
    if (d >= 50) return { level: 5, cls: 'tier-5', c1: '#f59e0b', c2: '#ec4899', c3: '#8b5cf6' };
    if (d >= 20) return { level: 4, cls: 'tier-4', c1: '#10b981', c2: '#06b6d4', c3: '#3b82f6' };
    if (d >= 10) return { level: 3, cls: 'tier-3', c1: '#8b5cf6', c2: '#3b82f6', c3: '#38bdf8' };
    if (d >= 5) return { level: 2, cls: 'tier-2', c1: '#fb7185', c2: '#fc8424', c3: '#fbbf24' };
    return { level: 1, cls: 'tier-1', c1: '#fc8424', c2: '#fb923c', c3: '#fdba74' };
  }

  function getStreakFlameSvg(tier, size = 12) {
    const gid = `orbitFlameG${tier.level}`;
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" style="display:block;flex-shrink:0;">
      <defs>
        <linearGradient id="${gid}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${tier.c1}" stop-opacity="0.92"/>
          <stop offset="100%" stop-color="${tier.c2}" stop-opacity="0.82"/>
        </linearGradient>
      </defs>
      <path d="M12.6 2.6c.4 2.7-1.1 4.6-2.8 6.2-1.6 1.5-3.2 3.1-3.2 5.6 0 3.2 2.4 5.8 5.4 5.8s5.4-2.5 5.4-5.7c0-2.5-1.3-4.6-2.8-6.2-.2 1.4-.9 2.3-1.8 2.8.5-2.6.6-5.4-.2-8.5Z" fill="url(#${gid})"/>
      <path d="M12 11.8c-1.4 1.2-2.2 2.4-2.2 3.8 0 1.4 1 2.5 2.2 2.5s2.2-1.1 2.2-2.5c0-1.3-.7-2.4-2.2-3.8Z" fill="#ffffff" fill-opacity="0.58"/>
    </svg>`;
  }

  function renderStreakAvatar(user, streak, sizeClass = 'avatar-md') {
    const days = Number(streak?.days || 0);
    if (days < 1) return renderAvatar(user, sizeClass);
    const tier = getChatStreakTier(days);
    return `
      <div class="streak-ring-wrap ${tier.cls}" title="Chuỗi ${days} ngày nhắn tin liên tiếp">
        ${renderAvatar(user, sizeClass)}
        <span class="streak-ring-icon" aria-hidden="true">${getStreakFlameSvg(tier, 11)}</span>
      </div>
    `;
  }

  function renderStreakBadge(streak, clickable = false) {
    const days = Number(streak?.days || 0);
    if (days < 1) return '';
    const tier = getChatStreakTier(days);
    const tag = clickable ? 'button type="button" id="chatHeaderStreakBtn"' : 'span';
    const closeTag = clickable ? '</button>' : '</span>';
    return `<${tag} class="streak-pill ${tier.cls}" title="Chuỗi ${days} ngày liên tiếp">${getStreakFlameSvg(tier, 10)}<span>${days}</span>${closeTag}`;
  }

  function parseStreakMilestoneMessage(m) {
    if (!m || typeof m.content !== 'string' || !m.content.startsWith(STREAK_CARD_PREFIX)) return null;
    try {
      return JSON.parse(m.content.slice(STREAK_CARD_PREFIX.length));
    } catch {
      return null;
    }
  }

  const STREAK_DAILY_PALETTES = [
    { c1: '#fc8424', c2: '#fb923c', c3: '#f43f5e', bg: '#fff5eb' }, // Day 1: Sunset Tangerine
    { c1: '#f43f5e', c2: '#ec4899', c3: '#f97316', bg: '#fff1f5' }, // Day 2: Rose Berry
    { c1: '#8b5cf6', c2: '#a855f7', c3: '#3b82f6', bg: '#f5f3ff' }, // Day 3: Violet Aurora
    { c1: '#06b6d4', c2: '#0ea5e9', c3: '#3b82f6', bg: '#ecfeff' }, // Day 4: Ocean Cyan
    { c1: '#10b981', c2: '#14b8a6', c3: '#06b6d4', bg: '#ecfdf5' }, // Day 5: Emerald Mint
    { c1: '#f59e0b', c2: '#f97316', c3: '#eab308', bg: '#fffbeb' }, // Day 6: Golden Amber
    { c1: '#6366f1', c2: '#8b5cf6', c3: '#ec4899', bg: '#eef2ff' }, // Day 7: Electric Indigo
    { c1: '#fb7185', c2: '#f472b6', c3: '#fb923c', bg: '#fff1f2' }, // Day 8: Coral Pink
    { c1: '#0d9488', c2: '#06b6d4', c3: '#10b981', bg: '#f0fdfa' }, // Day 9: Tropical Teal
    { c1: '#d946ef', c2: '#a855f7', c3: '#f43f5e', bg: '#fdf4ff' }, // Day 10: Magenta Prism
    { c1: '#3b82f6', c2: '#38bdf8', c3: '#6366f1', bg: '#eff6ff' }, // Day 11: Sky Azure
    { c1: '#ef4444', c2: '#f97316', c3: '#ec4899', bg: '#fef2f2' }, // Day 12: Crimson Flame
  ];

  async function ensureStreakMilestoneCardEntry(msg) {
    const meta = parseStreakMilestoneMessage(msg);
    if (!meta) return null;

    const days = Math.max(1, Number(meta.days || 1));
    const palette = STREAK_DAILY_PALETTES[(days - 1) % STREAK_DAILY_PALETTES.length];
    const handles = Array.isArray(meta.handles) ? meta.handles : ['user1', 'user2'];
    const rawNames = Array.isArray(meta.names) ? meta.names : handles;

    const resolveDisplayName = (idx) => {
      const h = String(handles[idx] || '').toLowerCase();
      if (h && state.user && String(state.user.handle || '').toLowerCase() === h && state.user.name) {
        return state.user.name;
      }
      if (
        h &&
        state.activeChatPartner &&
        String(state.activeChatPartner.handle || '').toLowerCase() === h &&
        state.activeChatPartner.name
      ) {
        return state.activeChatPartner.name;
      }
      const threadMatch = h
        ? (state.chatThreads || []).find((t) => String((t.user || t.partner)?.handle || '').toLowerCase() === h)
        : null;
      const threadUser = threadMatch && (threadMatch.user || threadMatch.partner);
      if (threadUser && threadUser.name) return threadUser.name;
      return rawNames[idx] || handles[idx] || `User ${idx + 1}`;
    };

    const name1 = String(resolveDisplayName(0)).trim();
    const name2 = String(resolveDisplayName(1)).trim();
    const handle1 = `@${String(handles[0] || '').replace(/^@+/, '')}`;
    const handle2 = `@${String(handles[1] || '').replace(/^@+/, '')}`;

    const cacheKey = `${msg.id}|${days}|${name1}|${name2}|${handle1}|${handle2}`;
    const cached = streakCardBlobCache.get(cacheKey);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');

    // Vibrant pearl + daily tinted aurora background
    const bgGrad = ctx.createLinearGradient(0, 0, 1080, 1080);
    bgGrad.addColorStop(0, '#ffffff');
    bgGrad.addColorStop(0.55, palette.bg);
    bgGrad.addColorStop(1, '#ffffff');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1080, 1080);

    const drawOrb = (ox, oy, rad, hex, alpha) => {
      const g = ctx.createRadialGradient(ox, oy, 20, ox, oy, rad);
      g.addColorStop(0, `${hex}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1080, 1080);
    };
    drawOrb(190, 200, 520, palette.c1, 0.30);
    drawOrb(890, 240, 480, palette.c2, 0.28);
    drawOrb(260, 880, 460, palette.c3, 0.24);
    drawOrb(840, 840, 500, palette.c1, 0.20);

    // Main frosted glassmorphism card
    ctx.save();
    ctx.shadowColor = `${palette.c1}26`;
    ctx.shadowBlur = 64;
    ctx.shadowOffsetY = 22;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.80)';
    ctx.beginPath();
    ctx.roundRect(78, 78, 924, 924, 68);
    ctx.fill();
    ctx.restore();

    // Iridescent glass border
    const borderGrad = ctx.createLinearGradient(78, 78, 1002, 1002);
    borderGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    borderGrad.addColorStop(0.5, `${palette.c2}55`);
    borderGrad.addColorStop(1, 'rgba(255, 255, 255, 0.95)');
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(78, 78, 924, 924, 68);
    ctx.stroke();

    // Top specular glass highlight
    const sheen = ctx.createLinearGradient(78, 78, 1002, 480);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.roundRect(78, 78, 924, 430, [68, 68, 0, 0]);
    ctx.fill();

    // Subtle 4-point sparkles
    const drawSparkle = (sx, sy, size, color) => {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.quadraticCurveTo(0, 0, size, 0);
      ctx.quadraticCurveTo(0, 0, 0, size);
      ctx.quadraticCurveTo(0, 0, -size, 0);
      ctx.quadraticCurveTo(0, 0, 0, -size);
      ctx.fill();
      ctx.restore();
    };
    drawSparkle(206, 232, 16, `${palette.c1}88`);
    drawSparkle(874, 268, 13, `${palette.c2}88`);
    drawSparkle(846, 515, 11, `${palette.c3}77`);
    drawSparkle(218, 505, 10, `${palette.c2}77`);

    // Header pill badge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.strokeStyle = `${palette.c1}33`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(338, 138, 404, 54, 27);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.c1;
    ctx.font = '800 22px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SPAC2 ORBIT · STREAK', 540, 173);

    // Soft translucent vector flame + dynamic centered day count
    const drawSoftFlame = (fx, fy, scale) => {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(scale, scale);
      const fg = ctx.createLinearGradient(-12, -20, 14, 20);
      fg.addColorStop(0, palette.c1);
      fg.addColorStop(0.55, palette.c2);
      fg.addColorStop(1, palette.c3);
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(1.5, -18);
      ctx.bezierCurveTo(3, -10, -2, -6, -7, -2);
      ctx.bezierCurveTo(-13, 3, -14, 13, -6, 17);
      ctx.bezierCurveTo(-1, 19.5, 6, 19.5, 10, 16);
      ctx.bezierCurveTo(16, 10, 14, 0, 7, -6);
      ctx.bezierCurveTo(6.5, -2, 4, 0, 2, 1);
      ctx.bezierCurveTo(4, -6, 4, -12, 1.5, -18);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = 0.68;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.bezierCurveTo(-5, 6, -5, 14, 0, 15.5);
      ctx.bezierCurveTo(5, 14, 5, 6, 0, 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const daysText = String(days);
    ctx.font = '900 176px Inter, system-ui, sans-serif';
    const numWidth = ctx.measureText(daysText).width;
    const flameGap = 24;
    const flameWidth = 66;
    const totalHeroWidth = flameWidth + flameGap + numWidth;
    const heroStartX = (1080 - totalHeroWidth) / 2;

    drawSoftFlame(heroStartX + flameWidth / 2, 344, 3.0);

    const numGrad = ctx.createLinearGradient(heroStartX, 240, heroStartX + totalHeroWidth, 430);
    numGrad.addColorStop(0, palette.c1);
    numGrad.addColorStop(0.55, palette.c2);
    numGrad.addColorStop(1, palette.c3);
    ctx.save();
    ctx.shadowColor = `${palette.c1}33`;
    ctx.shadowBlur = 24;
    ctx.fillStyle = numGrad;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(daysText, heroStartX + flameWidth + flameGap, 405);
    ctx.restore();

    ctx.fillStyle = '#0f172a';
    ctx.font = '800 38px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NGÀY NHẮN TIN LIÊN TIẾP', 540, 488);

    // Dual paired Name + @username glass cards (no heavy avatar images)
    const clipText = (txt, maxW) => {
      let s = String(txt || '');
      if (ctx.measureText(s).width <= maxW) return s;
      while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) {
        s = s.slice(0, -1);
      }
      return `${s}…`;
    };

    const drawUserPillCard = (x, y, w, h, displayName, handleText, accentColor) => {
      ctx.save();
      ctx.shadowColor = `${accentColor}1f`;
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 34);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = `${accentColor}44`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 34);
      ctx.stroke();

      // Subtle top accent bar
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.roundRect(x + w / 2 - 34, y + 20, 68, 6, 3);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#0f172a';
      ctx.font = '800 31px Inter, system-ui, sans-serif';
      ctx.fillText(clipText(displayName, w - 44), x + w / 2, y + 86);

      ctx.fillStyle = accentColor;
      ctx.font = '700 23px Inter, system-ui, sans-serif';
      ctx.fillText(clipText(handleText, w - 44), x + w / 2, y + 130);
    };

    drawUserPillCard(124, 566, 382, 178, name1, handle1, palette.c1);
    drawUserPillCard(574, 566, 382, 178, name2, handle2, palette.c2);

    // Glowing center crest connecting both names
    ctx.save();
    ctx.shadowColor = `${palette.c2}44`;
    ctx.shadowBlur = 20;
    const badgeGrad = ctx.createLinearGradient(512, 627, 568, 683);
    badgeGrad.addColorStop(0, palette.c1);
    badgeGrad.addColorStop(1, palette.c2);
    ctx.fillStyle = badgeGrad;
    ctx.beginPath();
    ctx.arc(540, 655, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(540, 655, 30, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦', 540, 656);
    ctx.textBaseline = 'alphabetic';

    const dateStr = new Date(Number(meta.ts || Date.now())).toLocaleDateString('vi-VN');
    ctx.fillStyle = '#64748b';
    ctx.font = '600 24px Inter, system-ui, sans-serif';
    ctx.fillText(`${dateStr}  ·  orbit.spac2.com`, 540, 916);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 0.95));
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    const entry = { blob, url, meta };
    streakCardBlobCache.set(cacheKey, entry);
    return entry;
  }

  function hydrateStreakMilestoneCards(container) {
    if (!container) return;
    container.querySelectorAll('img[data-streak-card-id]').forEach(async (img) => {
      const mid = img.getAttribute('data-streak-card-id');
      const msg = state.chatMessages.find((m) => m.id === mid);
      if (!msg) return;
      const entry = await ensureStreakMilestoneCardEntry(msg);
      if (entry && document.body.contains(img)) {
        img.src = entry.url;
        img.removeAttribute('data-streak-card-id');
      }
    });
  }

  const ORBIT_BADGE_STICKERS = [
    { id: 'ok', label: 'OK!', c1: '#fc8424', c2: '#f97316', rot: -4 },
    { id: 'love', label: 'LOVE ♥', c1: '#f43f5e', c2: '#e11d48', rot: 3 },
    { id: 'haha', label: 'HAHA!', c1: '#f59e0b', c2: '#ea580c', rot: -3 },
    { id: 'chill', label: 'CHILL~', c1: '#06b6d4', c2: '#0284c7', rot: 2 },
    { id: 'fire', label: 'CHÁY 🔥', c1: '#fb7185', c2: '#fc8424', rot: -5 },
    { id: 'miss', label: 'MISS U', c1: '#a855f7', c2: '#ec4899', rot: 4 },
    { id: 'gg', label: 'GG ✨', c1: '#10b981', c2: '#059669', rot: -2 },
    { id: 'hi', label: 'HI!! 👋', c1: '#3b82f6', c2: '#6366f1', rot: 5 },
    { id: 'nooo', label: 'NOOO 😭', c1: '#64748b', c2: '#475569', rot: -3 },
    { id: 'yay', label: 'YAY! 🎉', c1: '#ec4899', c2: '#f59e0b', rot: 3 },
    { id: 'sleep', label: 'NGỦ NGON', c1: '#6366f1', c2: '#4338ca', rot: -2 },
    { id: 'fight', label: 'CỐ LÊN 💪', c1: '#f97316', c2: '#dc2626', rot: 4 },
  ];

  const ORBIT_STICKER_PACKS = [
    { id: 'orbit', label: 'Orbit 3D', type: 'svg', items: ORBIT_BADGE_STICKERS },
    {
      id: 'mood',
      label: 'Cảm xúc',
      type: 'emoji',
      items: ['😂', '🥰', '🥺', '😭', '😡', '🤩', '🥳', '🤯', '😴', '🤔', '🫡', '🫶', '❤️‍🔥', '✨', '💯', '🙌', '🤝', '👏'],
    },
    {
      id: 'pets',
      label: 'Thú cưng',
      type: 'emoji',
      items: ['🐱', '🐶', '🐰', '🐻', '🐼', '🦊', '🐸', '🐥', '🐧', '🦋', '🐝', '🦄', '🐢', '🐙'],
    },
    {
      id: 'life',
      label: 'Đời sống',
      type: 'emoji',
      items: ['🧋', '☕', '🍕', '🍰', '🍓', '🍜', '🎮', '🎧', '🎸', '🎁', '🎈', '🎉', '🚀', '🌈'],
    },
  ];

  function renderOrbitBadgeStickerSvg(stickerId, size = 116) {
    const item = ORBIT_BADGE_STICKERS.find((s) => s.id === stickerId);
    if (!item) return '';
    const gid = `stk-${item.id}`;
    return `<svg viewBox="0 0 180 86" width="${size}" height="${Math.round(size * 0.48)}" style="display:block;overflow:visible;filter:drop-shadow(0 6px 14px rgba(15,20,25,0.16));transform:rotate(${item.rot}deg);" aria-label="${escapeHtml(item.label)}">
      <defs>
        <linearGradient id="${gid}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${item.c1}"/>
          <stop offset="100%" stop-color="${item.c2}"/>
        </linearGradient>
      </defs>
      <rect x="6" y="8" width="168" height="68" rx="28" fill="#ffffff"/>
      <rect x="11" y="13" width="158" height="58" rx="23" fill="url(#${gid})"/>
      <text x="90" y="49" text-anchor="middle" fill="#ffffff" font-family="Inter,system-ui,sans-serif" font-size="24" font-weight="900" letter-spacing="0.5">${escapeHtml(item.label)}</text>
    </svg>`;
  }

  function isPureEmojiSticker(text) {
    const s = String(text || '').trim();
    if (!s || s.length > 24 || /[a-zA-Z0-9@#]/.test(s)) return 0;
    const stripped = s.replace(/\s+/g, '');
    if (!stripped) return 0;
    const segs = typeof Intl !== 'undefined' && Intl.Segmenter
      ? Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(stripped), (x) => x.segment)
      : Array.from(stripped);
    if (segs.length < 1 || segs.length > 3) return 0;
    const allEmoji = segs.every((g) => /\p{Extended_Pictographic}/u.test(g));
    return allEmoji ? segs.length : 0;
  }

  function getChatMessagePreview(m) {
    if (!m || m.is_deleted) return 'Tin nhắn đã bị xóa';
    const milestone = parseStreakMilestoneMessage(m);
    if (milestone) return `🔥 Đạt cột mốc chuỗi ${milestone.days} ngày nhắn tin!`;
    if (typeof m.content === 'string' && (m.content.startsWith('__ORBIT_STICKER__:') || m.content.startsWith('__ORBIT_STICKER_URL__:'))) return 'Sticker';
    if (m.content) return String(m.content).replace(/\s+/g, ' ').trim().slice(0, 120);
    if (Array.isArray(m.media_urls) && m.media_urls.length) {
      return m.media_urls.length > 1 ? `[${m.media_urls.length} ảnh]` : '[Hình ảnh]';
    }
    if (m.shared_post_id) return '[Bài viết được chia sẻ]';
    return 'Tin nhắn';
  }

  function buildChatThumbImgAttrs(rawUrl) {
    const safeRaw = sanitizeSafeUrl(rawUrl, { allowDataImage: true, allowBlob: true });
    if (!safeRaw) return '';
    const cached = chatMediaBlobCache.get(safeRaw);
    if (cached) return `src="${escapeHtml(cached)}"`;
    if (safeRaw.startsWith('/api/chat/media/')) {
      return `data-chat-enc-src="${escapeHtml(safeRaw)}" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"`;
    }
    return `src="${escapeHtml(safeRaw)}"`;
  }

  function getChatReplyMediaUrl(m) {
    if (!m) return '';
    if (m.reply_to_media) return m.reply_to_media;
    if (!m.reply_to_id) return '';
    const orig = state.chatMessages.find((x) => x.id === m.reply_to_id);
    return orig && Array.isArray(orig.media_urls) && orig.media_urls[0] ? orig.media_urls[0] : '';
  }

  function updateChatReplyPreviewBar() {
    const bar = document.getElementById('chatReplyPreviewBar');
    if (!bar) return;
    if (!state.chatReplyingTo) {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }
    const thumbAttrs = state.chatReplyingTo.mediaUrl ? buildChatThumbImgAttrs(state.chatReplyingTo.mediaUrl) : '';
    bar.hidden = false;
    bar.innerHTML = `
      ${thumbAttrs ? `<img class="chat-reply-preview-thumb" ${thumbAttrs} alt="Ảnh trả lời" />` : ''}
      <div class="chat-reply-preview-meta">
        <strong>Đang trả lời ${escapeHtml(state.chatReplyingTo.sender)}</strong>
        <span>${escapeHtml(state.chatReplyingTo.preview)}</span>
      </div>
      <button type="button" class="icon-btn" id="chatReplyCancelBtn" aria-label="Cancel reply">×</button>
    `;
    if (thumbAttrs) hydrateChatEncryptedImages(bar);
    document.getElementById('chatReplyCancelBtn')?.addEventListener('click', () => {
      state.chatReplyingTo = null;
      updateChatReplyPreviewBar();
    });
  }

  function setChatReplyTarget(m) {
    if (!m || m.is_deleted || m._sending) return;
    const partner = state.chatActivePartner || { name: state.chatActiveHandle, handle: state.chatActiveHandle };
    const senderLabel = m.is_mine ? (state.user ? state.user.name : 'Bạn') : (partner.name || partner.handle);
    state.chatReplyingTo = {
      id: m.id,
      sender: senderLabel,
      preview: getChatMessagePreview(m),
      mediaUrl: (Array.isArray(m.media_urls) && m.media_urls[0]) || '',
    };
    updateChatReplyPreviewBar();
    document.getElementById('chatMessageInput')?.focus({ preventScroll: true });
  }

  function scrollToChatMessageById(msgId) {
    if (!msgId) return;
    const row = document.querySelector(`.chat-msg-row[data-chat-msg-id="${CSS.escape(msgId)}"]`);
    if (!row) return;
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.classList.add('is-highlighted');
    setTimeout(() => row.classList.remove('is-highlighted'), 1600);
  }

  async function toggleChatMessagePin(msgId) {
    if (!msgId || String(msgId).startsWith('tmp-')) return;
    if (!requireAuth()) return;
    const target = state.chatMessages.find((m) => m.id === msgId);
    if (!target || target.is_deleted) return;
    const prevPinned = Boolean(target.is_pinned);
    target.is_pinned = !prevPinned;
    if (state.view === 'chat') renderChatView();
    try {
      const pinEndpoint = state.chatActiveGroupId
        ? `/api/groups/${encodeURIComponent(state.chatActiveGroupId)}/messages/${encodeURIComponent(msgId)}/pin`
        : `/api/chat/messages/${encodeURIComponent(msgId)}/pin`;
      const res = await apiFetch(pinEndpoint, {
        method: 'POST',
        silent: true,
      });
      if (res) {
        target.is_pinned = Boolean(res.is_pinned);
        if (state.view === 'chat') renderChatView();
      }
      showToast(target.is_pinned ? 'Đã ghim tin nhắn.' : 'Đã bỏ ghim tin nhắn.');
    } catch {
      target.is_pinned = prevPinned;
      if (state.view === 'chat') renderChatView();
    }
  }

  async function deleteChatMessage(msgId) {
    if (!msgId || String(msgId).startsWith('tmp-')) return;
    if (!requireAuth()) return;
    const target = state.chatMessages.find((m) => m.id === msgId);
    if (!target || target.is_deleted) return;
    const snapshot = { ...target };
    target.is_deleted = true;
    target.content = '';
    target.media_urls = [];
    target.shared_post_id = '';
    target.is_pinned = false;
    if (state.view === 'chat') renderChatView();
    try {
      const delEndpoint = state.chatActiveGroupId
        ? `/api/groups/${encodeURIComponent(state.chatActiveGroupId)}/messages/${encodeURIComponent(msgId)}`
        : `/api/chat/messages/${encodeURIComponent(msgId)}`;
      await apiFetch(delEndpoint, {
        method: 'DELETE',
        silent: true,
      });
      showToast('Đã xóa tin nhắn (tự giải phóng sau 7 ngày).');
    } catch (err) {
      Object.assign(target, snapshot);
      if (state.view === 'chat') renderChatView();
      showToast(err.message || 'Không thể xóa tin nhắn.');
    }
  }

  async function deleteChatThread(handle) {
    if (!handle || !requireAuth()) return;
    const ok = window.confirm(`Xóa toàn bộ cuộc trò chuyện với @${handle}? Toàn bộ tin nhắn và ảnh sẽ bị xóa vĩnh viễn.`);
    if (!ok) return;
    try {
      await apiFetch(`/api/chat/threads/${encodeURIComponent(handle)}`, { method: 'DELETE' });
      state.chatMessages = [];
      state.chatReplyingTo = null;
      state.chatThreads = state.chatThreads.filter((t) => t.user.handle.toLowerCase() !== handle.toLowerCase());
      showToast('Đã xóa toàn bộ đoạn chat và ảnh.');
      navigate('chat', { chatHandle: null });
    } catch (err) {
      showToast(err.message || 'Không thể xóa đoạn chat.');
    }
  }

  function closeChatMessageMenu() {
    document.getElementById('orbitChatMsgPopupBackdrop')?.remove();
  }

  function openChatMessageMenu(m, anchorPos = null) {
    if (!m || m._sending || m.is_deleted) return;
    closeChatMessageMenu();
    closeChatReactionPopover();

    const currentReaction = m.my_reaction || (m.liked_by_me ? '❤️' : '');
    const backdrop = document.createElement('div');
    backdrop.id = 'orbitChatMsgPopupBackdrop';
    backdrop.className = 'chat-msg-popup-backdrop';
    backdrop.innerHTML = `
      <div class="chat-msg-context-popup" role="dialog" aria-label="Tùy chọn tin nhắn">
        <div class="chat-reaction-bar">
          ${CHAT_REACTIONS.map(
            (emoji) => `<button type="button" class="chat-reaction-emoji-btn ${currentReaction === emoji ? 'is-active' : ''}" data-sheet-emoji="${emoji}" aria-label="React ${emoji}">${emoji}</button>`
          ).join('')}
        </div>
        <div class="chat-msg-context-card">
          <button type="button" id="chatMenuReplyBtn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>
            <span>Trả lời</span>
          </button>
          ${
            m.content
              ? `<button type="button" id="chatMenuCopyBtn">
                  ${ICONS.copy}
                  <span>Sao chép</span>
                </button>`
              : ''
          }
          <button type="button" id="chatMenuPinBtn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>
            <span>${m.is_pinned ? 'Bỏ ghim' : 'Ghim tin nhắn'}</span>
          </button>
          ${
            (m.content || (Array.isArray(m.media_urls) && m.media_urls.length) || m.shared_post)
              ? `<button type="button" id="chatMenuPostBtn">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
                  <span>Tạo bài đăng</span>
                </button>`
              : ''
          }
          ${
            m.is_mine
              ? `<button type="button" class="danger" id="chatMenuDeleteBtn">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                  <span>Xóa tin nhắn</span>
                </button>`
              : ''
          }
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const popup = backdrop.querySelector('.chat-msg-context-popup');
    if (popup) {
      const popW = popup.offsetWidth || 232;
      const popH = popup.offsetHeight || 220;
      let ax = anchorPos && Number.isFinite(anchorPos.x) ? anchorPos.x : window.innerWidth / 2;
      let ay = anchorPos && Number.isFinite(anchorPos.y) ? anchorPos.y : window.innerHeight / 2;
      const preferLeft = m.is_mine ? ax - popW + 24 : ax - 24;
      const left = Math.max(10, Math.min(window.innerWidth - popW - 10, preferLeft));
      const openAbove = ay - popH - 12 >= 12;
      const top = openAbove
        ? ay - popH - 10
        : Math.max(12, Math.min(window.innerHeight - popH - 12, ay + 10));
      popup.style.left = `${Math.round(left)}px`;
      popup.style.top = `${Math.round(top)}px`;
      popup.style.transformOrigin = `${m.is_mine ? 'right' : 'left'} ${openAbove ? 'bottom' : 'top'}`;
    }

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeChatMessageMenu();
    });
    backdrop.querySelectorAll('[data-sheet-emoji]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const emoji = btn.getAttribute('data-sheet-emoji') || '❤️';
        closeChatMessageMenu();
        toggleChatMessageLike(m.id, emoji);
      });
    });
    document.getElementById('chatMenuReplyBtn')?.addEventListener('click', () => {
      closeChatMessageMenu();
      setChatReplyTarget(m);
    });
    document.getElementById('chatMenuCopyBtn')?.addEventListener('click', async () => {
      closeChatMessageMenu();
      await copyToClipboard(m.content);
      showToast('Đã sao chép tin nhắn.');
    });
    document.getElementById('chatMenuPinBtn')?.addEventListener('click', () => {
      closeChatMessageMenu();
      toggleChatMessagePin(m.id);
    });
    document.getElementById('chatMenuPostBtn')?.addEventListener('click', () => {
      closeChatMessageMenu();
      createPostFromChatMessage(m);
    });
    document.getElementById('chatMenuDeleteBtn')?.addEventListener('click', () => {
      closeChatMessageMenu();
      deleteChatMessage(m.id);
    });
  }

  async function createPostFromChatMessage(m) {
    if (!m) return;
    const milestone = parseStreakMilestoneMessage(m);
    if (milestone) {
      openComposeModal(null, null);
      const handles = Array.isArray(milestone.handles) ? milestone.handles.filter(Boolean) : [];
      const mentionText = handles.map((h) => `@${h}`).join(' ');
      const textarea = document.getElementById('composeTextarea');
      if (textarea) {
        textarea.value = `🔥 Tụi mình vừa đạt chuỗi ${milestone.days} ngày nhắn tin liên tiếp trên Orbit! ${mentionText} ✨`.trim();
        updateComposeCounter();
      }
      const entry = await ensureStreakMilestoneCardEntry(m);
      if (entry && entry.blob) {
        const file = new File([entry.blob], `orbit-streak-${milestone.days}d.png`, { type: 'image/png' });
        state.modalMediaItems = [{ file, originalFile: file, previewUrl: URL.createObjectURL(file), type: 'image' }];
        updateComposeModalMedia();
        updateComposeCounter();
      }
      return;
    }
    openComposeModal(null, m.shared_post || null);
    const textarea = document.getElementById('composeTextarea');
    if (textarea && m.content) {
      textarea.value = String(m.content).slice(0, 1000);
      updateComposeCounter();
    }
    const rawUrls = Array.isArray(m.media_urls) ? m.media_urls.slice(0, 4) : [];
    if (rawUrls.length) {
      showToast('Đang tải ảnh vào bài đăng...');
      const items = [];
      for (let i = 0; i < rawUrls.length; i++) {
        try {
          const resolved = await resolveEncryptedChatMediaUrl(rawUrls[i]);
          if (!resolved) continue;
          const resp = await fetch(resolved);
          const blob = await resp.blob();
          const ext = (blob.type && blob.type.split('/')[1]) || 'jpg';
          const file = new File([blob], `orbit-post-${Date.now()}-${i}.${ext}`, { type: blob.type || 'image/jpeg' });
          items.push({ file, originalFile: file, previewUrl: URL.createObjectURL(file), type: 'image' });
        } catch {
          // Skip failed image
        }
      }
      if (items.length) {
        state.modalMediaItems = items;
        updateComposeModalMedia();
        updateComposeCounter();
      }
    }
  }

  function getChatMessageBodySig(m) {
    const rxSig = Array.isArray(m.reactions)
      ? m.reactions.map((r) => `${r.emoji}:${r.count}`).join(',')
      : '';
    const mediaLen = Array.isArray(m.media_urls) ? m.media_urls.length : 0;
    return [
      m.is_mine ? 1 : 0,
      m.is_pinned ? 1 : 0,
      m.is_deleted ? 1 : 0,
      m.likes_count || 0,
      m.my_reaction || '',
      rxSig,
      mediaLen,
      m.shared_post_id || '',
      getChatReplyMediaUrl(m),
      m.content || '',
    ].join('|');
  }

  function getChatMessageSig(m, isLastMine) {
    return [
      m.id,
      isLastMine ? 1 : 0,
      m._sending ? 1 : 0,
      m.is_read ? 1 : 0,
      m.is_delivered ? 1 : 0,
      getChatMessageBodySig(m),
    ].join('|');
  }

  function buildChatMsgTimeInnerHtml(m, isLastMine) {
    let statusHtml = '';
    if (m.is_mine) {
      if (m._sending) {
        statusHtml = ` · <span class="chat-msg-status">Đang gửi...</span>`;
      } else if (m.is_read) {
        statusHtml = isLastMine
          ? ` · <span class="chat-msg-status is-seen">✓✓ Đã xem</span>`
          : ` <span class="chat-msg-status is-seen" title="Đã xem">✓✓</span>`;
      } else if (m.is_delivered) {
        statusHtml = isLastMine
          ? ` · <span class="chat-msg-status is-delivered">✓✓ Đã nhận</span>`
          : ` <span class="chat-msg-status is-delivered" title="Đã nhận">✓✓</span>`;
      } else {
        statusHtml = isLastMine
          ? ` · <span class="chat-msg-status">✓ Đã gửi</span>`
          : ` <span class="chat-msg-status" title="Đã gửi">✓</span>`;
      }
    }
    if (m.is_deleted) return formatRelativeTime(m.created_at);
    return `${formatRelativeTime(m.created_at)}${m.is_pinned ? ' · 📌 Đã ghim' : ''}${statusHtml}`;
  }

  function buildSingleChatMessageHtml(m, isLastMine) {
    const msgSig = escapeHtml(getChatMessageSig(m, isLastMine));
    const bodySig = escapeHtml(getChatMessageBodySig(m));
    const timeInnerHtml = buildChatMsgTimeInnerHtml(m, isLastMine);
    const milestoneMeta = !m.is_deleted ? parseStreakMilestoneMessage(m) : null;
    if (milestoneMeta) {
      const cachedCard = streakCardBlobCache.get(m.id);
      const cardSrc = cachedCard
        ? `src="${escapeHtml(cachedCard.url)}"`
        : `data-streak-card-id="${escapeHtml(m.id)}" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"`;
      return `
            <div class="chat-streak-milestone-row" data-chat-msg-id="${escapeHtml(m.id)}" data-msg-sig="${msgSig}">
              <div class="chat-streak-milestone-card" data-streak-open="${escapeHtml(m.id)}">
                <img ${cardSrc} alt="Chuỗi ${milestoneMeta.days} ngày" />
                <div class="chat-streak-milestone-footer">
                  <span style="display:inline-flex;align-items:center;gap:5px;">${getStreakFlameSvg(getChatStreakTier(milestoneMeta.days), 14)} Cột mốc ${milestoneMeta.days} ngày</span>
                  <button type="button" class="chat-streak-share-btn" data-streak-post="${escapeHtml(m.id)}">Đăng bài khoe</button>
                </div>
              </div>
            </div>`;
    }
    const callLinkMatch = m.content ? String(m.content).match(/#call\/([a-zA-Z0-9_-]+)/) : null;
    const callRoomId = callLinkMatch ? callLinkMatch[1] : '';
    const callEnded = Boolean(callRoomId && /\[ended\]/i.test(String(m.content || '')));
    const stickerId =
      typeof m.content === 'string' && m.content.startsWith('__ORBIT_STICKER__:')
        ? m.content.slice('__ORBIT_STICKER__:'.length).trim()
        : '';
    const customStickerUrl =
      typeof m.content === 'string' && m.content.startsWith('__ORBIT_STICKER_URL__:')
        ? sanitizeSafeUrl(m.content.slice('__ORBIT_STICKER_URL__:'.length).trim(), { allowDataImage: true, allowBlob: true })
        : '';
    const emojiStickerCount = !callRoomId && !stickerId && !customStickerUrl ? isPureEmojiSticker(m.content) : 0;
    const bubbleHtml = callRoomId
      ? `<div class="call-invite-card ${callEnded ? 'is-ended' : ''}">
                <div class="call-invite-head">
                  <span class="call-invite-icon">${ICONS.video}</span>
                  <div class="call-invite-meta">
                    <strong>Cuộc gọi Video P2P</strong>
                    <span>${callEnded ? 'Cuộc gọi đã kết thúc' : 'Phòng riêng 2 người'}</span>
                  </div>
                </div>
                ${
                  callEnded
                    ? `<button type="button" class="btn-secondary btn-sm" disabled>Đã kết thúc</button>`
                    : `<button type="button" class="btn-primary btn-sm" data-join-call="${escapeHtml(callRoomId)}">Tham gia cuộc gọi</button>`
                }
              </div>`
      : stickerId
      ? `<div class="chat-sticker-bubble">${renderOrbitBadgeStickerSvg(stickerId, 126) || escapeHtml(stickerId)}</div>`
      : customStickerUrl
      ? `<div class="chat-custom-sticker-bubble" data-open-sticker-img="${escapeHtml(customStickerUrl)}"><img src="${escapeHtml(customStickerUrl)}" alt="Sticker" loading="lazy" /></div>`
      : emojiStickerCount > 0
      ? `<div class="chat-emoji-sticker-bubble ${emojiStickerCount === 1 ? 'is-single' : ''}">${escapeHtml(String(m.content).trim())}</div>`
      : m.content
      ? `<div class="chat-bubble">${formatPostText(m.content)}</div>`
      : '';
    const mUrls = (Array.isArray(m.media_urls) ? m.media_urls : [])
      .map((u) => sanitizeSafeUrl(u, { allowDataImage: true, allowBlob: true }))
      .filter(Boolean);
    let chatMediaHtml = '';
    if (mUrls.length === 1) {
      const raw = mUrls[0];
      const cached = chatMediaBlobCache.get(raw);
      const srcAttr = cached
        ? `src="${escapeHtml(cached)}"`
        : raw.startsWith('/api/chat/media/')
        ? `data-chat-enc-src="${escapeHtml(raw)}" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"`
        : `src="${escapeHtml(raw)}"`;
      chatMediaHtml = `
              <div class="chat-media-box is-single" data-chat-gallery="${escapeHtml(m.id)}" data-chat-gallery-idx="0">
                <img ${srcAttr} alt="Chat photo" loading="lazy" />
              </div>`;
    } else if (mUrls.length > 1) {
      const visible = mUrls.slice(0, 4);
      const extra = mUrls.length - 4;
      const gridCls = mUrls.length === 3 ? 'is-three' : '';
      chatMediaHtml = `
              <div class="chat-media-box">
                <div class="chat-media-grid ${gridCls}">
                  ${visible
                    .map((raw, i) => {
                      const cached = chatMediaBlobCache.get(raw);
                      const srcAttr = cached
                        ? `src="${escapeHtml(cached)}"`
                        : raw.startsWith('/api/chat/media/')
                        ? `data-chat-enc-src="${escapeHtml(raw)}" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"`
                        : `src="${escapeHtml(raw)}"`;
                      return `
                        <div class="chat-media-cell" data-chat-gallery="${escapeHtml(m.id)}" data-chat-gallery-idx="${i}">
                          <img ${srcAttr} alt="Chat photo ${i + 1}" loading="lazy" />
                          ${i === 3 && extra > 0 ? `<div class="chat-media-more">+${extra}</div>` : ''}
                        </div>`;
                    })
                    .join('')}
                </div>
              </div>`;
    }
    if (m.msg_type === 'system') {
      return `
            <div class="chat-system-msg-row" data-chat-msg-id="${escapeHtml(m.id)}" data-msg-sig="${msgSig}">
              <strong>${escapeHtml(m.sender_name || m.sender_handle || 'Orbit')}</strong> ${escapeHtml(m.content || '')}
            </div>`;
    }
    if (m.is_deleted) {
      return `
            <div class="chat-msg-row ${m.is_mine ? 'is-mine' : 'is-theirs'}" data-chat-msg-id="${escapeHtml(m.id)}" data-msg-sig="${msgSig}">
              <div class="chat-bubble-row">
                <div class="chat-bubble is-deleted">Tin nhắn đã bị xóa</div>
              </div>
              <div class="chat-msg-time">${formatRelativeTime(m.created_at)}</div>
            </div>`;
    }
    const replyMediaUrl = getChatReplyMediaUrl(m);
    const replyThumbAttrs = replyMediaUrl ? buildChatThumbImgAttrs(replyMediaUrl) : '';
    const replyQuoteHtml = m.reply_to_preview
      ? `<div class="chat-reply-quote${replyThumbAttrs ? ' has-thumb' : ''}" data-scroll-chat-msg="${escapeHtml(m.reply_to_id)}">
                ${replyThumbAttrs ? `<img class="chat-reply-thumb" ${replyThumbAttrs} alt="Ảnh trả lời" loading="lazy" />` : ''}
                <div class="chat-reply-quote-text">
                  <strong>${escapeHtml(m.reply_to_sender || 'Trả lời')}</strong>
                  <span>${escapeHtml(m.reply_to_preview)}</span>
                </div>
              </div>`
      : '';
    const senderNameHtml = m.group_id && !m.is_mine
      ? `<div class="chat-msg-sender-name">${escapeHtml(m.sender_name || m.sender_handle || 'Orbit')}</div>`
      : '';
    return `
            <div class="chat-msg-row ${m.is_mine ? 'is-mine' : 'is-theirs'}" data-chat-msg-id="${escapeHtml(m.id)}" data-msg-sig="${msgSig}" data-body-sig="${bodySig}">
              ${senderNameHtml}
              <div class="chat-bubble-row">
                <div class="chat-bubble-wrap" data-chat-dbl-like="${escapeHtml(m.id)}">
                  ${replyQuoteHtml}
                  ${bubbleHtml}
                  ${chatMediaHtml}
                  ${
                    m.shared_post || m.shared_post_id
                      ? `<div class="chat-shared-post-wrap">${renderQuotedPostCard(m.shared_post, m.shared_post_id, false)}</div>`
                      : ''
                  }
                  ${(() => {
                    const rxList = Array.isArray(m.reactions) && m.reactions.length
                      ? m.reactions
                      : m.likes_count > 0
                      ? [{ emoji: '❤️', count: m.likes_count }]
                      : [];
                    if (!rxList.length) return '';
                    const emojisText = rxList.slice(0, 3).map((r) => escapeHtml(r.emoji)).join('');
                    const totalCount = m.likes_count || rxList.reduce((s, r) => s + (r.count || 0), 0);
                    return `<button type="button" class="chat-heart-pill ${m.liked_by_me ? 'is-liked' : ''}" data-chat-like="${escapeHtml(m.id)}" aria-label="Message reactions">${emojisText}${
                      totalCount > 1 ? ` <span>${totalCount}</span>` : ''
                    }</button>`;
                  })()}
                </div>
              </div>
              <div class="chat-msg-time">${timeInnerHtml}</div>
            </div>`;
  }

  function buildChatMessagesHtml(p) {
    const loadingOlderHtml = state.chatLoadingMore
      ? `<div class="loading-more-row" style="padding:6px 0;"><span class="mini-spinner" aria-hidden="true"></span><span>Loading older messages...</span></div>`
      : '';
    if (state.chatLoading) {
      return `${loadingOlderHtml}<div class="empty-state chat-loading-state"><p>Loading messages...</p></div>`;
    }
    if (!state.chatMessages.length) {
      return `${loadingOlderHtml}<div class="empty-state chat-empty-state"><h3>Say hi to @${escapeHtml(p.handle)}</h3><p>Send a text message or share a post from your feed.</p></div>`;
    }
    const lastMineIdx = state.chatMessages.map((x) => x.is_mine).lastIndexOf(true);
    return (
      loadingOlderHtml +
      state.chatMessages.map((m, idx) => buildSingleChatMessageHtml(m, Boolean(m.is_mine && idx === lastMineIdx))).join('')
    );
  }

  function syncChatMessagesDom(existingList, p) {
    if (!existingList) return { appendedNew: false, domChanged: false };
    if (state.chatLoading) {
      if (!existingList.querySelector('.chat-loading-state')) {
        existingList.innerHTML = buildChatMessagesHtml(p);
        return { appendedNew: false, domChanged: true };
      }
      return { appendedNew: false, domChanged: false };
    }
    if (!state.chatMessages.length) {
      if (!existingList.querySelector('.chat-empty-state')) {
        existingList.innerHTML = buildChatMessagesHtml(p);
        return { appendedNew: false, domChanged: true };
      }
      return { appendedNew: false, domChanged: false };
    }

    let domChanged = false;
    const emptyEls = existingList.querySelectorAll('.empty-state');
    if (emptyEls.length) {
      emptyEls.forEach((el) => el.remove());
      domChanged = true;
    }

    const existingLoadingRow = existingList.querySelector('.loading-more-row');
    if (state.chatLoadingMore) {
      if (!existingLoadingRow) {
        const loader = document.createElement('div');
        loader.className = 'loading-more-row';
        loader.style.padding = '6px 0';
        loader.innerHTML = '<span class="mini-spinner" aria-hidden="true"></span><span>Loading older messages...</span>';
        existingList.prepend(loader);
        domChanged = true;
      }
    } else if (existingLoadingRow) {
      existingLoadingRow.remove();
      domChanged = true;
    }

    const existingNodesMap = new Map();
    existingList.querySelectorAll(':scope > [data-chat-msg-id]').forEach((node) => {
      const mid = node.getAttribute('data-chat-msg-id');
      if (mid) existingNodesMap.set(mid, node);
    });

    const targetIds = new Set(state.chatMessages.map((m) => String(m.id)));
    for (const [mid, node] of existingNodesMap.entries()) {
      if (!targetIds.has(mid)) {
        node.remove();
        existingNodesMap.delete(mid);
        domChanged = true;
      }
    }

    const lastMineIdx = state.chatMessages.map((x) => x.is_mine).lastIndexOf(true);
    let appendedNew = false;
    for (let idx = 0; idx < state.chatMessages.length; idx += 1) {
      const m = state.chatMessages[idx];
      const mid = String(m.id);
      const isLastMine = Boolean(m.is_mine && idx === lastMineIdx);
      const sig = getChatMessageSig(m, isLastMine);
      const existingNode = existingNodesMap.get(mid);

      if (existingNode && existingNode.getAttribute('data-msg-sig') === sig) {
        continue;
      }

      if (existingNode && existingNode.getAttribute('data-body-sig') === getChatMessageBodySig(m)) {
        const timeEl = existingNode.querySelector('.chat-msg-time');
        if (timeEl) {
          const prevStatus = timeEl.querySelector('.chat-msg-status')?.textContent || '';
          timeEl.innerHTML = buildChatMsgTimeInnerHtml(m, isLastMine);
          const nextStatusEl = timeEl.querySelector('.chat-msg-status');
          if (nextStatusEl && nextStatusEl.textContent !== prevStatus) {
            nextStatusEl.classList.add('is-updating');
            nextStatusEl.addEventListener('animationend', () => nextStatusEl.classList.remove('is-updating'), { once: true });
          }
          existingNode.setAttribute('data-msg-sig', sig);
          continue;
        }
      }

      const tmpWrap = document.createElement('div');
      tmpWrap.innerHTML = buildSingleChatMessageHtml(m, isLastMine).trim();
      const newNode = tmpWrap.firstElementChild;
      if (!newNode) continue;
      bindChatMessagesEvents(tmpWrap);
      domChanged = true;

      if (existingNode) {
        existingNode.replaceWith(newNode);
        existingNodesMap.set(mid, newNode);
      } else {
        let anchorNode = null;
        for (let j = idx + 1; j < state.chatMessages.length; j += 1) {
          const candidate = existingNodesMap.get(String(state.chatMessages[j].id));
          if (candidate && candidate.parentNode === existingList) {
            anchorNode = candidate;
            break;
          }
        }
        if (anchorNode) {
          existingList.insertBefore(newNode, anchorNode);
        } else {
          appendedNew = true;
          newNode.classList.add('is-entering');
          newNode.addEventListener('animationend', () => newNode.classList.remove('is-entering'), { once: true });
          existingList.appendChild(newNode);
        }
        existingNodesMap.set(mid, newNode);
      }
    }
    return { appendedNew, domChanged };
  }

  function bindChatMessagesEvents(chatListEl) {
    if (!chatListEl) return;
    hydrateChatEncryptedImages(chatListEl);
    hydrateStreakMilestoneCards(chatListEl);
    chatListEl.querySelectorAll('[data-streak-post]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const mid = btn.getAttribute('data-streak-post');
        const msg = state.chatMessages.find((x) => x.id === mid);
        if (msg) createPostFromChatMessage(msg);
      });
    });
    chatListEl.querySelectorAll('[data-streak-open]').forEach((card) => {
      const mid = card.getAttribute('data-streak-open');
      const msg = state.chatMessages.find((x) => x.id === mid);
      let holdTimer = null;
      let held = false;
      card.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        const px = e.clientX;
        const py = e.clientY;
        held = false;
        clearTimeout(holdTimer);
        holdTimer = setTimeout(() => {
          held = true;
          if (msg) openChatMessageMenu(msg, { x: px, y: py });
        }, 430);
      });
      const cancel = () => clearTimeout(holdTimer);
      card.addEventListener('pointerup', cancel);
      card.addEventListener('pointercancel', cancel);
      card.addEventListener('pointermove', cancel);
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (msg) openChatMessageMenu(msg, { x: e.clientX, y: e.clientY });
      });
      card.addEventListener('click', async (e) => {
        if (e.target.closest('button')) return;
        if (held) {
          held = false;
          return;
        }
        if (!msg) return;
        const entry = await ensureStreakMilestoneCardEntry(msg);
        if (entry && entry.url) openGalleryLightbox([entry.url], 0);
      });
    });
    chatListEl.querySelectorAll('[data-chat-gallery]').forEach((cell) => {
      cell.addEventListener('click', async (e) => {
        e.stopPropagation();
        const mid = cell.getAttribute('data-chat-gallery');
        const idx = Number(cell.getAttribute('data-chat-gallery-idx') || 0);
        const msg = state.chatMessages.find((x) => x.id === mid);
        if (!msg || !Array.isArray(msg.media_urls) || !msg.media_urls.length) return;
        const resolvedUrls = (
          await Promise.all(msg.media_urls.map((u) => resolveEncryptedChatMediaUrl(u)))
        ).filter(Boolean);
        if (resolvedUrls.length) {
          openGalleryLightbox(resolvedUrls, Math.min(idx, resolvedUrls.length - 1));
        }
      });
    });
    chatListEl.querySelectorAll('[data-open-sticker-img]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const url = el.getAttribute('data-open-sticker-img');
        if (url) openGalleryLightbox([url], 0);
      });
    });
    chatListEl.querySelectorAll('[data-chat-like]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openChatReactionPicker(btn, btn.getAttribute('data-chat-like'));
      });
    });
    chatListEl.querySelectorAll('[data-scroll-chat-msg]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        scrollToChatMessageById(el.getAttribute('data-scroll-chat-msg'));
      });
    });
    chatListEl.querySelectorAll('.chat-msg-row[data-chat-msg-id]').forEach((row) => {
      const mid = row.getAttribute('data-chat-msg-id');
      const msg = state.chatMessages.find((x) => x.id === mid);
      if (!msg || msg.is_deleted || msg._sending) return;

      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openChatMessageMenu(msg, { x: e.clientX, y: e.clientY });
      });

      let clickTimer = null;
      let pressTimer = null;
      let startX = 0;
      let startY = 0;
      let moved = false;
      let swiping = false;
      let currentDx = 0;
      let lastTapTime = 0;
      const bubbleRow = row.querySelector('.chat-bubble-row');
      const bubbleEl = row.querySelector('.chat-bubble');
      const dblWrap = row.querySelector('[data-chat-dbl-like]');

      const triggerPopBounce = () => {
        if (!dblWrap) return;
        dblWrap.classList.remove('is-pressing', 'is-popping');
        void dblWrap.offsetWidth;
        dblWrap.classList.add('is-popping');
        dblWrap.addEventListener('animationend', () => dblWrap.classList.remove('is-popping'), { once: true });
      };

      const spawnHeartBurst = () => {
        if (!dblWrap) return;
        const burst = document.createElement('span');
        burst.className = 'chat-heart-burst';
        burst.setAttribute('aria-hidden', 'true');
        burst.textContent = '❤️';
        dblWrap.appendChild(burst);
        setTimeout(() => burst.remove(), 660);
      };

      const triggerHeartLike = () => {
        clearTimeout(clickTimer);
        clickTimer = null;
        closeChatMessageMenu();
        triggerPopBounce();
        spawnHeartBurst();
        toggleChatMessageLike(mid, '❤️');
      };

      const openMenuWithBounce = (x, y) => {
        triggerPopBounce();
        openChatMessageMenu(msg, { x, y });
      };

      if (dblWrap) {
        const clearPress = () => dblWrap.classList.remove('is-pressing');
        dblWrap.addEventListener('pointerdown', (e) => {
          if (e.target.closest('a, button, [data-chat-like]')) return;
          dblWrap.classList.add('is-pressing');
        }, { passive: true });
        dblWrap.addEventListener('pointerup', clearPress, { passive: true });
        dblWrap.addEventListener('pointercancel', clearPress, { passive: true });
        dblWrap.addEventListener('pointerleave', clearPress, { passive: true });
      }

      if (bubbleEl) {
        bubbleEl.addEventListener('click', (e) => {
          if (e.target.closest('a, button, [data-chat-gallery], [data-open-quoted-post], [data-scroll-chat-msg], [data-chat-like]')) return;
          if (window.getSelection && window.getSelection().toString().trim().length > 0) return;
          e.stopPropagation();
          if (e.detail >= 2) {
            triggerHeartLike();
            return;
          }
          clearTimeout(clickTimer);
          const cx = e.clientX;
          const cy = e.clientY;
          clickTimer = setTimeout(() => {
            clickTimer = null;
            openMenuWithBounce(cx, cy);
          }, 230);
        });
      }

      if (dblWrap) {
        dblWrap.addEventListener('dblclick', (e) => {
          if (e.target.closest('[data-open-quoted-post]') || e.target.closest('a, button, [data-chat-like]')) return;
          e.preventDefault();
          e.stopPropagation();
          triggerHeartLike();
        });
      }

      row.addEventListener('touchstart', (e) => {
        if (!e.touches || !e.touches[0]) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        currentDx = 0;
        moved = false;
        swiping = false;
        if (dblWrap && !e.target.closest('a, button, [data-chat-like]')) {
          dblWrap.classList.add('is-pressing');
        }
        pressTimer = setTimeout(() => {
          pressTimer = null;
          clearTimeout(clickTimer);
          clickTimer = null;
          try { window.getSelection()?.removeAllRanges?.(); } catch {}
          openMenuWithBounce(startX, startY);
        }, 430);
      }, { passive: true });

      row.addEventListener('touchmove', (e) => {
        if (!e.touches || !e.touches[0]) return;
        const dx = e.touches[0].clientX - startX;
        const dy = e.touches[0].clientY - startY;
        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
          moved = true;
          clearTimeout(pressTimer);
          pressTimer = null;
          dblWrap?.classList.remove('is-pressing');
        }
        if (msg.is_mine) {
          if (dx < -12 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            swiping = true;
            currentDx = Math.max(-58, dx);
            if (bubbleRow) bubbleRow.style.transform = `translateX(${currentDx}px)`;
          }
        } else {
          if (dx > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            swiping = true;
            currentDx = Math.min(58, dx);
            if (bubbleRow) bubbleRow.style.transform = `translateX(${currentDx}px)`;
          }
        }
      }, { passive: true });

      const finishTouch = (e) => {
        clearTimeout(pressTimer);
        pressTimer = null;
        if (bubbleRow) bubbleRow.style.transform = '';
        if (swiping && (msg.is_mine ? currentDx <= -42 : currentDx >= 42)) {
          setChatReplyTarget(msg);
          swiping = false;
          currentDx = 0;
          lastTapTime = 0;
          return;
        }
        if (!swiping && !moved && e && e.type === 'touchend' && dblWrap && dblWrap.contains(e.target)) {
          if (!e.target.closest('[data-open-quoted-post], a, button, [data-chat-like]')) {
            const now = Date.now();
            if (now - lastTapTime < 260) {
              if (e.cancelable) e.preventDefault();
              triggerHeartLike();
              lastTapTime = 0;
            } else {
              lastTapTime = now;
            }
          }
        }
        swiping = false;
        currentDx = 0;
      };
      row.addEventListener('touchend', finishTouch);
      row.addEventListener('touchcancel', finishTouch, { passive: true });
    });
  }

  function updateChatPinnedBar() {
    const bar = document.getElementById('chatPinnedBar');
    if (!bar) return;
    const pinned = [...state.chatMessages].reverse().find((m) => m.is_pinned && !m.is_deleted);
    if (!pinned) {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }
    bar.hidden = false;
    bar.innerHTML = `
      <div class="chat-pinned-meta">
        <strong>📌 Tin nhắn đã ghim</strong>
        <span>${escapeHtml(getChatMessagePreview(pinned))}</span>
      </div>
    `;
    bar.onclick = () => scrollToChatMessageById(pinned.id);
  }

  function renderChatView() {
    const el = document.getElementById('view-chat');
    if (!el) return;

    if (!state.token || !state.user) {
      el.innerHTML = `
        <header class="view-topbar">
          <div class="topbar-row">
            <h1 class="topbar-title">Chat</h1>
          </div>
        </header>
        <div class="empty-state">
          <h3>Sign in to chat</h3>
          <p>Sign in with your Spac2 account to message friends and share posts directly.</p>
          <button type="button" class="btn-primary btn-sm" id="chatLoginBtn" style="margin-top:12px;">Sign in with Spac2</button>
        </div>
      `;
      document.getElementById('chatLoginBtn')?.addEventListener('click', redirectToSpac2Login);
      return;
    }

    const isGroupRoom = Boolean(state.chatActiveGroupId);
    if (state.chatActiveHandle || isGroupRoom) {
      const grp = isGroupRoom
        ? state.chatActiveGroup || { id: state.chatActiveGroupId, name: 'Nhóm chat', avatar_url: '', member_count: 1, my_role: 'member' }
        : null;
      const p = isGroupRoom
        ? { handle: `__group__:${state.chatActiveGroupId}`, name: grp.name || 'Nhóm chat', avatar_url: grp.avatar_url || '' }
        : state.chatActivePartner || { handle: state.chatActiveHandle, name: state.chatActiveHandle, avatar_url: '' };
      const roomAttrKey = isGroupRoom ? `group:${state.chatActiveGroupId}` : String(state.chatActiveHandle);
      const existingList = document.getElementById('chatMessagesList');
      if (existingList && existingList.getAttribute('data-chat-handle') === roomAttrKey) {
        const prevTop = existingList.scrollTop;
        const prevHeight = existingList.scrollHeight;
        const wasNearBottom = prevHeight - prevTop - existingList.clientHeight < 64;
        const syncRes = syncChatMessagesDom(existingList, p) || {};
        const appendedNew = Boolean(syncRes.appendedNew);
        const domChanged = Boolean(syncRes.domChanged);
        updateChatPinnedBar();
        const headerUser = el.querySelector('.chat-room-header-user');
        if (isGroupRoom && headerUser) {
          const gSig = `${grp.name}|${grp.avatar_url || ''}|${grp.member_count || 1}|${grp.only_admin_send ? 1 : 0}|${grp.my_role}`;
          if (headerUser.getAttribute('data-header-sig') !== gSig) {
            headerUser.setAttribute('data-header-sig', gSig);
            headerUser.innerHTML = `
              ${renderGroupAvatarHtml(grp, 'is-sm')}
              <div class="chat-room-header-meta">
                <strong>${escapeHtml(grp.name || 'Nhóm chat')}</strong>
                <span>${Number(grp.member_count || 1)} thành viên · Nhấn để quản lý</span>
              </div>
            `;
          }
        } else {
          const st = state.chatActiveStreak;
          const headerSig = `${p.name || ''}|${p.handle || ''}|${p.avatar_url || ''}|${p.is_verified || 0}|${p.badge_country || ''}|${p.badge_org_icon || ''}|${st ? st.days : 0}|${st && st.today_done ? 1 : 0}`;
          if (headerUser && p.name && headerUser.getAttribute('data-header-sig') !== headerSig) {
            headerUser.setAttribute('data-header-sig', headerSig);
            headerUser.innerHTML = `
              ${renderStreakAvatar(p, state.chatActiveStreak, 'avatar-sm')}
              <div class="chat-room-header-meta">
                <strong>${escapeHtml(p.name || p.handle)}${renderVerifiedBadge(p)} ${renderStreakBadge(state.chatActiveStreak, true)}</strong>
                <span>@${escapeHtml(p.handle)}</span>
              </div>
            `;
            document.getElementById('chatHeaderStreakBtn')?.addEventListener('click', (e) => {
              e.stopPropagation();
              const curSt = state.chatActiveStreak;
              if (!curSt || curSt.days < 1) return;
              showToast(
                curSt.today_done
                  ? `🔥 Chuỗi ${curSt.days} ngày liên tiếp · Hôm nay cả 2 đã nhắn!`
                  : `🔥 Chuỗi ${curSt.days} ngày liên tiếp · Nhắn thêm hôm nay để giữ chuỗi!`
              );
            });
          }
        }
        if (domChanged) {
          if (wasNearBottom) {
            if (appendedNew && typeof existingList.scrollTo === 'function') {
              existingList.scrollTo({ top: existingList.scrollHeight, behavior: 'smooth' });
            } else {
              existingList.scrollTop = existingList.scrollHeight;
            }
          } else {
            const delta = existingList.scrollHeight - prevHeight;
            if (delta !== 0) {
              existingList.scrollTop = Math.max(0, prevTop + delta);
            }
          }
        }
        return;
      }

      const sendBlockedByAdminOnly = Boolean(isGroupRoom && grp.only_admin_send && grp.my_role === 'member');

      el.innerHTML = `
        <div class="chat-room">
          <header class="view-topbar">
            <div class="topbar-row">
              <div class="topbar-title-group">
                <button type="button" class="icon-btn" id="chatBackToThreadsBtn" aria-label="Back to messages">${ICONS.back}</button>
                <div class="chat-room-header-user" ${isGroupRoom ? `data-open-group-admin="${escapeHtml(state.chatActiveGroupId)}"` : `data-open-profile="${escapeHtml(p.handle)}"`}>
                  ${isGroupRoom ? renderGroupAvatarHtml(grp, 'is-sm') : renderStreakAvatar(p, state.chatActiveStreak, 'avatar-sm')}
                  <div class="chat-room-header-meta">
                    ${
                      isGroupRoom
                        ? `<strong>${escapeHtml(grp.name || 'Nhóm chat')}</strong><span>${Number(grp.member_count || 1)} thành viên · Nhấn để quản lý</span>`
                        : `<strong>${escapeHtml(p.name || p.handle)}${renderVerifiedBadge(p)} ${renderStreakBadge(state.chatActiveStreak, true)}</strong><span>@${escapeHtml(p.handle)}</span>`
                    }
                  </div>
                </div>
              </div>
              <button type="button" class="icon-btn" id="chatStartCallBtn" title="${isGroupRoom ? 'Gọi Video nhóm' : 'Video Call (P2P)'}" aria-label="Start Video Call">
                ${ICONS.video}
              </button>
            </div>
          </header>

          <div class="chat-pinned-bar" id="chatPinnedBar" hidden></div>

          <div class="chat-messages-list" id="chatMessagesList" data-chat-handle="${escapeHtml(roomAttrKey)}">
            ${buildChatMessagesHtml(p)}
          </div>

          <div class="chat-reply-preview-bar" id="chatReplyPreviewBar" hidden></div>
          <div class="chat-media-preview-bar" id="chatMediaPreviewBar" hidden></div>
          <div class="chat-sticker-panel" id="chatStickerPanel" hidden></div>

          <div class="chat-composer-bar" id="chatMessageForm">
            ${
              sendBlockedByAdminOnly
                ? `<div class="chat-only-admin-notice">Chỉ Trưởng nhóm / Quản trị viên mới có thể nhắn tin trong nhóm này</div>`
                : `
            <div class="chat-composer-tools" id="chatComposerTools">
              <label class="chat-img-picker-btn" title="Chọn ảnh từ thư viện" aria-label="Chọn ảnh từ thư viện">
                <input type="file" id="chatImageInput" accept="image/*" multiple hidden />
                ${ICONS.image}
              </label>
              <button type="button" class="chat-img-picker-btn" id="chatCameraBtn" title="Chụp ảnh nhanh" aria-label="Chụp ảnh nhanh">
                ${ICONS.camera}
              </button>
              <button type="button" class="chat-img-picker-btn" id="chatStickerBtn" title="Nhãn dán & Sticker" aria-label="Nhãn dán">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>
              </button>
            </div>
            <button type="button" class="chat-composer-expand-btn" id="chatComposerExpandBtn" title="Mở công cụ" aria-label="Mở công cụ" hidden>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
            <textarea id="chatMessageInput" rows="1" placeholder="message..." maxlength="2000" autocomplete="off" autocorrect="on" autocapitalize="sentences" spellcheck="true" enterkeyhint="send" data-lpignore="true" data-form-type="other" aria-autocomplete="none"></textarea>
            <button type="button" class="chat-send-icon-btn" id="chatSendBtn" title="Gửi tin nhắn" aria-label="Gửi tin nhắn" disabled>
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>
            </button>`
            }
          </div>
        </div>
      `;

      syncChatViewport();
      updateChatPinnedBar();
      updateChatReplyPreviewBar();
      updateChatMediaPreviewBar();
      const chatListEl = document.getElementById('chatMessagesList');
      if (chatListEl) {
        chatListEl.scrollTop = chatListEl.scrollHeight;
        chatListEl.addEventListener('scroll', () => {
          if (chatListEl.scrollTop <= 40 && state.chatHasMore && !state.chatLoadingMore && !state.chatLoading) {
            if (isGroupRoom) loadOlderGroupMessages();
            else loadOlderChatMessages();
          }
        }, { passive: true });
        chatListEl.addEventListener('load', (e) => {
          if (e.target && e.target.tagName === 'IMG') {
            if (chatListEl.scrollHeight - chatListEl.scrollTop - chatListEl.clientHeight < 48 || Date.now() < (state.chatPinBottomUntil || 0)) {
              chatListEl.scrollTop = chatListEl.scrollHeight;
            }
          }
        }, true);
        bindChatMessagesEvents(chatListEl);
      }
      document.getElementById('chatBackToThreadsBtn')?.addEventListener('click', () => {
        navigate('chat', { chatHandle: null, chatGroupId: null });
      });
      el.querySelector('[data-open-group-admin]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        openGroupAdminModal(state.chatActiveGroupId);
      });

      document.getElementById('chatStartCallBtn')?.addEventListener('click', async () => {
        if (!requireAuth()) return;
        const roomId = isGroupRoom
          ? `g-${state.chatActiveGroupId}-${Date.now().toString(36)}`
          : `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        const callUrl = `${window.location.origin}/#call/${roomId}`;
        await sendChatMessage(p.handle, isGroupRoom ? `📹 Cuộc gọi nhóm: ${callUrl}` : `📹 Video Call: ${callUrl}`, '');
        navigate('call', { callRoomId: roomId });
      });

      const chatRoomEl = el.querySelector('.chat-room');
      if (chatRoomEl) {
        chatRoomEl.addEventListener('dragover', (e) => {
          e.preventDefault();
          chatRoomEl.classList.add('is-drag-over');
        });
        chatRoomEl.addEventListener('dragleave', (e) => {
          if (!chatRoomEl.contains(e.relatedTarget)) {
            chatRoomEl.classList.remove('is-drag-over');
          }
        });
        chatRoomEl.addEventListener('drop', (e) => {
          e.preventDefault();
          chatRoomEl.classList.remove('is-drag-over');
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
            addChatPendingImages(e.dataTransfer.files);
          }
        });
      }

      const chatImgInput = document.getElementById('chatImageInput');
      if (chatImgInput) {
        chatImgInput.addEventListener('change', (e) => {
          if (e.target.files && e.target.files.length) {
            addChatPendingImages(e.target.files);
            e.target.value = '';
          }
        });
      }
      document.getElementById('chatCameraBtn')?.addEventListener('click', () => {
        openChatMiniCamera(p.handle);
      });

      const input = document.getElementById('chatMessageInput');
      // Sticker picker panel
      const stickerBtn = document.getElementById('chatStickerBtn');
      const stickerPanel = document.getElementById('chatStickerPanel');
      let activeStickerPack = 'custom';

      const loadCustomStickers = async ({ reset = false } = {}) => {
        if (!state.token || state.customStickersLoading) return;
        state.customStickersLoading = true;
        if (reset) {
          state.customStickersLoaded = true;
        }
        renderStickerPanel();
        try {
          const offset = reset ? 0 : state.customStickers.length;
          const data = await apiFetch(`/api/stickers?limit=20&offset=${offset}`, { silent: true });
          const fresh = Array.isArray(data.stickers) ? data.stickers : [];
          if (reset) {
            state.customStickers = fresh;
          } else {
            const seen = new Set(state.customStickers.map((s) => s.id));
            state.customStickers = [...state.customStickers, ...fresh.filter((s) => !seen.has(s.id))];
          }
          state.customStickersHasMore = Boolean(data.has_more);
          state.customStickersLoaded = true;
        } catch {
          if (reset) state.customStickersLoaded = false;
        } finally {
          state.customStickersLoading = false;
          if (stickerPanel && !stickerPanel.hidden) renderStickerPanel();
        }
      };

      const renderStickerPanel = () => {
        if (!stickerPanel) return;
        const allTabs = [
          { id: 'custom', label: 'Của tôi', type: 'custom' },
          ...ORBIT_STICKER_PACKS,
        ];
        const pack = allTabs.find((x) => x.id === activeStickerPack) || allTabs[0];
        let gridHtml = '';
        if (pack.type === 'custom') {
          const addBtnHtml = `
            <button type="button" class="chat-sticker-add-btn" id="chatAddCustomStickerBtn" ${state.customStickersCreating ? 'disabled' : ''} title="Tạo sticker từ ảnh hoặc video ngắn (≤ 5s)">
              ${state.customStickersCreating
                ? `<span class="mini-spinner" aria-hidden="true"></span><span>Đang tạo</span>`
                : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg><span>Thêm</span>`}
            </button>
            <input type="file" id="chatCustomStickerFileInput" accept="image/*,video/*" hidden />
          `;
          const stickersHtml = state.customStickers
            .map(
              (st) => `
              <button type="button" class="chat-sticker-custom-item" data-send-sticker="__ORBIT_STICKER_URL__:${escapeHtml(st.url)}" data-custom-sticker-id="${escapeHtml(st.id)}" title="Nhấn để gửi · Ấn giữ để xóa">
                <img src="${escapeHtml(sanitizeSafeUrl(st.url))}" alt="Sticker" loading="lazy" />
                ${st.is_animated ? '<span class="chat-sticker-gif-badge">GIF</span>' : ''}
              </button>`
            )
            .join('');
          const loadingHtml = state.customStickersLoading
            ? `<div class="chat-sticker-hint">Đang tải sticker...</div>`
            : !state.customStickers.length && state.customStickersLoaded
            ? `<div class="chat-sticker-hint">Chưa có sticker riêng. Nhấn + Thêm để tạo từ ảnh hoặc video ngắn (≤ 5s).</div>`
            : `<div class="chat-sticker-hint">Nhấn để gửi · Ấn giữ để xóa</div>`;
          const loadMoreHtml = state.customStickersHasMore && !state.customStickersLoading
            ? `<button type="button" class="chat-sticker-load-more" id="chatLoadMoreStickersBtn">Tải thêm sticker</button>`
            : '';
          gridHtml = `${addBtnHtml}${stickersHtml}${loadMoreHtml}${loadingHtml}`;
        } else if (pack.type === 'svg') {
          gridHtml = pack.items
            .map(
              (st) => `<button type="button" class="chat-sticker-item is-svg" data-send-sticker="__ORBIT_STICKER__:${st.id}" title="${escapeHtml(st.label)}">${renderOrbitBadgeStickerSvg(st.id, 92)}</button>`
            )
            .join('');
        } else {
          gridHtml = pack.items
            .map(
              (em) => `<button type="button" class="chat-sticker-item" data-send-sticker="${escapeHtml(em)}">${escapeHtml(em)}</button>`
            )
            .join('');
        }

        stickerPanel.innerHTML = `
          <div class="chat-sticker-tabs">
            ${allTabs.map(
              (pk) => `<button type="button" class="chat-sticker-tab ${pk.id === pack.id ? 'is-active' : ''}" data-sticker-pack="${pk.id}">${escapeHtml(pk.label)}</button>`
            ).join('')}
          </div>
          <div class="chat-sticker-grid ${pack.type === 'svg' ? 'is-svg' : pack.type === 'custom' ? 'is-custom' : ''}">
            ${gridHtml}
          </div>
        `;
        stickerPanel.querySelectorAll('[data-sticker-pack]').forEach((tb) => {
          tb.onclick = () => {
            activeStickerPack = tb.getAttribute('data-sticker-pack');
            if (activeStickerPack === 'custom' && !state.customStickersLoaded && !state.customStickersLoading) {
              loadCustomStickers({ reset: true });
            } else {
              renderStickerPanel();
            }
          };
        });

        const addBtn = document.getElementById('chatAddCustomStickerBtn');
        const fileInp = document.getElementById('chatCustomStickerFileInput');
        if (addBtn && fileInp) {
          addBtn.onclick = (ev) => {
            ev.stopPropagation();
            if (!requireAuth()) return;
            fileInp.click();
          };
          fileInp.onchange = async () => {
            const file = fileInp.files && fileInp.files[0];
            fileInp.value = '';
            if (!file) return;
            state.customStickersCreating = true;
            renderStickerPanel();
            try {
              const prepared = await prepareCustomStickerFile(file);
              if (!prepared) return;
              const formData = new FormData();
              formData.append('file', prepared.file);
              formData.append('width', String(prepared.width || 0));
              formData.append('height', String(prepared.height || 0));
              const res = await fetch(`${CONFIG.WORKER_URL}/api/stickers`, {
                method: 'POST',
                headers: state.token ? { Authorization: `Bearer ${state.token}` } : {},
                body: formData,
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) throw new Error(data.error || 'Không thể tạo sticker');
              if (data.sticker) {
                state.customStickers = [data.sticker, ...state.customStickers];
                state.customStickersLoaded = true;
                showToast(data.sticker.is_animated ? 'Đã tạo sticker GIF!' : 'Đã tạo sticker mới!');
              }
            } catch (err) {
              showToast(err?.message || 'Không thể tạo sticker');
            } finally {
              state.customStickersCreating = false;
              if (stickerPanel && !stickerPanel.hidden) renderStickerPanel();
            }
          };
        }

        document.getElementById('chatLoadMoreStickersBtn')?.addEventListener('click', (ev) => {
          ev.stopPropagation();
          loadCustomStickers({ reset: false });
        });

        stickerPanel.querySelectorAll('[data-send-sticker]').forEach((sb) => {
          const customId = sb.getAttribute('data-custom-sticker-id');
          let holdTimer = null;
          let longPressed = false;
          const promptDeleteCustomSticker = () => {
            if (!customId) return;
            const stItem = state.customStickers.find((x) => x.id === customId);
            const modal = document.getElementById('genericModal');
            const body = document.getElementById('genericModalContent');
            if (!modal || !body) return;

            const previewUrl = stItem ? sanitizeSafeUrl(stItem.url) : '';
            body.innerHTML = `
              <div class="sticker-delete-modal-body">
                ${previewUrl ? `<div class="sticker-delete-preview"><img src="${escapeHtml(previewUrl)}" alt="Sticker" /></div>` : ''}
                <div>
                  <h3 style="margin:0 0 4px;font-size:16px;">Xóa ${stItem && stItem.is_animated ? 'GIF / Sticker' : 'Sticker'} này?</h3>
                  <p style="margin:0;font-size:13px;color:var(--text-muted);">Sticker sẽ bị xóa vĩnh viễn khỏi bộ sưu tập và lưu trữ.</p>
                </div>
                <div class="sticker-delete-actions">
                  <button type="button" class="btn-secondary btn-sm" id="cancelDeleteStickerBtn">Hủy</button>
                  <button type="button" class="sticker-delete-confirm-btn" id="confirmDeleteStickerBtn">Xóa ngay</button>
                </div>
              </div>
            `;
            modal.hidden = false;

            document.getElementById('cancelDeleteStickerBtn')?.addEventListener('click', () => {
              modal.hidden = true;
            });
            document.getElementById('confirmDeleteStickerBtn')?.addEventListener('click', async (ev) => {
              const btn = ev.currentTarget;
              btn.disabled = true;
              btn.textContent = 'Đang xóa...';
              try {
                await apiFetch(`/api/stickers/${encodeURIComponent(customId)}`, { method: 'DELETE' });
                state.customStickers = state.customStickers.filter((x) => x.id !== customId);
                modal.hidden = true;
                renderStickerPanel();
                showToast('Đã xóa sticker khỏi bộ sưu tập');
              } catch (err) {
                btn.disabled = false;
                btn.textContent = 'Xóa ngay';
                showToast(err?.message || 'Không thể xóa sticker');
              }
            });
          };

          if (customId) {
            sb.addEventListener('pointerdown', () => {
              longPressed = false;
              clearTimeout(holdTimer);
              holdTimer = setTimeout(() => {
                longPressed = true;
                promptDeleteCustomSticker();
              }, 520);
            });
            ['pointerup', 'pointerleave', 'pointercancel', 'pointermove'].forEach((evt) => {
              sb.addEventListener(evt, () => clearTimeout(holdTimer));
            });
            sb.addEventListener('contextmenu', (ev) => {
              ev.preventDefault();
              clearTimeout(holdTimer);
              longPressed = true;
              promptDeleteCustomSticker();
            });
          }

          sb.onclick = () => {
            if (longPressed) {
              longPressed = false;
              return;
            }
            const payload = sb.getAttribute('data-send-sticker');
            stickerPanel.hidden = true;
            if (payload) sendChatMessage(p.handle, payload, '', []);
          };
        });
      };
      if (stickerBtn && stickerPanel) {
        stickerBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          stickerPanel.hidden = !stickerPanel.hidden;
          if (!stickerPanel.hidden) {
            if (activeStickerPack === 'custom' && !state.customStickersLoaded && !state.customStickersLoading) {
              loadCustomStickers({ reset: true });
            } else {
              renderStickerPanel();
            }
          }
        });
      }

      const sendBtn = document.getElementById('chatSendBtn');
      const formBar = document.getElementById('chatMessageForm');
      const expandToolsBtn = document.getElementById('chatComposerExpandBtn');
      let toolsExpandedManually = false;
      const syncComposerExpandState = () => {
        if (!formBar || !input) return;
        const hasText = input.value.trim().length > 0;
        const collapsed = hasText && !toolsExpandedManually;
        formBar.classList.toggle('is-typing', collapsed);
        if (expandToolsBtn) expandToolsBtn.hidden = !collapsed;
      };
      if (expandToolsBtn) {
        expandToolsBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          toolsExpandedManually = true;
          syncComposerExpandState();
          input?.focus({ preventScroll: true });
        });
      }
      if (input && sendBtn) {
        const autoResize = () => {
          input.style.height = 'auto';
          input.style.height = `${Math.min(132, input.scrollHeight)}px`;
        };
        const syncSendBtn = () => {
          sendBtn.disabled = (!input.value.trim() && state.chatPendingImages.length === 0) || state.chatSending;
        };
        const submitCurrentMessage = () => {
          const val = input.value.trim();
          const mediaToSend = [...state.chatPendingImages];
          if ((!val && !mediaToSend.length) || state.chatSending) return;
          input.value = '';
          toolsExpandedManually = false;
          state.chatPendingImages = [];
          autoResize();
          updateChatMediaPreviewBar();
          syncSendBtn();
          syncComposerExpandState();
          input.focus({ preventScroll: true });
          sendChatMessage(p.handle, val, '', mediaToSend);
        };
        const handleInputChange = () => {
          toolsExpandedManually = false;
          autoResize();
          syncSendBtn();
          syncComposerExpandState();
        };
        input.addEventListener('input', handleInputChange);
        input.addEventListener('compositionupdate', handleInputChange);
        syncComposerExpandState();
        input.addEventListener('paste', (e) => {
          if (e.clipboardData && e.clipboardData.files && e.clipboardData.files.length) {
            const imgs = Array.from(e.clipboardData.files).filter((f) => f.type && f.type.startsWith('image/'));
            if (imgs.length) {
              e.preventDefault();
              addChatPendingImages(imgs);
            }
          }
        });
        input.addEventListener('focus', () => {
          setTimeout(() => scrollChatToBottom(false), 180);
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            submitCurrentMessage();
          }
        });
        // Prevent Send button from stealing focus so mobile keyboard stays open
        sendBtn.addEventListener('mousedown', (e) => e.preventDefault());
        sendBtn.addEventListener('pointerdown', (e) => e.preventDefault());
        sendBtn.addEventListener('click', () => submitCurrentMessage());
        syncSendBtn();
      }
      return;
    }

    // Inbox / Thread List + Search people
    const q = (state.chatUserSearchQuery || '').trim();
    const allThreads = state.chatThreads || [];
    const archivedThreads = allThreads.filter((t) => Boolean(t.is_archived));
    const inboxThreads = allThreads.filter((t) => !t.is_archived);
    const archivedUnreadCount = archivedThreads.reduce((sum, t) => sum + Number(t.unread_count || 0), 0);
    const isArchivedTab = state.chatListTab === 'archived';
    const threads = isArchivedTab ? archivedThreads : inboxThreads;
    const threadHandles = new Set(allThreads.filter((t) => t.user && t.user.handle).map((t) => t.user.handle.toLowerCase()));
    const suggestions = !isArchivedTab
      ? (state.chatPickerUsers || [])
          .filter((u) => (q ? true : !threadHandles.has(u.handle.toLowerCase())))
          .slice(0, q ? 6 : 5)
      : [];

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <h1 class="topbar-title spac2-chat-brand">Spac2 <span>Chat</span></h1>
          <button type="button" class="chat-plus-group-btn" id="openCreateGroupBtn" title="Tạo nhóm chat" aria-label="Tạo nhóm chat">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </button>
        </div>
      </header>
      <div class="chat-search-bar">
        <input type="search" id="chatUserSearchInput" value="${escapeHtml(q)}" placeholder="Search people to message..." autocomplete="off" />
      </div>
      ${
        !q
          ? `<div class="feed-tabs">
              <button type="button" class="tab-btn ${!isArchivedTab ? 'is-active' : ''}" data-chat-list-tab="inbox">Tin nhắn</button>
              <button type="button" class="tab-btn ${isArchivedTab ? 'is-active' : ''}" data-chat-list-tab="archived">
                <span>Lưu trữ${archivedThreads.length ? ` (${archivedThreads.length})` : ''}</span>
                ${archivedUnreadCount > 0 ? `<span class="chat-archive-dot" title="Có tin nhắn chưa đọc từ người lạ" aria-label="Có tin nhắn chưa đọc"></span>` : ''}
              </button>
            </div>`
          : ''
      }
      <div class="chat-thread-list">
        ${
          !q && state.chatLoading && !allThreads.length
            ? `<div class="empty-state"><p>Loading conversations...</p></div>`
            : !q && threads.length
            ? threads
                .map((t) => {
                  const lm = t.last_message || {};
                  if (t.is_group && t.group) {
                    const grp = t.group;
                    const lmContentStr = String(lm.content || '');
                    const lmIsSticker =
                      lmContentStr.startsWith('__ORBIT_STICKER__:') ||
                      lmContentStr.startsWith('__ORBIT_STICKER_URL__:');
                    const senderPrefix = lm.is_mine
                      ? 'You: '
                      : lm.sender_name || lm.sender_handle
                      ? `${lm.sender_name || lm.sender_handle}: `
                      : '';
                    const grpPreview = lmIsSticker
                      ? `${senderPrefix}Sticker`
                      : lm.shared_post_id && !lm.content
                      ? `${senderPrefix}Đã chia sẻ bài viết`
                      : lm.media_count && !lm.content
                      ? `${senderPrefix}Đã gửi ${lm.media_count} ảnh`
                      : `${senderPrefix}${lm.content || 'Nhóm mới tạo'}`;
                    return `
                    <button type="button" class="chat-thread-item ${t.unread_count > 0 ? 'is-unread' : ''}" data-open-group="${escapeHtml(grp.id)}">
                      ${renderGroupAvatarHtml(grp)}
                      <div class="chat-thread-meta">
                        <div class="chat-thread-top">
                          <span class="chat-thread-name">${escapeHtml(grp.name)}<span class="chat-group-count-pill"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>${Number(grp.member_count || 1)}</span>${t.is_pinned ? ' <span title="Đã ghim" style="font-size:12px;">📌</span>' : ''}</span>
                          <span class="chat-thread-time">${lm.created_at ? formatRelativeTime(lm.created_at) : ''}</span>
                        </div>
                        <div class="chat-thread-bottom">
                          <span class="chat-thread-preview">${escapeHtml(grpPreview)}</span>
                          ${t.unread_count > 0 ? `<span class="chat-unread-pill">${t.unread_count}</span>` : ''}
                        </div>
                      </div>
                    </button>`;
                  }
                  const lmMilestone = parseStreakMilestoneMessage(lm);
                  const lmContentStr = String(lm.content || '');
                  const lmIsSticker =
                    lmContentStr.startsWith('__ORBIT_STICKER__:') ||
                    lmContentStr.startsWith('__ORBIT_STICKER_URL__:');
                  const preview = lmMilestone
                    ? `Đạt cột mốc chuỗi ${lmMilestone.days} ngày!`
                    : lmIsSticker
                    ? (lm.is_mine ? 'You: Sticker' : 'Sticker')
                    : lm.shared_post_id && !lm.content
                    ? (lm.is_mine ? 'You shared a post' : 'Sent a post')
                    : lm.media_count && !lm.content
                    ? (lm.is_mine ? `You sent ${lm.media_count} photo(s)` : `Sent ${lm.media_count} photo(s)`)
                    : (lm.is_mine ? `You: ${lm.content}` : lm.content || '');
                  return `
                  <button type="button" class="chat-thread-item ${t.unread_count > 0 ? 'is-unread' : ''}" data-open-chat="${escapeHtml(t.user.handle)}" data-chat-thread-handle="${escapeHtml(t.user.handle)}" data-chat-thread-name="${escapeHtml(t.user.name || t.user.handle)}">
                    ${renderStreakAvatar(t.user, t.streak, 'avatar-md')}
                    <div class="chat-thread-meta">
                      <div class="chat-thread-top">
                        <span class="chat-thread-name">${escapeHtml(t.user.name || t.user.handle)}${renderVerifiedBadge(t.user)} ${renderStreakBadge(t.streak)}${t.is_pinned ? ' <span title="Đã ghim" style="font-size:12px;">📌</span>' : ''}</span>
                        <span class="chat-thread-time">${lm.created_at ? formatRelativeTime(lm.created_at) : ''}</span>
                      </div>
                      <div class="chat-thread-bottom">
                        <span class="chat-thread-preview">${escapeHtml(preview)}</span>
                        ${t.unread_count > 0 ? `<span class="chat-unread-pill">${t.unread_count}</span>` : ''}
                      </div>
                    </div>
                  </button>`;
                })
                .join('')
            : !q
            ? isArchivedTab
              ? `<div class="empty-state"><h3>Chưa có đoạn chat lưu trữ</h3><p>Ấn giữ vào một đoạn chat để chuyển vào Lưu trữ.</p></div>`
              : `<div class="empty-state"><h3>No messages yet</h3><p>Pick someone below or tap Share → Send in Chat on any post.</p></div>`
            : ''
        }
        ${
          suggestions.length
            ? `<div style="padding:10px 16px 6px; font-size:12.5px; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.04em;">${
                q ? 'Search results' : 'Following'
              }</div>
              ${suggestions
                .map(
                  (u) => `
                <button type="button" class="chat-thread-item" data-open-chat="${escapeHtml(u.handle)}">
                  ${renderAvatar(u, 'avatar-md')}
                  <div class="chat-thread-meta">
                    <div class="chat-thread-top">
                      <span class="chat-thread-name">${escapeHtml(u.name || u.handle)}${renderVerifiedBadge(u)}</span>
                    </div>
                    <div class="chat-thread-bottom">
                      <span class="chat-thread-preview">@${escapeHtml(u.handle)}</span>
                    </div>
                  </div>
                </button>`
                )
                .join('')}`
            : q
            ? `<div class="empty-state"><p>No users matching "${escapeHtml(q)}".</p></div>`
            : ''
        }
      </div>
    `;

    document.getElementById('openCreateGroupBtn')?.addEventListener('click', openCreateGroupModal);
    el.querySelectorAll('[data-open-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const gid = btn.getAttribute('data-open-group');
        if (gid) navigate('chat', { chatGroupId: gid, chatHandle: null });
      });
    });

    const searchInput = document.getElementById('chatUserSearchInput');
    if (searchInput) {
      let chatSearchTimer = null;
      searchInput.oninput = () => {
        state.chatUserSearchQuery = searchInput.value;
        clearTimeout(chatSearchTimer);
        chatSearchTimer = setTimeout(async () => {
          try {
            const res = await apiFetch(`/api/chat/users?q=${encodeURIComponent(state.chatUserSearchQuery.trim())}`, { silent: true });
            state.chatPickerUsers = Array.isArray(res.users) ? res.users : [];
            if (state.view === 'chat' && !state.chatActiveHandle) {
              renderChatView();
              const inp = document.getElementById('chatUserSearchInput');
              if (inp) {
                inp.focus();
                inp.setSelectionRange(inp.value.length, inp.value.length);
              }
            }
          } catch {
            // Ignore search error
          }
        }, 240);
      };
    }

    el.querySelectorAll('[data-chat-list-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.getAttribute('data-chat-list-tab') === 'archived' ? 'archived' : 'inbox';
        if (state.chatListTab === nextTab) return;
        state.chatListTab = nextTab;
        renderChatView();
      });
    });

    // Long-press or right-click a conversation on the main chat list to pin, archive, or delete (D1 + R2)
    const threadItems = el.querySelectorAll('.chat-thread-item[data-chat-thread-handle]');
    const openThreadContextMenu = (handle, displayName, anchorPos = null) => {
      closeChatMessageMenu();
      const threadObj = (state.chatThreads || []).find(
        (t) => t.user && t.user.handle.toLowerCase() === String(handle).toLowerCase()
      );
      const isPinned = Boolean(threadObj && threadObj.is_pinned);
      const isArchived = Boolean(threadObj && threadObj.is_archived);

      const backdrop = document.createElement('div');
      backdrop.id = 'orbitChatMsgPopupBackdrop';
      backdrop.className = 'chat-msg-popup-backdrop';
      backdrop.innerHTML = `
        <div class="chat-msg-context-popup" role="dialog" aria-label="Tùy chọn đoạn chat">
          <div class="chat-msg-context-card">
            <div style="padding:7px 10px 6px; font-size:12.5px; font-weight:700; color:var(--text-muted); border-bottom:1px solid var(--border); margin-bottom:4px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
              ${escapeHtml(displayName || `@${handle}`)}
            </div>
            <button type="button" data-thread-sheet-pin>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>
              <span>${isPinned ? 'Bỏ ghim đoạn chat' : 'Ghim đoạn chat'}</span>
            </button>
            <button type="button" data-thread-sheet-archive>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>
              <span>${isArchived ? 'Bỏ lưu trữ' : 'Lưu trữ'}</span>
            </button>
            <button type="button" data-thread-sheet-report>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>
              <span>Báo cáo spam</span>
            </button>
            <button type="button" class="danger" data-thread-sheet-delete>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              <span>Xóa đoạn chat</span>
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);

      const popup = backdrop.querySelector('.chat-msg-context-popup');
      if (popup) {
        const popW = popup.offsetWidth || 232;
        const popH = popup.offsetHeight || 175;
        const ax = anchorPos && Number.isFinite(anchorPos.x) ? anchorPos.x : window.innerWidth / 2;
        const ay = anchorPos && Number.isFinite(anchorPos.y) ? anchorPos.y : window.innerHeight / 2;
        const left = Math.max(10, Math.min(window.innerWidth - popW - 10, ax - popW / 2));
        const openAbove = ay + popH + 14 > window.innerHeight && ay - popH - 14 >= 12;
        const top = openAbove ? ay - popH - 10 : Math.max(12, Math.min(window.innerHeight - popH - 12, ay + 10));
        popup.style.left = `${Math.round(left)}px`;
        popup.style.top = `${Math.round(top)}px`;
        popup.style.transformOrigin = `center ${openAbove ? 'bottom' : 'top'}`;
      }

      backdrop.addEventListener('click', (ev) => {
        if (ev.target === backdrop) closeChatMessageMenu();
      });
      backdrop.querySelector('[data-thread-sheet-pin]')?.addEventListener('click', () => {
        closeChatMessageMenu();
        toggleChatThreadPref(handle, 'pin');
      });
      backdrop.querySelector('[data-thread-sheet-archive]')?.addEventListener('click', () => {
        closeChatMessageMenu();
        toggleChatThreadPref(handle, 'archive');
      });
      backdrop.querySelector('[data-thread-sheet-report]')?.addEventListener('click', () => {
        closeChatMessageMenu();
        openReportChatModal(handle, displayName);
      });
      backdrop.querySelector('[data-thread-sheet-delete]')?.addEventListener('click', () => {
        closeChatMessageMenu();
        deleteChatThread(handle);
      });
    };

    threadItems.forEach((item) => {
      const handle = item.getAttribute('data-chat-thread-handle');
      const displayName = item.getAttribute('data-chat-thread-name') || handle;
      let holdTimer = null;
      let held = false;
      item.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        const px = ev.clientX;
        const py = ev.clientY;
        held = false;
        clearTimeout(holdTimer);
        holdTimer = setTimeout(() => {
          held = true;
          openThreadContextMenu(handle, displayName, { x: px, y: py });
        }, 460);
      });
      const cancelHold = () => clearTimeout(holdTimer);
      item.addEventListener('pointerup', cancelHold);
      item.addEventListener('pointercancel', cancelHold);
      item.addEventListener('pointermove', cancelHold);
      item.addEventListener('click', (ev) => {
        if (held) {
          ev.preventDefault();
          ev.stopPropagation();
          held = false;
        }
      }, true);
      item.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        openThreadContextMenu(handle, displayName, { x: ev.clientX, y: ev.clientY });
      });
    });
  }

  function renderGroupAvatarHtml(group, extraClass = '') {
    const safeAvatar = group && group.avatar_url ? sanitizeSafeUrl(group.avatar_url, { allowDataImage: true, allowBlob: true }) : '';
    const initials = String((group && group.name) || 'G').trim().slice(0, 2).toUpperCase();
    return `<div class="chat-group-avatar-badge ${extraClass}">${
      safeAvatar ? `<img src="${escapeHtml(safeAvatar)}" alt="${escapeHtml(group?.name || 'Group')}" />` : escapeHtml(initials)
    }</div>`;
  }

  function normalizeGroupSearchText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'd')
      .toLowerCase()
      .trim();
  }

  function createGroupUserSearcher({ getExcludedHandles = () => new Set(), limit = 40 } = {}) {
    const knownUsers = new Map();
    const queryCache = new Map();
    let timer = null;
    let seq = 0;
    let fetchedDefault = false;

    const addUsers = (list) => {
      if (!Array.isArray(list)) return;
      for (const u of list) {
        if (!u || !u.handle) continue;
        const key = String(u.handle).toLowerCase();
        const prev = knownUsers.get(key);
        knownUsers.set(key, prev ? { ...prev, ...u } : u);
      }
    };

    addUsers(state.chatPickerUsers || []);
    if (Array.isArray(state.chatThreads)) {
      addUsers(state.chatThreads.filter((t) => !t.is_group && t.partner).map((t) => t.partner));
    }

    const filterAndRank = (rawQuery) => {
      const cleanQ = String(rawQuery || '').replace(/^@+/, '').trim();
      const lowerQ = cleanQ.toLowerCase();
      const normQ = normalizeGroupSearchText(cleanQ);
      const excluded = getExcludedHandles();
      const myHandle = String(state.user?.handle || '').toLowerCase();

      const scored = [];
      for (const u of knownUsers.values()) {
        const hLower = String(u.handle || '').toLowerCase();
        if (!hLower || hLower === myHandle || excluded.has(hLower)) continue;
        if (!normQ) {
          const boost = (u.is_following && u.follows_me ? 2 : u.is_following ? 1 : 0);
          scored.push({ u, score: boost });
          continue;
        }
        const nNorm = normalizeGroupSearchText(u.name || u.handle);
        let score = -1;
        if (hLower === lowerQ) score = 100;
        else if (hLower.startsWith(lowerQ)) score = 80;
        else if (nNorm === normQ) score = 70;
        else if (nNorm.startsWith(normQ) || nNorm.split(/\s+/).some((w) => w.startsWith(normQ))) score = 60;
        else if (hLower.includes(lowerQ)) score = 45;
        else if (nNorm.includes(normQ)) score = 35;

        if (score >= 0) {
          if (u.is_following && u.follows_me) score += 4;
          else if (u.is_following) score += 2;
          scored.push({ u, score });
        }
      }

      scored.sort((a, b) => b.score - a.score || String(a.u.name || a.u.handle).localeCompare(String(b.u.name || b.u.handle)));
      return scored.slice(0, limit).map((x) => x.u);
    };

    const search = (rawQuery, { onResults, onLoading } = {}) => {
      const cleanQ = String(rawQuery || '').replace(/^@+/, '').trim();
      const normQ = normalizeGroupSearchText(cleanQ);
      clearTimeout(timer);
      const currentSeq = ++seq;

      const localMatches = filterAndRank(cleanQ);
      if (onResults) onResults(localMatches, { fromCache: true, query: cleanQ });

      if (!cleanQ) {
        if (fetchedDefault || knownUsers.size >= 8) return;
        fetchedDefault = true;
        if (onLoading) onLoading(true);
        apiFetch('/api/chat/users?q=', { silent: true })
          .then((res) => {
            if (currentSeq !== seq) return;
            const list = Array.isArray(res?.users) ? res.users : [];
            addUsers(list);
            if (!state.chatPickerUsers?.length) state.chatPickerUsers = list;
            if (onResults) onResults(filterAndRank(''), { fromCache: false, query: '' });
          })
          .catch(() => {})
          .finally(() => {
            if (currentSeq === seq && onLoading) onLoading(false);
          });
        return;
      }

      if (queryCache.has(normQ)) {
        addUsers(queryCache.get(normQ));
        if (onResults) onResults(filterAndRank(cleanQ), { fromCache: true, query: cleanQ });
        return;
      }

      if (cleanQ.length < 2 && localMatches.length >= 3) return;

      timer = setTimeout(async () => {
        if (currentSeq !== seq) return;
        if (onLoading) onLoading(true);
        try {
          const res = await apiFetch(`/api/chat/users?q=${encodeURIComponent(cleanQ)}`, { silent: true });
          if (currentSeq !== seq) return;
          const list = Array.isArray(res?.users) ? res.users : [];
          queryCache.set(normQ, list);
          addUsers(list);
          if (onResults) onResults(filterAndRank(cleanQ), { fromCache: false, query: cleanQ });
        } catch {
          // Ignore transient search errors
        } finally {
          if (currentSeq === seq && onLoading) onLoading(false);
        }
      }, 320);
    };

    const destroy = () => {
      clearTimeout(timer);
      seq++;
    };

    return { addUsers, filterAndRank, search, destroy, getUser: (h) => knownUsers.get(String(h || '').toLowerCase()) };
  }

  async function openCreateGroupModal() {
    if (!requireAuth()) return;
    const modal = document.getElementById('genericModal');
    const body = document.getElementById('genericModalContent');
    if (!modal || !body) return;

    const selectedHandles = new Map();
    let searchQuery = '';
    let avatarUrl = '';
    let isSearchingRemote = false;

    const searcher = createGroupUserSearcher({
      getExcludedHandles: () => new Set(Array.from(selectedHandles.keys()).map((h) => h.toLowerCase())),
      limit: 40,
    });

    const closeModal = () => {
      searcher.destroy();
      modal.hidden = true;
    };

    body.innerHTML = `
      <div class="ios-group-modal">
        <div class="ios-modal-head">
          <h3>Tạo nhóm chat mới</h3>
          <button type="button" class="ios-close-btn" id="closeCreateGroupBtn" aria-label="Đóng">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div class="ios-group-modal-body">
          <div class="ios-group-card ios-group-row" style="gap:12px;">
            <label class="ios-group-hero-avatar" id="createGroupAvatarPreview" style="width:56px;height:56px;cursor:pointer;flex-shrink:0;" title="Chọn & cân chỉnh ảnh nhóm">
              <input type="file" id="createGroupAvatarFile" accept="image/*" hidden />
              <span class="ios-group-avatar-placeholder" style="width:24px;height:24px;display:inline-flex;">${ICONS.camera}</span>
              <span class="ios-group-avatar-badge" aria-hidden="true">✎</span>
            </label>
            <input type="text" id="createGroupNameInput" placeholder="Nhập tên nhóm..." maxlength="60" autocomplete="off" style="flex:1;min-width:0;border:none;outline:none;background:transparent;font-size:15px;font-weight:600;" />
          </div>
          <div class="group-picker-chips" id="createGroupChips" hidden></div>
          <div class="ios-group-section-title" id="createGroupMemberTitle">Chọn thành viên (1/10)</div>
          <div class="ios-group-card">
            <div class="ios-search-row">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <input type="search" id="createGroupUserSearch" placeholder="Tìm theo tên hoặc @handle..." autocomplete="off" style="width:100%;border:none;outline:none;background:transparent;font-size:14px;" />
            </div>
            <div id="createGroupUserList" class="group-user-scroll-list"></div>
          </div>
          <button type="button" class="btn-primary" id="submitCreateGroupBtn" style="width:100%;padding:12px 16px;font-size:15px;">Tạo nhóm (1 thành viên)</button>
        </div>
      </div>
    `;

    modal.hidden = false;

    const chipsEl = document.getElementById('createGroupChips');
    const titleEl = document.getElementById('createGroupMemberTitle');
    const listEl = document.getElementById('createGroupUserList');
    const submitBtn = document.getElementById('submitCreateGroupBtn');
    const searchInput = document.getElementById('createGroupUserSearch');
    const avatarLabel = document.getElementById('createGroupAvatarPreview');

    const updateAvatarPreview = (url) => {
      if (!avatarLabel) return;
      const oldImg = avatarLabel.querySelector('img');
      const oldPlaceholder = avatarLabel.querySelector('.ios-group-avatar-placeholder');
      if (url) {
        if (oldPlaceholder) oldPlaceholder.style.display = 'none';
        if (oldImg) {
          oldImg.src = sanitizeSafeUrl(url);
        } else {
          const img = document.createElement('img');
          img.src = sanitizeSafeUrl(url);
          img.alt = 'Group';
          avatarLabel.insertBefore(img, avatarLabel.querySelector('.ios-group-avatar-badge'));
        }
      }
    };

    const updateSelectionChrome = () => {
      const total = 1 + selectedHandles.size;
      if (titleEl) titleEl.textContent = `Chọn thành viên (${total}/10)`;
      if (submitBtn && !submitBtn.disabled) {
        submitBtn.textContent = `Tạo nhóm (${total} thành viên)`;
      }
      if (chipsEl) {
        if (selectedHandles.size === 0) {
          chipsEl.hidden = true;
          chipsEl.innerHTML = '';
        } else {
          chipsEl.hidden = false;
          chipsEl.innerHTML = Array.from(selectedHandles.values())
            .map(
              (u) =>
                `<span class="group-picker-chip">${escapeHtml(u.name || `@${u.handle}`)}<button type="button" data-remove-pick="${escapeHtml(u.handle)}" aria-label="Bỏ chọn">×</button></span>`
            )
            .join('');
          chipsEl.querySelectorAll('[data-remove-pick]').forEach((btn) => {
            btn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              selectedHandles.delete(btn.getAttribute('data-remove-pick'));
              updateSelectionChrome();
              renderUserList(searcher.filterAndRank(searchQuery));
            });
          });
        }
      }
    };

    const renderUserList = (users) => {
      if (!listEl) return;
      if (!users || users.length === 0) {
        listEl.innerHTML = isSearchingRemote
          ? '<div class="group-user-empty">Đang tìm kiếm...</div>'
          : '<div class="group-user-empty">Không tìm thấy người dùng phù hợp</div>';
        return;
      }
      listEl.innerHTML = users
        .map(
          (u) => `
          <div class="group-member-row" style="cursor:pointer;" data-add-pick="${escapeHtml(u.handle)}">
            ${renderAvatar(u, 'avatar-sm')}
            <div class="group-member-meta">
              <strong>${escapeHtml(u.name || u.handle)}${renderVerifiedBadge(u)}</strong>
              <span>@${escapeHtml(u.handle)}</span>
            </div>
            <button type="button" class="ios-add-circle-btn" aria-label="Thêm">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </button>
          </div>`
        )
        .join('');

      listEl.querySelectorAll('[data-add-pick]').forEach((row) => {
        row.addEventListener('click', () => {
          if (1 + selectedHandles.size >= 10) {
            showToast('Nhóm tối đa 10 thành viên.');
            return;
          }
          const h = row.getAttribute('data-add-pick');
          const u = searcher.getUser(h);
          if (u) {
            selectedHandles.set(u.handle, u);
            updateSelectionChrome();
            renderUserList(searcher.filterAndRank(searchQuery));
          }
        });
      });
    };

    document.getElementById('closeCreateGroupBtn')?.addEventListener('click', closeModal);

    document.getElementById('createGroupAvatarFile')?.addEventListener('change', (ev) => {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!f) return;
      if (!f.type.startsWith('image/')) {
        showToast('Vui lòng chọn tệp hình ảnh.');
        return;
      }
      openImageCropModal({
        file: f,
        title: 'Cân chỉnh ảnh đại diện nhóm',
        aspectRatio: 1,
        isCircle: true,
        outputWidth: 512,
        outputHeight: 512,
        useOverlay: true,
        cancelLabel: 'Hủy',
        applyLabel: 'Dùng ảnh này',
        onConfirm: async (croppedFile) => {
          try {
            showToast('Đang tải ảnh nhóm lên...');
            const compressed = await compressImageUnder200KB(croppedFile);
            const fd = new FormData();
            fd.append('file', compressed);
            fd.append('folder', 'avatar');
            const res = await apiFetch('/api/media/upload', { method: 'POST', body: fd });
            if (res && res.url) {
              avatarUrl = res.url;
              updateAvatarPreview(avatarUrl);
              showToast('Đã chọn ảnh đại diện nhóm');
            }
          } catch (err) {
            showToast(err.message || 'Lỗi tải ảnh nhóm');
          }
        },
      });
    });

    searchInput?.addEventListener('input', () => {
      searchQuery = searchInput.value;
      searcher.search(searchQuery, {
        onLoading: (loading) => {
          isSearchingRemote = loading;
          if (loading && listEl && !listEl.querySelector('.group-member-row')) {
            listEl.innerHTML = '<div class="group-user-empty">Đang tìm kiếm...</div>';
          }
        },
        onResults: (users) => {
          renderUserList(users);
        },
      });
    });

    submitBtn?.addEventListener('click', async () => {
      const gName = (document.getElementById('createGroupNameInput')?.value || '').trim();
      if (!gName) {
        showToast('Vui lòng nhập tên nhóm.');
        document.getElementById('createGroupNameInput')?.focus();
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang tạo nhóm...';
      try {
        const res = await apiFetch('/api/groups', {
          method: 'POST',
          body: JSON.stringify({
            name: gName,
            avatar_url: avatarUrl,
            member_handles: Array.from(selectedHandles.keys()),
          }),
        });
        closeModal();
        await loadChatThreads();
        if (res && res.group && res.group.id) {
          navigate('chat', { chatGroupId: res.group.id, chatHandle: null });
        }
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = `Tạo nhóm (${1 + selectedHandles.size} thành viên)`;
        showToast(err.message || 'Không thể tạo nhóm.');
      }
    });

    updateSelectionChrome();
    searcher.search('', { onResults: renderUserList });
    setTimeout(() => document.getElementById('createGroupNameInput')?.focus(), 60);
  }

  async function openGroupAdminModal(groupId) {
    if (!groupId || !requireAuth()) return;
    const modal = document.getElementById('genericModal');
    const body = document.getElementById('genericModalContent');
    if (!modal || !body) return;

    body.innerHTML = `<div style="padding:28px;text-align:center;">Đang tải thông tin nhóm...</div>`;
    modal.hidden = false;

    let addMemberSearcher = null;
    let memberFilterQuery = '';

    const closeModal = () => {
      if (addMemberSearcher) addMemberSearcher.destroy();
      modal.hidden = true;
    };

    const refreshAdmin = async ({ preserveScroll = true } = {}) => {
      const prevScrollTop = preserveScroll ? body.querySelector('.ios-group-modal-body')?.scrollTop || 0 : 0;
      if (addMemberSearcher) {
        addMemberSearcher.destroy();
        addMemberSearcher = null;
      }
      try {
        const data = await apiFetch(`/api/groups/${encodeURIComponent(groupId)}`);
        const g = data.group;
        const members = Array.isArray(data.members) ? data.members : [];
        state.chatActiveGroup = g;
        state.chatGroupMembers = members;

        const isOwner = g.my_role === 'owner';
        const isAdminOrOwner = isOwner || g.my_role === 'admin';
        const canEditInfo = isAdminOrOwner || !g.only_admin_edit;
        const canInvite = isAdminOrOwner || !g.only_admin_invite;
        const maxMembers = g.max_members || 10;

        const roleText = (r) => (r === 'owner' ? 'Trưởng nhóm' : r === 'admin' ? 'Quản trị viên' : 'Thành viên');
        const safeAv = g.avatar_url ? sanitizeSafeUrl(g.avatar_url) : '';

        const renderMemberRows = (filterQ = '') => {
          const normQ = normalizeGroupSearchText(filterQ.replace(/^@+/, ''));
          const filtered = normQ
            ? members.filter(
                (m) =>
                  String(m.handle || '').toLowerCase().includes(normQ) ||
                  normalizeGroupSearchText(m.name || '').includes(normQ)
              )
            : members;
          if (!filtered.length) {
            return '<div class="group-user-empty">Không tìm thấy thành viên nào</div>';
          }
          return filtered
            .map((m) => {
              const isMe = state.user && m.handle.toLowerCase() === state.user.handle.toLowerCase();
              const canKick = !isMe && isAdminOrOwner && m.role !== 'owner' && (isOwner || m.role !== 'admin');
              return `
              <div class="group-member-row">
                ${renderAvatar(m, 'avatar-sm')}
                <div class="group-member-meta">
                  <strong>
                    ${escapeHtml(m.name)}${renderVerifiedBadge(m)}
                    ${m.role === 'owner' ? '<span class="group-role-badge is-owner">Trưởng nhóm</span>' : m.role === 'admin' ? '<span class="group-role-badge is-admin">QTV</span>' : ''}
                  </strong>
                  <span>@${escapeHtml(m.handle)}${isMe ? ' · Bạn' : ''}</span>
                </div>
                <div style="display:flex;gap:5px;flex-shrink:0;">
                  ${
                    isOwner && !isMe
                      ? `<button type="button" class="btn-secondary btn-sm" data-grp-toggle-role="${escapeHtml(m.handle)}" data-cur-role="${escapeHtml(m.role)}">${m.role === 'admin' ? 'Hạ QTV' : 'Đặt QTV'}</button>`
                      : ''
                  }
                  ${
                    canKick
                      ? `<button type="button" class="btn-secondary btn-sm" style="color:#ef4444;" data-grp-kick="${escapeHtml(m.handle)}">Xóa</button>`
                      : ''
                  }
                </div>
              </div>`;
            })
            .join('');
        };

        body.innerHTML = `
          <div class="ios-group-modal">
            <div class="ios-modal-head">
              <h3>Quản trị nhóm</h3>
              <button type="button" class="ios-close-btn" id="closeGroupAdminBtn" aria-label="Đóng">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <div class="ios-group-modal-body">
              <div class="ios-group-hero">
                <label class="ios-group-hero-avatar" style="${canEditInfo ? 'cursor:pointer;' : ''}" title="${canEditInfo ? 'Đổi & cân chỉnh ảnh nhóm' : ''}">
                  ${canEditInfo ? '<input type="file" id="grpAdminAvatarFile" accept="image/*" hidden />' : ''}
                  ${safeAv ? `<img src="${escapeHtml(safeAv)}" alt="${escapeHtml(g.name)}" />` : escapeHtml(String(g.name || 'G').slice(0, 2).toUpperCase())}
                  ${canEditInfo ? '<span class="ios-group-avatar-badge" aria-hidden="true">✎</span>' : ''}
                </label>
                <div style="display:flex;align-items:center;gap:6px;width:100%;justify-content:center;">
                  ${
                    canEditInfo
                      ? `<input type="text" id="grpAdminNameInput" value="${escapeHtml(g.name)}" maxlength="60" autocomplete="off" style="text-align:center;font-size:17px;font-weight:800;border:1px solid var(--border);border-radius:10px;padding:5px 10px;background:var(--bg-subtle);max-width:220px;" />
                         <button type="button" class="btn-primary btn-sm" id="grpAdminSaveNameBtn" disabled>Lưu</button>`
                      : `<strong style="font-size:18px;">${escapeHtml(g.name)}</strong>`
                  }
                </div>
                <span style="font-size:12.5px;color:var(--text-muted);">${members.length}/${maxMembers} thành viên · Bạn là <strong>${roleText(g.my_role)}</strong></span>
              </div>

              <div class="ios-group-section-title">Thông báo &amp; Tùy chọn</div>
              <div class="ios-group-card" style="padding:10px;">
                ${
                  g.invite_code
                    ? `<div class="ios-group-row" style="padding:4px 4px 10px;margin-bottom:8px;">
                         <div style="min-width:0;flex:1;">
                           <div style="font-size:12px;font-weight:700;color:var(--text-muted);">Link mời cố định</div>
                           <div style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text);">${escapeHtml(`${window.location.origin}/#join-group/${g.invite_code}`)}</div>
                         </div>
                         <button type="button" class="btn-secondary btn-sm" id="grpCopyInviteBtn" style="flex-shrink:0;">Copy link</button>
                       </div>`
                    : ''
                }
                <div class="ios-seg-ctrl" id="grpNotifySeg">
                  <button type="button" class="ios-seg-btn ${g.notify_mode === 'all' ? 'is-active' : ''}" data-notify-mode="all">Tất cả</button>
                  <button type="button" class="ios-seg-btn ${g.notify_mode === 'mentions' ? 'is-active' : ''}" data-notify-mode="mentions">Chỉ @nhắc</button>
                  <button type="button" class="ios-seg-btn ${g.notify_mode === 'mute' ? 'is-active' : ''}" data-notify-mode="mute">Tắt thông báo</button>
                </div>
                <div class="ios-group-row" style="margin-top:8px;padding:8px 4px 2px;border-bottom:none;">
                  <span style="font-size:13.5px;font-weight:600;">Ghim nhóm lên đầu</span>
                  <label class="ios-toggle-switch">
                    <input type="checkbox" id="grpPinToggle" ${g.is_pinned ? 'checked' : ''} />
                    <span class="ios-toggle-slider"></span>
                  </label>
                </div>
              </div>

              ${
                isAdminOrOwner
                  ? `<div class="ios-group-section-title">Quyền hạn quản trị nhóm</div>
                     <div class="ios-group-card">
                       <div class="ios-group-row">
                         <span style="font-size:13.5px;font-weight:600;">Chỉ QTV sửa tên &amp; ảnh nhóm</span>
                         <label class="ios-toggle-switch">
                           <input type="checkbox" data-grp-perm="only_admin_edit" ${g.only_admin_edit ? 'checked' : ''} />
                           <span class="ios-toggle-slider"></span>
                         </label>
                       </div>
                       <div class="ios-group-row">
                         <span style="font-size:13.5px;font-weight:600;">Chỉ QTV thêm thành viên</span>
                         <label class="ios-toggle-switch">
                           <input type="checkbox" data-grp-perm="only_admin_invite" ${g.only_admin_invite ? 'checked' : ''} />
                           <span class="ios-toggle-slider"></span>
                         </label>
                       </div>
                       <div class="ios-group-row">
                         <span style="font-size:13.5px;font-weight:600;">Chỉ QTV được nhắn tin</span>
                         <label class="ios-toggle-switch">
                           <input type="checkbox" data-grp-perm="only_admin_send" ${g.only_admin_send ? 'checked' : ''} />
                           <span class="ios-toggle-slider"></span>
                         </label>
                       </div>
                     </div>`
                  : ''
              }

              <div class="ios-group-section-title">Thành viên (${members.length}/${maxMembers})</div>
              ${
                canInvite && members.length < maxMembers
                  ? `<div class="ios-group-card" style="padding:10px 12px;">
                       <div style="display:flex;gap:8px;">
                         <input type="text" id="grpAddMemberHandleInp" placeholder="Tìm tên hoặc nhập @handle để thêm..." autocomplete="off" style="flex:1;min-width:0;border:1px solid var(--border);border-radius:10px;padding:7px 10px;font-size:13.5px;background:var(--bg);" />
                         <button type="button" class="btn-primary btn-sm" id="grpAddMemberBtn">Thêm</button>
                       </div>
                       <div id="grpAddMemberSuggestions" class="grp-add-suggestions" hidden></div>
                     </div>`
                  : ''
              }
              <div class="ios-group-card">
                ${
                  members.length > 5
                    ? `<div class="ios-search-row">
                         <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                         <input type="search" id="grpMemberFilterInp" value="${escapeHtml(memberFilterQuery)}" placeholder="Lọc thành viên trong nhóm..." autocomplete="off" style="width:100%;border:none;outline:none;background:transparent;font-size:13.5px;" />
                       </div>`
                    : ''
                }
                <div id="grpMembersListWrap" class="group-user-scroll-list">${renderMemberRows(memberFilterQuery)}</div>
              </div>

              <div style="display:flex;flex-direction:column;gap:8px;margin-top:4px;">
                <button type="button" class="btn-secondary" id="grpLeaveBtn" style="width:100%;color:#ef4444;">Rời khỏi nhóm</button>
                ${isOwner ? `<button type="button" class="sticker-delete-confirm-btn" id="grpDisbandBtn" style="width:100%;">Giải tán nhóm vĩnh viễn</button>` : ''}
              </div>
            </div>
          </div>
        `;

        const scrollBody = body.querySelector('.ios-group-modal-body');
        if (scrollBody && prevScrollTop > 0) {
          scrollBody.scrollTop = prevScrollTop;
        }

        document.getElementById('closeGroupAdminBtn')?.addEventListener('click', closeModal);

        document.getElementById('grpCopyInviteBtn')?.addEventListener('click', async () => {
          if (!g.invite_code) return;
          const url = `${window.location.origin}/#join-group/${g.invite_code}`;
          await copyToClipboard(url);
          showToast('Đã sao chép link mời nhóm cố định!');
        });

        const nameInput = document.getElementById('grpAdminNameInput');
        const saveNameBtn = document.getElementById('grpAdminSaveNameBtn');
        const saveGroupName = async () => {
          const nextName = (nameInput?.value || '').trim();
          if (!nextName || nextName === g.name) return;
          if (saveNameBtn) {
            saveNameBtn.disabled = true;
            saveNameBtn.textContent = 'Đang lưu...';
          }
          try {
            await apiFetch(`/api/groups/${encodeURIComponent(groupId)}`, {
              method: 'PATCH',
              body: JSON.stringify({ name: nextName }),
            });
            showToast('Đã đổi tên nhóm');
            await refreshAdmin();
            if (state.chatActiveGroupId === groupId) loadGroupChat(groupId, { silent: true });
          } catch (err) {
            if (saveNameBtn) {
              saveNameBtn.disabled = false;
              saveNameBtn.textContent = 'Lưu';
            }
            showToast(err.message || 'Không thể đổi tên');
          }
        };
        nameInput?.addEventListener('input', () => {
          const val = nameInput.value.trim();
          if (saveNameBtn) saveNameBtn.disabled = !val || val === g.name;
        });
        nameInput?.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            saveGroupName();
          }
        });
        saveNameBtn?.addEventListener('click', saveGroupName);

        document.getElementById('grpAdminAvatarFile')?.addEventListener('change', (ev) => {
          const f = ev.target.files && ev.target.files[0];
          ev.target.value = '';
          if (!f) return;
          if (!f.type.startsWith('image/')) {
            showToast('Vui lòng chọn tệp hình ảnh.');
            return;
          }
          openImageCropModal({
            file: f,
            title: 'Cân chỉnh ảnh đại diện nhóm',
            aspectRatio: 1,
            isCircle: true,
            outputWidth: 512,
            outputHeight: 512,
            useOverlay: true,
            cancelLabel: 'Hủy',
            applyLabel: 'Cập nhật ảnh',
            onConfirm: async (croppedFile) => {
              try {
                showToast('Đang tải ảnh nhóm lên...');
                const compressed = await compressImageUnder200KB(croppedFile);
                const fd = new FormData();
                fd.append('file', compressed);
                fd.append('folder', 'avatar');
                const up = await apiFetch('/api/media/upload', { method: 'POST', body: fd });
                if (up && up.url) {
                  await apiFetch(`/api/groups/${encodeURIComponent(groupId)}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ avatar_url: up.url }),
                  });
                  showToast('Đã cập nhật ảnh nhóm');
                  await refreshAdmin();
                  if (state.chatActiveGroupId === groupId) loadGroupChat(groupId, { silent: true });
                }
              } catch (err) {
                showToast(err.message || 'Không thể cập nhật ảnh nhóm');
              }
            },
          });
        });

        body.querySelectorAll('[data-notify-mode]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const mode = btn.getAttribute('data-notify-mode');
            const prevActive = body.querySelector('[data-notify-mode].is-active');
            body.querySelectorAll('[data-notify-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
            try {
              await apiFetch(`/api/groups/${encodeURIComponent(groupId)}/settings`, {
                method: 'POST',
                body: JSON.stringify({ notify_mode: mode }),
              });
              showToast(
                mode === 'mute' ? 'Đã tắt thông báo nhóm' : mode === 'mentions' ? 'Chỉ thông báo khi @nhắc tên' : 'Đã bật tất cả thông báo'
              );
            } catch (err) {
              body.querySelectorAll('[data-notify-mode]').forEach((b) => b.classList.toggle('is-active', b === prevActive));
              showToast(err.message || 'Lỗi cập nhật');
            }
          });
        });

        document.getElementById('grpPinToggle')?.addEventListener('change', async (ev) => {
          try {
            await apiFetch(`/api/groups/${encodeURIComponent(groupId)}/settings`, {
              method: 'POST',
              body: JSON.stringify({ is_pinned: ev.target.checked }),
            });
            loadChatThreads();
          } catch {
            ev.target.checked = !ev.target.checked;
          }
        });

        body.querySelectorAll('[data-grp-perm]').forEach((chk) => {
          chk.addEventListener('change', async () => {
            const field = chk.getAttribute('data-grp-perm');
            try {
              await apiFetch(`/api/groups/${encodeURIComponent(groupId)}`, {
                method: 'PATCH',
                body: JSON.stringify({ [field]: chk.checked }),
              });
              showToast('Đã cập nhật quyền nhóm');
              if (state.chatActiveGroupId === groupId) loadGroupChat(groupId, { silent: true });
            } catch (err) {
              chk.checked = !chk.checked;
              showToast(err.message || 'Không thể đổi quyền');
            }
          });
        });

        const addMemberByHandle = async (rawHandle) => {
          const clean = String(rawHandle || '').replace(/^@+/, '').trim();
          if (!clean) return;
          try {
            await apiFetch(`/api/groups/${encodeURIComponent(groupId)}/members`, {
              method: 'POST',
              body: JSON.stringify({ handles: [clean] }),
            });
            showToast(`Đã thêm @${clean}`);
            await refreshAdmin();
            if (state.chatActiveGroupId === groupId) loadGroupChat(groupId, { silent: true });
          } catch (err) {
            showToast(err.message || 'Không thể thêm thành viên');
          }
        };

        const addInp = document.getElementById('grpAddMemberHandleInp');
        const addSugEl = document.getElementById('grpAddMemberSuggestions');
        if (addInp && addSugEl) {
          const existingMemberSet = new Set(members.map((m) => String(m.handle || '').toLowerCase()));
          addMemberSearcher = createGroupUserSearcher({
            getExcludedHandles: () => existingMemberSet,
            limit: 12,
          });
          addInp.addEventListener('input', () => {
            const val = addInp.value.trim();
            if (!val) {
              addSugEl.hidden = true;
              addSugEl.innerHTML = '';
              return;
            }
            addMemberSearcher.search(val, {
              onResults: (users) => {
                if (!addInp.value.trim()) {
                  addSugEl.hidden = true;
                  return;
                }
                if (!users.length) {
                  addSugEl.hidden = true;
                  addSugEl.innerHTML = '';
                  return;
                }
                addSugEl.hidden = false;
                addSugEl.innerHTML = users
                  .map(
                    (u) => `
                    <div class="group-member-row" style="cursor:pointer;padding:8px 6px;" data-grp-pick-add="${escapeHtml(u.handle)}">
                      ${renderAvatar(u, 'avatar-sm')}
                      <div class="group-member-meta">
                        <strong>${escapeHtml(u.name || u.handle)}${renderVerifiedBadge(u)}</strong>
                        <span>@${escapeHtml(u.handle)}</span>
                      </div>
                      <button type="button" class="ios-add-circle-btn" aria-label="Thêm">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                      </button>
                    </div>`
                  )
                  .join('');
                addSugEl.querySelectorAll('[data-grp-pick-add]').forEach((row) => {
                  row.addEventListener('click', () => {
                    addMemberByHandle(row.getAttribute('data-grp-pick-add'));
                  });
                });
              },
            });
          });
          addInp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addMemberByHandle(addInp.value);
            }
          });
        }

        document.getElementById('grpAddMemberBtn')?.addEventListener('click', () => {
          addMemberByHandle(document.getElementById('grpAddMemberHandleInp')?.value);
        });

        const bindMemberActions = () => {
          body.querySelectorAll('[data-grp-toggle-role]').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const h = btn.getAttribute('data-grp-toggle-role');
              const cur = btn.getAttribute('data-cur-role');
              const nextRole = cur === 'admin' ? 'member' : 'admin';
              try {
                await apiFetch(`/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(h)}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ role: nextRole }),
                });
                showToast(`Đã cập nhật quyền cho @${h}`);
                await refreshAdmin();
              } catch (err) {
                showToast(err.message || 'Lỗi phân quyền');
              }
            });
          });

          body.querySelectorAll('[data-grp-kick]').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const h = btn.getAttribute('data-grp-kick');
              try {
                await apiFetch(`/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(h)}`, {
                  method: 'DELETE',
                });
                showToast(`Đã mời @${h} rời nhóm`);
                await refreshAdmin();
                if (state.chatActiveGroupId === groupId) loadGroupChat(groupId, { silent: true });
              } catch (err) {
                showToast(err.message || 'Không thể xóa thành viên');
              }
            });
          });
        };
        bindMemberActions();

        document.getElementById('grpMemberFilterInp')?.addEventListener('input', (ev) => {
          memberFilterQuery = ev.target.value;
          const wrap = document.getElementById('grpMembersListWrap');
          if (wrap) {
            wrap.innerHTML = renderMemberRows(memberFilterQuery);
            bindMemberActions();
          }
        });

        document.getElementById('grpLeaveBtn')?.addEventListener('click', async () => {
          if (!state.user) return;
          if (!window.confirm('Bạn có chắc muốn rời khỏi nhóm này?')) return;
          try {
            await apiFetch(`/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(state.user.handle)}`, {
              method: 'DELETE',
            });
            closeModal();
            showToast('Bạn đã rời khỏi nhóm');
            navigate('chat', { chatGroupId: null, chatHandle: null });
          } catch (err) {
            showToast(err.message || 'Không thể rời nhóm');
          }
        });

        document.getElementById('grpDisbandBtn')?.addEventListener('click', async () => {
          if (!window.confirm('Giải tán nhóm sẽ xóa vĩnh viễn nhóm và toàn bộ tin nhắn. Bạn chắc chắn chứ?')) return;
          try {
            await apiFetch(`/api/groups/${encodeURIComponent(groupId)}`, { method: 'DELETE' });
            closeModal();
            showToast('Đã giải tán nhóm');
            navigate('chat', { chatGroupId: null, chatHandle: null });
          } catch (err) {
            showToast(err.message || 'Không thể giải tán nhóm');
          }
        });
      } catch (err) {
        body.innerHTML = `<div style="padding:24px;text-align:center;">${escapeHtml(err.message || 'Lỗi tải nhóm')}</div>`;
      }
    };

    refreshAdmin({ preserveScroll: false });
  }

  function renderProfileView() {
    const el = document.getElementById('view-profile');
    const targetHandle = state.profileHandle || (state.user ? state.user.handle : null);
    if (!targetHandle) {
      el.innerHTML = `
        <header class="view-topbar">
          <div class="topbar-row">
            <h1 class="topbar-title">Profile</h1>
            <button type="button" class="icon-btn" data-nav="account" aria-label="Account settings">
              ${ICONS.gear}
            </button>
          </div>
        </header>
        <div class="empty-state">
          <h3>Sign in to view your profile</h3>
          <p>Sign in with your Spac2 account to post, customize your profile, and connect with others.</p>
          <button type="button" class="btn-primary btn-sm" id="profileLoginBtn" style="margin-top:12px;">Sign in with Spac2</button>
        </div>
      `;
      document.getElementById('profileLoginBtn')?.addEventListener('click', redirectToSpac2Login);
      return;
    }
    const isMe = state.user && state.user.handle === targetHandle;

    // Resolve profile metadata from state.user, state.profileUser, or posts
    const allUserPosts = state.workerOnline && state.profilePosts.length
      ? state.profilePosts
      : state.posts.filter((p) => p.user && p.user.handle === targetHandle);
    const userPosts = state.workerOnline
      ? allUserPosts
      : allUserPosts.slice(0, state.profileVisibleCount);
    const profileHasMore = state.workerOnline
      ? state.profileHasMore
      : allUserPosts.length > state.profileVisibleCount;

    const samplePost = allUserPosts[0] || state.posts.find((p) => p.user && p.user.handle === targetHandle);
    const profile = isMe
      ? state.user
      : (state.profileUser && state.profileUser.handle === targetHandle ? state.profileUser : null) ||
        (samplePost && samplePost.user) || {
          handle: targetHandle,
          name: targetHandle,
          bio: '',
          avatar_url: '',
          banner_url: '',
        };

    const mediaPosts = userPosts.filter((p) => p.media_url);
    const repostPosts = state.workerOnline
      ? state.profileReposts
      : isMe
      ? state.posts.filter((p) => p.reposted_by_me)
      : [];
    const isFollowing = state.followingHandles.has(targetHandle);
    const notifyMode = state.followNotifyModes[targetHandle] || 'highlights';
    const notifyBtnMeta =
      notifyMode === 'none'
        ? { icon: ICONS.bellOff, label: 'Muted', cls: 'is-none' }
        : notifyMode === 'highlights'
        ? { icon: ICONS.bell, label: 'Highlights', cls: 'is-highlights' }
        : { icon: ICONS.bellActive, label: 'All posts', cls: 'is-all' };

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <div class="topbar-title-group">
            ${!isMe ? `<button type="button" class="icon-btn" data-nav-back="feed" aria-label="Back">${ICONS.back}</button>` : ''}
            <h1 class="topbar-title">Profile</h1>
          </div>
          <button type="button" class="icon-btn" data-nav="account" aria-label="Account settings">
            ${ICONS.gear}
          </button>
        </div>
      </header>

      <div class="profile-hero-wrap">
        <div class="profile-banner">
          ${sanitizeSafeUrl(profile.banner_url, { allowDataImage: true, allowBlob: true }) ? `<img src="${escapeHtml(sanitizeSafeUrl(profile.banner_url, { allowDataImage: true, allowBlob: true }))}" alt="Cover photo" />` : ''}
        </div>
      </div>

      <div class="profile-info">
        <div class="profile-avatar-row">
          ${renderAvatar(profile, 'avatar-xl')}
          <div class="profile-actions-row">
            ${
              isMe
                ? `<button type="button" class="btn-secondary btn-sm" id="editProfileBtn">Edit profile</button>`
                : `<button type="button" class="${isFollowing ? 'btn-secondary' : 'btn-primary'} btn-sm" id="followToggleBtn">${
                    isFollowing ? 'Following' : 'Follow'
                  }</button>
                  ${
                    isFollowing
                      ? `<div class="follow-notify-wrap">
                          <button type="button" class="follow-notify-btn ${notifyBtnMeta.cls}" id="followNotifyBtn" aria-label="Post notification settings" title="Post notification settings">
                            ${notifyBtnMeta.icon}
                            <span>${notifyBtnMeta.label}</span>
                          </button>
                          ${
                            state.openFollowNotifyMenu
                              ? `<div class="follow-notify-menu" role="menu">
                                  <div class="follow-notify-menu-title">Thông báo bài viết</div>
                                  <button type="button" class="follow-notify-option ${notifyMode === 'all' ? 'is-selected' : ''}" data-follow-notify-mode="all" role="menuitem">
                                    <div class="follow-notify-option-text">
                                      <strong>Tất cả bài viết</strong>
                                      <span>Nhận thông báo mỗi khi đăng bài mới</span>
                                    </div>
                                    ${notifyMode === 'all' ? `<span class="follow-notify-check">${ICONS.check}</span>` : ''}
                                  </button>
                                  <button type="button" class="follow-notify-option ${notifyMode === 'highlights' ? 'is-selected' : ''}" data-follow-notify-mode="highlights" role="menuitem">
                                    <div class="follow-notify-option-text">
                                      <strong>Bài viết nổi bật</strong>
                                      <span>Chỉ thông báo những bài viết nổi bật</span>
                                    </div>
                                    ${notifyMode === 'highlights' ? `<span class="follow-notify-check">${ICONS.check}</span>` : ''}
                                  </button>
                                  <button type="button" class="follow-notify-option ${notifyMode === 'none' ? 'is-selected' : ''}" data-follow-notify-mode="none" role="menuitem">
                                    <div class="follow-notify-option-text">
                                      <strong>Chỉ follow, không thông báo</strong>
                                      <span>Tắt thông báo bài viết từ người này</span>
                                    </div>
                                    ${notifyMode === 'none' ? `<span class="follow-notify-check">${ICONS.check}</span>` : ''}
                                  </button>
                                </div>`
                              : ''
                          }
                        </div>`
                      : ''
                  }`
            }
            <button type="button" class="btn-secondary btn-sm" id="shareProfileBtn" aria-label="Share profile" title="Share friend link">
              ${ICONS.share}
              <span>Share</span>
            </button>
            ${
              !isMe
                ? `<button type="button" class="btn-secondary btn-sm" id="messageProfileBtn" aria-label="Message user" title="Send message">
                    ${ICONS.comment}
                    <span>Message</span>
                  </button>`
                : ''
            }
          </div>
        </div>
        <h2 class="profile-name">${escapeHtml(profile.name)}${renderVerifiedBadge(profile)}</h2>
        <div class="profile-handle">@${escapeHtml(profile.handle)}</div>
        <p class="profile-bio ${profile.bio ? '' : 'is-empty'}">${escapeHtml(profile.bio || 'No bio yet.')}</p>
        <div class="profile-stats">
          <button type="button" class="profile-stat-btn" data-open-follow="${escapeHtml(targetHandle)}" data-follow-tab-target="following">
            <strong>${profile.following_count ?? state.followingHandles.size}</strong> <span>Following</span>
          </button>
          <button type="button" class="profile-stat-btn" data-open-follow="${escapeHtml(targetHandle)}" data-follow-tab-target="followers">
            <strong>${profile.followers_count ?? 0}</strong> <span>Followers</span>
          </button>
        </div>
      </div>

      <div class="tab-bar profile-tab-bar">
        <button type="button" class="tab-btn ${state.profileTab === 'posts' ? 'is-active' : ''}" data-profile-tab="posts">Posts</button>
        <button type="button" class="tab-btn ${state.profileTab === 'reposts' ? 'is-active' : ''}" data-profile-tab="reposts">Reposts</button>
        <button type="button" class="tab-btn ${state.profileTab === 'media' ? 'is-active' : ''}" data-profile-tab="media">Media</button>
      </div>

      ${
        isMe
          ? `<div class="inline-composer composer-launch-bar profile-composer-card" data-open-compose>
              ${renderAvatar(profile, 'avatar-md')}
              <button type="button" class="composer-launch-prompt" data-open-compose>Post...</button>
              <div class="composer-launch-tools">
                <button type="button" class="icon-btn" data-open-compose-action="image" title="Add photos" aria-label="Add photos">
                  ${ICONS.image}
                </button>
                <button type="button" class="icon-btn" data-open-compose-action="camera" title="Take photo" aria-label="Take photo">
                  ${ICONS.camera}
                </button>
                <button type="button" class="btn-primary btn-sm" data-open-compose>Post</button>
              </div>
            </div>`
          : ''
      }

      <div>
        ${
          state.profileTab === 'posts'
            ? state.profileLoading && userPosts.length === 0
              ? renderPostSkeletons(3, false)
              : userPosts.length
              ? userPosts.map(renderPostCard).join('')
              : `<div class="empty-state"><h3>No posts yet</h3><p>Posts by @${escapeHtml(targetHandle)} will appear here.</p></div>`
            : state.profileTab === 'reposts'
            ? state.profileLoading && repostPosts.length === 0
              ? renderPostSkeletons(3, false)
              : repostPosts.length
              ? repostPosts.map(renderPostCard).join('')
              : `<div class="empty-state"><h3>No reposts yet</h3><p>Posts reposted by @${escapeHtml(targetHandle)} will appear here.</p></div>`
            : mediaPosts.length
            ? `<div class="media-grid">
                ${mediaPosts
                  .map((p) => {
                    const safeMedia = sanitizeSafeUrl(p.media_url, { allowDataImage: true, allowBlob: true });
                    return safeMedia
                      ? `<div class="media-grid-item" data-open-post="${escapeHtml(p.id)}">
                          <img src="${escapeHtml(safeMedia)}" alt="Media" loading="lazy" />
                        </div>`
                      : '';
                  })
                  .join('')}
              </div>`
            : `<div class="empty-state"><h3>No photos or videos yet</h3></div>`
        }
        <div id="profileLoadMoreSlot">
          ${
            state.profileTab === 'posts' && state.profileLoadingMore
              ? `<div class="loading-more-row"><span class="mini-spinner" aria-hidden="true"></span><span>Loading more posts...</span></div>`
              : state.profileTab === 'posts' && profileHasMore
              ? `<div style="padding:16px; text-align:center;">
                  <button type="button" class="btn-secondary btn-sm" id="loadMoreProfileBtn">Load more</button>
                </div>`
              : ''
          }
        </div>
      </div>
    `;

    const loadMoreProfileBtn = document.getElementById('loadMoreProfileBtn');
    if (loadMoreProfileBtn) {
      loadMoreProfileBtn.addEventListener('click', () => {
        if (state.workerOnline) {
          loadProfilePage(targetHandle, state.profilePosts.length);
        } else {
          state.profileVisibleCount += 20;
          renderProfileView();
        }
      });
    }
    observePostImpressions();

    const editBtn = document.getElementById('editProfileBtn');
    if (editBtn) editBtn.addEventListener('click', () => navigate('account'));

    const shareProfileBtn = document.getElementById('shareProfileBtn');
    if (shareProfileBtn) {
      shareProfileBtn.addEventListener('click', () => {
        openShareModal({
          type: 'profile',
          user: profile,
          url: getProfileShareUrl(profile.handle),
        });
      });
    }
    const messageProfileBtn = document.getElementById('messageProfileBtn');
    if (messageProfileBtn) {
      messageProfileBtn.addEventListener('click', () => {
        if (!requireAuth()) return;
        navigate('chat', { chatHandle: targetHandle });
      });
    }

    if (isMe) {
      el.querySelectorAll('[data-open-compose]').forEach((node) => {
        node.addEventListener('click', (e) => {
          if (e.target.closest('[data-open-compose-action]')) return;
          e.stopPropagation();
          openComposeModal();
        });
      });
      el.querySelectorAll('[data-open-compose-action]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          openComposeModal(btn.getAttribute('data-open-compose-action'));
        });
      });
    }

    const followBtn = document.getElementById('followToggleBtn');
    if (followBtn) {
      followBtn.addEventListener('click', async () => {
        if (!requireAuth()) return;
        state.openFollowNotifyMenu = false;
        if (state.followingHandles.has(targetHandle)) {
          state.followingHandles.delete(targetHandle);
        } else {
          state.followingHandles.add(targetHandle);
          if (!state.followNotifyModes[targetHandle]) {
            state.followNotifyModes[targetHandle] = 'all';
          }
        }
        if (state.workerOnline) {
          await apiFetch(`/api/users/${encodeURIComponent(targetHandle)}/follow`, { method: 'POST' }).catch(() => null);
        }
        renderProfileView();
      });
    }

    const followNotifyBtn = document.getElementById('followNotifyBtn');
    if (followNotifyBtn) {
      followNotifyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.openFollowNotifyMenu = !state.openFollowNotifyMenu;
        renderProfileView();
      });
    }

    el.querySelectorAll('[data-follow-notify-mode]').forEach((optBtn) => {
      optBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const mode = optBtn.getAttribute('data-follow-notify-mode');
        state.followNotifyModes[targetHandle] = mode;
        state.openFollowNotifyMenu = false;
        renderProfileView();
        const msgMap = {
          all: 'Đã bật thông báo tất cả bài viết.',
          highlights: 'Chỉ thông báo bài viết nổi bật.',
          none: 'Đã tắt thông báo bài viết (chỉ follow).',
        };
        showToast(msgMap[mode] || 'Updated.');
        if (state.workerOnline) {
          await apiFetch(`/api/users/${encodeURIComponent(targetHandle)}/follow-notify`, {
            method: 'POST',
            body: JSON.stringify({ notify_mode: mode }),
          }).catch(() => null);
        }
      });
    });
  }

  function renderAccountView() {
    const el = document.getElementById('view-account');
    const u = state.user || { name: 'Not signed in', handle: 'guest', avatar_url: '' };

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <div class="topbar-title-group">
            <button type="button" class="icon-btn" data-nav-back="profile" aria-label="Back">${ICONS.back}</button>
            <h1 class="topbar-title">Account</h1>
          </div>
        </div>
      </header>

      ${
        state.user
          ? `<div class="account-profile-card">
              <div class="account-cover-wrap">
                ${sanitizeSafeUrl(u.banner_url, { allowDataImage: true, allowBlob: true }) ? `<img src="${escapeHtml(sanitizeSafeUrl(u.banner_url, { allowDataImage: true, allowBlob: true }))}" alt="Cover photo" />` : ''}
                <label class="account-cover-edit-btn" title="Change Cover">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
                  <span>Change Cover</span>
                  <input type="file" id="accBannerInput" accept="image/*" hidden />
                </label>
              </div>
              <div class="account-profile-body">
                <div class="account-avatar-overlap">
                  <div class="account-avatar-ring">
                    ${renderAvatar(u, 'avatar-xl')}
                    <label class="account-avatar-cam-btn" title="Change Avatar" aria-label="Change Avatar">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" width="15" height="15"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
                      <input type="file" id="accAvatarInput" accept="image/*" hidden />
                    </label>
                  </div>
                </div>
                <div class="account-identity">
                  <h2 class="account-hero-name">${escapeHtml(u.name)}${renderVerifiedBadge(u)}</h2>
                  <div class="account-hero-handle">@${escapeHtml(u.handle)}</div>
                </div>
                <div class="account-form-divider"></div>
                <div class="form-field">
                  <label for="accHandleInput">Username (Orbit @handle)</label>
                  <input type="text" id="accHandleInput" value="${escapeHtml(u.handle)}" maxlength="30" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" data-lpignore="true" data-form-type="other" aria-autocomplete="none" />
                  <div class="account-readonly-hint">3–30 ký tự: chữ cái, số, dấu chấm (.), gạch dưới (_) hoặc gạch ngang (-).</div>
                </div>
                <div class="form-field">
                  <label for="accNameInput">Display Name</label>
                  <input type="text" id="accNameInput" value="${escapeHtml(u.name)}" maxlength="60" autocomplete="off" data-lpignore="true" data-form-type="other" aria-autocomplete="none" />
                </div>
                <div class="form-field">
                  <label for="accBioInput">Bio</label>
                  <textarea id="accBioInput" rows="3" maxlength="160" placeholder="Tell people about yourself..." autocomplete="off" autocorrect="on" autocapitalize="sentences" spellcheck="true" data-lpignore="true" data-form-type="other" aria-autocomplete="none">${escapeHtml(u.bio || '')}</textarea>
                </div>
                <div style="display:flex; justify-content:flex-end;">
                  <button type="button" class="btn-primary btn-sm" id="accSaveProfileBtn">Save Changes</button>
                </div>
              </div>
            </div>`
          : `<div class="account-hero">
              <div class="brand-logo">
                <img class="orbit-mark" src="android-chrome-192x192.png?v=7" alt="Spac2 Orbit" />
                <span class="brand-text">
                  <span class="brand-spac2">Spac2</span>
                  <strong class="brand-orbit">Orbit</strong>
                </span>
              </div>
              ${renderAvatar(u, 'avatar-lg')}
              <h2 class="account-hero-name">${escapeHtml(u.name)}${renderVerifiedBadge(u)}</h2>
              <div class="account-hero-handle">@${escapeHtml(u.handle)}</div>
            </div>`
      }

      <div class="account-menu">
        <a href="${CONFIG.ACCOUNT_PROFILE_URL}" class="account-menu-item">
          <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
          <div class="account-menu-text">
            <span class="account-menu-title">Manage Spac2 Account</span>
            <span class="account-menu-sub">Display name and avatar shared across Spac2.</span>
          </div>
          <span class="account-menu-chevron">${ICONS.chevron}</span>
        </a>

        <button type="button" class="account-menu-item" data-nav="notifications">
          <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          <div class="account-menu-text">
            <span class="account-menu-title">Notifications</span>
          </div>
          <span class="account-menu-chevron">${ICONS.chevron}</span>
        </button>

        <button type="button" class="account-menu-item" data-nav="follow">
          <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          <div class="account-menu-text">
            <span class="account-menu-title">Followers & Following</span>
          </div>
          <span class="account-menu-chevron">${ICONS.chevron}</span>
        </button>

        <button type="button" class="account-menu-item" id="accountPushToggleBtn">
          <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          <div class="account-menu-text">
            <span class="account-menu-title">Push Notifications</span>
            <span class="account-menu-sub">${
              state.pushSubscribed ? 'Enabled on this device (iOS / Android / Desktop)' : 'Tap to enable alerts for posts & replies'
            }</span>
          </div>
          <span class="account-menu-chevron">${ICONS.chevron}</span>
        </button>

        <button type="button" class="account-menu-item" id="openBlockedBtn">
          <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/></svg>
          <div class="account-menu-text">
            <span class="account-menu-title">Blocked accounts</span>
          </div>
          <span class="account-menu-chevron">${ICONS.chevron}</span>
        </button>

        <button type="button" class="account-menu-item" id="openHelpBtn">
          <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          <div class="account-menu-text">
            <span class="account-menu-title">Help</span>
          </div>
          <span class="account-menu-chevron">${ICONS.chevron}</span>
        </button>

        ${
          state.user
            ? `<button type="button" class="account-menu-item is-danger" id="orbitLogoutBtn">
                <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                <div class="account-menu-text">
                  <span class="account-menu-title">Sign out</span>
                </div>
              </button>`
            : `<button type="button" class="account-menu-item" id="orbitLoginBtn">
                <svg class="account-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
                <div class="account-menu-text">
                  <span class="account-menu-title" style="color: var(--accent);">Sign in with Spac2</span>
                </div>
              </button>`
        }
      </div>
    `;

    const logoutBtn = document.getElementById('orbitLogoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        ['orbit_token', 'orbit_user', 'spac2_jwt', 'auth_token', 'spac2_user', 'user-profile'].forEach((k) => {
          try { localStorage.removeItem(k); } catch (_) {}
        });
        state.token = null;
        state.user = null;
        try {
          const authChannel = new BroadcastChannel('spac2_auth_channel');
          authChannel.postMessage({ type: 'LOGOUT' });
        } catch (_) {}
        window.location.href = 'https://spac2.com/account/profile?action=logout&from=orbit';
      });
    }

    const loginBtn = document.getElementById('orbitLoginBtn');
    if (loginBtn) loginBtn.addEventListener('click', redirectToSpac2Login);

    document.getElementById('accountPushToggleBtn').addEventListener('click', togglePushNotifications);
    document.getElementById('openBlockedBtn').addEventListener('click', openBlockedModal);
    document.getElementById('openHelpBtn').addEventListener('click', openHelpModal);

    if (state.user) {
      const saveBtn = document.getElementById('accSaveProfileBtn');
      if (saveBtn) {
        saveBtn.addEventListener('click', async () => {
          const oldHandle = state.user.handle;
          const nextHandle = (document.getElementById('accHandleInput')?.value || '')
            .replace(/^@+/, '')
            .trim();
          if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(nextHandle)) {
            showToast('Username phải từ 3–30 ký tự (chữ cái, số, _, ., -).');
            return;
          }
          const nextName = document.getElementById('accNameInput').value.trim() || nextHandle;
          const nextBio = document.getElementById('accBioInput').value.trim();
          if (state.workerOnline) {
            try {
              const res = await apiFetch('/api/users/me', {
                method: 'PATCH',
                body: JSON.stringify({ handle: nextHandle, name: nextName, bio: nextBio }),
              });
              if (res && res.user) state.user = { ...state.user, ...res.user };
            } catch (err) {
              showToast(`Failed to save: ${err.message || 'Server error'}`);
              return;
            }
          } else {
            state.user.handle = nextHandle;
            state.user.name = nextName;
            state.user.bio = nextBio;
          }
          if (state.profileHandle === oldHandle) state.profileHandle = state.user.handle;
          if (state.profileUser && state.profileUser.handle === oldHandle) {
            state.profileUser = { ...state.profileUser, handle: state.user.handle, name: state.user.name, bio: state.user.bio };
          }
          localStorage.setItem('spac2_user', JSON.stringify(state.user));
          localStorage.setItem('user-profile', JSON.stringify(state.user));
          showToast('Orbit profile saved.');
          renderAll();
        });
      }

      const avatarInput = document.getElementById('accAvatarInput');
      if (avatarInput) {
        avatarInput.addEventListener('change', (e) => {
          const file = e.target.files && e.target.files[0];
          e.target.value = '';
          if (!file) return;
          openImageCropModal({
            file,
            title: 'Crop Avatar',
            aspectRatio: 1,
            isCircle: true,
            outputWidth: 512,
            outputHeight: 512,
            onConfirm: async (croppedFile, previewUrl) => {
              let finalUrl = previewUrl;
              if (state.workerOnline) {
                try {
                  showToast('Uploading avatar...');
                  const compressed = await compressImageUnder200KB(croppedFile);
                  const r2Url = await uploadMediaToR2(compressed, 'avatar');
                  if (!r2Url) throw new Error('R2 upload did not return URL');
                  finalUrl = r2Url;
                  const res = await apiFetch('/api/users/me', {
                    method: 'PATCH',
                    body: JSON.stringify({ avatar_url: finalUrl }),
                  });
                  if (res && res.user) state.user = { ...state.user, ...res.user };
                } catch (err) {
                  showToast(`Avatar upload failed: ${err.message || 'Server error'}`);
                  return;
                }
              }
              state.user.avatar_url = finalUrl;
              if (state.profileUser && state.profileUser.handle === state.user.handle) {
                state.profileUser.avatar_url = finalUrl;
              }
              localStorage.setItem('spac2_user', JSON.stringify(state.user));
              localStorage.setItem('user-profile', JSON.stringify(state.user));
              showToast('Avatar updated.');
              renderAll();
            },
          });
        });
      }

      const bannerInput = document.getElementById('accBannerInput');
      if (bannerInput) {
        bannerInput.addEventListener('change', (e) => {
          const file = e.target.files && e.target.files[0];
          e.target.value = '';
          if (!file) return;
          openImageCropModal({
            file,
            title: 'Crop Cover Photo',
            aspectRatio: 3,
            isCircle: false,
            outputWidth: 1200,
            outputHeight: 400,
            onConfirm: async (croppedFile, previewUrl) => {
              let finalUrl = previewUrl;
              if (state.workerOnline) {
                try {
                  showToast('Uploading cover photo...');
                  const compressed = await compressImageUnder200KB(croppedFile);
                  const r2Url = await uploadMediaToR2(compressed, 'banner');
                  if (!r2Url) throw new Error('R2 upload did not return URL');
                  finalUrl = r2Url;
                  const res = await apiFetch('/api/users/me', {
                    method: 'PATCH',
                    body: JSON.stringify({ banner_url: finalUrl }),
                  });
                  if (res && res.user) state.user = { ...state.user, ...res.user };
                } catch (err) {
                  showToast(`Cover upload failed: ${err.message || 'Server error'}`);
                  return;
                }
              }
              state.user.banner_url = finalUrl;
              if (state.profileUser && state.profileUser.handle === state.user.handle) {
                state.profileUser.banner_url = finalUrl;
              }
              localStorage.setItem('spac2_user', JSON.stringify(state.user));
              localStorage.setItem('user-profile', JSON.stringify(state.user));
              showToast('Cover photo updated.');
              renderAll();
            },
          });
        });
      }
    }
  }

  function getPostShareUrl(postId) {
    return `https://orbit.spac2.com/post/${encodeURIComponent(postId)}`;
  }

  function getProfileShareUrl(handle) {
    const clean = String(handle || '').replace(/^@+/, '').trim();
    return `https://orbit.spac2.com/u/${encodeURIComponent(clean)}`;
  }

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function openShareModal({ type = 'post', post = null, user = null, url = '' }) {
    const modal = document.getElementById('genericModal');
    const content = document.getElementById('genericModalContent');
    if (!modal || !content) return;

    const targetUser = user || (post && post.user) || { handle: 'spac2', name: 'Spac2 Orbit', avatar_url: '' };
    const title = type === 'profile' ? 'Share Profile' : 'Share Post';
    const previewTitle = `${escapeHtml(targetUser.name || targetUser.handle)}${renderVerifiedBadge(targetUser)}`;
    let previewSub = `@${escapeHtml(targetUser.handle)}`;
    if (type === 'post' && post) {
      const rawText = String(post.content || '').replace(/\s+/g, ' ').trim();
      previewSub = rawText
        ? escapeHtml(rawText)
        : post.media_url
        ? `Shared media by @${escapeHtml(targetUser.handle)}`
        : `@${escapeHtml(targetUser.handle)}`;
    } else if (type === 'profile') {
      previewSub = targetUser.bio
        ? escapeHtml(String(targetUser.bio).replace(/\s+/g, ' ').trim())
        : `Add friend & follow @${escapeHtml(targetUser.handle)} on Spac2 Orbit`;
    }

    const encodedUrl = encodeURIComponent(url);
    const shareText = type === 'profile'
      ? `Connect with ${targetUser.name || targetUser.handle} (@${targetUser.handle}) on Spac2 Orbit`
      : `${targetUser.name || targetUser.handle} on Spac2 Orbit`;
    const encodedText = encodeURIComponent(shareText);

    content.innerHTML = `
      <div class="share-modal-header">
        <h3>${title}</h3>
        <button type="button" class="share-modal-close" id="closeShareModalBtn" aria-label="Close">×</button>
      </div>
      <div class="share-preview-card">
        ${renderAvatar(targetUser, 'avatar-md')}
        <div class="share-preview-meta">
          <div class="share-preview-title">${previewTitle}</div>
          <div class="share-preview-sub">${previewSub}</div>
        </div>
      </div>
      <div class="share-link-box">
        <input type="text" class="share-link-input" id="shareLinkInput" value="${escapeHtml(url)}" readonly aria-label="Share link" />
        <button type="button" class="btn-primary btn-sm share-copy-btn" id="shareCopyBtn">
          ${ICONS.copy}
          <span>Copy link</span>
        </button>
      </div>
      <div class="share-platforms">
        <a class="share-platform-btn" href="https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}" target="_blank" rel="nofollow noopener noreferrer">Facebook</a>
        <a class="share-platform-btn" href="https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedText}" target="_blank" rel="nofollow noopener noreferrer">X / Twitter</a>
        <a class="share-platform-btn" href="https://t.me/share/url?url=${encodedUrl}&text=${encodedText}" target="_blank" rel="nofollow noopener noreferrer">Telegram</a>
      </div>
      ${
        type === 'post' && post
          ? `<div class="share-chat-section" id="shareChatSection">
              <div class="share-chat-header">
                <span>Send in Chat</span>
              </div>
              <input type="search" class="share-chat-search" id="shareChatSearchInput" placeholder="Search person to send..." autocomplete="off" />
              <div class="share-chat-users" id="shareChatUsersList">
                <div style="font-size:13px; color:var(--text-muted); padding:6px 2px;">Loading people...</div>
              </div>
            </div>`
          : ''
      }
    `;

    modal.hidden = false;

    if (type === 'post' && post) {
      const listEl = document.getElementById('shareChatUsersList');
      const searchEl = document.getElementById('shareChatSearchInput');
      const loadShareUsers = async (q = '') => {
        if (!state.token) {
          if (listEl) {
            listEl.innerHTML = `<div style="font-size:13px; color:var(--text-muted); padding:4px 0;">Sign in to send posts in chat.</div>`;
          }
          return;
        }
        try {
          const data = await apiFetch(`/api/chat/users?q=${encodeURIComponent(q)}`, { silent: true });
          const users = Array.isArray(data.users) ? data.users : [];
          if (!listEl) return;
          if (!users.length) {
            listEl.innerHTML = `<div style="font-size:13px; color:var(--text-muted); padding:4px 0;">No users found.</div>`;
            return;
          }
          listEl.innerHTML = users
            .map(
              (u) => `
            <div class="share-chat-user-row">
              <div class="share-chat-user-info">
                ${renderAvatar(u, 'avatar-sm')}
                <div class="share-chat-user-text">
                  <strong>${escapeHtml(u.name || u.handle)}</strong>
                  <span>@${escapeHtml(u.handle)}</span>
                </div>
              </div>
              <button type="button" class="btn-primary btn-sm" data-share-send-handle="${escapeHtml(u.handle)}">Send</button>
            </div>`
            )
            .join('');
          listEl.querySelectorAll('[data-share-send-handle]').forEach((btn) => {
            btn.onclick = async () => {
              const handle = btn.getAttribute('data-share-send-handle');
              btn.disabled = true;
              btn.textContent = 'Sending...';
              try {
                await apiFetch('/api/chat/messages', {
                  method: 'POST',
                  body: JSON.stringify({ to_handle: handle, content: '', shared_post_id: post.id }),
                });
                btn.textContent = 'Sent!';
                showToast(`Sent post to @${handle}`);
                setTimeout(() => {
                  modal.hidden = true;
                }, 450);
              } catch (err) {
                btn.disabled = false;
                btn.textContent = 'Send';
                showToast(err.message || 'Failed to send');
              }
            };
          });
        } catch {
          if (listEl) {
            listEl.innerHTML = `<div style="font-size:13px; color:var(--text-muted);">Could not load users.</div>`;
          }
        }
      };
      loadShareUsers('');
      let searchTimer = null;
      if (searchEl) {
        searchEl.oninput = () => {
          clearTimeout(searchTimer);
          searchTimer = setTimeout(() => loadShareUsers(searchEl.value.trim()), 250);
        };
      }
    }

    document.getElementById('closeShareModalBtn').onclick = () => {
      modal.hidden = true;
    };

    const linkInput = document.getElementById('shareLinkInput');
    linkInput.onclick = () => linkInput.select();

    const copyBtn = document.getElementById('shareCopyBtn');
    copyBtn.onclick = async () => {
      const ok = await copyToClipboard(url);
      if (ok) {
        copyBtn.innerHTML = `${ICONS.check}<span>Copied!</span>`;
        showToast(type === 'profile' ? 'Profile link copied!' : 'Post link copied!');
        setTimeout(() => {
          if (document.body.contains(copyBtn)) {
            copyBtn.innerHTML = `${ICONS.copy}<span>Copy link</span>`;
          }
        }, 2000);
      } else {
        linkInput.select();
        showToast('Press Ctrl+C to copy the link.');
      }
    };
  }

  function renderPostDetailView() {
    const el = document.getElementById('view-post');
    const post = state.posts.find((p) => p.id === state.activePostId);
    if (!post) {
      el.innerHTML = `
        <header class="view-topbar">
          <div class="topbar-row">
            <div class="topbar-title-group">
              <button type="button" class="icon-btn" data-nav-back="feed" aria-label="Back">${ICONS.back}</button>
              <h1 class="topbar-title">Post</h1>
            </div>
          </div>
        </header>
        ${
          state.postDetailLoading
            ? renderPostSkeletons(2, true)
            : `<div class="empty-state"><h3>Post not found</h3></div>`
        }
      `;
      return;
    }

    const comments = post.comments || [];
    const topComments = comments.filter((c) => !c.parent_id);
    const repliesByParent = new Map();
    comments
      .filter((c) => c.parent_id)
      .forEach((c) => {
        if (!repliesByParent.has(c.parent_id)) repliesByParent.set(c.parent_id, []);
        repliesByParent.get(c.parent_id).push(c);
      });

    const myHandle = String(state.user?.handle || '').toLowerCase();
    const isPostOwner = Boolean(myHandle && String(post.user?.handle || '').toLowerCase() === myHandle);

    const renderCommentHtml = (c, isReply = false, hasReplies = false) => {
      const canDeleteComment = Boolean(
        myHandle && (String(c.user?.handle || '').toLowerCase() === myHandle || isPostOwner)
      );
      const commentImgUrl = c.media_url
        ? sanitizeSafeUrl(c.media_url, { allowDataImage: true, allowBlob: true })
        : '';
      const isReplyToNested = Boolean(
        isReply && c.reply_to_id && c.parent_id && c.reply_to_id !== c.parent_id
      );
      const targetCmt = isReplyToNested ? comments.find((x) => x.id === c.reply_to_id) : null;
      const quotePreview = isReplyToNested
        ? (c.reply_to_preview ||
            (targetCmt
              ? targetCmt.content
                ? String(targetCmt.content).replace(/\s+/g, ' ').trim().slice(0, 60)
                : targetCmt.media_url
                ? '[Hình ảnh]'
                : ''
              : ''))
        : '';
      const replyChipHtml = isReplyToNested
        ? `<div class="comment-reply-chip" data-scroll-comment="${escapeHtml(c.reply_to_id)}">
             <span>↳ Trả lời <strong>@${escapeHtml(c.reply_to_handle || '')}</strong>${quotePreview ? `: ${escapeHtml(quotePreview)}` : ''}</span>
           </div>`
        : '';
      const isInlineReplyingHere = Boolean(state.replyingTo && state.replyingTo.id === c.id);
      const inlineReplyBoxHtml = isInlineReplyingHere
        ? `<div class="inline-reply-composer-box${isReply ? ' is-nested' : ''}" id="inlineReplyBox">
             <div class="inline-reply-head">
               <span>Đang trả lời <strong>@${escapeHtml(state.replyingTo.handle)}</strong></span>
               <button type="button" class="text-btn" id="cancelReplyBtn" aria-label="Hủy trả lời">×</button>
             </div>
             <div class="inline-reply-row">
               ${renderAvatar(state.user || { name: 'G' }, 'avatar-sm')}
               <label class="comment-media-btn" title="Thêm ảnh trả lời" aria-label="Thêm ảnh trả lời">
                 <input type="file" id="inlineReplyImageInput" accept="image/*" hidden />
                 ${ICONS.image}
               </label>
               <textarea id="inlineReplyInput" class="comment-input" rows="1" placeholder="Viết trả lời..." maxlength="500" autocomplete="off" autocorrect="on" autocapitalize="sentences" spellcheck="true" enterkeyhint="send" data-lpignore="true" data-form-type="other" aria-autocomplete="none"></textarea>
               <button type="button" class="btn-primary btn-sm" id="inlineReplySubmitBtn">Send</button>
             </div>
             ${
               state.inlineReplyMediaItem
                 ? `<div class="comment-media-preview">
                      <img src="${escapeHtml(state.inlineReplyMediaItem.previewUrl)}" alt="Preview" />
                      <button type="button" class="media-remove-btn" id="removeInlineReplyMediaBtn" aria-label="Remove image">×</button>
                    </div>`
                 : ''
             }
           </div>`
        : '';
      return `
      <div class="comment-item${!isReply ? ' is-root' : ' is-reply'}${hasReplies ? ' has-children' : ''}" data-comment-id="${escapeHtml(c.id)}">
        <div class="comment-avatar-col">
          ${renderAvatar(c.user, 'avatar-sm')}
        </div>
        <div class="post-body">
          <div class="comment-bubble-box">
            <div class="post-author-line">
              <span class="post-name">${escapeHtml(c.user.name)}${renderVerifiedBadge(c.user)}</span>
              <span class="post-handle">@${escapeHtml(c.user.handle)}</span>
            </div>
            ${replyChipHtml}
            ${
              c.content || (isReply && !isReplyToNested && c.reply_to_handle)
                ? `<p class="post-text">${
                    isReply && !isReplyToNested && c.reply_to_handle
                      ? `<span class="comment-reply-mention">@${escapeHtml(c.reply_to_handle)}</span>`
                      : ''
                  }${c.content ? formatPostText(c.content) : ''}</p>`
                : ''
            }
          </div>
          ${
            commentImgUrl
              ? `<div class="comment-media">
                   <img src="${escapeHtml(commentImgUrl)}" alt="Comment image" loading="lazy" data-open-comment-img="${escapeHtml(commentImgUrl)}" />
                 </div>`
              : ''
          }
          <div class="comment-actions-row">
            <a class="comment-time-link" href="#post/${escapeHtml(post.id)}?comment=${escapeHtml(c.id)}" data-comment-permalink="${escapeHtml(c.id)}" title="Sao chép liên kết bình luận">${formatRelativeTime(c.created_at)}</a>
            <button type="button" class="comment-like-btn ${c.liked_by_me ? 'is-liked' : ''}" data-like-comment="${escapeHtml(c.id)}" aria-label="Like comment">
              ${c.liked_by_me ? ICONS.heartFilled : ICONS.heart}
              <span>${c.likes_count || ''}</span>
            </button>
            <button type="button" class="comment-reply-btn" data-reply-comment="${escapeHtml(c.id)}" data-reply-handle="${escapeHtml(c.user.handle)}" data-reply-name="${escapeHtml(c.user.name)}">Reply</button>
            ${
              canDeleteComment
                ? `<button type="button" class="comment-delete-btn" data-delete-comment="${escapeHtml(c.id)}">Delete</button>`
                : ''
            }
          </div>
        </div>
      </div>
      ${inlineReplyBoxHtml}
    `;
    };

    el.innerHTML = `
      <header class="view-topbar">
        <div class="topbar-row">
          <div class="topbar-title-group">
            <button type="button" class="icon-btn" data-nav-back="feed" aria-label="Back">${ICONS.back}</button>
            <h1 class="topbar-title">Post</h1>
          </div>
        </div>
      </header>
      ${renderPostCard(post, { fullText: true })}
      <div class="comment-composer-wrap">
        <div class="comment-composer">
          ${renderAvatar(state.user || { name: 'G' }, 'avatar-sm')}
          <label class="comment-media-btn" title="Thêm ảnh bình luận" aria-label="Thêm ảnh bình luận">
            <input type="file" id="commentImageInput" accept="image/*" hidden />
            ${ICONS.image}
          </label>
          <textarea id="commentInput" class="comment-input" rows="1" placeholder="Write comment..." maxlength="500" autocomplete="off" autocorrect="on" autocapitalize="sentences" spellcheck="true" enterkeyhint="send" data-lpignore="true" data-form-type="other" aria-autocomplete="none"></textarea>
          <button type="button" class="btn-primary btn-sm" id="commentSubmitBtn">Send</button>
        </div>
        ${
          state.commentMediaItem
            ? `<div class="comment-media-preview">
                 <img src="${escapeHtml(state.commentMediaItem.previewUrl)}" alt="Preview" />
                 <button type="button" class="media-remove-btn" id="removeCommentMediaBtn" aria-label="Remove image">×</button>
               </div>`
            : ''
        }
      </div>
      <div>
        ${
          topComments.length
            ? topComments
                .map((c) => {
                  const replies = repliesByParent.get(c.id) || [];
                  return `
                    <div class="comment-thread-group${replies.length ? ' has-replies' : ''}">
                      ${renderCommentHtml(c, false, replies.length > 0)}
                      ${
                        replies.length
                          ? `<div class="comment-replies">${replies.map((r) => renderCommentHtml(r, true, false)).join('')}</div>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')
            : `<div class="empty-state"><p>No comments yet. Be the first!</p></div>`
        }
      </div>
    `;

    el.querySelectorAll('[data-comment-permalink]').forEach((linkEl) => {
      linkEl.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const cid = linkEl.getAttribute('data-comment-permalink');
        if (!cid) return;
        const nextHash = `#post/${post.id}?comment=${encodeURIComponent(cid)}`;
        const fullUrl = `${window.location.origin}/${nextHash}`;
        if (window.location.hash !== nextHash) {
          history.replaceState({ view: 'post', hash: nextHash }, '', nextHash);
        }
        const row = el.querySelector(`.comment-item[data-comment-id="${CSS.escape(cid)}"]`);
        if (row) {
          row.scrollIntoView({ behavior: 'smooth', block: 'center' });
          row.classList.add('is-highlighted');
          setTimeout(() => row.classList.remove('is-highlighted'), 1600);
        }
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(fullUrl);
            showToast('Đã sao chép liên kết bình luận!');
          }
        } catch {}
      });
    });

    if (state.targetCommentId) {
      const targetRow = el.querySelector(`.comment-item[data-comment-id="${CSS.escape(state.targetCommentId)}"]`);
      if (targetRow) {
        state.targetCommentId = null;
        requestAnimationFrame(() => {
          targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
          targetRow.classList.add('is-highlighted');
          setTimeout(() => targetRow.classList.remove('is-highlighted'), 2000);
        });
      }
    }

    const cancelReplyBtn = document.getElementById('cancelReplyBtn');
    if (cancelReplyBtn) {
      cancelReplyBtn.addEventListener('click', () => {
        state.replyingTo = null;
        if (state.inlineReplyMediaItem && state.inlineReplyMediaItem.previewUrl) {
          try { URL.revokeObjectURL(state.inlineReplyMediaItem.previewUrl); } catch {}
        }
        state.inlineReplyMediaItem = null;
        renderPostDetailView();
      });
    }

    el.querySelectorAll('[data-like-comment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requireAuth()) return;
        const cid = btn.getAttribute('data-like-comment');
        const target = comments.find((c) => c.id === cid);
        if (!target) return;
        target.liked_by_me = !target.liked_by_me;
        target.likes_count = Math.max(0, (target.likes_count || 0) + (target.liked_by_me ? 1 : -1));
        updateHeartButtonUI(btn, target.liked_by_me, target.likes_count);
        saveDemoPosts();
        if (state.workerOnline) {
          apiFetch(`/api/comments/${encodeURIComponent(cid)}/like`, { method: 'POST' }).catch(() => null);
        }
      });
    });

    el.querySelectorAll('[data-reply-comment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.getAttribute('data-reply-comment');
        const handle = btn.getAttribute('data-reply-handle');
        const name = btn.getAttribute('data-reply-name');
        const targetComment = comments.find((c) => c.id === cid);
        const rootParentId = targetComment && targetComment.parent_id ? targetComment.parent_id : cid;
        const preview = targetComment
          ? targetComment.content
            ? String(targetComment.content).replace(/\s+/g, ' ').trim().slice(0, 90)
            : targetComment.media_url
            ? '[Hình ảnh]'
            : ''
          : '';
        const mediaUrl = targetComment && targetComment.media_url ? targetComment.media_url : '';
        state.replyingTo = { id: cid, rootParentId, handle, name, preview, mediaUrl };
        if (state.inlineReplyMediaItem && state.inlineReplyMediaItem.previewUrl) {
          try { URL.revokeObjectURL(state.inlineReplyMediaItem.previewUrl); } catch {}
        }
        state.inlineReplyMediaItem = null;
        renderPostDetailView();
        const box = document.getElementById('inlineReplyBox');
        const inlineInput = document.getElementById('inlineReplyInput');
        if (box) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        if (inlineInput) setTimeout(() => inlineInput.focus({ preventScroll: true }), 80);
      });
    });

    el.querySelectorAll('[data-scroll-comment]').forEach((qEl) => {
      qEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetId = qEl.getAttribute('data-scroll-comment');
        if (!targetId) return;
        const row = el.querySelector(`.comment-item[data-comment-id="${CSS.escape(targetId)}"]`);
        if (!row) return;
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        row.classList.add('is-highlighted');
        setTimeout(() => row.classList.remove('is-highlighted'), 1500);
      });
    });

    el.querySelectorAll('[data-delete-comment]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!requireAuth()) return;
        const cid = btn.getAttribute('data-delete-comment');
        if (!cid) return;
        if (!window.confirm('Xóa bình luận này vĩnh viễn?')) return;

        btn.disabled = true;
        try {
          if (state.workerOnline) {
            await apiFetch(`/api/comments/${encodeURIComponent(cid)}`, { method: 'DELETE' });
          }
          const beforeLen = (post.comments || []).length;
          post.comments = (post.comments || []).filter((c) => c.id !== cid && c.parent_id !== cid);
          const removedCount = Math.max(1, beforeLen - post.comments.length);
          post.comments_count = Math.max(0, (post.comments_count || 0) - removedCount);
          if (state.replyingTo && (state.replyingTo.id === cid || state.replyingTo.rootParentId === cid)) {
            state.replyingTo = null;
          }
          saveDemoPosts();
          renderPostDetailView();
          showToast('Đã xóa bình luận.', 'success');
        } catch (err) {
          btn.disabled = false;
          showToast(err?.message || 'Không thể xóa bình luận.', 'error');
        }
      });
    });

    const commentInputEl = document.getElementById('commentInput');
    const commentImageInput = document.getElementById('commentImageInput');
    const removeCommentMediaBtn = document.getElementById('removeCommentMediaBtn');

    if (commentImageInput) {
      commentImageInput.addEventListener('change', () => {
        if (!requireAuth()) return;
        const f = commentImageInput.files && commentImageInput.files[0];
        if (!f || !f.type.startsWith('image/')) return;
        if (state.commentMediaItem && state.commentMediaItem.previewUrl) {
          try { URL.revokeObjectURL(state.commentMediaItem.previewUrl); } catch {}
        }
        state.commentMediaItem = { file: f, previewUrl: URL.createObjectURL(f) };
        const draftText = commentInputEl ? commentInputEl.value : '';
        renderPostDetailView();
        const nextInput = document.getElementById('commentInput');
        if (nextInput) {
          nextInput.value = draftText;
          nextInput.focus({ preventScroll: true });
        }
      });
    }

    if (commentInputEl) {
      commentInputEl.addEventListener('paste', (e) => {
        const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
        const imgItem = items.find((it) => it.type && it.type.startsWith('image/'));
        if (!imgItem) return;
        const f = imgItem.getAsFile();
        if (!f) return;
        e.preventDefault();
        if (state.commentMediaItem && state.commentMediaItem.previewUrl) {
          try { URL.revokeObjectURL(state.commentMediaItem.previewUrl); } catch {}
        }
        state.commentMediaItem = { file: f, previewUrl: URL.createObjectURL(f) };
        const draftText = commentInputEl.value;
        renderPostDetailView();
        const nextInput = document.getElementById('commentInput');
        if (nextInput) {
          nextInput.value = draftText;
          nextInput.focus({ preventScroll: true });
        }
      });
    }

    if (removeCommentMediaBtn) {
      removeCommentMediaBtn.addEventListener('click', () => {
        if (state.commentMediaItem && state.commentMediaItem.previewUrl) {
          try { URL.revokeObjectURL(state.commentMediaItem.previewUrl); } catch {}
        }
        state.commentMediaItem = null;
        const draftText = commentInputEl ? commentInputEl.value : '';
        renderPostDetailView();
        const nextInput = document.getElementById('commentInput');
        if (nextInput) nextInput.value = draftText;
      });
    }

    el.querySelectorAll('[data-open-comment-img]').forEach((imgEl) => {
      imgEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const url = imgEl.getAttribute('data-open-comment-img');
        if (url) openGalleryLightbox([url], 0);
      });
    });

    const submitCommentPayload = async ({ text, mediaItem, replyTarget }) => {
      if (!requireAuth()) return;
      if (!text && !mediaItem) return;

      const parentId = replyTarget ? replyTarget.rootParentId : '';
      const newComment = {
        id: `c-${Date.now()}`,
        parent_id: parentId,
        reply_to_id: replyTarget ? replyTarget.id : '',
        reply_to_handle: replyTarget ? replyTarget.handle : '',
        reply_to_name: replyTarget ? replyTarget.name : '',
        reply_to_preview: replyTarget ? (replyTarget.preview || '') : '',
        reply_to_media: replyTarget ? (replyTarget.mediaUrl || '') : '',
        user: {
          handle: state.user.handle,
          name: state.user.name,
          avatar_url: state.user.avatar_url,
        },
        content: text,
        media_url: mediaItem ? mediaItem.previewUrl : '',
        created_at: Date.now(),
      };
      post.comments = post.comments || [];
      post.comments.push(newComment);
      post.comments_count = (post.comments_count || 0) + 1;
      if (replyTarget) {
        state.replyingTo = null;
        state.inlineReplyMediaItem = null;
      } else {
        state.commentMediaItem = null;
      }
      saveDemoPosts();
      renderPostDetailView();

      if (state.workerOnline) {
        try {
          let uploadedUrl = '';
          if (mediaItem && mediaItem.file) {
            const compressed = await compressCommentImage(mediaItem.file);
            uploadedUrl = await uploadMediaToR2(compressed, 'comment');
          }
          const res = await apiFetch(`/api/posts/${encodeURIComponent(post.id)}/comments`, {
            method: 'POST',
            body: JSON.stringify({
              content: text,
              media_url: uploadedUrl,
              parent_id: replyTarget ? replyTarget.id : '',
            }),
          });
          if (res && res.comment) {
            newComment.id = res.comment.id;
            if (res.comment.media_url) newComment.media_url = res.comment.media_url;
          }
        } catch (err) {
          showToast(err?.message || 'Không thể gửi bình luận.');
        }
      }
    };

    const bindAppCommentInput = (textareaEl, submitBtnEl, onSubmit) => {
      if (!textareaEl) return;
      const autoResize = () => {
        if (!textareaEl.value) {
          textareaEl.style.height = '';
          return;
        }
        textareaEl.style.height = 'auto';
        textareaEl.style.height = `${Math.min(112, textareaEl.scrollHeight)}px`;
      };
      textareaEl.addEventListener('input', autoResize);
      textareaEl.addEventListener('compositionupdate', autoResize);
      autoResize();
      textareaEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
          e.preventDefault();
          onSubmit();
        }
      });
      if (submitBtnEl) {
        submitBtnEl.addEventListener('mousedown', (e) => e.preventDefault());
        submitBtnEl.addEventListener('pointerdown', (e) => e.preventDefault());
        submitBtnEl.addEventListener('click', onSubmit);
      }
    };

    const submitTopComment = () => {
      const input = document.getElementById('commentInput');
      const text = input ? input.value.trim() : '';
      submitCommentPayload({ text, mediaItem: state.commentMediaItem, replyTarget: null });
    };

    bindAppCommentInput(
      document.getElementById('commentInput'),
      document.getElementById('commentSubmitBtn'),
      submitTopComment
    );

    const inlineReplyInputEl = document.getElementById('inlineReplyInput');
    const inlineReplyImageInput = document.getElementById('inlineReplyImageInput');
    const removeInlineReplyMediaBtn = document.getElementById('removeInlineReplyMediaBtn');
    const inlineReplySubmitBtn = document.getElementById('inlineReplySubmitBtn');

    if (inlineReplyImageInput) {
      inlineReplyImageInput.addEventListener('change', () => {
        if (!requireAuth()) return;
        const f = inlineReplyImageInput.files && inlineReplyImageInput.files[0];
        if (!f || !f.type.startsWith('image/')) return;
        if (state.inlineReplyMediaItem && state.inlineReplyMediaItem.previewUrl) {
          try { URL.revokeObjectURL(state.inlineReplyMediaItem.previewUrl); } catch {}
        }
        state.inlineReplyMediaItem = { file: f, previewUrl: URL.createObjectURL(f) };
        const draftText = inlineReplyInputEl ? inlineReplyInputEl.value : '';
        renderPostDetailView();
        const nextInline = document.getElementById('inlineReplyInput');
        if (nextInline) {
          nextInline.value = draftText;
          nextInline.focus({ preventScroll: true });
        }
      });
    }

    if (removeInlineReplyMediaBtn) {
      removeInlineReplyMediaBtn.addEventListener('click', () => {
        if (state.inlineReplyMediaItem && state.inlineReplyMediaItem.previewUrl) {
          try { URL.revokeObjectURL(state.inlineReplyMediaItem.previewUrl); } catch {}
        }
        state.inlineReplyMediaItem = null;
        const draftText = inlineReplyInputEl ? inlineReplyInputEl.value : '';
        renderPostDetailView();
        const nextInline = document.getElementById('inlineReplyInput');
        if (nextInline) {
          nextInline.value = draftText;
          nextInline.focus({ preventScroll: true });
        }
      });
    }

    if (inlineReplyInputEl) {
      inlineReplyInputEl.addEventListener('paste', (e) => {
        const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
        const imgItem = items.find((it) => it.type && it.type.startsWith('image/'));
        if (!imgItem) return;
        const f = imgItem.getAsFile();
        if (!f) return;
        e.preventDefault();
        if (state.inlineReplyMediaItem && state.inlineReplyMediaItem.previewUrl) {
          try { URL.revokeObjectURL(state.inlineReplyMediaItem.previewUrl); } catch {}
        }
        state.inlineReplyMediaItem = { file: f, previewUrl: URL.createObjectURL(f) };
        const draftText = inlineReplyInputEl.value;
        renderPostDetailView();
        const nextInline = document.getElementById('inlineReplyInput');
        if (nextInline) {
          nextInline.value = draftText;
          nextInline.focus({ preventScroll: true });
        }
      });
      bindAppCommentInput(inlineReplyInputEl, inlineReplySubmitBtn, () => {
        const text = inlineReplyInputEl.value.trim();
        submitCommentPayload({
          text,
          mediaItem: state.inlineReplyMediaItem,
          replyTarget: state.replyingTo,
        });
      });
    }
  }

  function renderSidebars() {
    const sideCard = document.getElementById('sidebarUserCard');
    if (sideCard) {
      const u = state.user || { name: 'Sign in to Spac2', handle: 'account', avatar_url: '' };
      sideCard.innerHTML = `
        ${renderAvatar(u, 'avatar-md')}
        <div style="min-width:0; flex:1;">
          <div style="font-weight:700; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(u.name)}${renderVerifiedBadge(u)}</div>
          <div style="color:var(--text-muted); font-size:13px;">@${escapeHtml(u.handle)}</div>
        </div>
      `;
      sideCard.onclick = () => (state.user ? navigate('account') : redirectToSpac2Login());
    }

    const rightAuth = document.getElementById('rightAuthCard');
    if (rightAuth) {
      if (state.user) {
        rightAuth.innerHTML = `
          <h3 class="right-card-title">Spac2 Account</h3>
          <p style="margin:0 0 12px; font-size:13.5px; color:var(--text-muted);">
            Sharing unified login session with Spac2 Account Center.
          </p>
          <a href="${CONFIG.ACCOUNT_PROFILE_URL}" class="btn-secondary btn-sm" style="width:100%;">Open Account Center</a>
        `;
      } else {
        rightAuth.innerHTML = `
          <h3 class="right-card-title">Join Spac2 Orbit</h3>
          <p style="margin:0 0 12px; font-size:13.5px; color:var(--text-muted);">
            One Spac2 account for the entire ecosystem.
          </p>
          <button type="button" class="btn-primary btn-sm" style="width:100%;" id="rightLoginBtn">Sign in with Spac2</button>
        `;
        const btn = document.getElementById('rightLoginBtn');
        if (btn) btn.addEventListener('click', redirectToSpac2Login);
      }
    }

    const trendList = document.getElementById('trendList');
    if (trendList) {
      const trends = getActiveTrends();
      trendList.innerHTML = trends.length
        ? trends
            .map(
              (t) => `
          <div class="trend-item" data-trend="${escapeHtml(t.tag)}">
            <div>
              <strong>${escapeHtml(t.tag)}</strong><br/>
              <span>${t.count} ${t.count === 1 ? 'post' : 'posts'}</span>
            </div>
          </div>`
            )
            .join('')
        : `<div style="color:var(--text-muted); font-size:13px;">No trending #hashtags yet.</div>`;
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
      case 'follow':
        renderFollowView();
        break;
      case 'chat':
        renderChatView();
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
      case 'call':
        renderCallView();
        break;
    }
  }

  // --- 1-on-1 P2P Video Call (WebRTC + D1 Signaling + STUN/TURN Relay) ---
  const CALL_ICE_SERVERS = [
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turns:openrelay.metered.ca:443?transport=tcp',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ];

  const callState = {
    roomId: null,
    peerId: null,
    iceServers: CALL_ICE_SERVERS,
    forceRelay: false,
    pollTimer: null,
    pollBusy: false,
    lastSignalTs: 0,
    seenSignalIds: new Set(),
    offerSent: false,
    iceRetryCount: 0,
    connectWatchdog: null,
    pc: null,
    localStream: null,
    remoteStream: null,
    durationTimer: null,
    connectedAt: 0,
    status: 'Đang kết nối...',
    peerName: '',
    isConnected: false,
    micMuted: false,
    camOff: false,
    facingMode: 'user',
    pendingCandidates: [],
    isGroup: false,
    groupPeers: new Map(), // peerId -> { pc, stream, name, handle, offerSent, pendingCandidates }
    role: 'caller',
  };

  function formatCallDuration(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function updateCallMediaSession() {
    if (!('mediaSession' in navigator) || !callState.roomId) return;
    try {
      const label = callState.isConnected && callState.connectedAt
        ? `${callState.peerName || 'Orbit Call'} · ${formatCallDuration(Math.max(0, Math.floor((Date.now() - callState.connectedAt) / 1000)))}`
        : (callState.peerName || 'Cuộc gọi Video Orbit');
      navigator.mediaSession.metadata = new MediaMetadata({
        title: label,
        artist: 'Orbit Video Call',
      });
      navigator.mediaSession.playbackState = 'playing';
      navigator.mediaSession.setActionHandler('play', () => attachCallStreams());
      navigator.mediaSession.setActionHandler('pause', () => {
        document.getElementById('orbitCallRemoteAudio')?.play().catch(() => null);
      });
      navigator.mediaSession.setActionHandler('hangup', () => leaveCallRoom(true));
    } catch { /* ignore unsupported mediaSession actions */ }
  }

  function updateCallStatusUI() {
    const statusTextEl = document.getElementById('callStatusText');
    const dotEl = document.getElementById('callStatusDot');
    const placeholderEl = document.getElementById('callPlaceholder');
    const sec = callState.isConnected && callState.connectedAt
      ? Math.max(0, Math.floor((Date.now() - callState.connectedAt) / 1000))
      : 0;
    const statusLabel = callState.isConnected && callState.connectedAt
      ? `${callState.peerName || 'Đã kết nối'} · ${formatCallDuration(sec)}`
      : callState.status;

    if (dotEl) dotEl.classList.toggle('is-connected', callState.isConnected);
    if (statusTextEl) statusTextEl.textContent = statusLabel;
    if (placeholderEl) {
      placeholderEl.hidden = callState.isConnected;
      const pTitle = placeholderEl.querySelector('h3');
      const pSub = placeholderEl.querySelector('p');
      if (pTitle) pTitle.textContent = callState.peerName || 'Phòng gọi Video P2P';
      if (pSub) pSub.textContent = callState.status;
    }

    const pipStatusEl = document.getElementById('callFloatingPipStatus');
    const pipDotEl = document.getElementById('callFloatingPipDot');
    const pipPlaceholderEl = document.getElementById('callFloatingPipPlaceholder');
    if (pipDotEl) pipDotEl.classList.toggle('is-connected', callState.isConnected);
    if (pipStatusEl) {
      pipStatusEl.textContent = callState.isConnected && callState.connectedAt
        ? formatCallDuration(sec)
        : (callState.peerName || 'Đang gọi...');
    }
    if (pipPlaceholderEl) {
      const hasRemoteVideo = Boolean(callState.remoteStream && callState.remoteStream.getVideoTracks().length);
      pipPlaceholderEl.hidden = callState.isConnected && hasRemoteVideo;
    }
    updateCallMediaSession();
  }

  function getOrCreateCallAudioEl() {
    let audioEl = document.getElementById('orbitCallRemoteAudio');
    if (!audioEl) {
      audioEl = document.createElement('audio');
      audioEl.id = 'orbitCallRemoteAudio';
      audioEl.autoplay = true;
      audioEl.setAttribute('playsinline', '');
      audioEl.style.display = 'none';
      document.body.appendChild(audioEl);
    }
    return audioEl;
  }

  function attachCallStreams() {
    const localVideo = document.getElementById('callLocalVideo');
    const remoteVideo = document.getElementById('callRemoteVideo');
    const pipVideo = document.getElementById('callFloatingPipVideo');
    if (callState.remoteStream) {
      const audioTracks = callState.remoteStream.getAudioTracks();
      if (audioTracks.length) {
        const audioEl = getOrCreateCallAudioEl();
        const currentTracks = audioEl.srcObject ? audioEl.srcObject.getAudioTracks() : [];
        if (!currentTracks.length || currentTracks[0].id !== audioTracks[0].id) {
          audioEl.srcObject = new MediaStream(audioTracks);
        }
        audioEl.play().catch(() => null);
      }
    }
    if (localVideo && callState.localStream) {
      if (localVideo.srcObject !== callState.localStream) {
        localVideo.srcObject = callState.localStream;
      }
      localVideo.play().catch(() => null);
    }
    if (callState.isGroup) {
      const gridEl = document.getElementById('callGroupGrid');
      if (gridEl) {
        callState.groupPeers.forEach((peerObj, pid) => {
          const tileVid = gridEl.querySelector(`[data-group-peer-video="${CSS.escape(pid)}"]`);
          if (tileVid && peerObj.stream && tileVid.srcObject !== peerObj.stream) {
            tileVid.srcObject = peerObj.stream;
            tileVid.play().catch(() => null);
          }
        });
      }
    }
    if (remoteVideo && callState.remoteStream) {
      remoteVideo.muted = true;
      if (remoteVideo.srcObject !== callState.remoteStream) {
        remoteVideo.srcObject = callState.remoteStream;
      }
      try { remoteVideo.autoPictureInPicture = true; } catch { /* ignore */ }
      remoteVideo.play().catch(() => null);
    }
    if (pipVideo) {
      const pipStream = (callState.remoteStream && callState.remoteStream.getTracks().length)
        ? callState.remoteStream
        : callState.localStream;
      if (pipStream) {
        if (pipVideo.srcObject !== pipStream) {
          pipVideo.srcObject = pipStream;
        }
        pipVideo.muted = true;
        try { pipVideo.autoPictureInPicture = true; } catch { /* ignore */ }
        pipVideo.play().catch(() => null);
      }
    }
  }

  function getActiveCallPipVideoEl() {
    const remoteVideo = document.getElementById('callRemoteVideo');
    const pipVideo = document.getElementById('callFloatingPipVideo');
    const localVideo = document.getElementById('callLocalVideo');
    const candidates = state.view === 'call'
      ? [remoteVideo, localVideo, pipVideo]
      : [pipVideo, remoteVideo, localVideo];
    for (const el of candidates) {
      if (!el) continue;
      if (!el.srcObject) {
        const fallbackStream = (callState.remoteStream && callState.remoteStream.getVideoTracks().length)
          ? callState.remoteStream
          : callState.localStream;
        if (fallbackStream) el.srcObject = fallbackStream;
      }
      if (el.srcObject) return el;
    }
    return null;
  }

  async function enterSystemPictureInPicture(silent = false) {
    if (!callState.roomId) return false;
    const videoEl = getActiveCallPipVideoEl();
    if (!videoEl) {
      if (!silent) showToast('Chưa có luồng video để mở popup.');
      return false;
    }
    try {
      await videoEl.play().catch(() => null);
      if (typeof videoEl.webkitSetPresentationMode === 'function') {
        const nextMode = videoEl.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture';
        videoEl.webkitSetPresentationMode(nextMode);
        return true;
      }
      if (document.pictureInPictureEnabled && typeof videoEl.requestPictureInPicture === 'function') {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else {
          await videoEl.requestPictureInPicture();
        }
        return true;
      }
    } catch {
      // Browser may block PiP without direct user gesture
    }
    if (!silent) {
      showToast('Hãy bật video hoặc nhấn nút Popup trước khi chuyển ứng dụng.');
    }
    return false;
  }

  function updateFloatingCallPip() {
    const pipEl = document.getElementById('orbitFloatingCallPip');
    if (!pipEl) return;
    if (!callState.roomId || state.view === 'call') {
      pipEl.hidden = true;
      pipEl.innerHTML = '';
      return;
    }
    pipEl.hidden = false;
    if (!pipEl.querySelector('#callFloatingPipVideo')) {
      pipEl.innerHTML = `
        <video id="callFloatingPipVideo" autoplay playsinline></video>
        <div class="call-floating-pip-placeholder" id="callFloatingPipPlaceholder">
          ${ICONS.video}
          <span>${escapeHtml(callState.peerName || 'Đang gọi...')}</span>
        </div>
        <div class="call-floating-pip-top">
          <span class="call-status-dot ${callState.isConnected ? 'is-connected' : ''}" id="callFloatingPipDot"></span>
          <span id="callFloatingPipStatus"></span>
        </div>
        <div class="call-floating-pip-actions">
          <button type="button" class="call-floating-pip-btn" id="callFloatingPipSysBtn" title="Mở popup ngoài app" aria-label="Mở popup ngoài app">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="14" rx="2"/><rect x="12" y="10" width="8" height="6" rx="1" fill="currentColor"/></svg>
          </button>
          <button type="button" class="call-floating-pip-btn is-end" id="callFloatingPipEndBtn" title="Kết thúc cuộc gọi" aria-label="Kết thúc cuộc gọi">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/><line x1="22" y1="2" x2="2" y2="22"/></svg>
          </button>
        </div>
      `;
      pipEl.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        if (callState.roomId) navigate('call', { callRoomId: callState.roomId });
      });
      document.getElementById('callFloatingPipSysBtn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        enterSystemPictureInPicture(false);
      });
      document.getElementById('callFloatingPipEndBtn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        leaveCallRoom(true);
      });
    }
    attachCallStreams();
    updateCallStatusUI();
  }

  function createCallPeerConnection() {
    if (callState.pc) {
      try { callState.pc.close(); } catch { /* ignore */ }
    }
    const pcConfig = {
      iceServers: callState.iceServers || CALL_ICE_SERVERS,
      iceCandidatePoolSize: 6,
    };
    if (callState.forceRelay) {
      pcConfig.iceTransportPolicy = 'relay';
    }
    const pc = new RTCPeerConnection(pcConfig);
    callState.pc = pc;
    callState.remoteStream = new MediaStream();

    if (callState.localStream) {
      callState.localStream.getTracks().forEach((track) => {
        pc.addTrack(track, callState.localStream);
      });
      if (!callState.localStream.getVideoTracks().length && typeof pc.addTransceiver === 'function') {
        try {
          pc.addTransceiver('video', { direction: 'recvonly' });
        } catch { /* ignore */ }
      }
    }

    pc.ontrack = (event) => {
      if (event.track) {
        if (!callState.remoteStream.getTracks().some((t) => t.id === event.track.id)) {
          callState.remoteStream.addTrack(event.track);
        }
        // Re-wrap MediaStream when video track arrives so mobile browsers render video immediately
        if (event.track.kind === 'video') {
          callState.remoteStream = new MediaStream(callState.remoteStream.getTracks());
        }
      } else if (event.streams && event.streams[0]) {
        callState.remoteStream = event.streams[0];
      }
      callState.isConnected = true;
      if (!callState.connectedAt) {
        callState.connectedAt = Date.now();
        clearInterval(callState.durationTimer);
        callState.durationTimer = setInterval(updateCallStatusUI, 1000);
      }
      attachCallStreams();
      updateCallStatusUI();
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && callState.roomId && callState.peerId) {
        apiFetch(`/api/call/room/${encodeURIComponent(callState.roomId)}/signal`, {
          method: 'POST',
          silent: true,
          body: JSON.stringify({
            peer_id: callState.peerId,
            type: 'ice',
            payload: event.candidate,
          }),
        }).catch(() => null);
      }
    };

    pc.oniceconnectionstatechange = () => {
      const s = pc.iceConnectionState;
      if (s === 'connected' || s === 'completed') {
        clearTimeout(callState.connectWatchdog);
        callState.iceRetryCount = 0;
        callState.isConnected = true;
        if (!callState.connectedAt) {
          callState.connectedAt = Date.now();
          clearInterval(callState.durationTimer);
          callState.durationTimer = setInterval(updateCallStatusUI, 1000);
        }
        updateCallStatusUI();
      } else if (s === 'disconnected' || s === 'failed') {
        callState.status = 'Đang kết nối lại...';
        updateCallStatusUI();
        retryCallIceConnection();
      }
    };

    return pc;
  }

  async function retryCallIceConnection() {
    if (!callState.pc || !callState.roomId) return;
    if (callState.iceRetryCount >= 3) return;
    callState.iceRetryCount += 1;
    try {
      if (typeof callState.pc.restartIce === 'function') {
        callState.pc.restartIce();
      }
      if (callState.role === 'caller') {
        const offer = await callState.pc.createOffer({ iceRestart: true });
        await callState.pc.setLocalDescription(offer);
        await sendCallSignal('offer', { sdp: callState.pc.localDescription });
      }
    } catch {
      // Ignore transient ICE restart error
    }
  }

  async function flushPendingIceCandidates() {
    if (!callState.pc || !callState.pc.remoteDescription) return;
    while (callState.pendingCandidates.length) {
      const c = callState.pendingCandidates.shift();
      try {
        await callState.pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // Ignore stale candidate
      }
    }
  }

  async function sendCallSignal(type, payload = {}) {
    if (!callState.roomId || !callState.peerId) return;
    await apiFetch(`/api/call/room/${encodeURIComponent(callState.roomId)}/signal`, {
      method: 'POST',
      silent: true,
      body: JSON.stringify({
        peer_id: callState.peerId,
        type,
        payload,
      }),
    });
  }

  function scheduleCallPoll() {
    clearTimeout(callState.pollTimer);
    if (!callState.roomId) return;
    const delay = callState.isConnected ? 3500 : 500;
    callState.pollTimer = setTimeout(pollCallSignalsOnce, delay);
  }

  function createGroupPeerEntry(remotePeer) {
    const pid = remotePeer.peerId;
    if (callState.groupPeers.has(pid)) return callState.groupPeers.get(pid);
    const pcConfig = {
      iceServers: callState.iceServers || CALL_ICE_SERVERS,
      iceCandidatePoolSize: 6,
    };
    if (callState.forceRelay) pcConfig.iceTransportPolicy = 'relay';
    const pc = new RTCPeerConnection(pcConfig);
    const stream = new MediaStream();
    const entry = {
      peerId: pid,
      handle: remotePeer.handle || '',
      name: remotePeer.name || remotePeer.handle || 'Thành viên',
      pc,
      stream,
      offerSent: false,
      pendingCandidates: [],
    };
    callState.groupPeers.set(pid, entry);

    if (callState.localStream) {
      callState.localStream.getTracks().forEach((t) => pc.addTrack(t, callState.localStream));
    }

    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        event.streams[0].getTracks().forEach((tr) => {
          if (!entry.stream.getTracks().some((x) => x.id === tr.id)) entry.stream.addTrack(tr);
        });
      } else if (event.track) {
        if (!entry.stream.getTracks().some((x) => x.id === event.track.id)) entry.stream.addTrack(event.track);
      }
      callState.isConnected = true;
      if (!callState.connectedAt) {
        callState.connectedAt = Date.now();
        clearInterval(callState.durationTimer);
        callState.durationTimer = setInterval(updateCallStatusUI, 1000);
      }
      if (state.view === 'call') renderCallView();
      else attachCallStreams();
      updateCallStatusUI();
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && callState.roomId && callState.peerId) {
        sendCallSignal('ice', { ...event.candidate.toJSON(), to_peer_id: pid });
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        callState.isConnected = true;
        if (!callState.connectedAt) {
          callState.connectedAt = Date.now();
          clearInterval(callState.durationTimer);
          callState.durationTimer = setInterval(updateCallStatusUI, 1000);
        }
        updateCallStatusUI();
      }
    };

    return entry;
  }

  async function syncGroupCallPeers(otherPeers = []) {
    if (!callState.isGroup) return;
    const activeIds = new Set(otherPeers.map((p) => p.peerId));
    let changed = false;
    for (const [pid, entry] of callState.groupPeers.entries()) {
      if (!activeIds.has(pid)) {
        try { entry.pc.close(); } catch {}
        callState.groupPeers.delete(pid);
        changed = true;
      }
    }
    for (const rp of otherPeers) {
      const isNew = !callState.groupPeers.has(rp.peerId);
      const entry = createGroupPeerEntry(rp);
      if (isNew) changed = true;
      if (!entry.offerSent && String(callState.peerId) < String(rp.peerId)) {
        entry.offerSent = true;
        try {
          const offer = await entry.pc.createOffer();
          await entry.pc.setLocalDescription(offer);
          await sendCallSignal('offer', { sdp: entry.pc.localDescription, to_peer_id: rp.peerId });
        } catch {}
      }
    }
    if (callState.groupPeers.size > 0) {
      callState.peerName = `Cuộc gọi nhóm (${callState.groupPeers.size + 1} người)`;
      callState.status = `Đang gọi (${callState.groupPeers.size + 1} người)`;
    } else {
      callState.peerName = 'Cuộc gọi nhóm';
      callState.status = 'Đang chờ thành viên tham gia...';
    }
    if (changed && state.view === 'call') renderCallView();
    updateCallStatusUI();
  }

  async function pollCallSignalsOnce() {
    if (!callState.roomId || !callState.peerId || callState.pollBusy) {
      scheduleCallPoll();
      return;
    }
    callState.pollBusy = true;
    try {
      const roomId = callState.roomId;
      const res = await apiFetch(
        `/api/call/room/${encodeURIComponent(roomId)}/poll?peer_id=${encodeURIComponent(callState.peerId)}&since=${callState.lastSignalTs}`,
        { silent: true }
      );
      if (callState.roomId !== roomId) return;

      if (callState.isGroup) {
        await syncGroupCallPeers(Array.isArray(res.other_peers) ? res.other_peers : []);
      } else if (res.other_peer) {
        callState.peerName = res.other_peer.name || res.other_peer.handle || callState.peerName;
        if (callState.role === 'caller' && !callState.offerSent) {
          callState.offerSent = true;
          callState.status = 'Đang kết nối P2P...';
          updateCallStatusUI();
          const pc = createCallPeerConnection();
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await sendCallSignal('offer', { sdp: pc.localDescription });
        }
      }

      const signals = Array.isArray(res.signals) ? res.signals : [];
      for (const sig of signals) {
        if (callState.seenSignalIds.has(sig.id)) continue;
        callState.seenSignalIds.add(sig.id);
        if (sig.created_at > callState.lastSignalTs) {
          callState.lastSignalTs = sig.created_at;
        }
        if (callState.isGroup) {
          const fromId = sig.sender_peer_id;
          if (sig.type === 'hangup') {
            const leaver = callState.groupPeers.get(fromId);
            if (leaver) {
              try { leaver.pc.close(); } catch {}
              callState.groupPeers.delete(fromId);
              if (state.view === 'call') renderCallView();
            }
            continue;
          }
          const entry = createGroupPeerEntry({ peerId: fromId, handle: fromId, name: 'Thành viên' });
          if (sig.type === 'offer' && sig.payload && sig.payload.sdp) {
            await entry.pc.setRemoteDescription(new RTCSessionDescription(sig.payload.sdp));
            while (entry.pendingCandidates.length) {
              const c = entry.pendingCandidates.shift();
              try { await entry.pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
            }
            const ans = await entry.pc.createAnswer();
            await entry.pc.setLocalDescription(ans);
            await sendCallSignal('answer', { sdp: entry.pc.localDescription, to_peer_id: fromId });
          } else if (sig.type === 'answer' && sig.payload && sig.payload.sdp) {
            await entry.pc.setRemoteDescription(new RTCSessionDescription(sig.payload.sdp));
            while (entry.pendingCandidates.length) {
              const c = entry.pendingCandidates.shift();
              try { await entry.pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
            }
          } else if (sig.type === 'ice' && sig.payload) {
            if (entry.pc.remoteDescription) {
              try { await entry.pc.addIceCandidate(new RTCIceCandidate(sig.payload)); } catch {}
            } else {
              entry.pendingCandidates.push(sig.payload);
            }
          }
          continue;
        }
        if (sig.type === 'offer' && sig.payload && sig.payload.sdp) {
          callState.status = 'Đang kết nối P2P...';
          updateCallStatusUI();
          const pc = callState.pc || createCallPeerConnection();
          await pc.setRemoteDescription(new RTCSessionDescription(sig.payload.sdp));
          await flushPendingIceCandidates();
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await sendCallSignal('answer', { sdp: pc.localDescription });
        } else if (sig.type === 'answer' && sig.payload && sig.payload.sdp && callState.pc) {
          await callState.pc.setRemoteDescription(new RTCSessionDescription(sig.payload.sdp));
          await flushPendingIceCandidates();
        } else if (sig.type === 'ice' && sig.payload) {
          if (callState.pc && callState.pc.remoteDescription) {
            try {
              await callState.pc.addIceCandidate(new RTCIceCandidate(sig.payload));
            } catch { /* ignore */ }
          } else {
            callState.pendingCandidates.push(sig.payload);
          }
        } else if (sig.type === 'hangup') {
          showToast('Cuộc gọi đã kết thúc.');
          leaveCallRoom(true);
          return;
        }
      }
    } catch {
      // Retry on next poll tick
    } finally {
      callState.pollBusy = false;
      scheduleCallPoll();
    }
  }

  async function startCallRoom(roomId) {
    if (!roomId) return;
    dismissIncomingCallBanner(roomId);
    if (callState.roomId === roomId && callState.localStream) {
      renderCallView();
      return;
    }
    leaveCallRoom(false);
    callState.roomId = roomId;
    callState.isGroup = String(roomId).startsWith('g-');
    callState.groupPeers = new Map();
    callState.peerId = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    callState.lastSignalTs = 0;
    callState.seenSignalIds = new Set();
    callState.offerSent = false;
    callState.iceRetryCount = 0;
    clearTimeout(callState.connectWatchdog);
    callState.status = 'Đang xin quyền Camera & Mic...';
    callState.isConnected = false;
    callState.connectedAt = 0;
    callState.peerName = '';
    callState.micMuted = false;
    callState.camOff = false;
    callState.pendingCandidates = [];
    renderCallView();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      callState.status = 'Trình duyệt không hỗ trợ gọi Video P2P.';
      updateCallStatusUI();
      return;
    }

    try {
      callState.localStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: callState.facingMode },
        audio: true,
      });
    } catch {
      try {
        callState.localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        callState.camOff = true;
      } catch {
        callState.status = 'Không thể truy cập Camera hoặc Micro.';
        updateCallStatusUI();
        return;
      }
    }

    if (callState.roomId !== roomId) {
      leaveCallRoom(false);
      return;
    }

    attachCallStreams();
    callState.status = 'Đang vào phòng gọi...';
    updateCallStatusUI();

    try {
      const [iceRes, joinRes] = await Promise.all([
        apiFetch('/api/call/ice', { silent: true }).catch(() => null),
        apiFetch(`/api/call/room/${encodeURIComponent(roomId)}/join`, {
          method: 'POST',
          silent: true,
          body: JSON.stringify({
            peer_id: callState.peerId,
            handle: state.user ? state.user.handle : 'guest',
            name: state.user ? state.user.name : 'Guest',
          }),
        }),
      ]);
      if (iceRes && Array.isArray(iceRes.iceServers) && iceRes.iceServers.length && iceRes.provider === 'cloudflare-turn') {
        callState.iceServers = iceRes.iceServers;
        callState.forceRelay = Boolean(iceRes.force_relay !== false);
      } else {
        callState.iceServers = CALL_ICE_SERVERS;
        callState.forceRelay = true;
      }
      if (joinRes.ended) {
        showToast('Cuộc gọi này đã kết thúc.');
        leaveCallRoom(true);
        return;
      }
      if (joinRes.full) {
        showToast(callState.isGroup ? 'Phòng gọi nhóm đã đủ 10 người.' : 'Phòng gọi đã đủ 2 người.');
        leaveCallRoom(true);
        return;
      }
      callState.role = joinRes.role || 'caller';
      callState.lastSignalTs = Math.max(0, Number(joinRes.server_ts || Date.now()) - 15000);
      if (callState.isGroup) {
        await syncGroupCallPeers(Array.isArray(joinRes.other_peers) ? joinRes.other_peers : []);
      } else if (joinRes.other_peer) {
        callState.peerName = joinRes.other_peer.name || joinRes.other_peer.handle || '';
        callState.status = 'Đang kết nối P2P...';
        if (callState.role === 'caller' && !callState.offerSent) {
          callState.offerSent = true;
          const pc = createCallPeerConnection();
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await sendCallSignal('offer', { sdp: pc.localDescription });
        }
      } else {
        callState.status = 'Đang chờ người kia tham gia...';
      }
      updateCallStatusUI();
      scheduleCallPoll();
      clearTimeout(callState.connectWatchdog);
      callState.connectWatchdog = setTimeout(() => {
        if (callState.roomId === roomId && !callState.isConnected && callState.pc) {
          retryCallIceConnection();
        }
      }, 7500);
    } catch (err) {
      showToast(err.message || 'Không thể tham gia phòng gọi.');
      leaveCallRoom(true);
    }
  }

  function leaveCallRoom(navigateBack = true) {
    clearTimeout(callState.pollTimer);
    clearTimeout(callState.connectWatchdog);
    clearInterval(callState.durationTimer);
    const prevRoomId = callState.roomId;
    const prevPeerId = callState.peerId;
    if (prevRoomId && prevPeerId) {
      state.chatMessages = state.chatMessages.map((m) =>
        m.content && m.content.includes(`#call/${prevRoomId}`) && !/\[ended\]/i.test(m.content)
          ? { ...m, content: `${m.content} [ended]` }
          : m
      );
      fetch(`${CONFIG.WORKER_URL}/api/call/room/${encodeURIComponent(prevRoomId)}/signal`, {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
        },
        body: JSON.stringify({ peer_id: prevPeerId, type: 'hangup', payload: {} }),
      }).catch(() => null);
    }
    if (callState.pc) {
      try { callState.pc.close(); } catch { /* ignore */ }
      callState.pc = null;
    }
    if (callState.groupPeers && callState.groupPeers.size) {
      callState.groupPeers.forEach((entry) => {
        try { entry.pc.close(); } catch { /* ignore */ }
      });
      callState.groupPeers.clear();
    }
    callState.isGroup = false;
    if (callState.localStream) {
      callState.localStream.getTracks().forEach((t) => {
        try { t.stop(); } catch { /* ignore */ }
      });
      callState.localStream = null;
    }
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => null);
    }
    const audioEl = document.getElementById('orbitCallRemoteAudio');
    if (audioEl) {
      try { audioEl.pause(); } catch { /* ignore */ }
      audioEl.srcObject = null;
    }
    if ('mediaSession' in navigator) {
      try { navigator.mediaSession.playbackState = 'none'; } catch { /* ignore */ }
    }
    callState.remoteStream = null;
    callState.roomId = null;
    callState.peerId = null;
    callState.offerSent = false;
    callState.pollBusy = false;
    callState.isConnected = false;
    callState.connectedAt = 0;
    callState.pendingCandidates = [];
    updateFloatingCallPip();
    if (navigateBack && state.view === 'call') {
      goBackInApp('chat');
    }
  }

  function toggleCallMic() {
    if (!callState.localStream) return;
    callState.micMuted = !callState.micMuted;
    callState.localStream.getAudioTracks().forEach((t) => {
      t.enabled = !callState.micMuted;
    });
    document.getElementById('callMicBtn')?.classList.toggle('is-off', callState.micMuted);
  }

  function toggleCallCamera() {
    if (!callState.localStream) return;
    callState.camOff = !callState.camOff;
    callState.localStream.getVideoTracks().forEach((t) => {
      t.enabled = !callState.camOff;
    });
    document.getElementById('callCamBtn')?.classList.toggle('is-off', callState.camOff);
  }

  async function switchCallCamera() {
    if (!callState.localStream || !navigator.mediaDevices) return;
    const nextFacing = callState.facingMode === 'user' ? 'environment' : 'user';
    const oldTrack = callState.localStream.getVideoTracks()[0];
    if (oldTrack) {
      callState.localStream.removeTrack(oldTrack);
      try { oldTrack.stop(); } catch { /* ignore */ }
    }
    let nextStream = null;
    try {
      try {
        nextStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: nextFacing } } });
      } catch {
        nextStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: nextFacing } });
      }
      const newTrack = nextStream.getVideoTracks()[0];
      if (!newTrack) throw new Error('No video track');
      callState.localStream.addTrack(newTrack);
      newTrack.enabled = !callState.camOff;
      if (callState.pc) {
        const sender = callState.pc.getSenders().find((s) => s.track && s.track.kind === 'video')
          || callState.pc.getSenders().find((s) => !s.track || s.track.kind === 'video');
        if (sender) await sender.replaceTrack(newTrack);
      }
      callState.facingMode = nextFacing;
      document.getElementById('callLocalPip')?.classList.toggle('is-mirrored', nextFacing === 'user');
      attachCallStreams();
      showToast(nextFacing === 'environment' ? 'Đã chuyển sang camera sau' : 'Đã chuyển sang camera trước');
    } catch {
      try {
        const fallback = await navigator.mediaDevices.getUserMedia({ video: { facingMode: callState.facingMode } });
        const fbTrack = fallback.getVideoTracks()[0];
        if (fbTrack) {
          callState.localStream.addTrack(fbTrack);
          fbTrack.enabled = !callState.camOff;
          const sender = callState.pc?.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) await sender.replaceTrack(fbTrack);
          attachCallStreams();
        }
      } catch { /* ignore */ }
      showToast('Thiết bị không hỗ trợ lật camera.');
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!callState.roomId) return;
    if (document.hidden) {
      enterSystemPictureInPicture(true);
      document.getElementById('orbitCallRemoteAudio')?.play().catch(() => null);
      updateCallMediaSession();
    } else {
      attachCallStreams();
      if (callState.pc && (callState.pc.iceConnectionState === 'disconnected' || callState.pc.iceConnectionState === 'failed')) {
        retryCallIceConnection();
      }
    }
  });

  function renderCallView() {
    const el = document.getElementById('view-call');
    if (!el) return;
    const roomId = state.callRoomId || callState.roomId || '';
    const callUrl = `${window.location.origin}/#call/${roomId}`;

    const groupTilesHtml = callState.isGroup
      ? Array.from(callState.groupPeers.values())
          .map(
            (gp) => `
            <div class="call-group-tile">
              <video data-group-peer-video="${escapeHtml(gp.peerId)}" autoplay playsinline></video>
              <span class="call-group-tile-name">${escapeHtml(gp.name || gp.handle || 'Thành viên')}</span>
            </div>`
          )
          .join('')
      : '';

    el.innerHTML = `
      <div class="call-room">
        ${
          callState.isGroup
            ? `<div class="call-group-grid" id="callGroupGrid">${groupTilesHtml}</div>`
            : `<video class="call-remote-video" id="callRemoteVideo" autoplay playsinline></video>`
        }
        <div class="call-placeholder" id="callPlaceholder" ${callState.isConnected ? 'hidden' : ''}>
          <div class="call-placeholder-pulse">${ICONS.video}</div>
          <h3>${escapeHtml(callState.peerName || 'Phòng gọi Video P2P')}</h3>
          <p>${escapeHtml(callState.status)}</p>
        </div>

        <div class="call-topbar">
          <div class="call-status-pill">
            <span class="call-status-dot ${callState.isConnected ? 'is-connected' : ''}" id="callStatusDot"></span>
            <span id="callStatusText">${escapeHtml(callState.status)}</span>
          </div>
          <div class="call-topbar-actions">
            <button type="button" class="call-icon-pill-btn" id="callMinimizeBtn" title="Thu nhỏ cuộc gọi">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
              <span>Thu nhỏ</span>
            </button>
            <button type="button" class="call-icon-pill-btn" id="callPipBtn" title="Popup ngoài app (PiP)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="14" rx="2"/><rect x="12" y="10" width="8" height="6" rx="1" fill="currentColor"/></svg>
              <span>Popup</span>
            </button>
            <button type="button" class="call-copy-btn" id="callCopyLinkBtn">
              ${ICONS.copy}
              <span>Copy link</span>
            </button>
          </div>
        </div>

        <div class="call-local-pip ${callState.facingMode === 'user' ? 'is-mirrored' : ''}" id="callLocalPip">
          <video id="callLocalVideo" autoplay playsinline muted></video>
        </div>

        <div class="call-controls-dock">
          <button type="button" class="call-ctrl-btn ${callState.micMuted ? 'is-off' : ''}" id="callMicBtn" aria-label="Mute mic" title="Tắt/Bật Mic">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>
          </button>
          <button type="button" class="call-ctrl-btn ${callState.camOff ? 'is-off' : ''}" id="callCamBtn" aria-label="Toggle camera" title="Tắt/Bật Camera">
            ${ICONS.video}
          </button>
          <button type="button" class="call-ctrl-btn" id="callSwitchCamBtn" aria-label="Switch camera" title="Đổi camera">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5l2-2h4l2 2h3a2 2 0 0 1 2 2v4"/><path d="m17 17 2 2 2-2"/><path d="M19 19v-6"/><path d="m15 15-2-2-2 2"/><path d="M13 13v6"/></svg>
          </button>
          <button type="button" class="call-ctrl-btn is-end" id="callEndBtn" aria-label="End call" title="Kết thúc cuộc gọi">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/><line x1="22" y1="2" x2="2" y2="22"/></svg>
          </button>
        </div>
      </div>
    `;

    attachCallStreams();
    updateCallStatusUI();
    updateFloatingCallPip();

    document.getElementById('callMinimizeBtn')?.addEventListener('click', () => {
      goBackInApp('chat');
      updateFloatingCallPip();
    });
    document.getElementById('callPipBtn')?.addEventListener('click', () => {
      enterSystemPictureInPicture(false);
    });
    document.getElementById('callCopyLinkBtn')?.addEventListener('click', async () => {
      await copyToClipboard(callUrl);
      showToast('Đã sao chép link phòng gọi!');
    });
    document.getElementById('callMicBtn')?.addEventListener('click', toggleCallMic);
    document.getElementById('callCamBtn')?.addEventListener('click', toggleCallCamera);
    document.getElementById('callSwitchCamBtn')?.addEventListener('click', switchCallCamera);
    document.getElementById('callEndBtn')?.addEventListener('click', () => leaveCallRoom(true));
  }

  function renderAll() {
    const unreadCount = state.notifications.filter((n) => !n.is_read).length;
    const sideBadge = document.getElementById('sideNotifBadge');
    const mobileBadge = document.getElementById('mobileNotifBadge');
    if (sideBadge) {
      sideBadge.hidden = unreadCount === 0;
      sideBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    }
    if (mobileBadge) {
      mobileBadge.hidden = unreadCount === 0;
    }
    renderSidebars();
    renderActiveView();
  }

  // --- Post & Media Actions (Instant Base64 + Background Worker Compression <= 200KB + R2 Upload) ---
  let imageWorker = null;
  const workerCallbacks = new Map();

  function getImageWorker() {
    if (!imageWorker && typeof Worker !== 'undefined') {
      try {
        imageWorker = new Worker('js/image-worker.js?v=7');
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
      reader.onerror = () => reject(new Error('Failed to read image.'));
      reader.readAsDataURL(file);
    });
  }

  async function compressImageFallback(file, maxBytes = 200 * 1024, maxDim = 1600) {
    const dataUrl = await fileToBase64(file);
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Invalid image.'));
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
    if (!file || !file.type.startsWith('image/')) {
      return file;
    }
    if (file.type === 'image/gif') {
      return file;
    }
    if (file.size <= maxBytes) {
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

  async function compressCommentImage(file) {
    const maxBytes = 75 * 1024; // Nén mạnh <= 75KB cho ảnh bình luận
    const maxDim = 960;
    if (!file || !file.type.startsWith('image/')) {
      return file;
    }
    if (file.type === 'image/gif') {
      return file;
    }
    if (file.size <= maxBytes) {
      return file;
    }

    const worker = getImageWorker();
    if (worker) {
      try {
        const res = await new Promise((resolve, reject) => {
          const id = `${Date.now()}-${Math.random()}`;
          workerCallbacks.set(id, { resolve, reject });
          worker.postMessage({ id, file, maxBytes, maxDim });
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

    const fallbackBlob = await compressImageFallback(file, maxBytes, maxDim);
    return new File([fallbackBlob], file.name.replace(/\.[^.]+$/, '') + '.webp', {
      type: fallbackBlob.type || 'image/webp',
    });
  }

  // --- Custom Sticker Compressor & Video-to-GIF Encoder (max 5s) ---
  function encodeCanvasFramesToGif(frames, width, height, delayCs = 10) {
    // Build 256-color table (216 web-safe 6x6x6 RGB cube + 40 padding)
    const palette = new Uint8Array(256 * 3);
    let pIdx = 0;
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          palette[pIdx++] = Math.round((r * 255) / 5);
          palette[pIdx++] = Math.round((g * 255) / 5);
          palette[pIdx++] = Math.round((b * 255) / 5);
        }
      }
    }

    const out = [];
    const pushStr = (s) => {
      for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    };
    const pushU16 = (v) => {
      out.push(v & 0xff, (v >> 8) & 0xff);
    };

    // GIF89a Header & Logical Screen Descriptor
    pushStr('GIF89a');
    pushU16(width);
    pushU16(height);
    out.push(0xf7, 0, 0); // Global Color Table flag=1, 8-bit color, 256 entries (2^(7+1))
    for (let i = 0; i < palette.length; i++) out.push(palette[i]);

    // Netscape 2.0 Looping Application Extension (infinite loop)
    out.push(0x21, 0xff, 0x0b);
    pushStr('NETSCAPE2.0');
    out.push(0x03, 0x01);
    pushU16(0);
    out.push(0x00);

    const lzwEncode = (indices) => {
      const minCodeSize = 8;
      const clearCode = 256;
      const eoiCode = 257;
      const encoded = [minCodeSize];
      let curBytes = [];
      let bitBuf = 0;
      let bitCnt = 0;

      const writeBits = (code, size) => {
        bitBuf |= code << bitCnt;
        bitCnt += size;
        while (bitCnt >= 8) {
          curBytes.push(bitBuf & 0xff);
          bitBuf >>= 8;
          bitCnt -= 8;
          if (curBytes.length === 255) {
            encoded.push(255, ...curBytes);
            curBytes = [];
          }
        }
      };

      let dict = new Map();
      let nextCode = eoiCode + 1;
      let codeSize = minCodeSize + 1;

      const resetDict = () => {
        dict = new Map();
        nextCode = eoiCode + 1;
        codeSize = minCodeSize + 1;
      };

      writeBits(clearCode, codeSize);
      let prefix = indices[0];
      for (let i = 1; i < indices.length; i++) {
        const k = indices[i];
        const key = (prefix << 8) | k;
        const found = dict.get(key);
        if (found !== undefined) {
          prefix = found;
        } else {
          writeBits(prefix, codeSize);
          if (nextCode < 4096) {
            dict.set(key, nextCode++);
            if (nextCode > 1 << codeSize && codeSize < 12) {
              codeSize += 1;
            }
          } else {
            writeBits(clearCode, codeSize);
            resetDict();
          }
          prefix = k;
        }
      }
      writeBits(prefix, codeSize);
      writeBits(eoiCode, codeSize);
      if (bitCnt > 0) curBytes.push(bitBuf & 0xff);
      if (curBytes.length) encoded.push(curBytes.length, ...curBytes);
      encoded.push(0x00);
      return encoded;
    };

    const totalPixels = width * height;
    const indices = new Uint8Array(totalPixels);

    for (const rgba of frames) {
      // Graphic Control Extension
      out.push(0x21, 0xf9, 0x04, 0x04);
      pushU16(delayCs);
      out.push(0x00, 0x00);

      // Image Descriptor
      out.push(0x2c);
      pushU16(0);
      pushU16(0);
      pushU16(width);
      pushU16(height);
      out.push(0x00);

      for (let p = 0, q = 0; p < totalPixels; p++, q += 4) {
        const r = Math.min(5, Math.floor((rgba[q] * 5 + 127) / 255));
        const g = Math.min(5, Math.floor((rgba[q + 1] * 5 + 127) / 255));
        const b = Math.min(5, Math.floor((rgba[q + 2] * 5 + 127) / 255));
        indices[p] = r * 36 + g * 6 + b;
      }

      const lzwBytes = lzwEncode(indices);
      for (let i = 0; i < lzwBytes.length; i++) out.push(lzwBytes[i]);
    }

    out.push(0x3b); // GIF Trailer
    return new Blob([new Uint8Array(out)], { type: 'image/gif' });
  }

  async function openVideoStickerTrimModal(videoFile) {
    const modal = document.getElementById('genericModal');
    const body = document.getElementById('genericModalContent');
    if (!modal || !body) {
      return { startSec: 0, durationSec: 5 };
    }

    const objUrl = URL.createObjectURL(videoFile);
    return await new Promise((resolve) => {
      let totalDur = 5;
      let startSec = 0;
      let clipDur = 5;
      let settled = false;

      const finish = (val) => {
        if (settled) return;
        settled = true;
        modal.hidden = true;
        body.innerHTML = '';
        URL.revokeObjectURL(objUrl);
        resolve(val);
      };

      body.innerHTML = `
        <div class="modal-head">
          <h3>Cắt video làm Sticker GIF (tối đa 5s)</h3>
          <button type="button" class="icon-btn" id="stickerTrimCloseBtn" aria-label="Đóng">×</button>
        </div>
        <div class="sticker-trim-preview-wrap">
          <video id="stickerTrimVideo" src="${escapeHtml(objUrl)}" muted playsinline autoplay loop></video>
        </div>
        <div class="sticker-trim-controls">
          <div class="sticker-trim-time-row">
            <span id="stickerTrimRangeLabel">0.0s → 5.0s (5.0s)</span>
            <div class="sticker-trim-dur-pills">
              <button type="button" class="sticker-trim-dur-pill" data-trim-dur="2">2s</button>
              <button type="button" class="sticker-trim-dur-pill" data-trim-dur="3">3s</button>
              <button type="button" class="sticker-trim-dur-pill is-active" data-trim-dur="5">5s</button>
            </div>
          </div>
          <input type="range" id="stickerTrimStartRange" min="0" max="0" step="0.1" value="0" />
        </div>
        <div style="display:flex; justify-content:flex-end; gap:10px;">
          <button type="button" class="btn-secondary btn-sm" id="stickerTrimCancelBtn">Hủy</button>
          <button type="button" class="btn-primary btn-sm" id="stickerTrimConfirmBtn">Tạo Sticker GIF</button>
        </div>
      `;
      modal.hidden = false;

      const vid = document.getElementById('stickerTrimVideo');
      const range = document.getElementById('stickerTrimStartRange');
      const label = document.getElementById('stickerTrimRangeLabel');

      const syncRangeUI = () => {
        const effectiveDur = Math.min(clipDur, totalDur);
        const maxStart = Math.max(0, totalDur - effectiveDur);
        if (startSec > maxStart) startSec = maxStart;
        if (range) {
          range.max = maxStart.toFixed(1);
          range.value = startSec.toFixed(1);
          range.disabled = maxStart <= 0.05;
        }
        if (label) {
          const endSec = Math.min(totalDur, startSec + effectiveDur);
          label.textContent = `${startSec.toFixed(1)}s → ${endSec.toFixed(1)}s (${(endSec - startSec).toFixed(1)}s)`;
        }
      };

      if (vid) {
        vid.addEventListener('loadedmetadata', () => {
          totalDur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 5;
          clipDur = Math.min(5, totalDur);
          syncRangeUI();
          vid.currentTime = startSec;
          vid.play().catch(() => {});
        });
        vid.addEventListener('timeupdate', () => {
          const endSec = Math.min(totalDur, startSec + Math.min(clipDur, totalDur));
          if (vid.currentTime >= endSec || vid.currentTime < startSec) {
            vid.currentTime = startSec;
          }
        });
      }

      if (range) {
        range.addEventListener('input', () => {
          startSec = Number(range.value) || 0;
          syncRangeUI();
          if (vid) vid.currentTime = startSec;
        });
      }

      body.querySelectorAll('[data-trim-dur]').forEach((btn) => {
        btn.addEventListener('click', () => {
          clipDur = Math.min(Number(btn.getAttribute('data-trim-dur')) || 5, totalDur);
          body.querySelectorAll('[data-trim-dur]').forEach((b) => b.classList.toggle('is-active', b === btn));
          syncRangeUI();
          if (vid) vid.currentTime = startSec;
        });
      });

      document.getElementById('stickerTrimCloseBtn')?.addEventListener('click', () => finish(null));
      document.getElementById('stickerTrimCancelBtn')?.addEventListener('click', () => finish(null));
      document.getElementById('stickerTrimConfirmBtn')?.addEventListener('click', () => {
        finish({ startSec, durationSec: Math.min(clipDur, totalDur) });
      });
    });
  }

  async function convertVideoToStickerGif(videoFile, { startSec = 0, durationSec = 5, maxDim = 240, fps = 12 } = {}) {
    const objUrl = URL.createObjectURL(videoFile);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = objUrl;

    try {
      await new Promise((resolve, reject) => {
        video.onloadedmetadata = resolve;
        video.onerror = () => reject(new Error('Không thể đọc file video'));
      });

      const vw = video.videoWidth || 240;
      const vh = video.videoHeight || 240;
      const scale = Math.min(1, maxDim / Math.max(vw, vh));
      const w = Math.max(32, Math.round(vw * scale));
      const h = Math.max(32, Math.round(vh * scale));

      const rawDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 3;
      const safeStart = Math.max(0, Math.min(startSec, Math.max(0, rawDur - 0.3)));
      const clipDur = Math.min(5, durationSec, Math.max(0.3, rawDur - safeStart));
      const step = 1 / fps;
      const frameCount = Math.max(2, Math.min(60, Math.floor(clipDur * fps)));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      const frames = [];
      for (let i = 0; i < frameCount; i++) {
        const t = Math.min(safeStart + clipDur - 0.01, safeStart + i * step);
        video.currentTime = Math.max(0, t);
        await new Promise((resolve) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          };
          video.addEventListener('seeked', onSeeked);
          setTimeout(resolve, 260);
        });
        ctx.drawImage(video, 0, 0, w, h);
        frames.push(ctx.getImageData(0, 0, w, h).data);
      }

      const gifBlob = encodeCanvasFramesToGif(frames, w, h, Math.round(100 / fps));
      const gifFile = new File([gifBlob], `sticker-${Date.now()}.gif`, { type: 'image/gif' });
      return { file: gifFile, width: w, height: h };
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }

  async function prepareCustomStickerFile(file) {
    if (!file) throw new Error('Thiếu file');
    if (file.type && file.type.startsWith('video/')) {
      const trim = await openVideoStickerTrimModal(file);
      if (!trim) return null;
      showToast('Đang chuyển đoạn video thành sticker GIF...');
      return await convertVideoToStickerGif(file, {
        startSec: trim.startSec,
        durationSec: trim.durationSec,
        maxDim: 240,
        fps: 12,
      });
    }
    if (file.type === 'image/gif') {
      if (file.size <= 3.4 * 1024 * 1024) {
        return { file, width: 240, height: 240 };
      }
      throw new Error('Ảnh GIF quá lớn (> 3.4MB), hãy chọn GIF nhẹ hơn.');
    }
    if (!file.type || !file.type.startsWith('image/')) {
      throw new Error('Vui lòng chọn file ảnh hoặc video ngắn.');
    }

    // Crisp static sticker (max 256x256px, WebP <= 90KB)
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('Không thể đọc ảnh'));
        i.src = imgUrl;
      });
      const maxDim = 256;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 256, img.naturalHeight || 256));
      const w = Math.max(24, Math.round((img.naturalWidth || 256) * scale));
      const h = Math.max(24, Math.round((img.naturalHeight || 256) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      let blob = null;
      for (const q of [0.85, 0.74, 0.62]) {
        blob = await new Promise((res) => canvas.toBlob(res, 'image/webp', q));
        if (blob && blob.size <= 90 * 1024) break;
      }
      if (!blob) {
        blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
      }
      const ext = blob.type === 'image/png' ? 'png' : 'webp';
      const outFile = new File([blob], `sticker-${Date.now()}.${ext}`, { type: blob.type });
      return { file: outFile, width: w, height: h };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  function updateUploadStatusUI() {
    const isBusy = state.backgroundUploads > 0;
    const inlinePill = document.getElementById('inlineUploadStatus');
    const profilePill = document.getElementById('profileUploadStatus');
    const modalPill = document.getElementById('modalUploadStatus');
    if (inlinePill) inlinePill.hidden = !isBusy;
    if (profilePill) profilePill.hidden = !isBusy;
    if (modalPill) modalPill.hidden = !isBusy;
  }

  async function handleMediaSelect(event, target, mediaType) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;

    const newItems = [];
    if (mediaType === 'image') {
      for (const file of files.slice(0, 20)) {
        let previewUrl = '';
        try {
          previewUrl = await fileToBase64(file);
        } catch {
          previewUrl = URL.createObjectURL(file);
        }
        newItems.push({ file, originalFile: file, previewUrl, type: 'image' });
      }
    } else {
      const file = files[0];
      newItems.push({ file, previewUrl: URL.createObjectURL(file), type: 'video' });
    }

    if (target === 'inline') {
      if (mediaType === 'video') {
        state.inlineMediaItems = newItems;
      } else {
        const existingImages = state.inlineMediaItems.filter((i) => i.type === 'image');
        state.inlineMediaItems = [...existingImages, ...newItems].slice(0, 20);
      }
      renderFeedView();
    } else if (target === 'profile') {
      const existingImages = state.profileMediaItems.filter((i) => i.type === 'image');
      state.profileMediaItems = [...existingImages, ...newItems].slice(0, 20);
      renderProfileView();
    } else {
      if (mediaType === 'video') {
        state.modalMediaItems = newItems;
      } else {
        const existingImages = state.modalMediaItems.filter((i) => i.type === 'image');
        state.modalMediaItems = [...existingImages, ...newItems].slice(0, 20);
      }
      updateComposeModalMedia();
      updateComposeCounter();
    }
  }

  async function uploadMediaToR2(file, folder = 'orbit') {
    if (!file) return null;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);
    const res = await apiFetch('/api/media/upload', {
      method: 'POST',
      body: formData,
    });
    return res.url;
  }

  async function publishPost({ content, mediaItems = [], visibility, isNsfw = false, quotePost = null }) {
    if (!content && mediaItems.length === 0 && !quotePost) return;

    const previewUrls = mediaItems.map((m) => m.previewUrl).filter(Boolean);
    const mediaType = mediaItems.length ? mediaItems[0].type : '';

    const hasFileUpload = mediaItems.some((m) => m.file);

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
      media_url: previewUrls[0] || '',
      media_urls: previewUrls,
      media_type: mediaType,
      visibility: visibility || 'public',
      is_nsfw: Boolean(isNsfw),
      quote_post_id: quotePost ? quotePost.id : '',
      quoted_post: quotePost || null,
      created_at: Date.now(),
      likes_count: 0,
      comments_count: 0,
      reposts_count: 0,
      liked_by_me: false,
      reposted_by_me: false,
      comments: [],
      _uploading: Boolean(hasFileUpload),
      _uploadError: '',
    };

    if (quotePost) {
      quotePost.reposts_count = (quotePost.reposts_count || 0) + 1;
    }

    state.posts.unshift(optimisticPost);
    if (state.profilePosts.length || state.view === 'profile') {
      state.profilePosts.unshift(optimisticPost);
    }
    saveDemoPosts();
    renderActiveView();

    // 2. Always attempt background compression (<200KB) + R2 upload + D1 save when authenticated
    if (!state.token) {
      optimisticPost._uploading = false;
      optimisticPost._uploadError = 'Not signed in';
      showToast('Please sign in to publish posts.');
      renderActiveView();
      return;
    }

    state.backgroundUploads += 1;
    updateUploadStatusUI();

    (async () => {
      try {
        let finalUrls = [...previewUrls];

        if (mediaItems.length) {
          finalUrls = await Promise.all(
            mediaItems.map(async (item) => {
              if (item.type === 'link_preview') {
                return JSON.stringify(item.meta || {});
              }
              if (item.type === 'video_embed') {
                return item.originalUrl || item.previewUrl;
              }
              let fileToUpload = item.file;
              if (item.type === 'image') {
                fileToUpload = await compressImageUnder200KB(item.file);
              }
              const r2Url = await uploadMediaToR2(fileToUpload);
              if (!r2Url) throw new Error('Failed to get URL from R2.');
              return r2Url;
            })
          );
        }

        const res = await apiFetch('/api/posts', {
          method: 'POST',
          body: JSON.stringify({
            content,
            media_url: finalUrls[0] || '',
            media_urls: finalUrls,
            media_type: mediaType,
            visibility: visibility || 'public',
            is_nsfw: Boolean(isNsfw),
            quote_post_id: quotePost ? quotePost.id : '',
          }),
        });

        state.workerOnline = true;
        if (res && res.post) {
          optimisticPost.id = res.post.id;
          optimisticPost.media_url = res.post.media_url || finalUrls[0] || '';
          optimisticPost.media_urls = Array.isArray(res.post.media_urls) && res.post.media_urls.length
            ? res.post.media_urls
            : finalUrls;
        } else {
          optimisticPost.media_url = finalUrls[0] || '';
          optimisticPost.media_urls = finalUrls;
        }
        optimisticPost._uploading = false;
        optimisticPost._uploadError = '';
        state.feedCache[state.feedTab] = { posts: state.posts, hasMore: state.feedHasMore };
        showToast('Done');
      } catch (err) {
        optimisticPost._uploading = false;
        optimisticPost._uploadError = err.message || 'Upload failed';
        showToast(`Post failed: ${optimisticPost._uploadError}`);
      } finally {
        state.backgroundUploads = Math.max(0, state.backgroundUploads - 1);
        updateUploadStatusUI();
        renderActiveView();
      }
    })();
  }

  function updateComposeQuotePreview() {
    const box = document.getElementById('composeQuotePreview');
    if (!box) return;
    if (!state.quotingPost) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    box.hidden = false;
    box.innerHTML = `
      ${renderQuotedPostCard(state.quotingPost, state.quotingPost.id, true)}
      <button type="button" class="compose-quote-remove" id="composeQuoteRemoveBtn" aria-label="Remove quoted post">×</button>
    `;
    document.getElementById('composeQuoteRemoveBtn')?.addEventListener('click', () => {
      state.quotingPost = null;
      const textarea = document.getElementById('composeTextarea');
      if (textarea) textarea.placeholder = "What's new?";
      updateComposeQuotePreview();
      updateComposeCounter();
    });
  }

  // --- Compose Draft & Mobile Keyboard Viewport ---
  const COMPOSE_DRAFT_KEY = 'orbit_compose_draft_v1';
  let composeDraftTimer = null;

  function openComposeDraftDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('No IndexedDB'));
      const req = indexedDB.open('orbit_compose_draft_db', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('drafts')) {
          req.result.createObjectStore('drafts');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveDraftMediaToIdb(items) {
    try {
      const db = await openComposeDraftDb();
      const serializable = (items || []).map((it) => ({
        type: it.type,
        platform: it.platform || '',
        originalUrl: it.originalUrl || '',
        file: it.file || null,
        originalFile: it.originalFile || null,
      }));
      await new Promise((resolve, reject) => {
        const tx = db.transaction('drafts', 'readwrite');
        tx.objectStore('drafts').put(serializable, 'current');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // Ignore IndexedDB quota/privacy mode errors
    }
  }

  async function loadDraftMediaFromIdb() {
    try {
      const db = await openComposeDraftDb();
      const items = await new Promise((resolve) => {
        const tx = db.transaction('drafts', 'readonly');
        const req = tx.objectStore('drafts').get('current');
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      });
      db.close();
      return items
        .map((it) => {
          if (it.type === 'video_embed') {
            return {
              type: 'video_embed',
              platform: it.platform || '',
              originalUrl: it.originalUrl || '',
              previewUrl: it.originalUrl || '',
            };
          }
          if (it.file instanceof Blob) {
            return {
              type: it.type || 'image',
              file: it.file,
              originalFile: it.originalFile instanceof Blob ? it.originalFile : it.file,
              previewUrl: URL.createObjectURL(it.file),
            };
          }
          return null;
        })
        .filter(Boolean);
    } catch {
      return [];
    }
  }

  async function clearComposeDraft() {
    clearTimeout(composeDraftTimer);
    try {
      localStorage.removeItem(COMPOSE_DRAFT_KEY);
    } catch {}
    try {
      const db = await openComposeDraftDb();
      await new Promise((resolve) => {
        const tx = db.transaction('drafts', 'readwrite');
        tx.objectStore('drafts').delete('current');
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      db.close();
    } catch {}
    updateDiscardDraftBtn(false);
  }

  function updateDiscardDraftBtn(forceVisible = null) {
    const btn = document.getElementById('composeDiscardDraftBtn');
    if (!btn) return;
    if (typeof forceVisible === 'boolean') {
      btn.hidden = !forceVisible;
      return;
    }
    const textarea = document.getElementById('composeTextarea');
    const hasContent = Boolean((textarea && textarea.value.trim()) || state.modalMediaItems.length || state.quotingPost);
    btn.hidden = !hasContent;
  }

  function saveComposeDraft({ immediate = false } = {}) {
    const runSave = () => {
      const modal = document.getElementById('composeModal');
      if (!modal || modal.hidden) return;
      const textarea = document.getElementById('composeTextarea');
      const visibilityEl = document.getElementById('composeVisibility');
      const nsfwEl = document.getElementById('composeNsfwToggle');
      const content = textarea ? textarea.value : '';
      const hasAny = Boolean(content.trim() || state.modalMediaItems.length || state.quotingPost);
      updateDiscardDraftBtn(hasAny);
      if (!hasAny) {
        clearComposeDraft();
        return;
      }
      try {
        localStorage.setItem(
          COMPOSE_DRAFT_KEY,
          JSON.stringify({
            content,
            visibility: visibilityEl ? visibilityEl.value : 'public',
            isNsfw: Boolean(nsfwEl?.checked),
            quotingPost: state.quotingPost || null,
            savedAt: Date.now(),
          })
        );
      } catch {}
      saveDraftMediaToIdb(state.modalMediaItems);
    };

    clearTimeout(composeDraftTimer);
    if (immediate) {
      runSave();
    } else {
      composeDraftTimer = setTimeout(runSave, 180);
    }
  }

  function syncComposeModalViewport() {
    const modal = document.getElementById('composeModal');
    if (!modal || modal.hidden || modal.classList.contains('is-closing')) return;
    const sheet = modal.querySelector('.compose-sheet');
    if (window.visualViewport) {
      const vv = window.visualViewport;
      modal.style.top = `${vv.offsetTop}px`;
      modal.style.height = `${vv.height}px`;
      modal.style.bottom = 'auto';
      if (sheet) {
        sheet.style.maxHeight = `${Math.max(240, vv.height - 10)}px`;
      }
    }
  }

  if (typeof window !== 'undefined' && window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncComposeModalViewport);
    window.visualViewport.addEventListener('scroll', syncComposeModalViewport);
  }

  // --- Compose Modal ---
  let composeCloseTimer = null;
  let composeOpenSeq = 0;

  async function openComposeModal(initialAction, quotePost = null) {
    if (!requireAuth()) return;
    const action = typeof initialAction === 'string' ? initialAction : null;
    const seq = ++composeOpenSeq;
    if (composeCloseTimer) {
      clearTimeout(composeCloseTimer);
      composeCloseTimer = null;
    }

    const modal = document.getElementById('composeModal');
    const avatarEl = document.getElementById('composeAvatar');
    document.getElementById('composeDisplayName').textContent = state.user.name;
    document.getElementById('composeHandle').textContent = `@${state.user.handle}`;
    avatarEl.outerHTML = renderAvatar(state.user, 'avatar-md').replace('class="avatar', 'id="composeAvatar" class="avatar');

    const textarea = document.getElementById('composeTextarea');
    const visibilityEl = document.getElementById('composeVisibility');
    const nsfwToggle = document.getElementById('composeNsfwToggle');
    textarea.value = '';
    textarea.placeholder = quotePost ? 'Add a comment...' : "What's new?";
    if (nsfwToggle) nsfwToggle.checked = false;
    state.modalMediaItems = [];
    state.quotingPost = quotePost || null;

    let restoredDraft = false;
    if (!quotePost) {
      try {
        const rawDraft = localStorage.getItem(COMPOSE_DRAFT_KEY);
        const draftMeta = rawDraft ? JSON.parse(rawDraft) : null;
        if (draftMeta) {
          if (draftMeta.content) textarea.value = draftMeta.content;
          if (draftMeta.visibility && visibilityEl) visibilityEl.value = draftMeta.visibility;
          if (nsfwToggle) nsfwToggle.checked = Boolean(draftMeta.isNsfw);
          if (draftMeta.quotingPost) {
            state.quotingPost = draftMeta.quotingPost;
            textarea.placeholder = 'Add a comment...';
          }
          restoredDraft = Boolean((draftMeta.content || '').trim() || draftMeta.quotingPost);
        }
      } catch {}
    }

    updateComposeModalMedia();
    updateComposeQuotePreview();
    updateComposeCounter();
    updateDiscardDraftBtn(restoredDraft);

    modal.classList.remove('is-closing', 'is-open');
    modal.hidden = false;
    syncComposeModalViewport();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (seq !== composeOpenSeq || modal.hidden || modal.classList.contains('is-closing')) return;
        modal.classList.add('is-open');
      });
    });

    if (restoredDraft) showToast('Đã khôi phục bản nháp.');

    if (!quotePost) {
      loadDraftMediaFromIdb()
        .then((draftMedia) => {
          if (seq !== composeOpenSeq || modal.hidden || modal.classList.contains('is-closing')) return;
          if (Array.isArray(draftMedia) && draftMedia.length) {
            state.modalMediaItems = draftMedia;
            updateComposeModalMedia();
            updateComposeCounter();
            updateDiscardDraftBtn(true);
            if (!restoredDraft) showToast('Đã khôi phục bản nháp.');
          }
        })
        .catch(() => {});
    }

    if (action === 'image' || action === 'camera') {
      setTimeout(() => {
        if (seq !== composeOpenSeq || modal.hidden || modal.classList.contains('is-closing')) return;
        if (action === 'image') {
          document.getElementById('composeImageInput')?.click();
        } else {
          document.getElementById('composeCameraInput')?.click();
        }
      }, 50);
    }

    setTimeout(() => {
      if (seq !== composeOpenSeq || modal.hidden || modal.classList.contains('is-closing')) return;
      textarea.focus({ preventScroll: true });
      syncComposeModalViewport();
    }, 260);
  }

  function closeComposeModal(discardDraft = false) {
    ++composeOpenSeq;
    const modal = document.getElementById('composeModal');
    const textarea = document.getElementById('composeTextarea');
    const hasUnsaved = Boolean((textarea && textarea.value.trim()) || state.modalMediaItems.length || state.quotingPost);
    if (discardDraft === true) {
      clearComposeDraft();
      state.quotingPost = null;
      updateComposeQuotePreview();
    } else {
      saveComposeDraft({ immediate: true });
      if (hasUnsaved) showToast('Đã lưu bản nháp.');
    }
    if (!modal || modal.hidden || modal.classList.contains('is-closing')) return;

    if (composeCloseTimer) {
      clearTimeout(composeCloseTimer);
      composeCloseTimer = null;
    }

    const sheet = modal.querySelector('.compose-sheet');
    if (textarea && document.activeElement === textarea) {
      textarea.blur();
    }
    modal.classList.remove('is-open');
    modal.classList.add('is-closing');

    let finished = false;
    const finishClose = () => {
      if (finished) return;
      finished = true;
      if (composeCloseTimer) {
        clearTimeout(composeCloseTimer);
        composeCloseTimer = null;
      }
      if (sheet) sheet.removeEventListener('transitionend', onTransitionEnd);
      modal.hidden = true;
      modal.classList.remove('is-closing', 'is-open');
      modal.style.top = '';
      modal.style.height = '';
      modal.style.bottom = '';
      if (sheet) sheet.style.maxHeight = '';
    };

    const onTransitionEnd = (e) => {
      if (e.target === sheet && e.propertyName === 'transform') {
        finishClose();
      }
    };

    if (sheet) sheet.addEventListener('transitionend', onTransitionEnd);
    composeCloseTimer = setTimeout(finishClose, 260);
  }

  function updateComposeModalMedia() {
    const box = document.getElementById('composeMediaPreview');
    if (!state.modalMediaItems.length) {
      box.hidden = true;
      box.className = 'compose-media-preview';
      box.innerHTML = '';
      return;
    }

    box.hidden = false;
    if (state.modalMediaItems[0].type === 'link_preview') {
      box.className = 'compose-media-preview';
      box.innerHTML = `
        ${renderLinkPreviewCard(state.modalMediaItems[0].meta, true)}
        <button type="button" class="media-remove-btn" data-remove-modal-media="0" aria-label="Remove media">×</button>
      `;
    } else if (state.modalMediaItems[0].type === 'video_embed') {
      box.className = 'compose-media-preview';
      box.innerHTML = `
        ${renderVideoEmbedHtml(state.modalMediaItems[0].originalUrl, true)}
        <button type="button" class="media-remove-btn" data-remove-modal-media="0" aria-label="Remove media">×</button>
      `;
    } else if (state.modalMediaItems[0].type === 'video') {
      box.className = 'compose-media-preview';
      box.innerHTML = `
        <video src="${state.modalMediaItems[0].previewUrl}" controls></video>
        <button type="button" class="media-remove-btn" data-remove-modal-media="0" aria-label="Remove media">×</button>
      `;
    } else {
      const canAddMore = state.modalMediaItems.length < 20;
      box.className = 'compose-media-preview composer-media-grid';
      const canReorder = state.modalMediaItems.length >= 2;
      box.innerHTML =
        state.modalMediaItems
          .map(
            (item, idx) => `
          <div class="composer-media-thumb" draggable="false" data-media-idx="${idx}" title="Nhấn ảnh để cắt · Giữ hoặc kéo nút ⋮⋮ để sắp xếp">
            <img src="${item.previewUrl}" alt="Preview ${idx + 1}" data-crop-modal-media="${idx}" style="cursor:pointer;" draggable="false" />
            <span class="composer-media-order">${idx + 1}</span>
            ${
              canReorder
                ? `<span class="composer-drag-grip" role="button" aria-label="Kéo để sắp xếp">
                     <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                       <circle cx="5.5" cy="3.5" r="1.3"/><circle cx="10.5" cy="3.5" r="1.3"/>
                       <circle cx="5.5" cy="8" r="1.3"/><circle cx="10.5" cy="8" r="1.3"/>
                       <circle cx="5.5" cy="12.5" r="1.3"/><circle cx="10.5" cy="12.5" r="1.3"/>
                     </svg>
                   </span>`
                : ''
            }
            <button type="button" class="media-remove-btn" data-remove-modal-media="${idx}" aria-label="Remove media">×</button>
          </div>`
          )
          .join('') +
        (canAddMore
          ? `<button type="button" class="composer-media-add-btn" id="composeMediaAddMoreBtn" aria-label="Thêm ảnh">
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                 <line x1="12" y1="5" x2="12" y2="19"></line>
                 <line x1="5" y1="12" x2="19" y2="12"></line>
               </svg>
               <span>Thêm ảnh</span>
             </button>`
          : '');
    }

    const addMoreBtn = document.getElementById('composeMediaAddMoreBtn');
    if (addMoreBtn) {
      addMoreBtn.onclick = () => {
        const input = document.getElementById('composeImageInput');
        if (input) input.click();
      };
    }

    box.onwheel = (e) => {
      if (box.classList.contains('composer-media-grid') && box.scrollWidth > box.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        box.scrollLeft += e.deltaY;
      }
    };

    // Smooth 60fps drag-and-drop (Native Touch + Mouse, instant on grip or 180ms hold anywhere)
    let suppressNextTapUntil = 0;
    const syncThumbIndices = () => {
      const ordered = Array.from(box.querySelectorAll('.composer-media-thumb[data-media-idx]'));
      ordered.forEach((el, i) => {
        el.setAttribute('data-media-idx', String(i));
        const orderEl = el.querySelector('.composer-media-order');
        if (orderEl) orderEl.textContent = String(i + 1);
        el.querySelectorAll('[data-crop-modal-media]').forEach((c) => c.setAttribute('data-crop-modal-media', String(i)));
        el.querySelectorAll('[data-remove-modal-media]').forEach((r) => r.setAttribute('data-remove-modal-media', String(i)));
      });
    };

    const thumbs = box.querySelectorAll('.composer-media-thumb[data-media-idx]');
    thumbs.forEach((thumb) => {
      const startReorderSession = (startX, startY, isTouch, instant) => {
        if (state.modalMediaItems.length < 2) return null;
        let lastX = startX;
        let lastY = startY;
        let dragging = false;
        let holdTimer = null;
        let ghost = null;
        let startRect = null;
        let rafId = null;

        const beginDrag = () => {
          if (dragging) return;
          dragging = true;
          suppressNextTapUntil = Date.now() + 400;
          if (isTouch && navigator.vibrate) {
            try { navigator.vibrate(14); } catch {}
          }
          startRect = thumb.getBoundingClientRect();
          ghost = thumb.cloneNode(true);
          ghost.className = 'composer-drag-ghost';
          ghost.style.left = `${startRect.left}px`;
          ghost.style.top = `${startRect.top}px`;
          ghost.style.width = `${startRect.width}px`;
          ghost.style.height = `${startRect.height}px`;
          ghost.querySelectorAll('.media-remove-btn, .composer-drag-grip').forEach((b) => b.remove());
          document.body.appendChild(ghost);
          thumb.classList.add('is-drag-slot');
        };

        if (instant) {
          beginDrag();
        } else if (isTouch) {
          holdTimer = setTimeout(beginDrag, 180);
        }

        const updateDragFrame = () => {
          rafId = null;
          if (!dragging || !ghost || !startRect) return;
          const dx = lastX - startX;
          const dy = lastY - startY;
          const rot = Math.max(-3.5, Math.min(3.5, dx * 0.03));
          ghost.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.05) rotate(${rot}deg)`;

          // Smooth auto-scroll near strip edges
          const boxRect = box.getBoundingClientRect();
          if (lastX < boxRect.left + 48) box.scrollLeft -= 9;
          else if (lastX > boxRect.right - 48) box.scrollLeft += 9;

          // Live swap when pointer crosses sibling horizontal midpoint
          const siblings = Array.from(box.querySelectorAll('.composer-media-thumb[data-media-idx]'));
          const curIdx = siblings.indexOf(thumb);
          for (let i = 0; i < siblings.length; i++) {
            const sib = siblings[i];
            if (sib === thumb) continue;
            const r = sib.getBoundingClientRect();
            const midX = r.left + r.width / 2;
            if ((i < curIdx && lastX < midX) || (i > curIdx && lastX > midX)) {
              const [moved] = state.modalMediaItems.splice(curIdx, 1);
              state.modalMediaItems.splice(i, 0, moved);
              if (i < curIdx) {
                box.insertBefore(thumb, sib);
              } else {
                box.insertBefore(thumb, sib.nextSibling);
              }
              syncThumbIndices();
              break;
            }
          }
        };

        return {
          isDragging: () => dragging,
          move(x, y, ev) {
            lastX = x;
            lastY = y;
            if (!dragging) {
              const dist = Math.hypot(lastX - startX, lastY - startY);
              if (isTouch) {
                if (dist > 16) {
                  clearTimeout(holdTimer);
                  holdTimer = null;
                  return 'abort';
                }
                return 'wait';
              }
              if (dist > 5) beginDrag();
              else return 'wait';
            }
            if (ev && ev.cancelable) ev.preventDefault();
            if (!rafId) rafId = requestAnimationFrame(updateDragFrame);
            return 'drag';
          },
          end() {
            clearTimeout(holdTimer);
            holdTimer = null;
            if (rafId) {
              cancelAnimationFrame(rafId);
              rafId = null;
            }
            if (!dragging) return;
            suppressNextTapUntil = Date.now() + 260;
            const targetRect = thumb.getBoundingClientRect();
            if (ghost && startRect) {
              const settleDx = targetRect.left - startRect.left;
              const settleDy = targetRect.top - startRect.top;
              ghost.style.transition = 'transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease';
              ghost.style.transform = `translate3d(${settleDx}px, ${settleDy}px, 0) scale(1) rotate(0deg)`;
              ghost.style.opacity = '0.94';
              const ghostRef = ghost;
              setTimeout(() => {
                ghostRef.remove();
                thumb.classList.remove('is-drag-slot');
              }, 180);
            } else {
              if (ghost) ghost.remove();
              thumb.classList.remove('is-drag-slot');
            }
            saveComposeDraft({ immediate: true });
          },
        };
      };

      // Native Touch Events (prevents browser pointercancel when dragging on mobile!)
      thumb.addEventListener('touchstart', (e) => {
        if (e.target.closest('[data-remove-modal-media]') || !e.touches || !e.touches[0]) return;
        const t = e.touches[0];
        const onGrip = Boolean(e.target.closest('.composer-drag-grip'));
        if (onGrip && e.cancelable) e.preventDefault();
        const session = startReorderSession(t.clientX, t.clientY, true, onGrip);
        if (!session) return;

        const onTouchMove = (ev) => {
          if (!ev.touches || !ev.touches[0]) return;
          const res = session.move(ev.touches[0].clientX, ev.touches[0].clientY, ev);
          if (res === 'abort') cleanupTouch();
        };
        const onTouchEnd = () => {
          cleanupTouch();
          session.end();
        };
        const cleanupTouch = () => {
          window.removeEventListener('touchmove', onTouchMove);
          window.removeEventListener('touchend', onTouchEnd);
          window.removeEventListener('touchcancel', onTouchEnd);
        };
        window.addEventListener('touchmove', onTouchMove, { passive: false });
        window.addEventListener('touchend', onTouchEnd);
        window.addEventListener('touchcancel', onTouchEnd);
      }, { passive: false });

      // Desktop Mouse Events
      thumb.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || e.target.closest('[data-remove-modal-media]')) return;
        const onGrip = Boolean(e.target.closest('.composer-drag-grip'));
        const session = startReorderSession(e.clientX, e.clientY, false, onGrip);
        if (!session) return;

        const onMouseMove = (ev) => {
          session.move(ev.clientX, ev.clientY, ev);
        };
        const onMouseUp = () => {
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
          session.end();
        };
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      });
    });

    box.querySelectorAll('[data-crop-modal-media]').forEach((el) => {
      el.onclick = () => {
        if (Date.now() < suppressNextTapUntil) return;
        const idx = Number(el.getAttribute('data-crop-modal-media'));
        const item = state.modalMediaItems[idx];
        if (!item || item.type !== 'image') return;
        const sourceFile = item.originalFile || item.file;
        openPostImageCropper(sourceFile, (croppedFile, croppedPreviewUrl) => {
          state.modalMediaItems[idx] = {
            ...item,
            file: croppedFile,
            originalFile: sourceFile,
            previewUrl: croppedPreviewUrl,
          };
          updateComposeModalMedia();
        });
      };
    });

    box.querySelectorAll('[data-remove-modal-media]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.getAttribute('data-remove-modal-media'));
        state.modalMediaItems.splice(idx, 1);
        updateComposeModalMedia();
        updateComposeCounter();
        saveComposeDraft({ immediate: true });
      };
    });
  }

  function updateComposeCounter() {
    const textarea = document.getElementById('composeTextarea');
    if (textarea) {
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.min(textarea.scrollHeight, 240)}px`;
    }
    const left = 10000 - textarea.value.length;
    document.getElementById('composeCharCount').textContent = String(left);
    document.getElementById('composeSubmitBtn').disabled =
      !textarea.value.trim() && state.modalMediaItems.length === 0 && !state.quotingPost;
    saveComposeDraft();
  }

  function openPostImageCropper(file, onConfirm, onCancel = null) {
    openImageCropModal({
      file,
      title: 'Crop Image',
      aspectRatio: 1,
      allowAspectSwitch: true,
      onConfirm,
      onCancel,
    });
  }

  // --- Image Cropper Modal (Avatar 1:1, Cover 3:1 & Post Aspect Ratios) ---
  function openImageCropModal({
    file,
    title,
    aspectRatio = 1,
    isCircle = false,
    outputWidth = 512,
    outputHeight = 512,
    allowAspectSwitch = false,
    useOverlay = false,
    cancelLabel = '',
    applyLabel = '',
    onConfirm,
    onCancel = null,
  }) {
    const genericModal = document.getElementById('genericModal');
    const shouldOverlay = Boolean(useOverlay || (genericModal && !genericModal.hidden));
    let modal = genericModal;
    let content = document.getElementById('genericModalContent');

    if (shouldOverlay) {
      let overlay = document.getElementById('cropOverlayModal');
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'cropOverlayModal';
        overlay.className = 'modal-backdrop';
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('role', 'dialog');
        overlay.hidden = true;
        overlay.innerHTML = '<div class="generic-sheet" id="cropOverlayContent"></div>';
        document.body.appendChild(overlay);
      }
      modal = overlay;
      content = overlay.querySelector('#cropOverlayContent');
    }

    const objectUrl = URL.createObjectURL(file);

    const maxVpW = Math.min(340, window.innerWidth - 64);
    const maxVpH = Math.min(340, Math.max(220, Math.round(window.innerHeight * 0.46)));

    const computeViewportDims = (ratio) => {
      let w = maxVpW;
      let h = Math.round(w / ratio);
      if (h > maxVpH) {
        h = maxVpH;
        w = Math.round(h * ratio);
      }
      return { w: Math.max(120, w), h: Math.max(120, h) };
    };

    let currentRatioKey = allowAspectSwitch ? 'original' : 'locked';
    let currentRatio = aspectRatio;
    let { w: vpWidth, h: vpHeight } = computeViewportDims(currentRatio);

    const cancelText = cancelLabel || (allowAspectSwitch && onCancel ? 'Use Original' : 'Hủy');
    const applyText = applyLabel || 'Áp dụng';

    content.innerHTML = `
      <div class="ios-modal-head" style="margin-bottom:8px;">
        <h3 style="margin:0;">${escapeHtml(title || 'Cân chỉnh ảnh')}</h3>
        <button type="button" class="ios-close-btn" data-crop-close aria-label="Đóng">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      ${
        allowAspectSwitch
          ? `<div class="crop-ratio-bar" id="cropRatioBar">
              <button type="button" class="crop-ratio-btn is-active" data-ratio="original">Original</button>
              <button type="button" class="crop-ratio-btn" data-ratio="1">1:1</button>
              <button type="button" class="crop-ratio-btn" data-ratio="0.8">4:5</button>
              <button type="button" class="crop-ratio-btn" data-ratio="1.7778">16:9</button>
              <button type="button" class="crop-ratio-btn" data-ratio="1.5">3:2</button>
            </div>`
          : ''
      }
      <div class="crop-viewport" id="cropViewport" style="width:${vpWidth}px; height:${vpHeight}px;">
        <img id="cropPreviewImg" src="${objectUrl}" alt="Crop preview" />
        <div class="crop-guide ${isCircle ? 'is-circle' : ''}"></div>
      </div>
      <div style="text-align:center;font-size:12px;color:var(--text-muted);margin:-6px 0 10px;">Kéo ảnh để căn chỉnh · Cuộn hoặc kéo thanh để thu phóng</div>
      <div class="crop-controls">
        <span style="font-size:12.5px; color:var(--text-muted);">Thu phóng</span>
        <input type="range" id="cropZoomRange" min="1" max="3" step="0.02" value="1" />
      </div>
      <div style="display:flex; justify-content:flex-end; gap:10px;">
        <button type="button" class="btn-secondary btn-sm" id="cropCancelBtn">${escapeHtml(cancelText)}</button>
        <button type="button" class="btn-primary btn-sm" id="cropApplyBtn">${escapeHtml(applyText)}</button>
      </div>
    `;

    modal.hidden = false;
    const vp = content.querySelector('#cropViewport');
    const img = content.querySelector('#cropPreviewImg');
    const zoomInput = content.querySelector('#cropZoomRange');
    const cancelBtn = content.querySelector('#cropCancelBtn');
    const applyBtn = content.querySelector('#cropApplyBtn');
    const closeIconBtn = content.querySelector('[data-crop-close]');

    let baseScale = 1;
    let zoom = 1;
    let panX = 0;
    let panY = 0;
    let dragging = false;
    let startX = 0;
    let startY = 0;

    const applyTransform = () => {
      if (!img.naturalWidth || !img.naturalHeight) return;
      const scale = baseScale * zoom;
      const maxPanX = Math.max(0, (img.naturalWidth * scale - vpWidth) / 2);
      const maxPanY = Math.max(0, (img.naturalHeight * scale - vpHeight) / 2);
      panX = Math.max(-maxPanX, Math.min(maxPanX, panX));
      panY = Math.max(-maxPanY, Math.min(maxPanY, panY));
      img.style.width = `${img.naturalWidth}px`;
      img.style.height = `${img.naturalHeight}px`;
      img.style.transform = `translate(-50%, -50%) translate(${panX}px, ${panY}px) scale(${scale})`;
    };

    const setRatio = (ratioKey) => {
      currentRatioKey = ratioKey;
      if (ratioKey === 'original' && img.naturalWidth && img.naturalHeight) {
        currentRatio = img.naturalWidth / img.naturalHeight;
      } else if (ratioKey !== 'original' && ratioKey !== 'locked') {
        currentRatio = Number(ratioKey) || 1;
      }
      const dims = computeViewportDims(currentRatio);
      vpWidth = dims.w;
      vpHeight = dims.h;
      vp.style.width = `${vpWidth}px`;
      vp.style.height = `${vpHeight}px`;
      if (img.naturalWidth && img.naturalHeight) {
        baseScale = Math.max(vpWidth / img.naturalWidth, vpHeight / img.naturalHeight);
      }
      zoom = 1;
      zoomInput.value = '1';
      panX = 0;
      panY = 0;
      applyTransform();
    };

    img.onload = () => {
      if (currentRatioKey === 'original') {
        setRatio('original');
      } else {
        baseScale = Math.max(vpWidth / img.naturalWidth, vpHeight / img.naturalHeight);
        applyTransform();
      }
    };
    if (img.complete && img.naturalWidth) {
      img.onload();
    }

    if (allowAspectSwitch) {
      const ratioBar = content.querySelector('#cropRatioBar');
      ratioBar?.querySelectorAll('.crop-ratio-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          ratioBar.querySelectorAll('.crop-ratio-btn').forEach((b) => b.classList.remove('is-active'));
          btn.classList.add('is-active');
          setRatio(btn.getAttribute('data-ratio') || 'original');
        });
      });
    }

    vp.addEventListener('pointerdown', (e) => {
      dragging = true;
      startX = e.clientX - panX;
      startY = e.clientY - panY;
      vp.setPointerCapture(e.pointerId);
    });
    vp.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      panX = e.clientX - startX;
      panY = e.clientY - startY;
      applyTransform();
    });
    vp.addEventListener('pointerup', () => (dragging = false));
    vp.addEventListener('pointercancel', () => (dragging = false));

    vp.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.1 : -0.1;
        zoom = Math.max(1, Math.min(3, Number((zoom + delta).toFixed(2))));
        zoomInput.value = String(zoom);
        applyTransform();
      },
      { passive: false }
    );

    zoomInput.addEventListener('input', () => {
      zoom = Number(zoomInput.value);
      applyTransform();
    });

    const cleanup = () => {
      modal.hidden = true;
      URL.revokeObjectURL(objectUrl);
    };

    const handleCancel = async () => {
      cleanup();
      if (onCancel) await onCancel();
    };
    cancelBtn.onclick = handleCancel;
    closeIconBtn.onclick = handleCancel;
    applyBtn.onclick = async () => {
      applyBtn.disabled = true;
      applyBtn.textContent = 'Đang xử lý...';
      try {
        let outW = outputWidth;
        let outH = outputHeight;
        if (allowAspectSwitch) {
          const maxOut = 1440;
          if (currentRatio >= 1) {
            outW = maxOut;
            outH = Math.max(1, Math.round(maxOut / currentRatio));
          } else {
            outH = maxOut;
            outW = Math.max(1, Math.round(maxOut * currentRatio));
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');

        const scale = baseScale * zoom;
        const drawW = img.naturalWidth * scale * (outW / vpWidth);
        const drawH = img.naturalHeight * scale * (outH / vpHeight);
        const drawX = outW / 2 + panX * (outW / vpWidth) - drawW / 2;
        const drawY = outH / 2 + panY * (outH / vpHeight) - drawH / 2;

        ctx.drawImage(img, drawX, drawY, drawW, drawH);

        const blob = await new Promise((res) => {
          canvas.toBlob((b) => {
            if (b) res(b);
            else canvas.toBlob(res, 'image/jpeg', 0.88);
          }, 'image/webp', 0.88);
        });

        const croppedFile = new File([blob], 'cropped.webp', { type: blob.type || 'image/webp' });
        const previewUrl = canvas.toDataURL(blob.type || 'image/webp', 0.88);
        cleanup();
        if (onConfirm) await onConfirm(croppedFile, previewUrl);
      } catch (err) {
        applyBtn.disabled = false;
        applyBtn.textContent = applyText;
        showToast(err?.message || 'Không thể cắt ảnh.');
      }
    };
  }

  // --- Generic Modals ---
  function openEditProfileModal() {
    const modal = document.getElementById('genericModal');
    const content = document.getElementById('genericModalContent');
    content.innerHTML = `
      <h3>Edit Orbit Profile</h3>
      <div class="form-field">
        <label for="editHandleInput">Username (@handle)</label>
        <input type="text" id="editHandleInput" value="${escapeHtml(state.user?.handle || '')}" maxlength="30" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" data-lpignore="true" data-form-type="other" aria-autocomplete="none" />
      </div>
      <div class="form-field">
        <label for="editNameInput">Display Name</label>
        <input type="text" id="editNameInput" value="${escapeHtml(state.user?.name || '')}" maxlength="60" autocomplete="off" data-lpignore="true" data-form-type="other" aria-autocomplete="none" />
      </div>
      <div class="form-field">
        <label for="editBioInput">Bio</label>
        <textarea id="editBioInput" rows="3" maxlength="160" autocomplete="off" autocorrect="on" autocapitalize="sentences" spellcheck="true" data-lpignore="true" data-form-type="other" aria-autocomplete="none">${escapeHtml(state.user?.bio || '')}</textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:10px;">
        <button type="button" class="btn-secondary btn-sm" id="closeGenericModalBtn">Cancel</button>
        <button type="button" class="btn-primary btn-sm" id="saveProfileBtn">Save</button>
      </div>
    `;
    modal.hidden = false;
    document.getElementById('closeGenericModalBtn').onclick = () => (modal.hidden = true);
    document.getElementById('saveProfileBtn').onclick = async () => {
      const oldHandle = state.user?.handle || '';
      const handle = (document.getElementById('editHandleInput').value || '').replace(/^@+/, '').trim();
      if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(handle)) {
        showToast('Username phải từ 3–30 ký tự (chữ cái, số, _, ., -).');
        return;
      }
      const name = document.getElementById('editNameInput').value.trim() || handle;
      const bio = document.getElementById('editBioInput').value.trim();
      if (state.workerOnline) {
        try {
          const res = await apiFetch('/api/users/me', {
            method: 'PATCH',
            body: JSON.stringify({ handle, name, bio }),
          });
          if (res && res.user && state.user) state.user = { ...state.user, ...res.user };
        } catch (err) {
          showToast(err.message || 'Không thể cập nhật hồ sơ.');
          return;
        }
      } else if (state.user) {
        state.user.handle = handle;
        state.user.name = name;
        state.user.bio = bio;
      }
      if (state.profileHandle === oldHandle && state.user) state.profileHandle = state.user.handle;
      if (state.profileUser && state.profileUser.handle === oldHandle && state.user) {
        state.profileUser = { ...state.profileUser, handle: state.user.handle, name: state.user.name, bio: state.user.bio };
      }
      if (state.user) {
        localStorage.setItem('spac2_user', JSON.stringify(state.user));
        localStorage.setItem('user-profile', JSON.stringify(state.user));
      }
      modal.hidden = true;
      showToast('Profile updated.');
      renderAll();
    };
  }

  function openBlockedModal() {
    const modal = document.getElementById('genericModal');
    const content = document.getElementById('genericModalContent');
    content.innerHTML = `
      <h3>Blocked accounts</h3>
      ${
        state.blockedUsers.length
          ? state.blockedUsers
              .map(
                (h) => `
            <div style="display:flex; align-items:center; justify-content:space-between; padding:10px 0; border-bottom:1px solid var(--border);">
              <span>@${escapeHtml(h)}</span>
              <button type="button" class="btn-secondary btn-sm" data-unblock="${escapeHtml(h)}">Unblock</button>
            </div>`
              )
              .join('')
          : '<p style="color:var(--text-muted); font-size:14px;">You have not blocked any accounts.</p>'
      }
      <div style="display:flex; justify-content:flex-end; margin-top:16px;">
        <button type="button" class="btn-primary btn-sm" id="closeBlockedBtn">Close</button>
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
      <h3>Spac2 Orbit Help</h3>
      <p style="font-size:14px; color:var(--text-muted);">
        Spac2 Orbit shares your account and login session with the Spac2 ecosystem.
        Display name and avatar changes can be managed in Spac2 Account Center.
      </p>
      <div style="display:flex; justify-content:flex-end; margin-top:16px;">
        <button type="button" class="btn-primary btn-sm" id="closeHelpBtn">Got it</button>
      </div>
    `;
    modal.hidden = false;
    document.getElementById('closeHelpBtn').onclick = () => (modal.hidden = true);
  }

  function openStyledReportModal({ title, subtitle = '', reasons, detailsLabel, detailsPlaceholder, cancelText, submitText, onSubmit }) {
    document.getElementById('orbitReportModal')?.remove();
    let selectedReason = reasons[0]?.value || 'Spam';
    let submitting = false;

    const backdrop = document.createElement('div');
    backdrop.id = 'orbitReportModal';
    backdrop.className = 'ios-save-modal-backdrop';
    backdrop.innerHTML = `
      <div class="ios-report-card" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
        <div class="ios-report-head">
          <div class="ios-report-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              <line x1="12" y1="8" x2="12" y2="12"/>
              <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
          </div>
          <div class="ios-report-head-text">
            <h3>${escapeHtml(title)}</h3>
            ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
          </div>
        </div>

        <div class="ios-report-reasons" role="radiogroup" aria-label="${escapeHtml(title)}">
          ${reasons
            .map(
              (r, i) => `
            <button type="button" class="ios-report-reason-item${i === 0 ? ' is-selected' : ''}" data-report-reason="${escapeHtml(r.value)}" role="radio" aria-checked="${i === 0 ? 'true' : 'false'}">
              <span>${escapeHtml(r.label)}</span>
              <span class="ios-report-radio" aria-hidden="true"></span>
            </button>`
            )
            .join('')}
        </div>

        <div class="ios-report-details-wrap">
          <label for="iosReportDetailsInput">${escapeHtml(detailsLabel)}</label>
          <textarea id="iosReportDetailsInput" rows="2" maxlength="400" placeholder="${escapeHtml(detailsPlaceholder)}" autocomplete="off" autocorrect="on" autocapitalize="sentences" spellcheck="true" data-lpignore="true" data-form-type="other" aria-autocomplete="none"></textarea>
        </div>

        <div class="ios-report-actions">
          <button type="button" class="ios-save-btn is-secondary" id="iosReportCancelBtn">${escapeHtml(cancelText)}</button>
          <button type="button" class="ios-save-btn is-primary" id="iosReportSubmitBtn">${escapeHtml(submitText)}</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const close = () => {
      backdrop.classList.add('is-closing');
      setTimeout(() => backdrop.remove(), 170);
    };

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop && !submitting) close();
    });
    document.getElementById('iosReportCancelBtn')?.addEventListener('click', () => {
      if (!submitting) close();
    });

    backdrop.querySelectorAll('[data-report-reason]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedReason = btn.getAttribute('data-report-reason') || reasons[0].value;
        backdrop.querySelectorAll('[data-report-reason]').forEach((el) => {
          const active = el === btn;
          el.classList.toggle('is-selected', active);
          el.setAttribute('aria-checked', active ? 'true' : 'false');
        });
      });
    });

    const submitBtn = document.getElementById('iosReportSubmitBtn');
    submitBtn?.addEventListener('click', async () => {
      if (submitting) return;
      submitting = true;
      submitBtn.disabled = true;
      const origLabel = submitBtn.textContent;
      submitBtn.textContent = 'Đang gửi...';
      const details = document.getElementById('iosReportDetailsInput')?.value.trim() || '';
      try {
        const ok = await onSubmit(selectedReason, details);
        if (ok) {
          close();
          return;
        }
      } finally {
        submitting = false;
        submitBtn.disabled = false;
        submitBtn.textContent = origLabel;
      }
    });
  }

  function openReportChatModal(handle, displayName = '') {
    if (!requireAuth()) return;
    openStyledReportModal({
      title: 'Báo cáo đoạn chat',
      subtitle: displayName || `@${handle}`,
      reasons: [
        { value: 'Spam', label: 'Spam / Tin nhắn rác' },
        { value: 'Harassment or hate speech', label: 'Quấy rối hoặc ngôn từ thù ghét' },
        { value: 'Inappropriate content', label: 'Nội dung không phù hợp' },
        { value: 'Scam or impersonation', label: 'Lừa đảo / Giả mạo' },
        { value: 'Other', label: 'Khác' },
      ],
      detailsLabel: 'Chi tiết thêm (không bắt buộc)',
      detailsPlaceholder: 'Mô tả vấn đề bạn gặp phải...',
      cancelText: 'Hủy',
      submitText: 'Gửi báo cáo',
      onSubmit: async (reason, details) => {
        if (state.workerOnline) {
          try {
            await apiFetch(`/api/chat/threads/${encodeURIComponent(handle)}/report`, {
              method: 'POST',
              body: JSON.stringify({ reason, details }),
            });
          } catch (err) {
            showToast(`Không thể gửi báo cáo: ${err.message || 'Lỗi máy chủ'}`);
            return false;
          }
        }
        showToast('Đã gửi báo cáo. Cảm ơn bạn!');
        return true;
      },
    });
  }

  function openReportPostModal(postId) {
    if (!requireAuth()) return;
    openStyledReportModal({
      title: 'Báo cáo bài viết',
      subtitle: 'Chọn lý do phù hợp nhất',
      reasons: [
        { value: 'Spam', label: 'Spam / Quảng cáo rác' },
        { value: 'Harassment or hate speech', label: 'Quấy rối hoặc ngôn từ thù ghét' },
        { value: 'Inappropriate content', label: 'Nội dung không phù hợp' },
        { value: 'Misinformation', label: 'Thông tin sai lệch' },
        { value: 'Other', label: 'Khác' },
      ],
      detailsLabel: 'Chi tiết thêm (không bắt buộc)',
      detailsPlaceholder: 'Mô tả thêm vấn đề...',
      cancelText: 'Hủy',
      submitText: 'Gửi báo cáo',
      onSubmit: async (reason, details) => {
        if (state.workerOnline) {
          try {
            await apiFetch(`/api/posts/${encodeURIComponent(postId)}/report`, {
              method: 'POST',
              body: JSON.stringify({ reason, details }),
            });
          } catch (err) {
            showToast(`Không thể gửi báo cáo: ${err.message || 'Lỗi máy chủ'}`);
            return false;
          }
        }
        showToast('Đã gửi báo cáo. Cảm ơn bạn!');
        return true;
      },
    });
  }

  function isIOSDevice() {
    if (typeof navigator === 'undefined') return false;
    return (
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );
  }

  function inferImageMimeFromUrl(url) {
    const clean = String(url || '').split('?')[0].toLowerCase();
    if (clean.endsWith('.png')) return 'image/png';
    if (clean.endsWith('.webp')) return 'image/webp';
    if (clean.endsWith('.gif')) return 'image/gif';
    if (clean.endsWith('.heic')) return 'image/heic';
    return 'image/jpeg';
  }

  async function fetchImageAsFile(url, filenameBase = 'orbit-photo', signal = undefined) {
    const safeUrl = String(url || '').trim();
    if (!safeUrl) throw new Error('Empty URL');
    let sameOrigin = false;
    try {
      const parsed = new URL(safeUrl, window.location.origin);
      sameOrigin = parsed.origin === window.location.origin;
    } catch {
      sameOrigin = safeUrl.startsWith('/');
    }
    const res = await fetch(safeUrl, {
      mode: safeUrl.startsWith('data:') || safeUrl.startsWith('blob:') ? 'same-origin' : 'cors',
      credentials: sameOrigin ? 'same-origin' : 'omit',
      signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rawBlob = await res.blob();
    if (!rawBlob || rawBlob.size === 0) throw new Error('Empty image');
    const mimeType =
      rawBlob.type && rawBlob.type.startsWith('image/') && !rawBlob.type.includes('svg')
        ? rawBlob.type
        : inferImageMimeFromUrl(safeUrl);
    const ext = mimeType.includes('png')
      ? 'png'
      : mimeType.includes('webp')
      ? 'webp'
      : mimeType.includes('gif')
      ? 'gif'
      : 'jpg';
    const fileName = `${filenameBase}.${ext}`;
    const normalizedBlob = rawBlob.type === mimeType ? rawBlob : new Blob([rawBlob], { type: mimeType });
    const file = new File([normalizedBlob], fileName, { type: mimeType });
    return { blob: normalizedBlob, fileName, file };
  }

  function triggerBlobDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function openSaveMediaPopup() {
    document.getElementById('orbitSaveMediaModal')?.remove();
    const backdrop = document.createElement('div');
    backdrop.id = 'orbitSaveMediaModal';
    backdrop.className = 'ios-save-modal-backdrop';
    backdrop.innerHTML = `
      <div class="ios-save-modal-card" role="dialog" aria-modal="true" aria-label="Lưu hình ảnh">
        <div class="ios-save-modal-icon" id="iosSaveModalIcon">
          <span class="ios-save-spinner" aria-hidden="true"></span>
        </div>
        <h3 class="ios-save-modal-title" id="iosSaveModalTitle">Đang xử lý ảnh...</h3>
        <p class="ios-save-modal-sub" id="iosSaveModalSub">Vui lòng chờ trong giây lát</p>
        <div class="ios-save-modal-actions" id="iosSaveModalActions">
          <button type="button" class="ios-save-btn is-secondary" id="iosSaveCancelBtn">Hủy</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    return {
      backdrop,
      iconEl: document.getElementById('iosSaveModalIcon'),
      titleEl: document.getElementById('iosSaveModalTitle'),
      subEl: document.getElementById('iosSaveModalSub'),
      actionsEl: document.getElementById('iosSaveModalActions'),
      cancelBtn: document.getElementById('iosSaveCancelBtn'),
      close() {
        backdrop.classList.add('is-closing');
        setTimeout(() => backdrop.remove(), 180);
      },
    };
  }

  async function saveOrbitImagesToDevice(urlList, baseName = 'orbit-photo') {
    const list = (Array.isArray(urlList) ? urlList : [urlList]).filter(Boolean);
    if (!list.length) return;

    const controller = new AbortController();
    let cancelled = false;
    const popup = openSaveMediaPopup();
    const handleCancel = () => {
      cancelled = true;
      controller.abort();
      popup.close();
    };
    popup.cancelBtn?.addEventListener('click', handleCancel);
    popup.backdrop.addEventListener('click', (e) => {
      if (e.target === popup.backdrop && !popup.actionsEl?.querySelector('#iosSaveTriggerBtn')) {
        handleCancel();
      }
    });

    const isIOS = isIOSDevice();
    popup.subEl.textContent =
      list.length > 1 ? `Đang chuẩn bị 0/${list.length} ảnh...` : 'Đang tải dữ liệu hình ảnh...';

    try {
      let doneCount = 0;
      const settled = await Promise.allSettled(
        list.map(async (u, idx) => {
          const item = await fetchImageAsFile(
            u,
            list.length > 1 ? `${baseName}-${idx + 1}` : baseName,
            controller.signal
          );
          doneCount += 1;
          if (!cancelled && popup.subEl) {
            popup.subEl.textContent =
              list.length > 1 ? `Đã chuẩn bị ${doneCount}/${list.length} ảnh` : 'Đã chuẩn bị xong ảnh';
          }
          return item;
        })
      );

      if (cancelled) return;

      const items = settled.filter((r) => r.status === 'fulfilled' && r.value).map((r) => r.value);
      if (!items.length) {
        if (popup.iconEl) {
          popup.iconEl.innerHTML = `<span class="ios-save-badge is-error">!</span>`;
        }
        if (popup.titleEl) popup.titleEl.textContent = 'Không thể tải ảnh';
        if (popup.subEl) popup.subEl.textContent = 'Ảnh này bị chặn truy cập hoặc liên kết không hợp lệ.';
        if (popup.actionsEl) {
          popup.actionsEl.innerHTML = `
            <button type="button" class="ios-save-btn is-primary" id="iosSaveOpenTabBtn">Mở ảnh gốc</button>
            <button type="button" class="ios-save-btn is-secondary" id="iosSaveCloseBtn">Đóng</button>
          `;
          document.getElementById('iosSaveOpenTabBtn')?.addEventListener('click', () => {
            window.open(list[0], '_blank', 'noopener,noreferrer');
            popup.close();
          });
          document.getElementById('iosSaveCloseBtn')?.addEventListener('click', () => popup.close());
        }
        return;
      }

      const files = items.map((i) => i.file);
      const canNativeShare =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files }));

      if (isIOS) {
        if (canNativeShare) {
          try {
            await navigator.share({ files });
            popup.close();
            showToast(items.length > 1 ? `Đã lưu ${items.length} ảnh!` : 'Đã lưu ảnh!');
            return;
          } catch (shareErr) {
            if (shareErr && shareErr.name === 'AbortError') {
              popup.close();
              return;
            }
            // iOS user activation expired after async fetch: show 1-tap iOS action button
          }

          if (popup.iconEl) {
            popup.iconEl.innerHTML = `<span class="ios-save-badge is-ready">↓</span>`;
          }
          if (popup.titleEl) popup.titleEl.textContent = 'Thêm vào Thư viện';
          if (popup.subEl) {
            popup.subEl.textContent =
              items.length > 1
                ? `Đã sẵn sàng ${items.length} ảnh. Chạm bên dưới để lưu vào Ảnh (Photos).`
                : 'Ảnh đã sẵn sàng. Chạm bên dưới để lưu vào Ảnh (Photos).';
          }
          if (popup.actionsEl) {
            popup.actionsEl.innerHTML = `
              <button type="button" class="ios-save-btn is-primary" id="iosSaveTriggerBtn">Thêm vào Thư viện (${items.length})</button>
              <button type="button" class="ios-save-btn is-secondary" id="iosSaveCloseBtn">Đóng</button>
            `;
            document.getElementById('iosSaveTriggerBtn')?.addEventListener('click', async () => {
              try {
                await navigator.share({ files });
                popup.close();
                showToast(items.length > 1 ? `Đã lưu ${items.length} ảnh!` : 'Đã lưu ảnh!');
              } catch (err2) {
                if (err2 && err2.name === 'AbortError') {
                  popup.close();
                  return;
                }
                triggerBlobDownload(items[0].blob, items[0].fileName);
                popup.close();
              }
            });
            document.getElementById('iosSaveCloseBtn')?.addEventListener('click', () => popup.close());
          }
          return;
        }
      }

      // Android & Desktop: direct file download
      for (let i = 0; i < items.length; i += 1) {
        triggerBlobDownload(items[i].blob, items[i].fileName);
        if (i < items.length - 1) {
          await new Promise((r) => setTimeout(r, 240));
        }
      }
      if (popup.iconEl) {
        popup.iconEl.innerHTML = `<span class="ios-save-badge is-done">✓</span>`;
      }
      if (popup.titleEl) {
        popup.titleEl.textContent = items.length > 1 ? `Đã tải ${items.length} ảnh!` : 'Đã tải ảnh xuống!';
      }
      if (popup.subEl) popup.subEl.textContent = 'Kiểm tra trong thư mục Tải xuống trên thiết bị của bạn.';
      if (popup.actionsEl) {
        popup.actionsEl.innerHTML = `<button type="button" class="ios-save-btn is-secondary" id="iosSaveCloseBtn">Đóng</button>`;
        document.getElementById('iosSaveCloseBtn')?.addEventListener('click', () => popup.close());
      }
      setTimeout(() => {
        if (document.body.contains(popup.backdrop)) popup.close();
      }, 1250);
    } catch (err) {
      if (cancelled || (err && err.name === 'AbortError')) return;
      if (popup.iconEl) {
        popup.iconEl.innerHTML = `<span class="ios-save-badge is-error">!</span>`;
      }
      if (popup.titleEl) popup.titleEl.textContent = 'Không thể lưu ảnh';
      if (popup.subEl) popup.subEl.textContent = 'Đã xảy ra lỗi khi tải hình ảnh.';
      if (popup.actionsEl) {
        popup.actionsEl.innerHTML = `<button type="button" class="ios-save-btn is-secondary" id="iosSaveCloseBtn">Đóng</button>`;
        document.getElementById('iosSaveCloseBtn')?.addEventListener('click', () => popup.close());
      }
    }
  }

  function openGalleryLightbox(rawUrls, startIndex = 0) {
    const urls = (Array.isArray(rawUrls) ? rawUrls : [])
      .map((u) => sanitizeSafeUrl(u, { allowDataImage: true, allowBlob: true }))
      .filter(Boolean);
    if (!urls.length) return;
    let currentIndex = Math.max(0, Math.min(startIndex, urls.length - 1));
    let zoomed = false;
    let panX = 0;
    let panY = 0;

    let box = document.getElementById('orbitLightbox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'orbitLightbox';
      box.className = 'lightbox-backdrop';
      box.innerHTML = `
        <div class="lightbox-topbar">
          <div class="lightbox-counter-pill" id="lbCounter"></div>
          <div class="lightbox-top-actions">
            <button type="button" class="lightbox-save-all-btn" id="lbDownloadAllBtn" hidden>Lưu tất cả</button>
            <button type="button" class="lightbox-icon-btn" id="lbZoomBtn" title="Zoom" aria-label="Toggle zoom">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/><path d="M11 8v6M8 11h6"/></svg>
            </button>
            <button type="button" class="lightbox-icon-btn" id="lbDownloadBtn" title="Save image" aria-label="Save image">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            </button>
            <button type="button" class="lightbox-icon-btn" id="lbCloseBtn" title="Close" aria-label="Close">×</button>
          </div>
        </div>
        <button type="button" class="lightbox-prev" aria-label="Previous">‹</button>
        <div class="lightbox-stage"><img src="" alt="Gallery image" draggable="false" /></div>
        <button type="button" class="lightbox-next" aria-label="Next">›</button>
        <div class="lightbox-thumbs" id="lbThumbs"></div>
      `;
      document.body.appendChild(box);
    }

    const stage = box.querySelector('.lightbox-stage');
    const imgEl = box.querySelector('.lightbox-stage img');
    const prevBtn = box.querySelector('.lightbox-prev');
    const nextBtn = box.querySelector('.lightbox-next');
    const counterEl = document.getElementById('lbCounter');
    const thumbsEl = document.getElementById('lbThumbs');
    const zoomBtn = document.getElementById('lbZoomBtn');
    const downloadBtn = document.getElementById('lbDownloadBtn');
    const downloadAllBtn = document.getElementById('lbDownloadAllBtn');
    const closeBtn = document.getElementById('lbCloseBtn');

    const applyImgTransform = () => {
      if (zoomed) {
        imgEl.classList.add('is-zoomed');
        imgEl.style.transform = `translate(${panX}px, ${panY}px) scale(2)`;
      } else {
        imgEl.classList.remove('is-zoomed');
        imgEl.style.transform = '';
      }
    };

    const resetZoom = () => {
      zoomed = false;
      panX = 0;
      panY = 0;
      applyImgTransform();
    };

    const closeLightbox = () => {
      box.hidden = true;
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKeyDown);
      resetZoom();
    };

    const update = () => {
      resetZoom();
      imgEl.style.opacity = '0.4';
      imgEl.src = urls[currentIndex];
      imgEl.onload = () => {
        imgEl.style.opacity = '1';
      };
      downloadBtn.onclick = (e) => {
        e.stopPropagation();
        saveOrbitImagesToDevice([urls[currentIndex]], `orbit-photo-${currentIndex + 1}`);
      };
      if (downloadAllBtn) {
        downloadAllBtn.hidden = urls.length <= 1;
        downloadAllBtn.textContent = `Lưu tất cả (${urls.length})`;
        downloadAllBtn.onclick = (e) => {
          e.stopPropagation();
          saveOrbitImagesToDevice(urls, 'orbit-photo');
        };
      }

      const showNav = urls.length > 1;
      prevBtn.hidden = !showNav;
      nextBtn.hidden = !showNav;
      counterEl.hidden = !showNav;
      counterEl.textContent = `${currentIndex + 1} / ${urls.length}`;

      if (showNav) {
        thumbsEl.hidden = false;
        thumbsEl.innerHTML = urls
          .map(
            (u, idx) => {
              const safeThumb = sanitizeSafeUrl(u, { allowDataImage: true, allowBlob: true });
              return `
            <button type="button" class="lightbox-thumb ${idx === currentIndex ? 'is-active' : ''}" data-lb-idx="${idx}" aria-label="Image ${idx + 1}">
              <img src="${escapeHtml(safeThumb)}" alt="" loading="lazy" />
            </button>`;
            }
          )
          .join('');
        thumbsEl.querySelectorAll('[data-lb-idx]').forEach((tBtn) => {
          tBtn.onclick = (e) => {
            e.stopPropagation();
            currentIndex = Number(tBtn.getAttribute('data-lb-idx'));
            update();
          };
        });
        const activeThumb = thumbsEl.querySelector('.lightbox-thumb.is-active');
        if (activeThumb) activeThumb.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      } else {
        thumbsEl.hidden = true;
        thumbsEl.innerHTML = '';
      }
    };

    const goPrev = () => {
      currentIndex = (currentIndex - 1 + urls.length) % urls.length;
      update();
    };

    const goNext = () => {
      currentIndex = (currentIndex + 1) % urls.length;
      update();
    };

    const onKeyDown = (e) => {
      if (box.hidden) return;
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft' && urls.length > 1) goPrev();
      else if (e.key === 'ArrowRight' && urls.length > 1) goNext();
    };

    prevBtn.onclick = (e) => { e.stopPropagation(); goPrev(); };
    nextBtn.onclick = (e) => { e.stopPropagation(); goNext(); };
    closeBtn.onclick = closeLightbox;
    zoomBtn.onclick = (e) => {
      e.stopPropagation();
      zoomed = !zoomed;
      if (!zoomed) { panX = 0; panY = 0; }
      applyImgTransform();
    };
    imgEl.ondblclick = (e) => {
      e.stopPropagation();
      zoomed = !zoomed;
      if (!zoomed) { panX = 0; panY = 0; }
      applyImgTransform();
    };

    // Swipe left/right (or drag when zoomed, or swipe down to close)
    let ptrDown = false;
    let startX = 0;
    let startY = 0;
    let startPanX = 0;
    let startPanY = 0;

    stage.onpointerdown = (e) => {
      ptrDown = true;
      startX = e.clientX;
      startY = e.clientY;
      startPanX = panX;
      startPanY = panY;
    };
    stage.onpointermove = (e) => {
      if (!ptrDown || !zoomed) return;
      panX = startPanX + (e.clientX - startX);
      panY = startPanY + (e.clientY - startY);
      applyImgTransform();
    };
    stage.onpointerup = (e) => {
      if (!ptrDown) return;
      ptrDown = false;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!zoomed) {
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) && urls.length > 1) {
          if (dx < 0) goNext();
          else goPrev();
        } else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) {
          closeLightbox();
        } else if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && e.target === stage) {
          closeLightbox();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    update();
    box.hidden = false;
  }

  // --- Global Event Delegation (Fast, Zero-leak) ---
  function bindEvents() {
    document.addEventListener('click', async (e) => {
      const linkEl = e.target.closest('a[href]');
      if (linkEl) {
        const href = linkEl.getAttribute('href') || '';
        if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
          pulseTopLoader(420);
        }
      }

      const backBtn = e.target.closest('[data-nav-back]');
      if (backBtn) {
        const fallback = backBtn.getAttribute('data-nav-back') || 'feed';
        goBackInApp(fallback);
        return;
      }

      const navTarget = e.target.closest('[data-nav]');
      if (navTarget) {
        const dest = navTarget.getAttribute('data-nav');
        if (dest === 'profile') {
          navigate('profile', { profileHandle: state.user ? state.user.handle : null });
        } else if (dest === 'follow') {
          navigate('follow', { followTargetHandle: null });
        } else {
          navigate(dest);
        }
        return;
      }

      const followTabBtn = e.target.closest('[data-follow-tab]');
      if (followTabBtn) {
        state.followTab = followTabBtn.getAttribute('data-follow-tab');
        renderFollowView();
        return;
      }

      const openFollowBtn = e.target.closest('[data-open-follow]');
      if (openFollowBtn) {
        const target = openFollowBtn.getAttribute('data-open-follow');
        const tab = openFollowBtn.getAttribute('data-follow-tab-target') || 'followers';
        navigate('follow', { followTargetHandle: target, followTab: tab });
        return;
      }

      const toggleFollowBtn = e.target.closest('[data-toggle-follow]');
      if (toggleFollowBtn) {
        e.stopPropagation();
        if (!requireAuth()) return;
        const targetHandle = toggleFollowBtn.getAttribute('data-toggle-follow');
        const wasFollowing = state.followingHandles.has(targetHandle);
        if (wasFollowing) {
          state.followingHandles.delete(targetHandle);
        } else {
          state.followingHandles.add(targetHandle);
        }
        state.followersList = state.followersList.map((u) =>
          u.handle === targetHandle ? { ...u, is_following: !wasFollowing } : u
        );
        state.followingList = state.followingList.map((u) =>
          u.handle === targetHandle ? { ...u, is_following: !wasFollowing } : u
        );
        renderFollowView();
        if (state.workerOnline) {
          await apiFetch(`/api/users/${encodeURIComponent(targetHandle)}/follow`, { method: 'POST' }).catch(() => null);
        }
        return;
      }

      const feedTabBtn = e.target.closest('[data-feed-tab]');
      if (feedTabBtn) {
        const nextTab = feedTabBtn.getAttribute('data-feed-tab');
        loadFeedTab(nextTab);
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
        e.stopPropagation();
        const tag = trendBtn.getAttribute('data-trend');
        state.searchQuery = state.view === 'explore' && state.searchQuery.trim().toLowerCase() === tag.toLowerCase()
          ? ''
          : tag;
        state.searchResults = null;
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
        navigator.clipboard?.writeText(getPostShareUrl(pid));
        state.openMenuPostId = null;
        showToast('Post link copied.');
        renderActiveView();
        return;
      }

      const copyTextBtn = e.target.closest('[data-copy-post-text]');
      if (copyTextBtn) {
        e.stopPropagation();
        const pid = copyTextBtn.getAttribute('data-copy-post-text');
        const post =
          state.posts.find((p) => p.id === pid) ||
          state.profilePosts.find((p) => p.id === pid) ||
          (state.profileReposts || []).find((p) => p.id === pid) ||
          (state.searchResults || []).find((p) => p.id === pid);
        state.openMenuPostId = null;
        renderActiveView();
        if (post && post.content) {
          await copyToClipboard(String(post.content));
          showToast('Đã sao chép nội dung bài viết.');
        }
        return;
      }

      const dlImagesBtn = e.target.closest('[data-download-post-images]');
      if (dlImagesBtn) {
        e.stopPropagation();
        const pid = dlImagesBtn.getAttribute('data-download-post-images');
        const post =
          state.posts.find((p) => p.id === pid) ||
          state.profilePosts.find((p) => p.id === pid) ||
          (state.profileReposts || []).find((p) => p.id === pid) ||
          (state.searchResults || []).find((p) => p.id === pid);
        state.openMenuPostId = null;
        renderActiveView();
        if (post) {
          const urls = (Array.isArray(post.media_urls) && post.media_urls.length
            ? post.media_urls
            : post.media_url
            ? [post.media_url]
            : []
          )
            .map((u) => sanitizeSafeUrl(u, { allowDataImage: true, allowBlob: true }))
            .filter(Boolean);
          if (urls.length) {
            saveOrbitImagesToDevice(urls, `orbit-${pid.slice(0, 8)}`);
          }
        }
        return;
      }

      const delBtn = e.target.closest('[data-delete-post]');
      if (delBtn) {
        e.stopPropagation();
        if (!requireAuth()) return;
        const pid = delBtn.getAttribute('data-delete-post');
        state.openMenuPostId = null;

        if (state.workerOnline) {
          try {
            await apiFetch(`/api/posts/${encodeURIComponent(pid)}`, { method: 'DELETE' });
          } catch (err) {
            showToast(`Failed to delete post: ${err.message || 'Server error'}`);
            renderActiveView();
            return;
          }
        }

        state.posts = state.posts.filter((p) => p.id !== pid);
        state.profilePosts = state.profilePosts.filter((p) => p.id !== pid);
        if (Array.isArray(state.searchResults)) {
          state.searchResults = state.searchResults.filter((p) => p.id !== pid);
        }
        saveDemoPosts();
        showToast('Post deleted.');
        if (state.view === 'post' && state.activePostId === pid) {
          navigate('feed');
        } else {
          renderActiveView();
        }
        return;
      }

      const hideBtn = e.target.closest('[data-hide-post]');
      if (hideBtn) {
        e.stopPropagation();
        const pid = hideBtn.getAttribute('data-hide-post');
        state.hiddenPostIds.add(pid);
        state.openMenuPostId = null;
        if (state.workerOnline && state.token) {
          apiFetch(`/api/posts/${encodeURIComponent(pid)}/hide`, { method: 'POST' }).catch(() => null);
        }
        showToast('Post hidden.');
        renderActiveView();
        return;
      }

      const reportBtn = e.target.closest('[data-report-post]');
      if (reportBtn) {
        e.stopPropagation();
        const pid = reportBtn.getAttribute('data-report-post');
        state.openMenuPostId = null;
        renderActiveView();
        const ret = encodeURIComponent(window.location.hash || '#feed');
        window.location.href = `/dmca/?post=${encodeURIComponent(pid)}&return=${ret}`;
        return;
      }

      const blockBtn = e.target.closest('[data-block-user]');
      if (blockBtn) {
        e.stopPropagation();
        const h = blockBtn.getAttribute('data-block-user');
        if (!state.blockedUsers.includes(h)) state.blockedUsers.push(h);
        state.openMenuPostId = null;
        showToast(`Blocked @${h}.`);
        renderActiveView();
        return;
      }

      // Close open post/repost dropdowns if clicking outside
      if (state.openMenuPostId && !e.target.closest('.post-dropdown')) {
        state.openMenuPostId = null;
        renderActiveView();
      }
      if (state.openRepostMenuPostId && !e.target.closest('.repost-menu-wrap')) {
        state.openRepostMenuPostId = null;
        renderActiveView();
      }
      if (state.openFollowNotifyMenu && !e.target.closest('.follow-notify-wrap')) {
        state.openFollowNotifyMenu = false;
        renderProfileView();
      }

      const openQuotedPost = e.target.closest('[data-open-quoted-post]');
      if (openQuotedPost) {
        e.stopPropagation();
        const qid = openQuotedPost.getAttribute('data-open-quoted-post');
        if (qid) navigate('post', { postId: qid });
        return;
      }

      const directRepostBtn = e.target.closest('[data-repost-direct]');
      if (directRepostBtn) {
        e.stopPropagation();
        const pid = directRepostBtn.getAttribute('data-repost-direct');
        state.openRepostMenuPostId = null;
        if (!requireAuth()) return;
        const post =
          state.posts.find((p) => p.id === pid) ||
          state.profilePosts.find((p) => p.id === pid) ||
          state.profileReposts.find((p) => p.id === pid);
        if (!post) return;
        post.reposted_by_me = !post.reposted_by_me;
        post.reposts_count = Math.max(0, (post.reposts_count || 0) + (post.reposted_by_me ? 1 : -1));
        const viewingOwnProfile =
          state.profileUser && state.user && state.profileUser.handle === state.user.handle;
        if (viewingOwnProfile) {
          if (post.reposted_by_me) {
            if (!state.profileReposts.some((p) => p.id === post.id)) {
              state.profileReposts = [post, ...state.profileReposts];
            }
          } else {
            state.profileReposts = state.profileReposts.filter((p) => p.id !== post.id);
          }
        }
        saveDemoPosts();
        renderActiveView();
        if (state.workerOnline) {
          apiFetch(`/api/posts/${encodeURIComponent(pid)}/repost`, { method: 'POST' }).catch(() => null);
        }
        return;
      }

      const quoteRepostBtn = e.target.closest('[data-repost-quote]');
      if (quoteRepostBtn) {
        e.stopPropagation();
        const pid = quoteRepostBtn.getAttribute('data-repost-quote');
        state.openRepostMenuPostId = null;
        renderActiveView();
        if (!requireAuth()) return;
        const post =
          state.posts.find((p) => p.id === pid) ||
          state.profilePosts.find((p) => p.id === pid) ||
          state.profileReposts.find((p) => p.id === pid);
        if (post) openComposeModal(null, post);
        return;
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
        const post =
          state.posts.find((p) => p.id === pid) ||
          state.profilePosts.find((p) => p.id === pid) ||
          state.profileReposts.find((p) => p.id === pid);
        if (!post) return;

        if (action === 'comment') {
          navigate('post', { postId: pid });
        } else if (action === 'like') {
          if (!requireAuth()) return;
          post.liked_by_me = !post.liked_by_me;
          post.likes_count = Math.max(0, (post.likes_count || 0) + (post.liked_by_me ? 1 : -1));
          updateHeartButtonUI(actionBtn, post.liked_by_me, post.likes_count);
          saveDemoPosts();
          if (state.workerOnline) {
            apiFetch(`/api/posts/${encodeURIComponent(pid)}/like`, { method: 'POST' }).catch(() => null);
          }
        } else if (action === 'repost') {
          if (!requireAuth()) return;
          state.openMenuPostId = null;
          state.openRepostMenuPostId = state.openRepostMenuPostId === pid ? null : pid;
          renderActiveView();
        } else if (action === 'share') {
          const url = getPostShareUrl(pid);
          openShareModal({ type: 'post', post, url });
        }
        return;
      }

      const revealNsfwBtn = e.target.closest('[data-reveal-nsfw]');
      if (revealNsfwBtn) {
        e.stopPropagation();
        const pid = revealNsfwBtn.getAttribute('data-reveal-nsfw');
        state.revealedNsfwPosts.add(pid);
        const mediaWrap = revealNsfwBtn.closest('.post-media');
        if (mediaWrap) {
          mediaWrap.classList.remove('is-nsfw-locked');
          const overlay = mediaWrap.querySelector('.nsfw-overlay');
          if (overlay) overlay.remove();
        }
        return;
      }

      const galleryImg = e.target.closest('[data-open-gallery]');
      if (galleryImg) {
        e.stopPropagation();
        const pid = galleryImg.getAttribute('data-open-gallery');
        const idx = Number(galleryImg.getAttribute('data-gallery-index') || 0);
        const post = state.posts.find((p) => p.id === pid);
        if (post) {
          const urls = Array.isArray(post.media_urls) && post.media_urls.length
            ? post.media_urls
            : post.media_url
            ? [post.media_url]
            : [];
          openGalleryLightbox(urls, idx);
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
        navigate('post', {
          postId: openPostEl.getAttribute('data-open-post'),
          commentId: openPostEl.getAttribute('data-open-comment') || null,
        });
        return;
      }

      const openChatEl = e.target.closest('[data-open-chat]');
      if (openChatEl) {
        e.stopPropagation();
        const ch = openChatEl.getAttribute('data-open-chat');
        if (ch) navigate('chat', { chatHandle: ch });
        return;
      }

      const joinCallEl = e.target.closest('[data-join-call]');
      if (joinCallEl) {
        e.stopPropagation();
        if (!requireAuth()) return;
        const rid = joinCallEl.getAttribute('data-join-call');
        if (rid) navigate('call', { callRoomId: rid });
      }
    });

    // Compose modal bindings
    document.getElementById('openComposeMobileBtn')?.addEventListener('click', openComposeModal);
    document.getElementById('floatingComposeBtn')?.addEventListener('click', openComposeModal);
    document.getElementById('openComposeSideBtn').addEventListener('click', openComposeModal);
    document.getElementById('composeCancelBtn').addEventListener('click', () => closeComposeModal(false));
    document.getElementById('composeDiscardDraftBtn')?.addEventListener('click', async () => {
      const textarea = document.getElementById('composeTextarea');
      const nsfwToggle = document.getElementById('composeNsfwToggle');
      if (textarea) {
        textarea.value = '';
        textarea.placeholder = "What's new?";
      }
      if (nsfwToggle) nsfwToggle.checked = false;
      state.modalMediaItems = [];
      state.quotingPost = null;
      await clearComposeDraft();
      updateComposeModalMedia();
      updateComposeQuotePreview();
      updateComposeCounter();
      showToast('Đã xóa bản nháp.');
    });
    document.getElementById('composeVisibility')?.addEventListener('change', () => saveComposeDraft({ immediate: true }));
    document.getElementById('composeNsfwToggle')?.addEventListener('change', () => saveComposeDraft({ immediate: true }));
    document.getElementById('composeTextarea').addEventListener('input', updateComposeCounter);
    document.getElementById('composeTextarea').addEventListener('focus', () => setTimeout(syncComposeModalViewport, 80));
    document.getElementById('composeImageInput').addEventListener('change', (e) => handleMediaSelect(e, 'modal', 'image'));
    document.getElementById('composeCameraInput')?.addEventListener('change', (e) => handleMediaSelect(e, 'modal', 'image'));

    const videoToggleBtn = document.getElementById('composeVideoLinkToggleBtn');
    const videoUrlRow = document.getElementById('composeVideoUrlRow');
    const videoUrlInput = document.getElementById('composeVideoUrlInput');
    const videoUrlAddBtn = document.getElementById('composeVideoUrlAddBtn');

    const attachVideoFromRawInput = async (rawText, { silentError = false } = {}) => {
      let parsed = parseSupportedVideoUrl(rawText);
      if (!parsed) {
        if (!silentError) showToast('Only YouTube, Facebook, TikTok, or X video links are supported.');
        return false;
      }
      if (parsed.needsResolve) {
        if (videoUrlAddBtn) {
          videoUrlAddBtn.disabled = true;
          videoUrlAddBtn.textContent = 'Resolving...';
        }
        try {
          const res = await apiFetch('/api/video/resolve', {
            method: 'POST',
            body: JSON.stringify({ url: parsed.url }),
          });
          state.workerOnline = true;
          parsed = res && res.resolved_url ? parseSupportedVideoUrl(res.resolved_url) : null;
        } catch (err) {
          if (!silentError) showToast(err.message || 'Could not resolve mobile share link.');
          parsed = null;
        } finally {
          if (videoUrlAddBtn) {
            videoUrlAddBtn.disabled = false;
            videoUrlAddBtn.textContent = 'Add';
          }
        }
        if (!parsed || parsed.needsResolve) {
          if (!silentError) showToast('Could not extract video from this share link.');
          return false;
        }
      }
      if (parsed.error) {
        if (!silentError) showToast(parsed.error);
        return false;
      }
      state.modalMediaItems = [
        {
          type: 'video_embed',
          platform: parsed.platform,
          originalUrl: parsed.originalUrl,
          previewUrl: parsed.originalUrl,
        },
      ];
      if (videoUrlInput) videoUrlInput.value = '';
      if (videoUrlRow) videoUrlRow.hidden = true;
      updateComposeModalMedia();
      updateComposeCounter();
      return true;
    };

    const addVideoLinkFromInput = async () => {
      if (!videoUrlInput) return;
      await attachVideoFromRawInput(videoUrlInput.value.trim(), { silentError: false });
    };

    if (videoToggleBtn && videoUrlRow) {
      videoToggleBtn.addEventListener('click', () => {
        videoUrlRow.hidden = !videoUrlRow.hidden;
        if (!videoUrlRow.hidden) videoUrlInput?.focus();
      });
    }
    if (videoUrlAddBtn) {
      videoUrlAddBtn.addEventListener('click', addVideoLinkFromInput);
    }
    if (videoUrlInput) {
      videoUrlInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addVideoLinkFromInput();
        }
      });
      videoUrlInput.addEventListener('paste', () => {
        setTimeout(() => addVideoLinkFromInput(), 0);
      });
    }

    // Auto-extract video link or Open Graph preview when pasting into Compose Modal
    const attachLinkPreviewFromUrl = async (rawUrl) => {
      if (state.modalMediaItems.length > 0 || !state.token) return;
      const cleanUrl = String(rawUrl || '').trim().replace(/[.,!?;:)\]]+$/, '');
      if (!/^https?:\/\/[^\s<>"']+$/i.test(cleanUrl)) return;
      try {
        const res = await apiFetch('/api/og/preview', {
          method: 'POST',
          body: JSON.stringify({ url: cleanUrl }),
        });
        if (!res || !res.preview || state.modalMediaItems.length > 0) return;
        const meta = parseLinkPreviewMeta(res.preview);
        if (!meta) return;
        state.modalMediaItems = [
          {
            type: 'link_preview',
            originalUrl: meta.url,
            previewUrl: JSON.stringify(meta),
            meta,
          },
        ];
        updateComposeModalMedia();
        updateComposeCounter();
      } catch {
        // Silent fallback: normal clickable link still renders in post text
      }
    };

    const composeTextareaEl = document.getElementById('composeTextarea');
    if (composeTextareaEl) {
      composeTextareaEl.addEventListener('paste', (e) => {
        if (state.modalMediaItems.length > 0) return;
        const pasted = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
        if (!pasted) return;
        if (parseSupportedVideoUrl(pasted)) {
          setTimeout(() => {
            attachVideoFromRawInput(pasted, { silentError: true });
          }, 0);
          return;
        }
        const urlMatch = pasted.match(/https?:\/\/[^\s<>"']+/i);
        if (urlMatch && urlMatch[0]) {
          setTimeout(() => {
            attachLinkPreviewFromUrl(urlMatch[0]);
          }, 0);
        }
      });
    }

    const composeSheetEl = document.querySelector('#composeModal .compose-sheet');
    if (composeSheetEl) {
      composeSheetEl.addEventListener('dragover', (e) => {
        e.preventDefault();
      });
      composeSheetEl.addEventListener('drop', (e) => {
        e.preventDefault();
        const droppedText =
          (e.dataTransfer && (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'))) || '';
        if (droppedText && parseSupportedVideoUrl(droppedText)) {
          attachVideoFromRawInput(droppedText, { silentError: false });
          return;
        }
        const droppedFiles = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
        const imageFiles = droppedFiles.filter((f) => f.type && f.type.startsWith('image/'));
        if (imageFiles.length) {
          handleMediaSelect({ target: { files: imageFiles, value: '' } }, 'modal', 'image');
        }
      });
    }
    document.getElementById('composeSubmitBtn').addEventListener('click', async () => {
      const content = document.getElementById('composeTextarea').value.trim();
      const visibility = document.getElementById('composeVisibility').value;
      const isNsfw = Boolean(document.getElementById('composeNsfwToggle')?.checked);
      const quotePost = state.quotingPost;
      const mediaItems = [...state.modalMediaItems];
      closeComposeModal(true);
      await publishPost({
        content,
        mediaItems,
        visibility,
        isNsfw,
        quotePost,
      });
      state.modalMediaItems = [];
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

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        if (state.view === 'post' && state.activePostId) {
          dismissPostPushNotifications(state.activePostId);
        } else if (state.view === 'chat' && state.chatActiveHandle) {
          dismissChatPushNotifications(state.chatActiveHandle);
        } else if (state.view === 'notifications') {
          dismissPushNotifications({ excludeChat: true });
        }
        if (!state.workerOnline && !syncInFlight) {
          state.feedLoading = true;
          renderActiveView();
          syncWithWorker();
        } else {
          pollRealtimeOnce();
        }
      }
    });

    // Prevent pinch-to-zoom on iOS Safari outside the photo lightbox
    ['gesturestart', 'gesturechange', 'gestureend'].forEach((evt) => {
      document.addEventListener(evt, (e) => {
        if (e.target && e.target.closest('#orbitLightbox')) return;
        e.preventDefault();
      }, { passive: false });
    });
    window.addEventListener('online', () => {
      if (!state.workerOnline && !syncInFlight) {
        state.feedLoading = true;
        renderActiveView();
        syncWithWorker();
      }
    });
    const isTextEditableElement = (el) => {
      if (!el || el.nodeType !== 1) return false;
      if (el.isContentEditable) return true;
      if (el.tagName === 'TEXTAREA') return !el.readOnly && !el.disabled;
      if (el.tagName === 'INPUT') {
        const t = (el.type || 'text').toLowerCase();
        return !['checkbox', 'radio', 'file', 'range', 'button', 'submit', 'reset', 'hidden', 'color', 'image'].includes(t) && !el.readOnly && !el.disabled;
      }
      return false;
    };

    const scrollCommentComposerIntoView = (el) => {
      if (!el || window.innerWidth > 760) return;
      if (el.id !== 'commentInput' && el.id !== 'inlineReplyInput') return;
      const container = el.closest('.inline-reply-composer-box, .comment-composer') || el;
      container.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    let keyboardBlurTimer = null;
    document.addEventListener('focusin', (e) => {
      if (window.innerWidth > 760) return;
      if (isTextEditableElement(e.target)) {
        clearTimeout(keyboardBlurTimer);
        document.body.classList.add('is-mobile-keyboard-open');
        setTimeout(() => scrollCommentComposerIntoView(e.target), 220);
      }
    });

    document.addEventListener('focusout', () => {
      clearTimeout(keyboardBlurTimer);
      keyboardBlurTimer = setTimeout(() => {
        if (!isTextEditableElement(document.activeElement)) {
          document.body.classList.remove('is-mobile-keyboard-open');
        }
      }, 90);
    });

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => {
        if (window.innerWidth <= 760) {
          const active = document.activeElement;
          const kbLikelyOpen = window.visualViewport.height < window.screen.height * 0.78;
          if (isTextEditableElement(active) || kbLikelyOpen) {
            document.body.classList.add('is-mobile-keyboard-open');
            if (active && (active.id === 'commentInput' || active.id === 'inlineReplyInput')) {
              setTimeout(() => scrollCommentComposerIntoView(active), 80);
            }
          } else {
            document.body.classList.remove('is-mobile-keyboard-open');
          }
        } else {
          document.body.classList.remove('is-mobile-keyboard-open');
        }
        if (state.view === 'chat' && state.chatActiveHandle) {
          syncChatViewport();
          scrollChatToBottom();
        }
      });
      window.visualViewport.addEventListener('scroll', () => {
        if (state.view === 'chat' && state.chatActiveHandle) {
          syncChatViewport();
        }
      });
    }
    window.addEventListener('resize', () => {
      if (state.view === 'chat' && state.chatActiveHandle) {
        syncChatViewport();
      }
    });
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'REALTIME_SYNC') {
          if (!document.hidden) {
            if (state.view === 'post' && state.activePostId) {
              dismissPostPushNotifications(state.activePostId);
            } else if (state.view === 'chat' && state.chatActiveHandle) {
              dismissChatPushNotifications(state.chatActiveHandle);
            } else if (state.view === 'notifications') {
              dismissPushNotifications({ excludeChat: true });
            }
          }
          pollRealtimeOnce();
        }
      });
    }

    window.addEventListener('popstate', () => {
      if (state.navDepth > 0) state.navDepth -= 1;
      parseHashRoute(true);
    });
    window.addEventListener('hashchange', () => parseHashRoute(true));

    // Smooth auto-load at bottom for Feed (only when hasMore & not blocked)
    let scrollTicking = false;
    window.addEventListener(
      'scroll',
      () => {
        if (scrollTicking) return;
        scrollTicking = true;
        requestAnimationFrame(() => {
          scrollTicking = false;
          if (state.view !== 'feed') return;
          if (!state.workerOnline || !state.feedHasMore || state.feedLoading || state.feedLoadingMore || state.feedAutoLoadBlocked) return;
          if (!state.posts.length) return;
          if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 360) {
            loadMoreFeed();
          }
        });
      },
      { passive: true }
    );

    // Pull-to-refresh at top of Feed (mobile touch)
    let ptrStartY = 0;
    let ptrStartX = 0;
    let ptrPullDy = 0;
    let ptrActive = false;
    let ptrRefreshing = false;

    const getScrollTop = () => window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;

    const setPtrVisual = (heightPx, text, isSpinning = false) => {
      const ind = document.getElementById('ptrIndicator');
      if (!ind) return;
      ind.style.height = heightPx > 0 ? `${heightPx}px` : '0px';
      ind.style.opacity = heightPx > 0 ? '1' : '0';
      if (!text) {
        ind.innerHTML = '';
        return;
      }
      ind.innerHTML = isSpinning
        ? `<span class="mini-spinner" aria-hidden="true"></span><span>${text}</span>`
        : `<span>${text}</span>`;
    };

    document.addEventListener(
      'touchstart',
      (e) => {
        if (ptrRefreshing || state.view !== 'feed' || e.touches.length !== 1) return;
        if (e.target && e.target.closest('.modal-backdrop, input, textarea, select')) return;
        if (getScrollTop() > 4) return;
        ptrStartY = e.touches[0].clientY;
        ptrStartX = e.touches[0].clientX;
        ptrPullDy = 0;
        ptrActive = true;
      },
      { passive: true }
    );

    document.addEventListener(
      'touchmove',
      (e) => {
        if (!ptrActive || ptrRefreshing || e.touches.length !== 1) return;
        if (getScrollTop() > 4) {
          ptrActive = false;
          setPtrVisual(0, '');
          return;
        }
        const dy = e.touches[0].clientY - ptrStartY;
        const dx = Math.abs(e.touches[0].clientX - ptrStartX);
        if (dy <= 0 || dx > dy) {
          if (dy < -8) ptrActive = false;
          setPtrVisual(0, '');
          return;
        }
        ptrPullDy = dy;
        if (dy > 10) {
          const h = Math.min(54, Math.round(dy * 0.52));
          setPtrVisual(h, dy >= 56 ? 'Release to refresh' : 'Pull down to refresh');
        }
      },
      { passive: true }
    );

    const finishPtr = async () => {
      if (!ptrActive) return;
      ptrActive = false;
      if (ptrPullDy >= 56 && !ptrRefreshing && state.view === 'feed') {
        ptrRefreshing = true;
        setPtrVisual(44, 'Refreshing...', true);
        await refreshCurrentFeed();
        ptrRefreshing = false;
      }
      ptrPullDy = 0;
      setPtrVisual(0, '');
    };

    document.addEventListener('touchend', finishPtr, { passive: true });
    document.addEventListener('touchcancel', finishPtr, { passive: true });
  }

  // --- @username Mention Autocomplete ---
  function setupMentionAutocomplete() {
    const TARGET_IDS = new Set(['inlinePostText', 'profilePostText', 'composeTextarea', 'commentInput', 'inlineReplyInput']);
    let box = null;
    let activeInput = null;
    let activeQuery = '';
    let activeStart = -1;
    let items = [];
    let selectedIndex = 0;
    let fetchTimer = null;

    const closeBox = () => {
      if (box) box.hidden = true;
      items = [];
      activeInput = null;
    };

    const getLocalUsers = (q) => {
      const map = new Map();
      state.posts.forEach((p) => {
        if (p && p.user && p.user.handle) {
          map.set(p.user.handle.toLowerCase(), p.user);
        }
      });
      const lq = q.toLowerCase();
      return Array.from(map.values())
        .filter((u) => !lq || u.handle.toLowerCase().includes(lq) || (u.name && u.name.toLowerCase().includes(lq)))
        .slice(0, 6);
    };

    const insertMention = (handle) => {
      if (!activeInput || activeStart < 0) return;
      const val = activeInput.value;
      const cursor = activeInput.selectionStart || val.length;
      const before = val.slice(0, activeStart);
      const after = val.slice(cursor);
      const inserted = `@${handle} `;
      activeInput.value = before + inserted + after;
      const newPos = before.length + inserted.length;
      activeInput.setSelectionRange(newPos, newPos);
      activeInput.focus();
      activeInput.dispatchEvent(new Event('input', { bubbles: true }));
      closeBox();
    };

    const renderBox = () => {
      if (!activeInput || !items.length) {
        if (box) box.hidden = true;
        return;
      }
      if (!box) {
        box = document.createElement('div');
        box.className = 'mention-suggest-box';
        document.body.appendChild(box);
      }

      const rect = activeInput.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      box.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - 280))}px`;
      if (spaceBelow < 200 && rect.top > 200) {
        box.style.top = 'auto';
        box.style.bottom = `${window.innerHeight - rect.top + 6}px`;
      } else {
        box.style.bottom = 'auto';
        box.style.top = `${rect.bottom + 6}px`;
      }

      box.innerHTML = items
        .map(
          (u, idx) => `
          <button type="button" class="mention-suggest-item ${idx === selectedIndex ? 'is-active' : ''}" data-mention-idx="${idx}">
            ${renderAvatar(u, 'avatar-sm')}
            <span class="mention-suggest-meta">
              <span class="mention-suggest-name">${escapeHtml(u.name || u.handle)}${renderVerifiedBadge(u)}</span>
              <span class="mention-suggest-handle">@${escapeHtml(u.handle)}</span>
            </span>
          </button>`
        )
        .join('');
      box.hidden = false;

      box.querySelectorAll('[data-mention-idx]').forEach((btn) => {
        btn.onmousedown = (e) => {
          e.preventDefault();
          const u = items[Number(btn.getAttribute('data-mention-idx'))];
          if (u) insertMention(u.handle);
        };
      });
    };

    document.addEventListener('input', (e) => {
      const target = e.target;
      if (!target || !TARGET_IDS.has(target.id)) return;
      const cursor = target.selectionStart || 0;
      const textBefore = target.value.slice(0, cursor);
      const m = textBefore.match(/(?:^|\s)@([a-zA-Z0-9_.-]{0,30})$/);
      if (!m) {
        closeBox();
        return;
      }
      activeInput = target;
      activeQuery = m[1];
      activeStart = cursor - activeQuery.length - 1;
      selectedIndex = 0;

      items = getLocalUsers(activeQuery);
      renderBox();

      if (state.workerOnline) {
        clearTimeout(fetchTimer);
        fetchTimer = setTimeout(async () => {
          const qSnap = activeQuery;
          try {
            const data = await apiFetch(`/api/users/search?q=${encodeURIComponent(qSnap)}`);
            if (activeInput && activeQuery === qSnap && Array.isArray(data.users)) {
              items = data.users;
              selectedIndex = 0;
              renderBox();
            }
          } catch {
            // Keep local suggestions
          }
        }, 150);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (!box || box.hidden || !items.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectedIndex = (selectedIndex + 1) % items.length;
        renderBox();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectedIndex = (selectedIndex - 1 + items.length) % items.length;
        renderBox();
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        const u = items[selectedIndex];
        if (u) insertMention(u.handle);
      } else if (e.key === 'Escape') {
        closeBox();
      }
    }, true);

    document.addEventListener('click', (e) => {
      if (box && !box.hidden && !e.target.closest('.mention-suggest-box') && e.target !== activeInput) {
        closeBox();
      }
    });
  }

  // --- Bootstrap ---
  function init() {
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }
    loadSharedSpac2Session();
    bindEvents();
    setupMentionAutocomplete();
    parseHashRoute(true);
    renderSidebars();
    syncWithWorker();
    if (state.token) {
      verifyActiveSessionOrLogout(true);
    }
  }

  init();
})();
