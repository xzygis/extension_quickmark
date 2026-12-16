(function initQuickMarkData(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.QuickMarkData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createQuickMarkData() {
  const TRACKING_PARAMS = new Set(['fbclid', 'gclid', 'mc_cid', 'mc_eid', 'msclkid']);

  function createId(prefix) {
    if (globalThis.crypto?.randomUUID) {
      return `${prefix}_${globalThis.crypto.randomUUID()}`;
    }
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function sanitizeText(value, maxLength = 500) {
    return String(value ?? '')
      .split('')
      .filter(character => {
        const code = character.charCodeAt(0);
        return code === 9 || code === 10 || code === 13 || (code > 31 && code !== 127);
      })
      .join('')
      .trim()
      .slice(0, maxLength);
  }

  function normalizeUrl(value) {
    try {
      const url = new URL(String(value ?? '').trim());
      if (!['http:', 'https:'].includes(url.protocol)) return '';
      url.username = '';
      url.password = '';
      return url.toString();
    } catch {
      return '';
    }
  }

  function canonicalizeUrl(value) {
    const normalized = normalizeUrl(value);
    if (!normalized) return '';
    const url = new URL(normalized);
    url.hash = '';
    url.hostname = url.hostname.toLowerCase();
    [...url.searchParams.keys()].forEach(key => {
      const lowerKey = key.toLowerCase();
      if (lowerKey.startsWith('utm_') || TRACKING_PARAMS.has(lowerKey)) {
        url.searchParams.delete(key);
      }
    });
    if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '');
    return url.toString();
  }

  function normalizeBookmark(raw = {}, timestamp = Date.now()) {
    const url = normalizeUrl(raw.url);
    if (!url) return null;
    return {
      ...raw,
      id: sanitizeText(raw.id, 120) || createId('bookmark'),
      url,
      canonicalUrl: canonicalizeUrl(url),
      title: sanitizeText(raw.title, 300) || new URL(url).hostname,
      favicon: normalizeUrl(raw.favicon),
      groupId: sanitizeText(raw.groupId, 100),
      group: sanitizeText(raw.group, 80),
      tags: Array.isArray(raw.tags)
        ? [...new Set(raw.tags.map(tag => sanitizeText(tag, 48)).filter(Boolean))].slice(0, 40)
        : [],
      note: sanitizeText(raw.note, 5000),
      clickCount: Math.max(0, Number(raw.clickCount) || 0),
      lastActiveAt: Math.max(0, Number(raw.lastActiveAt) || 0),
      lastSavedAt: Math.max(0, Number(raw.lastSavedAt) || timestamp),
      createdAt: Math.max(0, Number(raw.createdAt) || timestamp),
      updatedAt: Math.max(0, Number(raw.updatedAt) || timestamp)
    };
  }

  function upsertBookmark(bookmarksInput, rawBookmark, timestamp = Date.now()) {
    const bookmarks = (bookmarksInput || []).map(bookmark => normalizeBookmark(bookmark)).filter(Boolean);
    const incoming = normalizeBookmark(rawBookmark, timestamp);
    if (!incoming) return { bookmarks, bookmark: null, created: false };

    const existing = bookmarks.find(bookmark => bookmark.canonicalUrl === incoming.canonicalUrl);
    if (existing) {
      existing.url = incoming.url;
      existing.title = incoming.title || existing.title;
      existing.favicon = incoming.favicon || existing.favicon;
      existing.lastSavedAt = timestamp;
      existing.updatedAt = timestamp;
      return { bookmarks, bookmark: existing, created: false };
    }

    bookmarks.push(incoming);
    return { bookmarks, bookmark: incoming, created: true };
  }

  function moveBookmarksToTrash(bookmarksInput, trashInput, ids, timestamp = Date.now()) {
    const targetIds = new Set(ids || []);
    const bookmarks = [];
    const removed = [];
    (bookmarksInput || []).forEach(rawBookmark => {
      const bookmark = normalizeBookmark(rawBookmark);
      if (!bookmark) return;
      if (targetIds.has(bookmark.id)) {
        removed.push({ ...bookmark, deletedAt: timestamp });
      } else {
        bookmarks.push(bookmark);
      }
    });
    return {
      bookmarks,
      trash: [
        ...(trashInput || []).filter(item => !targetIds.has(item.id)),
        ...removed
      ],
      removed
    };
  }

  function normalizeSessionTab(raw = {}) {
    const url = normalizeUrl(raw.url);
    if (!url) return null;
    return {
      url,
      canonicalUrl: canonicalizeUrl(url),
      title: sanitizeText(raw.title, 300) || new URL(url).hostname,
      favicon: normalizeUrl(raw.favicon || raw.favIconUrl)
    };
  }

  function normalizeSession(raw = {}, timestamp = Date.now()) {
    const seen = new Set();
    const tabs = [];
    (Array.isArray(raw.tabs) ? raw.tabs : []).forEach(rawTab => {
      const tab = normalizeSessionTab(rawTab);
      if (!tab || seen.has(tab.canonicalUrl)) return;
      seen.add(tab.canonicalUrl);
      tabs.push(tab);
    });
    if (tabs.length === 0) return null;
    return {
      id: sanitizeText(raw.id, 120) || createId('window'),
      title: sanitizeText(raw.title, 120) || `${tabs.length} tabs`,
      tabs,
      createdAt: Math.max(0, Number(raw.createdAt) || timestamp),
      updatedAt: Math.max(0, Number(raw.updatedAt) || timestamp),
      lastOpenedAt: Math.max(0, Number(raw.lastOpenedAt) || 0),
      deletedAt: Math.max(0, Number(raw.deletedAt) || 0)
    };
  }

  function sessionSignature(session) {
    return session.tabs.map(tab => tab.canonicalUrl).sort().join('\n');
  }

  function upsertSession(sessionsInput, rawSession, timestamp = Date.now()) {
    const sessions = (sessionsInput || []).map(session => normalizeSession(session)).filter(Boolean);
    const incoming = normalizeSession(rawSession, timestamp);
    if (!incoming) return { sessions, session: null, created: false };
    const signature = sessionSignature(incoming);
    const existing = sessions.find(session => sessionSignature(session) === signature);
    if (existing) {
      existing.title = incoming.title || existing.title;
      existing.tabs = incoming.tabs;
      existing.updatedAt = timestamp;
      existing.deletedAt = 0;
      return { sessions, session: existing, created: false };
    }
    sessions.push(incoming);
    return { sessions, session: incoming, created: true };
  }

  function mergeSessions(localInput, remoteInput) {
    const merged = new Map();
    [...(remoteInput || []), ...(localInput || [])].forEach(rawSession => {
      const session = normalizeSession(rawSession);
      if (!session) return;
      const existing = merged.get(session.id);
      if (!existing || session.updatedAt >= existing.updatedAt) {
        merged.set(session.id, session);
      }
    });
    return [...merged.values()];
  }

  function moveSessionsToTrash(sessionsInput, trashInput, ids, timestamp = Date.now()) {
    const targetIds = new Set(ids || []);
    const sessions = [];
    const trash = [...(trashInput || [])];
    (sessionsInput || []).forEach(rawSession => {
      const session = normalizeSession(rawSession);
      if (!session) return;
      if (targetIds.has(session.id)) {
        trash.push({
          ...session,
          updatedAt: timestamp,
          deletedAt: timestamp
        });
      } else {
        sessions.push(session);
      }
    });
    return {
      sessions,
      trash: mergeSessions(trash, [])
    };
  }

  function restoreSession(sessionsInput, trashInput, sessionId, timestamp = Date.now()) {
    const sessions = [...(sessionsInput || [])];
    const trash = [];
    let restored = null;
    (trashInput || []).forEach(rawSession => {
      const session = normalizeSession(rawSession);
      if (!session) return;
      if (session.id === sessionId) {
        restored = {
          ...session,
          updatedAt: timestamp,
          deletedAt: 0
        };
        sessions.push(restored);
      } else {
        trash.push(session);
      }
    });
    return {
      sessions: mergeSessions(sessions, []),
      trash,
      restored
    };
  }

  function normalizeRecentVisit(raw = {}, timestamp = Date.now()) {
    const tab = normalizeSessionTab(raw);
    if (!tab) return null;
    return {
      ...tab,
      visitCount: Math.max(1, Number(raw.visitCount) || 1),
      firstVisitedAt: Math.max(0, Number(raw.firstVisitedAt) || timestamp),
      lastVisitedAt: Math.max(0, Number(raw.lastVisitedAt) || timestamp)
    };
  }

  function recordRecentVisit(visitsInput, rawVisit, timestamp = Date.now(), limit = 200) {
    const visits = (visitsInput || []).map(visit => normalizeRecentVisit(visit)).filter(Boolean);
    const incoming = normalizeRecentVisit(rawVisit, timestamp);
    if (!incoming) return visits;

    const existing = visits.find(visit => visit.canonicalUrl === incoming.canonicalUrl);
    if (existing) {
      existing.url = incoming.url;
      existing.title = incoming.title || existing.title;
      existing.favicon = incoming.favicon || existing.favicon;
      existing.visitCount += 1;
      existing.lastVisitedAt = timestamp;
    } else {
      visits.push(incoming);
    }

    return visits
      .sort((first, second) => second.lastVisitedAt - first.lastVisitedAt)
      .slice(0, Math.max(1, limit));
  }

  function mergeHistoryVisits(visitsInput, historyItemsInput, timestamp = Date.now(), limit = 500) {
    const merged = new Map();
    (visitsInput || []).forEach(rawVisit => {
      const visit = normalizeRecentVisit(rawVisit, timestamp);
      if (visit) merged.set(visit.canonicalUrl, visit);
    });

    const imported = new Map();
    (historyItemsInput || []).forEach(rawItem => {
      const visit = normalizeRecentVisit({
        url: rawItem.url,
        title: rawItem.title,
        visitCount: rawItem.visitCount,
        firstVisitedAt: rawItem.firstVisitedAt || rawItem.lastVisitTime,
        lastVisitedAt: rawItem.lastVisitTime
      }, timestamp);
      if (!visit) return;

      const existing = imported.get(visit.canonicalUrl);
      if (!existing) {
        imported.set(visit.canonicalUrl, visit);
        return;
      }
      existing.url = visit.url;
      existing.title = visit.title || existing.title;
      existing.visitCount += visit.visitCount;
      existing.firstVisitedAt = Math.min(existing.firstVisitedAt, visit.firstVisitedAt);
      existing.lastVisitedAt = Math.max(existing.lastVisitedAt, visit.lastVisitedAt);
    });

    imported.forEach((visit, canonicalUrl) => {
      const existing = merged.get(canonicalUrl);
      if (!existing) {
        merged.set(canonicalUrl, visit);
        return;
      }
      existing.url = visit.url;
      existing.title = visit.title || existing.title;
      existing.visitCount = Math.max(existing.visitCount, visit.visitCount);
      existing.firstVisitedAt = Math.min(existing.firstVisitedAt, visit.firstVisitedAt);
      existing.lastVisitedAt = Math.max(existing.lastVisitedAt, visit.lastVisitedAt);
    });

    return [...merged.values()]
      .sort((first, second) => second.lastVisitedAt - first.lastVisitedAt)
      .slice(0, Math.max(1, limit));
  }

  function sortRecentVisits(visitsInput, mode = 'recent') {
    return (visitsInput || [])
      .map(visit => normalizeRecentVisit(visit))
      .filter(Boolean)
      .sort((first, second) => {
        if (mode === 'most') {
          return second.visitCount - first.visitCount ||
            second.lastVisitedAt - first.lastVisitedAt;
        }
        return second.lastVisitedAt - first.lastVisitedAt ||
          second.visitCount - first.visitCount;
      });
  }

  function buildGoogleAuthUrl(clientId, redirectUri, state) {
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', String(clientId));
    authUrl.searchParams.set('redirect_uri', String(redirectUri));
    authUrl.searchParams.set('response_type', 'token');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('prompt', 'select_account');
    authUrl.searchParams.set('state', String(state));
    return authUrl.toString();
  }

  function parseGoogleAuthResponse(responseUrl, expectedState) {
    const url = new URL(responseUrl);
    const hashParams = new URLSearchParams(url.hash.slice(1));
    const responseState = hashParams.get('state');
    if (responseState !== expectedState) {
      throw new Error('OAuth state mismatch');
    }
    const oauthError = hashParams.get('error');
    if (oauthError) {
      throw new Error(oauthError);
    }
    const accessToken = hashParams.get('access_token');
    if (!accessToken) {
      throw new Error('No access token in response');
    }
    return accessToken;
  }

  return {
    createId,
    sanitizeText,
    normalizeUrl,
    canonicalizeUrl,
    normalizeBookmark,
    upsertBookmark,
    moveBookmarksToTrash,
    normalizeSessionTab,
    normalizeSession,
    sessionSignature,
    upsertSession,
    mergeSessions,
    moveSessionsToTrash,
    restoreSession,
    normalizeRecentVisit,
    recordRecentVisit,
    mergeHistoryVisits,
    sortRecentVisits,
    buildGoogleAuthUrl,
    parseGoogleAuthResponse
  };
});
