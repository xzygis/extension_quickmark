const dataApi = window.QuickMarkData;

const GROUP_COLORS = ['#4f8cff', '#52c41a', '#faad14', '#ff4d4f', '#722ed1', '#13c2c2', '#eb2f96', '#fa8c16'];
const EDIT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-.8L19 8.2 15.8 5 4.8 16zM13.8 7l3.2 3.2"/></svg>';
const EXPAND_ALL_ICON = '<path d="m7 6 5 5 5-5"/><path d="m7 13 5 5 5-5"/>';
const COLLAPSE_ALL_ICON = '<path d="m17 11-5-5-5 5"/><path d="m17 18-5-5-5 5"/>';
let bookmarks = [];
let groups = [];
let selectedIds = new Set();
let currentSort = 'recent';
let activeTagFilter = null;
let batchMode = false;
let editingBookmarkId = null;
let groupOrder = [];
let pinnedGroups = [];
let collapsedGroups = new Set();
let savedWindows = [];
let windowTrash = [];
let bookmarkTrash = [];
let recentVisits = [];
let currentWindowTabs = [];
let activeView = 'bookmarks';
let selectedLinkUrls = new Set();
let historySortMode = 'recent';
let currentWindowRenderId = 0;
let linkDisplayMode = 'card';
let currentLang = 'auto';
let lastGroupOrder = [];
let skipGroupReorder = false;
let selectedSearchResultIndex = -1;
let isRefreshingHistory = false;
let isSidebarCollapsed = false;

const messages = {
  en: {},
  zh_CN: {}
};

async function loadMessages() {
  try {
    const [enRes, zhRes] = await Promise.all([
      fetch(chrome.runtime.getURL('_locales/en/messages.json')),
      fetch(chrome.runtime.getURL('_locales/zh_CN/messages.json'))
    ]);
    messages.en = await enRes.json();
    messages.zh_CN = await zhRes.json();
  } catch (e) {
    console.error('Failed to load messages:', e);
  }
}

function getEffectiveLang() {
  if (currentLang === 'auto') {
    const browserLang = navigator.language || navigator.userLanguage;
    if (browserLang.startsWith('zh')) return 'zh_CN';
    return 'en';
  }
  return currentLang;
}

function i18n(key) {
  const lang = getEffectiveLang();
  const msg = messages[lang]?.[key]?.message || messages.en?.[key]?.message || key;
  return msg;
}

function applyI18n() {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    el.textContent = i18n(key);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const key = el.getAttribute('data-i18n-placeholder');
    el.placeholder = i18n(key);
  });
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    const key = el.getAttribute('data-i18n-title');
    const text = i18n(key);
    el.title = text;
    el.setAttribute('data-tooltip', text);
    el.setAttribute('aria-label', text);
  });
}

function getGroupColor(groupName) {
  let hash = 0;
  for (let i = 0; i < groupName.length; i++) {
    hash = groupName.charCodeAt(i) + ((hash << 5) - hash);
  }
  return GROUP_COLORS[Math.abs(hash) % GROUP_COLORS.length];
}

function generateGroupId() {
  return 'grp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
}

function getGroupById(groupId) {
  return groups.find(g => g.id === groupId);
}

function getGroupName(groupId) {
  const group = getGroupById(groupId);
  return group ? group.name : groupId;
}

function findGroupByName(name) {
  return groups.find(g => g.name === name);
}

function ensureGroup(name) {
  let group = findGroupByName(name);
  if (!group) {
    group = { id: generateGroupId(), name, updatedAt: Date.now() };
    groups.push(group);
  }
  return group;
}

function formatTime(timestamp) {
  if (!timestamp) return '';
  const now = Date.now();
  const diff = now - timestamp;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const week = 7 * day;
  const month = 30 * day;
  const year = 365 * day;

  if (diff < minute) return i18n('timeJustNow');
  if (diff < hour) return i18n('timeMinutesAgo').replace('{n}', Math.floor(diff / minute));
  if (diff < day) return i18n('timeHoursAgo').replace('{n}', Math.floor(diff / hour));
  if (diff < week) return i18n('timeDaysAgo').replace('{n}', Math.floor(diff / day));
  if (diff < month) return i18n('timeWeeksAgo').replace('{n}', Math.floor(diff / week));
  if (diff < year) return i18n('timeMonthsAgo').replace('{n}', Math.floor(diff / month));
  return i18n('timeYearsAgo').replace('{n}', Math.floor(diff / year));
}

function getDomain(url) {
  try {
    return new URL(url).hostname.replace('www.', '');
  } catch {
    return url;
  }
}

function getFaviconUrl(pageUrl, faviconUrl = '') {
  const existingFavicon = dataApi.normalizeUrl(faviconUrl);
  const normalizedPageUrl = dataApi.normalizeUrl(pageUrl);
  if (existingFavicon) return existingFavicon;
  if (!normalizedPageUrl) return 'icon16.png';

  const favicon = new URL(chrome.runtime.getURL('_favicon/'));
  favicon.searchParams.set('pageUrl', normalizedPageUrl);
  favicon.searchParams.set('size', '32');
  return favicon.toString();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function highlightText(text, keyword) {
  const safeText = escapeHtml(text);
  if (!keyword || !text) return safeText;
  const safeKeyword = escapeHtml(keyword);
  const regex = new RegExp(`(${safeKeyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  return safeText.replace(regex, '<span class="search-highlight">$1</span>');
}

function getAllTags() {
  const tagCount = {};
  bookmarks.forEach(b => {
    if (b.tags && Array.isArray(b.tags)) {
      b.tags.forEach(t => {
        tagCount[t] = (tagCount[t] || 0) + 1;
      });
    }
  });
  return Object.entries(tagCount).sort((a, b) => a[0].localeCompare(b[0]));
}

function showTip(msg, type = 'success', actionLabel = '', action = null) {
  let tip = document.getElementById('quickmark-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.id = 'quickmark-tip';
    document.body.appendChild(tip);
  }
  tip.replaceChildren();
  const message = document.createElement('span');
  message.textContent = msg;
  tip.appendChild(message);
  if (actionLabel && action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = actionLabel;
    button.onclick = () => {
      action();
      tip.style.opacity = '0';
    };
    tip.appendChild(button);
  }
  tip.className = 'quickmark-tip ' + (type === 'error' ? 'quickmark-tip-error' : 'quickmark-tip-success');
  tip.style.opacity = '1';
  setTimeout(() => { tip.style.opacity = '0'; }, action ? 5000 : 2000);
}

function saveBookmarks(callback) {
  chrome.storage.local.set({
    bookmarks,
    groups,
    groupOrder,
    pinnedGroups,
    collapsedGroups: Array.from(collapsedGroups),
    bookmarkTrash
  }, callback);
}

function saveWindowSessions(callback) {
  chrome.storage.local.set({
    savedWindows,
    windowTrash
  }, callback);
}

async function loadStoredWindowState() {
  const data = await chrome.storage.local.get({ savedWindows: [], windowTrash: [] });
  return {
    savedWindows: (data.savedWindows || []).map(item => dataApi.normalizeSession(item)).filter(Boolean),
    windowTrash: (data.windowTrash || []).map(item => dataApi.normalizeSession(item)).filter(Boolean)
  };
}

function deleteBookmarkWithRecord(bookmarkId, url, callback) {
  const result = dataApi.moveBookmarksToTrash(bookmarks, bookmarkTrash, [bookmarkId]);
  const removed = result.removed[0];
  bookmarks = result.bookmarks;
  bookmarkTrash = result.trash;
  chrome.storage.local.get({ deletedUrls: {} }, (data) => {
    const deletedUrls = data.deletedUrls;
    deletedUrls[url] = Date.now();
    chrome.storage.local.set({ bookmarks, bookmarkTrash, groupOrder, deletedUrls }, () => {
      if (callback) callback(removed);
    });
  });
}

function batchDeleteWithRecord(ids, urls, callback) {
  const result = dataApi.moveBookmarksToTrash(bookmarks, bookmarkTrash, ids);
  const removed = result.removed;
  bookmarks = result.bookmarks;
  bookmarkTrash = result.trash;
  chrome.storage.local.get({ deletedUrls: {} }, (data) => {
    const deletedUrls = data.deletedUrls;
    urls.forEach(url => {
      deletedUrls[url] = Date.now();
    });
    chrome.storage.local.set({ bookmarks, bookmarkTrash, groupOrder, deletedUrls }, () => {
      if (callback) callback(removed);
    });
  });
}

function restoreBookmarksFromTrash(ids) {
  const restoreIds = new Set(ids);
  const restoring = bookmarkTrash.filter(item => restoreIds.has(item.id));
  if (restoring.length === 0) return;
  restoring.forEach(({ deletedAt, ...item }) => {
    bookmarks = dataApi.upsertBookmark(bookmarks, item).bookmarks;
  });
  bookmarkTrash = bookmarkTrash.filter(item => !restoreIds.has(item.id));
  chrome.storage.local.get({ deletedUrls: {} }, data => {
    const deletedUrls = data.deletedUrls;
    restoring.forEach(item => {
      delete deletedUrls[item.url];
      delete deletedUrls[dataApi.canonicalizeUrl(item.url)];
    });
    chrome.storage.local.set({ bookmarks, bookmarkTrash, deletedUrls }, () => {
      showTip(i18n('restored'));
      render();
    });
  });
}

function loadBookmarks(callback) {
  chrome.storage.local.get({ bookmarks: [], groups: [], groupOrder: [], pinnedGroups: [], collapsedGroups: [], savedWindows: [], windowTrash: [], bookmarkTrash: [], recentVisits: [], historySortMode: 'recent', linkDisplayMode: 'card', sortMode: 'recent', lang: 'auto', theme: 'light', sidebarCollapsed: false }, (data) => {
    bookmarks = data.bookmarks;
    groups = data.groups || [];
    groupOrder = data.groupOrder || [];
    pinnedGroups = data.pinnedGroups || [];
    collapsedGroups = new Set(data.collapsedGroups || []);
    savedWindows = (data.savedWindows || []).map(item => dataApi.normalizeSession(item)).filter(Boolean);
    windowTrash = (data.windowTrash || []).map(item => dataApi.normalizeSession(item)).filter(Boolean);
    bookmarkTrash = data.bookmarkTrash || [];
    recentVisits = (data.recentVisits || []).map(item => dataApi.normalizeRecentVisit(item)).filter(Boolean);
    historySortMode = data.historySortMode === 'most' ? 'most' : 'recent';
    currentSort = data.sortMode || 'recent';
    currentLang = data.lang || 'auto';
    applyTheme(data.theme || 'light');
    applyLinkDisplayMode(data.linkDisplayMode);
    applySidebarCollapsed(data.sidebarCollapsed);
    if (!['card', 'list'].includes(data.linkDisplayMode)) {
      chrome.storage.local.set({ linkDisplayMode: 'card' });
    }
    
    let needsSave = false;
    bookmarks.forEach(b => {
      if (!b.groupId && b.group) {
        const g = ensureGroup(b.group);
        b.groupId = g.id;
        needsSave = true;
      }
    });
    if (needsSave) {
      chrome.storage.local.set({ bookmarks, groups });
    }
    
    if (callback) callback();
  });
}

function applyTheme(theme) {
  let effectiveTheme = theme;
  if (theme === 'auto') {
    effectiveTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  
  if (effectiveTheme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

function applySidebarCollapsed(isCollapsed) {
  isSidebarCollapsed = Boolean(isCollapsed);
  document.body.classList.toggle('sidebar-collapsed', isSidebarCollapsed);
  const button = document.getElementById('sidebarCollapseBtn');
  if (!button) return;
  const key = isSidebarCollapsed ? 'expandNavigation' : 'collapseNavigation';
  const text = i18n(key);
  const label = button.querySelector('.side-nav-label');
  if (label) label.textContent = text;
  button.setAttribute('data-i18n-title', key);
  button.setAttribute('aria-expanded', String(!isSidebarCollapsed));
  button.setAttribute('aria-label', text);
  button.setAttribute('title', text);
  button.setAttribute('data-tooltip', text);
}

function applyLinkDisplayMode(mode) {
  linkDisplayMode = mode === 'list' ? 'list' : 'card';
  document.documentElement.dataset.linkDisplay = linkDisplayMode;
}

function getLastActiveTime(b) {
  return b.lastActiveAt || b.createdAt || 0;
}

function sortBookmarks(items) {
  const sorted = [...items];
  switch (currentSort) {
    case 'recent':
      sorted.sort((a, b) => getLastActiveTime(b) - getLastActiveTime(a));
      break;
    case 'alpha':
      sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
      break;
    case 'clicks':
      sorted.sort((a, b) => (b.clickCount || 0) - (a.clickCount || 0));
      break;
  }
  return sorted;
}

function filterByTag(items) {
  if (!activeTagFilter) return items;
  return items.filter(b => b.tags && b.tags.includes(activeTagFilter));
}

function groupBookmarks() {
  const groupMap = {};
  const ungroupedId = '__ungrouped__';
  
  filterByTag(bookmarks).forEach(b => {
    const gId = b.groupId || ungroupedId;
    if (!groupMap[gId]) groupMap[gId] = [];
    groupMap[gId].push(b);
  });
  
  Object.keys(groupMap).forEach(gId => {
    groupMap[gId] = [...groupMap[gId]].sort((a, b) => getLastActiveTime(b) - getLastActiveTime(a));
  });
  
  const sevenDaysAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
  
  const groupsWithScore = Object.keys(groupMap).map(gId => {
    const items = groupMap[gId];
    const name = gId === ungroupedId ? i18n('ungrouped') : getGroupName(gId);
    const size = items.length;
    const recentCount = items.filter(b => getLastActiveTime(b) > sevenDaysAgo).length;
    const totalClicks = items.reduce((sum, b) => sum + (b.clickCount || 0), 0);
    const isPinned = pinnedGroups.includes(gId);
    const score = size + (recentCount * 2) + (totalClicks * 0.1);
    
    return { groupId: gId, name, items, size, score, isPinned };
  });

  groupsWithScore.sort((a, b) => {
    if (a.isPinned !== b.isPinned) {
      return a.isPinned ? -1 : 1;
    }
    return b.score - a.score;
  });

  const orderedGroups = groupsWithScore.map(g => g.groupId);
  
  return { groupMap, orderedGroups, groupsWithScore };
}

function togglePinGroup(groupId) {
  const idx = pinnedGroups.indexOf(groupId);
  if (idx === -1) {
    pinnedGroups.push(groupId);
  } else {
    pinnedGroups.splice(idx, 1);
  }
  saveBookmarks(render);
}

function renderTagFilter() {
  const tags = getAllTags();
  const toolbar = document.getElementById('tagToolbar');
  const toolbarLeft = toolbar.querySelector('.toolbar-left');
  const filter = document.getElementById('tagFilter');
  const clearBtn = document.getElementById('clearTagFilter');
  
  if (tags.length === 0) {
    toolbar.style.display = 'flex';
    toolbarLeft.classList.add('is-hidden');
    filter.replaceChildren();
    clearBtn.classList.add('is-hidden');
    return;
  }
  
  toolbar.style.display = 'flex';
  toolbarLeft.classList.remove('is-hidden');
  filter.innerHTML = tags.map(([tag, count]) => `
    <span class="tag-chip ${activeTagFilter === tag ? 'active' : ''}" data-tag="${tag}">
      #${tag} <span class="tag-count">${count}</span>
    </span>
  `).join('');
  
  clearBtn.classList.toggle('is-hidden', !activeTagFilter);
  
  filter.querySelectorAll('.tag-chip').forEach(chip => {
    chip.onclick = () => {
      const tag = chip.dataset.tag;
      activeTagFilter = activeTagFilter === tag ? null : tag;
      render();
    };
  });
  
  clearBtn.onclick = () => {
    activeTagFilter = null;
    render();
  };
}

function createBookmarkCard(b, keyword = '') {
  const card = document.createElement('div');
  card.className = 'bookmark-card link-row' + (selectedIds.has(b.id) ? ' selected' : '');
  card.dataset.id = b.id;
  card.draggable = true;
  
  const highlightedTitle = highlightText(b.title, keyword);
  const domain = getDomain(b.url);
  const highlightedDomain = highlightText(domain, keyword);

  const tagsHtml = b.tags && b.tags.length > 0 
    ? `<div class="bookmark-tags">${b.tags.map(t => `<span class="bookmark-tag">#${highlightText(t, keyword)}</span>`).join('')}</div>` 
    : '';
  
  const noteHtml = b.note 
    ? `<div class="bookmark-note">${highlightText(b.note, keyword)}</div>` 
    : '';
  
  const activeTime = formatTime(getLastActiveTime(b));
  const safeTitle = escapeHtml(b.title);
  const safeFavicon = getFaviconUrl(b.url, b.favicon);
  const cardContent = `
    <input type="checkbox" class="bookmark-checkbox" ${selectedIds.has(b.id) ? 'checked' : ''}>
    <img class="bookmark-favicon" src="${safeFavicon}">
    <div class="bookmark-content">
      <div class="bookmark-title" title="${safeTitle}">${highlightedTitle}</div>
      <div class="bookmark-meta">
        <span class="bookmark-domain">${highlightedDomain}</span>
        <span class="bookmark-time">${activeTime}</span>
      </div>
      ${tagsHtml}
      ${noteHtml}
    </div>
    <div class="bookmark-actions">
      <button class="bookmark-action-btn edit-btn" title="${i18n('edit')}">${EDIT_ICON}</button>
    </div>
  `;
  
  card.innerHTML = cardContent;

  const faviconImg = card.querySelector('.bookmark-favicon');
  faviconImg.onerror = () => {
    faviconImg.src = 'icon16.png';
    faviconImg.onerror = null;
  };
  
  if (batchMode) {
    card.classList.add('batch-mode');
  }
  
  const checkbox = card.querySelector('.bookmark-checkbox');
  checkbox.onclick = (e) => {
    e.stopPropagation();
    if (checkbox.checked) {
      selectedIds.add(b.id);
      card.classList.add('selected');
    } else {
      selectedIds.delete(b.id);
      card.classList.remove('selected');
    }
    updateBatchToolbar();
  };
  
  card.querySelector('.edit-btn').onclick = (e) => {
    e.stopPropagation();
    openEditModal(b);
  };
  
  card.appendChild(createBookmarkToggle(b));
  
  card.onclick = (e) => {
    if (batchMode) {
      checkbox.checked = !checkbox.checked;
      checkbox.onclick({ stopPropagation: () => {} });
      return;
    }
    if (e.target.closest('button') || e.target.closest('.bookmark-checkbox')) return;
    
    b.clickCount = (b.clickCount || 0) + 1;
    b.lastActiveAt = Date.now();
    saveBookmarks();
    window.location.href = b.url;
  };
  
  card.ondragstart = (e) => {
    card.classList.add('dragging');
    e.dataTransfer.setData('text/plain', JSON.stringify({ id: b.id, fromGroupId: b.groupId }));
  };
  
  card.ondragend = () => card.classList.remove('dragging');
  
  return card;
}

function createGroupElement(groupId, groupName, items, keyword = '') {
  const group = document.createElement('div');
  group.className = 'group';
  if (pinnedGroups.includes(groupId)) {
    group.classList.add('pinned');
  }
  if (collapsedGroups.has(groupId)) {
    group.classList.add('collapsed');
  }
  group.dataset.groupId = groupId;
  group.dataset.group = groupName;
  
  const color = getGroupColor(groupName);
  const isPinned = pinnedGroups.includes(groupId);
  
  group.innerHTML = `
    <div class="group-header">
      <div class="group-title-wrapper">
        <span class="collapse-icon">▼</span>
        <div class="group-color" style="background: ${color}"></div>
        <span class="group-title">${escapeHtml(groupName)}</span>
        <span class="group-count">${items.length}</span>
        ${isPinned ? '<span class="pinned-badge"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5M5 17h14M7 3h10l-2 8 3 3H6l3-3z"/></svg></span>' : ''}
      </div>
      <div class="group-actions">
        <button class="group-action-btn pin-btn" title="${isPinned ? i18n('unpin') : i18n('pin')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5M5 17h14M7 3h10l-2 8 3 3H6l3-3z"/></svg></button>
        <button class="group-action-btn rename-btn" title="${i18n('rename')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-.8L19 8.2 15.8 5 4.8 16zM13.8 7l3.2 3.2"/></svg></button>
      </div>
    </div>
    <div class="bookmark-list"></div>
  `;
  
  const header = group.querySelector('.group-header');
  header.onclick = (e) => {
    if (e.target.closest('.group-actions') || e.target.closest('.group-title input')) return;
    
    const isCollapsed = group.classList.toggle('collapsed');
    if (isCollapsed) {
      collapsedGroups.add(groupId);
    } else {
      collapsedGroups.delete(groupId);
    }
    updateGroupToggleButton();
    saveBookmarks();
  };
  
  const list = group.querySelector('.bookmark-list');
  sortBookmarks(items).forEach(b => {
    list.appendChild(createBookmarkCard(b, keyword));
  });

  group.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    group.classList.add('drag-over');
  });

  group.addEventListener('dragenter', (e) => {
    e.preventDefault();
    group.classList.add('drag-over');
  });

  group.addEventListener('dragleave', (e) => {
    if (!group.contains(e.relatedTarget)) {
      group.classList.remove('drag-over');
    }
  });

  group.addEventListener('drop', (e) => {
    e.preventDefault();
    group.classList.remove('drag-over');
    try {
      const data = JSON.parse(e.dataTransfer.getData('text/plain'));
      if (data.id && data.fromGroupId !== groupId) {
        const bookmark = bookmarks.find(b => b.id === data.id);
        if (bookmark) {
          bookmark.groupId = groupId;
          bookmark.group = groupName;
          bookmark.lastActiveAt = Date.now();
          bookmark.updatedAt = Date.now();
          saveBookmarks(() => {
            showTip(i18n('moved'));
            render();
          });
        }
      }
    } catch (err) {
      console.error('Drop failed:', err);
    }
  });

  group.querySelector('.pin-btn').onclick = (e) => {
    e.stopPropagation();
    togglePinGroup(groupId);
  };

  group.querySelector('.rename-btn').onclick = () => {
    const titleEl = group.querySelector('.group-title');
    const input = document.createElement('input');
    input.type = 'text';
    input.value = groupName;
    input.className = 'edit-input';
    
    const finishEdit = () => {
      const newName = input.value.trim();
      if (newName && newName !== groupName) {
        const now = Date.now();
        const groupObj = getGroupById(groupId);
        if (groupObj) {
          groupObj.name = newName;
          groupObj.updatedAt = now;
        }
        bookmarks.forEach(b => {
          if (b.groupId === groupId) {
            b.group = newName;
            b.updatedAt = now;
          }
        });
        saveBookmarks(render);
      } else {
        titleEl.textContent = groupName;
      }
    };
    
    input.onblur = finishEdit;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') finishEdit();
      if (e.key === 'Escape') {
        titleEl.textContent = groupName;
      }
    };
    
    titleEl.textContent = '';
    titleEl.appendChild(input);
    input.focus();
    input.select();
  };
  
  return group;
}

function formatWindowTitle(tabCount, timestamp = Date.now()) {
  const locale = getEffectiveLang() === 'zh_CN' ? 'zh-CN' : 'en';
  const date = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(timestamp));
  return i18n('windowSessionName')
    .replace('{date}', date)
    .replace('{count}', tabCount);
}

function getSavedWindows(keyword = '') {
  const query = keyword.trim().toLowerCase();
  return [...savedWindows]
    .filter(session => !query || (
      session.title.toLowerCase().includes(query) ||
      session.tabs.some(tab =>
        tab.title.toLowerCase().includes(query) ||
        tab.url.toLowerCase().includes(query)
      )
    ))
    .sort((first, second) =>
      (second.lastOpenedAt || second.updatedAt || second.createdAt) -
      (first.lastOpenedAt || first.updatedAt || first.createdAt)
    );
}

function isBookmarkedUrl(url) {
  return Boolean(getBookmarkByUrl(url));
}

function getBookmarkByUrl(url) {
  const canonicalUrl = dataApi.canonicalizeUrl(url);
  return bookmarks.find(bookmark =>
    (bookmark.canonicalUrl || dataApi.canonicalizeUrl(bookmark.url)) === canonicalUrl
  );
}

function toggleLinkBookmark(link) {
  const existing = getBookmarkByUrl(link.url);
  if (!existing) {
    saveLinksAsBookmarks([link]);
    return;
  }

  skipGroupReorder = true;
  deleteBookmarkWithRecord(existing.id, existing.url, removed => {
    selectedIds.delete(existing.id);
    showTip(
      i18n('bookmarkRemoved'),
      'success',
      i18n('undo'),
      () => restoreBookmarksFromTrash([removed.id])
    );
    render();
    setTimeout(() => { skipGroupReorder = false; }, 3000);
  });
}

function createBookmarkToggle(link) {
  const isSaved = isBookmarkedUrl(link.url);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `bookmark-toggle-button${isSaved ? ' is-saved' : ''}`;
  button.title = isSaved ? i18n('cancelBookmark') : i18n('saveLink');
  button.setAttribute('aria-label', button.title);

  const icon = document.createElement('span');
  icon.className = 'bookmark-toggle-icon';
  icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v17l-6-4-6 4z"/></svg>';
  button.appendChild(icon);
  button.onclick = event => {
    event.stopPropagation();
    toggleLinkBookmark(link);
  };
  return button;
}

function getLinkGroup(url) {
  const hostname = new URL(url).hostname.replace(/^www\./, '');
  const related = bookmarks.find(bookmark => {
    try {
      return new URL(bookmark.url).hostname.replace(/^www\./, '') === hostname;
    } catch {
      return false;
    }
  });
  if (related?.groupId) {
    return {
      groupId: related.groupId,
      groupName: related.group || getGroupName(related.groupId)
    };
  }
  const group = ensureGroup(hostname);
  return { groupId: group.id, groupName: group.name };
}

function saveLinksAsBookmarks(links) {
  const timestamp = Date.now();
  const uniqueLinks = new Map();
  links.forEach(link => {
    const normalized = dataApi.normalizeSessionTab(link);
    if (normalized) uniqueLinks.set(normalized.canonicalUrl, normalized);
  });
  if (uniqueLinks.size === 0) return;

  uniqueLinks.forEach(link => {
    const existing = bookmarks.find(bookmark =>
      (bookmark.canonicalUrl || dataApi.canonicalizeUrl(bookmark.url)) === link.canonicalUrl
    );
    const group = existing
      ? {
          groupId: existing.groupId || '',
          groupName: existing.group || ''
        }
      : getLinkGroup(link.url);
    const result = dataApi.upsertBookmark(bookmarks, {
      ...(existing || {}),
      url: link.url,
      title: link.title,
      favicon: link.favicon,
      groupId: group.groupId,
      group: group.groupName,
      tags: existing?.tags || [],
      clickCount: existing?.clickCount || 0,
      lastActiveAt: existing?.lastActiveAt || timestamp,
      createdAt: existing?.createdAt || timestamp,
      updatedAt: timestamp
    }, timestamp);
    bookmarks = result.bookmarks;
  });

  bookmarkTrash = bookmarkTrash.filter(item =>
    !uniqueLinks.has(item.canonicalUrl || dataApi.canonicalizeUrl(item.url))
  );
  chrome.storage.local.get({ deletedUrls: {} }, data => {
    const deletedUrls = data.deletedUrls;
    uniqueLinks.forEach((link, canonicalUrl) => {
      delete deletedUrls[link.url];
      delete deletedUrls[canonicalUrl];
    });
    chrome.storage.local.set({
      bookmarks,
      groups,
      groupOrder,
      pinnedGroups,
      collapsedGroups: Array.from(collapsedGroups),
      bookmarkTrash,
      deletedUrls
    }, () => {
      selectedLinkUrls.clear();
      showTip(i18n('linksSaved').replace('{count}', uniqueLinks.size));
      render();
    });
  });
}

function getSelectedLinks() {
  const links = [
    ...currentWindowTabs,
    ...savedWindows.flatMap(session => session.tabs),
    ...recentVisits
  ];
  const unique = new Map();
  links.forEach(link => {
    const canonicalUrl = dataApi.canonicalizeUrl(link.url);
    if (canonicalUrl && selectedLinkUrls.has(canonicalUrl)) {
      unique.set(canonicalUrl, link);
    }
  });
  return [...unique.values()];
}

function createEmptyList(titleKey, descriptionKey = '') {
  const empty = document.createElement('div');
  empty.className = 'empty-state compact-empty-state';
  empty.innerHTML = `
    <div class="empty-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg>
    </div>
    <div class="empty-title">${i18n(titleKey)}</div>
    ${descriptionKey ? `<div class="empty-desc">${i18n(descriptionKey)}</div>` : ''}
  `;
  return empty;
}

function createLinkFavicon(pageUrl, faviconUrl = '') {
  const favicon = document.createElement('img');
  favicon.className = 'selectable-link-favicon';
  favicon.src = getFaviconUrl(pageUrl, faviconUrl);
  favicon.alt = '';
  favicon.onerror = () => {
    favicon.src = 'icon16.png';
    favicon.onerror = null;
  };
  return favicon;
}

function createWindowTypeIcon() {
  const icon = document.createElement('span');
  icon.className = 'selectable-link-favicon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/></svg>';
  return icon;
}

function createLinkContent(titleText, metaText) {
  const content = document.createElement('div');
  content.className = 'selectable-link-content';
  const title = document.createElement('strong');
  title.className = 'selectable-link-title';
  title.textContent = titleText;
  title.title = titleText;
  const meta = document.createElement('span');
  meta.className = 'selectable-link-meta';
  meta.textContent = metaText;
  content.append(title, meta);
  return content;
}

function createSelectableLinkRow(link, options = {}) {
  const normalized = dataApi.normalizeSessionTab(link);
  if (!normalized) return null;
  const canonicalUrl = normalized.canonicalUrl;
  const row = document.createElement('article');
  row.className = 'selectable-link-row link-row';
  row.dataset.url = canonicalUrl;

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'link-select-checkbox';
  checkbox.checked = selectedLinkUrls.has(canonicalUrl);
  checkbox.setAttribute('aria-label', i18n('selectLink'));
  checkbox.onclick = event => {
    event.stopPropagation();
    if (checkbox.checked) {
      selectedLinkUrls.add(canonicalUrl);
      row.classList.add('selected');
    } else {
      selectedLinkUrls.delete(canonicalUrl);
      row.classList.remove('selected');
    }
    updateLinkSelectionActions();
  };

  if (checkbox.checked) row.classList.add('selected');

  const metaParts = [getDomain(normalized.url)];
  if (options.visitCount) {
    metaParts.push(i18n('visitCount').replace('{count}', options.visitCount));
  }
  if (options.lastVisitedAt) metaParts.push(formatTime(options.lastVisitedAt));

  row.onclick = event => {
    if (event.target.closest('button') || event.target.closest('input')) return;
    chrome.tabs.create({ url: normalized.url });
  };
  row.append(
    checkbox,
    createLinkFavicon(normalized.url, normalized.favicon),
    createLinkContent(normalized.title, metaParts.join(' · ')),
    createBookmarkToggle(normalized)
  );
  return row;
}

function createSavedWindowCard(session, keyword = '') {
  const card = document.createElement('article');
  card.className = 'saved-window-card';

  const header = document.createElement('header');
  header.className = 'saved-window-card-header';
  const heading = document.createElement('div');
  heading.className = 'saved-window-heading';
  const title = document.createElement('strong');
  title.className = 'saved-window-title';
  title.textContent = session.title;
  const meta = document.createElement('span');
  meta.className = 'saved-window-meta';
  meta.textContent = i18n('windowTabSummary')
    .replace('{count}', session.tabs.length)
    .replace('{time}', formatTime(session.lastOpenedAt || session.createdAt));
  heading.append(title, meta);

  const actions = document.createElement('div');
  actions.className = 'saved-window-actions';
  const restore = document.createElement('button');
  restore.type = 'button';
  restore.className = 'btn btn-default btn-compact';
  restore.textContent = i18n('restoreWindow');
  restore.onclick = () => restoreSavedWindow(session.id);
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'icon-action-button danger';
  remove.title = i18n('delete');
  remove.setAttribute('aria-label', i18n('delete'));
  remove.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  remove.onclick = () => deleteSavedWindow(session.id);
  actions.append(restore, remove);
  header.append(heading, actions);

  const tabs = document.createElement('div');
  tabs.className = 'saved-window-tabs';
  const query = keyword.trim().toLowerCase();
  session.tabs
    .filter(tab => !query || tab.title.toLowerCase().includes(query) || tab.url.toLowerCase().includes(query))
    .forEach(tab => {
      const row = createSelectableLinkRow(tab);
      if (row) tabs.appendChild(row);
    });
  card.append(header, tabs);
  return card;
}

async function loadCurrentWindowTabs() {
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    currentWindowTabs = tabs
      .map(tab => dataApi.normalizeSessionTab({
        url: tab.url,
        title: tab.title,
        favicon: tab.favIconUrl
      }))
      .filter(Boolean);
  } catch (error) {
    console.error('Failed to load current window:', error);
    currentWindowTabs = [];
  }
  updateSidebarCounts();
  return currentWindowTabs;
}

async function renderCurrentWindow(keyword = '') {
  const renderId = ++currentWindowRenderId;
  const list = document.getElementById('currentWindowList');
  list.replaceChildren();
  await loadCurrentWindowTabs();
  if (activeView !== 'current' || renderId !== currentWindowRenderId) return;
  const query = keyword.trim().toLowerCase();
  const tabs = currentWindowTabs.filter(tab =>
    !query || tab.title.toLowerCase().includes(query) || tab.url.toLowerCase().includes(query)
  );
  if (tabs.length === 0) {
    list.appendChild(createEmptyList('noWindowLinks'));
  } else {
    tabs.forEach(tab => {
      const row = createSelectableLinkRow(tab);
      if (row) list.appendChild(row);
    });
  }
  updateLinkSelectionActions();
}

function renderSavedWindows(keyword = '') {
  const list = document.getElementById('savedWindowsList');
  const sessions = getSavedWindows(keyword);
  list.replaceChildren();
  if (sessions.length === 0) {
    list.appendChild(createEmptyList('noSavedWindows'));
  } else {
    sessions.forEach(session => list.appendChild(createSavedWindowCard(session, keyword)));
  }
  updateLinkSelectionActions();
}

function getRecentVisits(keyword = '') {
  const query = keyword.trim().toLowerCase();
  return dataApi.sortRecentVisits(recentVisits, historySortMode)
    .filter(visit => !query || (
      visit.title.toLowerCase().includes(query) ||
      visit.url.toLowerCase().includes(query)
    ))
    .slice(0, 100);
}

function renderRecentVisits(keyword = '') {
  const list = document.getElementById('recentVisitsList');
  const visits = getRecentVisits(keyword);
  document.querySelectorAll('[data-history-sort]').forEach(button => {
    button.classList.toggle('active', button.dataset.historySort === historySortMode);
  });
  list.replaceChildren();
  if (visits.length === 0) {
    list.appendChild(createEmptyList('noRecentVisits'));
  } else {
    visits.forEach(visit => {
      const row = createSelectableLinkRow(visit, visit);
      if (row) list.appendChild(row);
    });
  }
  updateLinkSelectionActions();
}

function refreshBrowsingHistory() {
  if (isRefreshingHistory) return;
  isRefreshingHistory = true;

  chrome.permissions.request({ permissions: ['history'] }, granted => {
    if (chrome.runtime.lastError) {
      console.error('[History] Permission request failed:', chrome.runtime.lastError.message);
      isRefreshingHistory = false;
      showTip(i18n('historyPermissionDenied'), 'error');
      return;
    }
    if (!granted) {
      isRefreshingHistory = false;
      showTip(i18n('historyPermissionDenied'), 'error');
      return;
    }
    if (!chrome.history?.search) {
      isRefreshingHistory = false;
      showTip(i18n('historyLoadFailed'), 'error');
      return;
    }

    chrome.history.search({
      text: '',
      startTime: Date.now() - (90 * 24 * 60 * 60 * 1000),
      maxResults: 500
    }, items => {
      isRefreshingHistory = false;
      if (chrome.runtime.lastError) {
        showTip(i18n('historyLoadFailed'), 'error');
        return;
      }
      recentVisits = dataApi.mergeHistoryVisits(recentVisits, items);
      chrome.storage.local.set({ recentVisits }, () => {
        if (chrome.runtime.lastError) {
          showTip(i18n('historyLoadFailed'), 'error');
          return;
        }
        render();
      });
    });
  });
}

function createTrashActions(onRestore, onDelete) {
  const actions = document.createElement('div');
  actions.className = 'trash-item-actions';
  const restore = document.createElement('button');
  restore.type = 'button';
  restore.className = 'btn btn-default btn-compact';
  restore.textContent = i18n('restore');
  restore.onclick = onRestore;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'icon-action-button danger';
  remove.title = i18n('deletePermanently');
  remove.setAttribute('aria-label', i18n('deletePermanently'));
  remove.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  remove.onclick = onDelete;
  actions.append(restore, remove);
  return actions;
}

function deleteBookmarkPermanently(bookmarkId) {
  if (!window.confirm(i18n('confirmDeletePermanently'))) return;
  bookmarkTrash = bookmarkTrash.filter(item => item.id !== bookmarkId);
  saveBookmarks(() => {
    showTip(i18n('deletedPermanently'));
    render();
  });
}

function deleteWindowPermanently(sessionId) {
  if (!window.confirm(i18n('confirmDeletePermanently'))) return;
  windowTrash = windowTrash.filter(item => item.id !== sessionId);
  saveWindowSessions(() => {
    showTip(i18n('deletedPermanently'));
    render();
  });
}

function renderTrash() {
  const container = document.getElementById('trashContent');
  document.getElementById('emptyTrashBtn').disabled =
    bookmarkTrash.length === 0 && windowTrash.length === 0;
  container.replaceChildren();
  if (bookmarkTrash.length === 0 && windowTrash.length === 0) {
    container.appendChild(createEmptyList('trashEmpty'));
    return;
  }

  if (bookmarkTrash.length > 0) {
    const section = document.createElement('section');
    section.className = 'trash-section';
    const heading = document.createElement('h2');
    heading.textContent = `${i18n('deletedBookmarks')} (${bookmarkTrash.length})`;
    const list = document.createElement('div');
    list.className = 'trash-list';
    [...bookmarkTrash]
      .sort((first, second) => (second.deletedAt || 0) - (first.deletedAt || 0))
      .forEach(bookmark => {
        const item = document.createElement('article');
        item.className = 'trash-item link-row';
        item.append(
          createLinkFavicon(bookmark.url, bookmark.favicon),
          createLinkContent(
            bookmark.title,
            `${getDomain(bookmark.url)} · ${formatTime(bookmark.deletedAt)}`
          ),
          createTrashActions(
            () => restoreBookmarksFromTrash([bookmark.id]),
            () => deleteBookmarkPermanently(bookmark.id)
          )
        );
        list.appendChild(item);
      });
    section.append(heading, list);
    container.appendChild(section);
  }

  if (windowTrash.length > 0) {
    const section = document.createElement('section');
    section.className = 'trash-section';
    const heading = document.createElement('h2');
    heading.textContent = `${i18n('deletedWindows')} (${windowTrash.length})`;
    const list = document.createElement('div');
    list.className = 'trash-list';
    [...windowTrash]
      .sort((first, second) => (second.deletedAt || 0) - (first.deletedAt || 0))
      .forEach(session => {
        const item = document.createElement('article');
        item.className = 'trash-item link-row';
        item.append(
          createWindowTypeIcon(),
          createLinkContent(
            session.title,
            i18n('windowTabSummary')
              .replace('{count}', session.tabs.length)
              .replace('{time}', formatTime(session.deletedAt))
          ),
          createTrashActions(
            () => restoreDeletedWindow(session.id),
            () => deleteWindowPermanently(session.id)
          )
        );
        list.appendChild(item);
      });
    section.append(heading, list);
    container.appendChild(section);
  }
}

function emptyTrash() {
  if (bookmarkTrash.length === 0 && windowTrash.length === 0) return;
  if (!window.confirm(i18n('confirmEmptyTrash'))) return;
  bookmarkTrash = [];
  windowTrash = [];
  chrome.storage.local.set({ bookmarkTrash, windowTrash }, () => {
    showTip(i18n('trashEmptied'));
    render();
  });
}

async function saveCurrentWindow() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const validTabs = tabs
    .filter(tab => dataApi.normalizeUrl(tab.url))
    .map(tab => ({
      url: tab.url,
      title: tab.title,
      favicon: tab.favIconUrl
    }));
  if (validTabs.length === 0) {
    showTip(i18n('noSavableTabs'), 'error');
    return;
  }

  const timestamp = Date.now();
  const stored = await loadStoredWindowState();
  const result = dataApi.upsertSession(stored.savedWindows, {
    title: formatWindowTitle(validTabs.length, timestamp),
    tabs: validTabs,
    createdAt: timestamp,
    updatedAt: timestamp
  }, timestamp);
  savedWindows = result.sessions;
  windowTrash = stored.windowTrash;
  saveWindowSessions(() => {
    showTip(
      result.created ? i18n('windowSaved') : i18n('windowUpdated')
    );
    render();
  });
}

async function restoreSavedWindow(sessionId) {
  const stored = await loadStoredWindowState();
  const session = stored.savedWindows.find(item => item.id === sessionId);
  if (!session) return;
  await chrome.windows.create({
    url: session.tabs.map(tab => tab.url)
  });
  session.lastOpenedAt = Date.now();
  session.updatedAt = Date.now();
  savedWindows = stored.savedWindows;
  windowTrash = stored.windowTrash;
  saveWindowSessions(render);
}

async function deleteSavedWindow(sessionId) {
  const stored = await loadStoredWindowState();
  const result = dataApi.moveSessionsToTrash(
    stored.savedWindows,
    stored.windowTrash,
    [sessionId]
  );
  savedWindows = result.sessions;
  windowTrash = result.trash;
  saveWindowSessions(() => {
    showTip(
      i18n('windowDeleted'),
      'success',
      i18n('undo'),
      () => restoreDeletedWindow(sessionId)
    );
    render();
  });
}

async function restoreDeletedWindow(sessionId) {
  const stored = await loadStoredWindowState();
  const result = dataApi.restoreSession(
    stored.savedWindows,
    stored.windowTrash,
    sessionId
  );
  savedWindows = result.sessions;
  windowTrash = result.trash;
  saveWindowSessions(() => {
    showTip(i18n('windowRestored'));
    render();
  });
}

function renderBookmarksView(keyword = '') {
  const container = document.getElementById('masonry');
  const emptyState = document.getElementById('emptyState');
  renderTagFilter();
  updateGroupToggleButton();

  if (keyword) {
    const results = bookmarks.filter(bookmark =>
      (bookmark.title && bookmark.title.toLowerCase().includes(keyword)) ||
      (bookmark.url && bookmark.url.toLowerCase().includes(keyword)) ||
      (bookmark.tags && bookmark.tags.some(tag => tag.toLowerCase().includes(keyword))) ||
      (bookmark.note && bookmark.note.toLowerCase().includes(keyword))
    );
    renderSearchResults(results, keyword);
    return;
  }

  const filtered = filterByTag(bookmarks);
  if (filtered.length === 0) {
    container.innerHTML = '';
    emptyState.style.display = 'block';
    return;
  }

  emptyState.style.display = 'none';
  const { groupsWithScore } = groupBookmarks();
  container.innerHTML = '';
  container.classList.toggle('list-layout', linkDisplayMode === 'list');
  container.classList.toggle('card-layout', linkDisplayMode === 'card');

  if (linkDisplayMode === 'list') {
    groupsWithScore.forEach(({ groupId, name, items }) => {
      container.appendChild(createGroupElement(groupId, name, items));
    });
  } else {
    const containerWidth = container.offsetWidth;
    const colCount = Math.max(1, Math.floor(containerWidth / 300));
    const columns = Array.from({ length: colCount }, () => []);
    const columnHeights = Array(colCount).fill(0);
    groupsWithScore.forEach(({ groupId, name, items, size }) => {
      const minIndex = columnHeights.indexOf(Math.min(...columnHeights));
      columns[minIndex].push({ groupId, groupName: name, items });
      columnHeights[minIndex] += collapsedGroups.has(groupId) ? 2 : size + 2;
    });
    columns.forEach(columnGroups => {
      const column = document.createElement('div');
      column.className = 'masonry-col';
      columnGroups.forEach(({ groupId, groupName, items }) => {
        column.appendChild(createGroupElement(groupId, groupName, items));
      });
      container.appendChild(column);
    });
  }

  updateBatchToolbar();
}

function updateSidebarCounts() {
  document.getElementById('allBookmarksCount').textContent = String(bookmarks.length);
  document.getElementById('currentWindowCount').textContent = String(currentWindowTabs.length);
  document.getElementById('savedWindowsNavCount').textContent = String(savedWindows.length);
  document.getElementById('recentVisitsCount').textContent = String(recentVisits.length);
  document.getElementById('trashCount').textContent = String(bookmarkTrash.length + windowTrash.length);
}

function getVisibleSelectableLinks() {
  const keyword = document.getElementById('searchInput')?.value.trim().toLowerCase() || '';
  if (activeView === 'current') {
    return currentWindowTabs.filter(tab =>
      !keyword || tab.title.toLowerCase().includes(keyword) || tab.url.toLowerCase().includes(keyword)
    );
  }
  if (activeView === 'saved') {
    return getSavedWindows(keyword).flatMap(session =>
      session.tabs.filter(tab =>
        !keyword || tab.title.toLowerCase().includes(keyword) || tab.url.toLowerCase().includes(keyword)
      )
    );
  }
  if (activeView === 'recent') return getRecentVisits(keyword);
  return [];
}

function updateLinkSelectionActions() {
  const buttonIds = {
    current: ['selectAllCurrentTabs', 'saveSelectedCurrentTabs', 'removeSelectedCurrentTabs'],
    saved: ['selectAllSavedTabs', 'saveSelectedSavedTabs', 'removeSelectedSavedTabs'],
    recent: ['selectAllRecentLinks', 'saveSelectedRecentLinks', 'removeSelectedRecentLinks']
  };
  const ids = buttonIds[activeView];
  if (!ids) return;
  const links = getVisibleSelectableLinks();
  const canonicalUrls = [...new Set(links.map(link => dataApi.canonicalizeUrl(link.url)).filter(Boolean))];
  const selectedCount = canonicalUrls.filter(url => selectedLinkUrls.has(url)).length;
  const selectedLinks = links.filter(link => selectedLinkUrls.has(dataApi.canonicalizeUrl(link.url)));
  const savedCount = selectedLinks.filter(link => isBookmarkedUrl(link.url)).length;
  const unsavedCount = selectedLinks.length - savedCount;
  const selectButton = document.getElementById(ids[0]);
  const saveButton = document.getElementById(ids[1]);
  const removeButton = document.getElementById(ids[2]);
  selectButton.textContent = selectedCount > 0
    ? i18n('clearSelectionCount').replace('{count}', selectedCount)
    : i18n('selectAll');
  saveButton.textContent = unsavedCount > 0
    ? i18n('saveSelectedCount').replace('{count}', unsavedCount)
    : i18n('saveSelected');
  saveButton.disabled = unsavedCount === 0;
  removeButton.textContent = i18n('cancelSelectedBookmarksCount').replace('{count}', savedCount);
  removeButton.classList.toggle('is-hidden', savedCount === 0);
}

function toggleSelectAllVisible() {
  const canonicalUrls = [...new Set(
    getVisibleSelectableLinks()
      .map(link => dataApi.canonicalizeUrl(link.url))
      .filter(Boolean)
  )];
  const selectedCount = canonicalUrls.filter(url => selectedLinkUrls.has(url)).length;
  if (selectedCount > 0) {
    canonicalUrls.forEach(url => selectedLinkUrls.delete(url));
  } else {
    canonicalUrls.forEach(url => selectedLinkUrls.add(url));
  }
  render();
}

function removeSelectedBookmarks() {
  const selectedBookmarks = getSelectedLinks()
    .map(link => getBookmarkByUrl(link.url))
    .filter(Boolean);
  if (selectedBookmarks.length === 0) return;
  const ids = new Set(selectedBookmarks.map(bookmark => bookmark.id));
  const urls = selectedBookmarks.map(bookmark => bookmark.url);
  batchDeleteWithRecord(ids, urls, removed => {
    const removedIds = removed.map(item => item.id);
    selectedLinkUrls.clear();
    showTip(
      i18n('bookmarksRemoved').replace('{count}', removed.length),
      'success',
      i18n('undo'),
      () => restoreBookmarksFromTrash(removedIds)
    );
    render();
  });
}

function render() {
  const keyword = document.getElementById('searchInput')?.value.trim().toLowerCase() || '';
  updateSidebarCounts();
  document.getElementById('tagToolbar').style.display = 'none';
  document.querySelectorAll('.content-view').forEach(view => view.classList.add('is-hidden'));
  document.getElementById(`${activeView}View`).classList.remove('is-hidden');

  if (activeView === 'bookmarks') {
    renderBookmarksView(keyword);
  } else if (activeView === 'current') {
    renderCurrentWindow(keyword);
  } else if (activeView === 'saved') {
    renderSavedWindows(keyword);
  } else if (activeView === 'recent') {
    renderRecentVisits(keyword);
  } else if (activeView === 'trash') {
    renderTrash();
  }
  updateBatchToolbar();
}

function updateBatchToolbar() {
  const toolbar = document.getElementById('batchToolbar');
  const count = document.getElementById('selectedCount');
  
  if (batchMode && selectedIds.size > 0) {
    toolbar.classList.add('show');
    count.textContent = selectedIds.size;
  } else {
    toolbar.classList.remove('show');
  }
}

function getAllGroups() {
  const groupCount = {};
  bookmarks.forEach(b => {
    const gId = b.groupId || '';
    const gName = b.groupId ? getGroupName(b.groupId) : (b.group || i18n('ungrouped'));
    if (!groupCount[gId]) groupCount[gId] = { name: gName, count: 0 };
    groupCount[gId].count++;
  });
  return Object.entries(groupCount).sort((a, b) => b[1].count - a[1].count);
}

function getAllTagsWithCount() {
  const tagCount = {};
  bookmarks.forEach(b => {
    if (b.tags && Array.isArray(b.tags)) {
      b.tags.forEach(t => {
        tagCount[t] = (tagCount[t] || 0) + 1;
      });
    }
  });
  return Object.entries(tagCount).sort((a, b) => b[1] - a[1]);
}

function setupGroupDropdown() {
  const wrapper = document.getElementById('editGroupWrapper');
  const input = document.getElementById('editGroupInput');
  const dropdown = document.getElementById('groupDropdown');
  
  function getSelectedGroup() {
    const chip = wrapper.querySelector('.group-chip');
    return chip ? { groupId: chip.dataset.groupId || '', groupName: chip.dataset.value } : null;
  }
  
  function setGroupChip(groupName, groupId = '') {
    wrapper.querySelectorAll('.group-chip').forEach(el => el.remove());
    
    if (groupName) {
      const chip = document.createElement('span');
      chip.className = 'group-chip';
      chip.dataset.value = groupName;
      chip.dataset.groupId = groupId;
      chip.innerHTML = `<span class="group-chip-color" style="background: ${getGroupColor(groupName)}"></span>${groupName} <span class="tag-remove">×</span>`;
      chip.querySelector('.tag-remove').onclick = (e) => {
        e.stopPropagation();
        chip.remove();
        input.style.display = '';
        input.focus();
        setTimeout(() => showDropdown(false), 0);
      };
      wrapper.insertBefore(chip, input);
      input.value = '';
      input.style.display = 'none';
    } else {
      input.style.display = '';
    }
  }
  
  function showDropdown(filterByInput = false) {
    const groups = getAllGroups();
    let filtered = groups;
    
    if (filterByInput && input.value.trim()) {
      const currentValue = input.value.toLowerCase();
      filtered = groups.filter(([gId, { name }]) => 
        name.toLowerCase().includes(currentValue)
      );
    }
    
    if (filtered.length === 0) {
      const inputVal = input.value.trim();
      if (inputVal) {
        dropdown.innerHTML = `<div class="combo-dropdown-empty">${i18n('pressEnterToCreate').replace('{name}', inputVal)}</div>`;
        dropdown.classList.add('show');
      } else {
        dropdown.classList.remove('show');
      }
    } else {
      dropdown.innerHTML = filtered.map(([gId, { name, count }]) => `
        <div class="combo-dropdown-item" data-value="${name}" data-group-id="${gId}">
          <span class="item-icon" style="background: ${getGroupColor(name)}"></span>
          <span>${name}</span>
          <span class="item-count">${count}</span>
        </div>
      `).join('');
      dropdown.classList.add('show');
      
      dropdown.querySelectorAll('.combo-dropdown-item').forEach(item => {
        item.onclick = () => {
          setGroupChip(item.dataset.value, item.dataset.groupId);
          dropdown.classList.remove('show');
        };
      });
    }
  }
  
  input.onfocus = () => showDropdown(false);
  input.oninput = () => showDropdown(true);
  
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && input.value.trim()) {
      e.preventDefault();
      setGroupChip(input.value.trim());
      dropdown.classList.remove('show');
    }
    if (e.key === 'Backspace' && !input.value) {
      const chip = wrapper.querySelector('.group-chip');
      if (chip) {
        chip.remove();
        input.style.display = '';
      }
    }
  };
  
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#editGroupWrapper')) {
      dropdown.classList.remove('show');
    }
  });
  
  window.setGroupChip = setGroupChip;
  window.getSelectedGroup = getSelectedGroup;
}

function setupTagDropdown() {
  const input = document.getElementById('editTagInput');
  const dropdown = document.getElementById('tagDropdown');
  const wrapper = document.getElementById('editTagsWrapper');
  
  function getExistingTags() {
    const tags = [];
    wrapper.querySelectorAll('.tag-chip').forEach(chip => {
      const text = chip.textContent.replace('×', '').replace('#', '').trim();
      if (text) tags.push(text);
    });
    return tags;
  }
  
  function showDropdown() {
    const allTags = getAllTagsWithCount();
    const existingTags = getExistingTags();
    const currentValue = input.value.toLowerCase();
    
    const filtered = allTags.filter(([name]) => 
      !existingTags.includes(name) && name.toLowerCase().includes(currentValue)
    );
    
    if (filtered.length === 0) {
      const inputVal = input.value.trim();
      if (inputVal) {
        dropdown.innerHTML = `<div class="combo-dropdown-empty">${i18n('pressEnterToCreateTag').replace('{name}', inputVal)}</div>`;
        dropdown.classList.add('show');
      } else {
        dropdown.classList.remove('show');
      }
    } else {
      dropdown.innerHTML = filtered.map(([name, count]) => `
        <div class="combo-dropdown-item" data-value="${name}">
          <span>#${name}</span>
          <span class="item-count">${count}</span>
        </div>
      `).join('');
      dropdown.classList.add('show');
      
      dropdown.querySelectorAll('.combo-dropdown-item').forEach(item => {
        item.onclick = () => {
          addTagChip(item.dataset.value);
          input.value = '';
          dropdown.classList.remove('show');
          input.focus();
        };
      });
    }
  }
  
  function addTagChip(tagName) {
    const chip = document.createElement('span');
    chip.className = 'tag-chip';
    chip.innerHTML = `#${tagName} <span class="tag-remove">×</span>`;
    chip.querySelector('.tag-remove').onclick = () => chip.remove();
    wrapper.insertBefore(chip, input);
  }
  
  input.onfocus = showDropdown;
  input.oninput = showDropdown;
  
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && input.value.trim()) {
      e.preventDefault();
      addTagChip(input.value.trim());
      input.value = '';
      dropdown.classList.remove('show');
    }
  };
  
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.tag-input-wrapper')) {
      dropdown.classList.remove('show');
    }
  });
}

function openEditModal(bookmark) {
  editingBookmarkId = bookmark.id;
  
  document.getElementById('editTitle').value = bookmark.title || '';
  document.getElementById('editUrl').value = bookmark.url || '';
  document.getElementById('editNote').value = bookmark.note || '';
  
  const groupInput = document.getElementById('editGroupInput');
  groupInput.value = '';
  groupInput.style.display = '';
  document.getElementById('editGroupWrapper').querySelectorAll('.group-chip').forEach(el => el.remove());
  if (bookmark.group) {
    window.setGroupChip(bookmark.group, bookmark.groupId || '');
  }
  
  const wrapper = document.getElementById('editTagsWrapper');
  wrapper.querySelectorAll('.tag-chip').forEach(el => el.remove());
  
  const input = document.getElementById('editTagInput');
  if (bookmark.tags && bookmark.tags.length > 0) {
    bookmark.tags.forEach(tag => {
      const chip = document.createElement('span');
      chip.className = 'tag-chip';
      chip.innerHTML = `#${tag} <span class="tag-remove">×</span>`;
      chip.querySelector('.tag-remove').onclick = () => chip.remove();
      wrapper.insertBefore(chip, input);
    });
  }
  
  document.getElementById('editModal').classList.add('show');
}

function closeEditModal() {
  document.getElementById('editModal').classList.remove('show');
  editingBookmarkId = null;
}

function saveEditModal() {
  const bookmark = bookmarks.find(b => b.id === editingBookmarkId);
  if (!bookmark) return;
  
  bookmark.title = document.getElementById('editTitle').value.trim();
  
  const selectedGroup = window.getSelectedGroup();
  const groupInputValue = document.getElementById('editGroupInput').value.trim();
  if (selectedGroup) {
    bookmark.groupId = selectedGroup.groupId;
    bookmark.group = selectedGroup.groupName;
  } else if (groupInputValue) {
    const g = ensureGroup(groupInputValue);
    bookmark.groupId = g.id;
    bookmark.group = g.name;
  } else {
    bookmark.groupId = '';
    bookmark.group = i18n('ungrouped');
  }
  
  bookmark.note = document.getElementById('editNote').value.trim();
  bookmark.lastActiveAt = Date.now();
  bookmark.updatedAt = Date.now();
  
  const tags = [];
  document.getElementById('editTagsWrapper').querySelectorAll('.tag-chip').forEach(chip => {
    const text = chip.textContent.replace('×', '').replace('#', '').trim();
    if (text) tags.push(text);
  });
  
  const inputValue = document.getElementById('editTagInput').value.trim();
  if (inputValue) {
    tags.push(inputValue);
  }
  
  bookmark.tags = tags;
  
  saveBookmarks(() => {
    showTip(i18n('saved'));
    closeEditModal();
    render();
  });
}

function setupTagInput(wrapperId, inputId) {
  const wrapper = document.getElementById(wrapperId);
  const input = document.getElementById(inputId);
  
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && input.value.trim()) {
      e.preventDefault();
      const tag = input.value.trim();
      const chip = document.createElement('span');
      chip.className = 'tag-chip';
      chip.innerHTML = `#${tag} <span class="tag-remove">×</span>`;
      chip.querySelector('.tag-remove').onclick = () => chip.remove();
      wrapper.insertBefore(chip, input);
      input.value = '';
    }
    
    if (e.key === 'Backspace' && !input.value) {
      const chips = wrapper.querySelectorAll('.tag-chip');
      if (chips.length > 0) {
        chips[chips.length - 1].remove();
      }
    }
  };
}

function openMoveModal() {
  const wrapper = document.getElementById('moveGroupWrapper');
  const input = document.getElementById('moveGroupInput');
  
  wrapper.querySelectorAll('.group-chip').forEach(el => el.remove());
  input.value = '';
  input.style.display = '';
  
  document.getElementById('moveModal').classList.add('show');
  input.focus();
}

function closeMoveModal() {
  document.getElementById('moveModal').classList.remove('show');
}

function confirmMove() {
  const wrapper = document.getElementById('moveGroupWrapper');
  const chip = wrapper.querySelector('.group-chip');
  const inputValue = document.getElementById('moveGroupInput').value.trim();
  let newGroupId = chip ? chip.dataset.groupId : '';
  const newGroupName = chip ? chip.dataset.value : inputValue;
  
  if (!newGroupName) {
    showTip(i18n('pleaseSelectGroup'), 'error');
    return;
  }
  
  if (!newGroupId) {
    const g = ensureGroup(newGroupName);
    newGroupId = g.id;
  }
  const now = Date.now();
  bookmarks.forEach(b => {
    if (selectedIds.has(b.id)) {
      b.groupId = newGroupId;
      b.group = newGroupName;
      b.updatedAt = now;
    }
  });
  
  saveBookmarks(() => {
    showTip(i18n('moved'));
    selectedIds.clear();
    closeMoveModal();
    render();
  });
}

function setupMoveGroupDropdown() {
  const wrapper = document.getElementById('moveGroupWrapper');
  const input = document.getElementById('moveGroupInput');
  const dropdown = document.getElementById('moveGroupDropdown');
  
  function setMoveGroupChip(groupName, groupId = '') {
    wrapper.querySelectorAll('.group-chip').forEach(el => el.remove());
    
    if (groupName) {
      const chip = document.createElement('span');
      chip.className = 'group-chip';
      chip.dataset.value = groupName;
      chip.dataset.groupId = groupId;
      chip.innerHTML = `<span class="group-chip-color" style="background: ${getGroupColor(groupName)}"></span>${groupName} <span class="tag-remove">×</span>`;
      chip.querySelector('.tag-remove').onclick = () => {
        chip.remove();
        input.style.display = '';
        input.focus();
      };
      wrapper.insertBefore(chip, input);
      input.value = '';
      input.style.display = 'none';
    } else {
      input.style.display = '';
    }
  }
  
  function showDropdown(filterByInput = false) {
    const groups = getAllGroups();
    let filtered = groups;
    
    if (filterByInput && input.value.trim()) {
      const currentValue = input.value.toLowerCase();
      filtered = groups.filter(([gId, { name }]) => 
        name.toLowerCase().includes(currentValue)
      );
    }
    
    if (filtered.length === 0) {
      const inputVal = input.value.trim();
      if (inputVal) {
        dropdown.innerHTML = `<div class="combo-dropdown-empty">${i18n('pressEnterToCreate').replace('{name}', inputVal)}</div>`;
        dropdown.classList.add('show');
      } else {
        dropdown.classList.remove('show');
      }
    } else {
      dropdown.innerHTML = filtered.map(([gId, { name, count }]) => `
        <div class="combo-dropdown-item" data-value="${name}" data-group-id="${gId}">
          <span class="item-icon" style="background: ${getGroupColor(name)}"></span>
          <span>${name}</span>
          <span class="item-count">${count}</span>
        </div>
      `).join('');
      dropdown.classList.add('show');
      
      dropdown.querySelectorAll('.combo-dropdown-item').forEach(item => {
        item.onclick = () => {
          setMoveGroupChip(item.dataset.value, item.dataset.groupId);
          dropdown.classList.remove('show');
        };
      });
    }
  }
  
  input.onfocus = () => showDropdown(false);
  input.oninput = () => showDropdown(true);
  
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && input.value.trim()) {
      e.preventDefault();
      setMoveGroupChip(input.value.trim());
      dropdown.classList.remove('show');
    }
    if (e.key === 'Backspace' && !input.value) {
      const chip = wrapper.querySelector('.group-chip');
      if (chip) {
        chip.remove();
        input.style.display = '';
      }
    }
  };
  
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#moveGroupWrapper')) {
      dropdown.classList.remove('show');
    }
  });
}

function openTagModal() {
  const wrapper = document.getElementById('batchTagsWrapper');
  wrapper.querySelectorAll('.tag-chip').forEach(el => el.remove());
  document.getElementById('batchTagInput').value = '';
  document.getElementById('tagModal').classList.add('show');
  document.getElementById('batchTagInput').focus();
}

function closeTagModal() {
  document.getElementById('tagModal').classList.remove('show');
}

function confirmBatchTag() {
  const tags = [];
  document.getElementById('batchTagsWrapper').querySelectorAll('.tag-chip').forEach(chip => {
    const text = chip.textContent.replace('×', '').replace('#', '').trim();
    if (text) tags.push(text);
  });
  
  const inputValue = document.getElementById('batchTagInput').value.trim();
  if (inputValue) {
    tags.push(inputValue);
  }
  
  if (tags.length === 0) {
    showTip(i18n('pleaseEnterTag'), 'error');
    return;
  }
  
  bookmarks.forEach(b => {
    if (selectedIds.has(b.id)) {
      b.tags = [...new Set([...(b.tags || []), ...tags])];
    }
  });
  
  saveBookmarks(() => {
    showTip(i18n('tagsAdded'));
    selectedIds.clear();
    closeTagModal();
    render();
  });
}

function setupBatchTagDropdown() {
  const wrapper = document.getElementById('batchTagsWrapper');
  const input = document.getElementById('batchTagInput');
  const dropdown = document.getElementById('batchTagDropdown');
  
  function getExistingTags() {
    const tags = [];
    wrapper.querySelectorAll('.tag-chip').forEach(chip => {
      const text = chip.textContent.replace('×', '').replace('#', '').trim();
      if (text) tags.push(text);
    });
    return tags;
  }
  
  function addBatchTagChip(tagName) {
    const chip = document.createElement('span');
    chip.className = 'tag-chip';
    chip.innerHTML = `#${tagName} <span class="tag-remove">×</span>`;
    chip.querySelector('.tag-remove').onclick = () => chip.remove();
    wrapper.insertBefore(chip, input);
  }
  
  function showDropdown() {
    const allTags = getAllTagsWithCount();
    const existingTags = getExistingTags();
    const currentValue = input.value.toLowerCase();
    
    const filtered = allTags.filter(([name]) => 
      !existingTags.includes(name) && name.toLowerCase().includes(currentValue)
    );
    
    if (filtered.length === 0) {
      const inputVal = input.value.trim();
      if (inputVal) {
        dropdown.innerHTML = `<div class="combo-dropdown-empty">${i18n('pressEnterToCreateTag').replace('{name}', inputVal)}</div>`;
        dropdown.classList.add('show');
      } else {
        dropdown.classList.remove('show');
      }
    } else {
      dropdown.innerHTML = filtered.map(([name, count]) => `
        <div class="combo-dropdown-item" data-value="${name}">
          <span>#${name}</span>
          <span class="item-count">${count}</span>
        </div>
      `).join('');
      dropdown.classList.add('show');
      
      dropdown.querySelectorAll('.combo-dropdown-item').forEach(item => {
        item.onclick = () => {
          addBatchTagChip(item.dataset.value);
          input.value = '';
          dropdown.classList.remove('show');
          input.focus();
        };
      });
    }
  }
  
  input.onfocus = showDropdown;
  input.oninput = showDropdown;
  
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && input.value.trim()) {
      e.preventDefault();
      addBatchTagChip(input.value.trim());
      input.value = '';
      dropdown.classList.remove('show');
    }
  };
  
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#batchTagsWrapper')) {
      dropdown.classList.remove('show');
    }
  });
}

function batchDelete() {
  const deletedUrls = bookmarks.filter(b => selectedIds.has(b.id)).map(b => b.url);
  skipGroupReorder = true;
  batchDeleteWithRecord(selectedIds, deletedUrls, (removed) => {
    const removedIds = removed.map(item => item.id);
    showTip(
      i18n('deleted'),
      'success',
      i18n('undo'),
      () => restoreBookmarksFromTrash(removedIds)
    );
    selectedIds.clear();
    render();
    setTimeout(() => { skipGroupReorder = false; }, 3000);
  });
}

function exportBookmarks() {
  const blob = new Blob([JSON.stringify(bookmarks, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'quickmark_bookmarks.json';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}

function importBookmarks() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const imported = JSON.parse(evt.target.result);
        if (!Array.isArray(imported)) throw new Error('格式错误');
        
        const urlSet = new Set(bookmarks.map(b => b.url));
        let addedCount = 0;
        
        imported.forEach(b => {
          if (!urlSet.has(b.url)) {
            bookmarks.push(b);
            urlSet.add(b.url);
            addedCount++;
          }
        });
        
        saveBookmarks(() => {
          showTip(i18n('importSuccess').replace('{count}', addedCount));
          render();
        });
      } catch {
        showTip(i18n('importFailed'), 'error');
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

function setupSearch() {
  const input = document.getElementById('searchInput');
  let timer = null;
  
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      selectedSearchResultIndex = -1;
      render();
    }, 150);
  });
  
  input.addEventListener('keydown', (e) => {
    if (!input.value.trim()) return;
    
    if (activeView !== 'bookmarks') return;
    const container = document.getElementById('masonry');
    const cards = container.querySelectorAll('.bookmark-card');
    if (cards.length === 0) return;
    
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectedSearchResultIndex = Math.min(selectedSearchResultIndex + 1, cards.length - 1);
      updateSearchSelection(cards);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectedSearchResultIndex = Math.max(selectedSearchResultIndex - 1, 0);
      updateSearchSelection(cards);
    } else if (e.key === 'Enter') {
      if (selectedSearchResultIndex >= 0) {
        e.preventDefault();
        cards[selectedSearchResultIndex].click();
      }
    }
  });
  
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      if (!isSearchAvailable()) setActiveView('bookmarks');
      input.focus();
      input.select();
    }
    
    if (e.key === 'Escape') {
      if (document.activeElement === input && input.value) {
        input.value = '';
        selectedSearchResultIndex = -1;
        render();
      } else if (isSearchAvailable()) {
        input.focus();
      }
    }
    
    if (e.key === '/' && document.activeElement !== input) {
      e.preventDefault();
      if (!isSearchAvailable()) setActiveView('bookmarks');
      input.focus();
    }
  });
}

function updateSearchSelection(cards) {
  cards.forEach((card, index) => {
    if (index === selectedSearchResultIndex) {
      card.classList.add('keyboard-focused');
      card.scrollIntoView({ block: 'nearest' });
    } else {
      card.classList.remove('keyboard-focused');
    }
  });
}

function renderSearchResults(results, keyword) {
  const container = document.getElementById('masonry');
  const emptyState = document.getElementById('emptyState');
  
  emptyState.style.display = 'none';
  container.innerHTML = '';
  
  if (results.length === 0) {
    container.innerHTML = `
      <div class="search-results-list">
        <div class="empty-state">
          <div class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/></svg>
          </div>
          <div class="empty-title">${i18n('noMatchingBookmarks')}</div>
          <div class="empty-desc">${i18n('tryOtherKeywords')}</div>
        </div>
      </div>
    `;
    return;
  }

  const list = document.createElement('div');
  list.className = 'search-results-list';
  
  const group = document.createElement('div');
  group.className = 'group search-results-group';
  group.innerHTML = `
    <div class="group-header">
      <div class="group-title-wrapper">
        <div class="group-color" style="background: var(--primary)"></div>
        <span class="group-title">${i18n('searchResults')}</span>
        <span class="group-count">${results.length}</span>
      </div>
    </div>
    <div class="bookmark-list"></div>
  `;
  
  const bookmarkList = group.querySelector('.bookmark-list');
  results.forEach(b => bookmarkList.appendChild(createBookmarkCard(b, keyword)));
  
  list.appendChild(group);
  container.appendChild(list);
}

function goHome() {
  const input = document.getElementById('searchInput');
  if (input) {
    input.value = '';
    input.blur();
  }

  activeTagFilter = null;
  selectedSearchResultIndex = -1;
  selectedIds.clear();
  selectedLinkUrls.clear();
  batchMode = false;
  activeView = 'bookmarks';
  updateSearchAvailability();
  document.getElementById('batchBtn')?.classList.remove('primary', 'is-hidden');
  document.querySelectorAll('.side-nav-item').forEach(item => {
    const isActive = item.dataset.view === activeView;
    item.classList.toggle('active', isActive);
    item.toggleAttribute('aria-current', isActive);
  });
  document.querySelectorAll('.modal-overlay.show').forEach(overlay => {
    overlay.classList.remove('show');
  });

  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setupHomeNavigation() {
  const logo = document.getElementById('homeLogo');
  if (!logo) return;

  logo.onclick = goHome;
  logo.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      goHome();
    }
  };
}

function setupSort() {
  document.querySelectorAll('[data-history-sort]').forEach(button => {
    button.onclick = () => {
      historySortMode = button.dataset.historySort === 'most' ? 'most' : 'recent';
      chrome.storage.local.set({ historySortMode }, render);
    };
  });
}

function setupBatchMode() {
  document.getElementById('batchBtn').onclick = () => {
    batchMode = !batchMode;
    document.getElementById('batchBtn').classList.toggle('primary', batchMode);
    
    if (!batchMode) {
      selectedIds.clear();
    }
    render();
  };
  
  document.getElementById('batchMove').onclick = openMoveModal;
  document.getElementById('batchTag').onclick = openTagModal;
  document.getElementById('batchDelete').onclick = batchDelete;
  document.getElementById('batchCancel').onclick = () => {
    batchMode = false;
    selectedIds.clear();
    document.getElementById('batchBtn').classList.remove('primary');
    render();
  };
}

function setupSavedWindows() {
  document.getElementById('saveWindowBtn').onclick = saveCurrentWindow;
}

function setupSidebarCollapse() {
  const button = document.getElementById('sidebarCollapseBtn');
  button.onclick = () => {
    applySidebarCollapsed(!isSidebarCollapsed);
    chrome.storage.local.set({ sidebarCollapsed: isSidebarCollapsed });
  };
}

function closeMobileNavigation() {
  document.body.classList.remove('nav-open');
  document.getElementById('mobileNavToggle').setAttribute('aria-expanded', 'false');
}

function isSearchAvailable(view = activeView) {
  return !['trash', 'settings'].includes(view);
}

function updateSearchAvailability() {
  const searchContainer = document.querySelector('.header-center');
  const searchInput = document.getElementById('searchInput');
  const isAvailable = isSearchAvailable();
  searchContainer.classList.toggle('is-hidden', !isAvailable);
  searchInput.disabled = !isAvailable;
  searchInput.setAttribute('aria-hidden', String(!isAvailable));
}

function setActiveView(view) {
  if (!['bookmarks', 'current', 'saved', 'recent', 'trash', 'settings'].includes(view)) return;
  activeView = view;
  selectedLinkUrls.clear();
  selectedSearchResultIndex = -1;
  const searchInput = document.getElementById('searchInput');
  searchInput.value = '';
  updateSearchAvailability();
  batchMode = view === 'bookmarks' ? batchMode : false;
  if (!batchMode) selectedIds.clear();
  const batchButton = document.getElementById('batchBtn');
  batchButton.classList.toggle('primary', batchMode);
  batchButton.classList.toggle('is-hidden', view !== 'bookmarks');
  document.querySelectorAll('.side-nav-item').forEach(item => {
    const isActive = item.dataset.view === view;
    item.classList.toggle('active', isActive);
    item.toggleAttribute('aria-current', isActive);
  });
  closeMobileNavigation();
  render();
  window.scrollTo({ top: 0 });
}

function setupViewNavigation() {
  document.querySelectorAll('.side-nav-item[data-view]').forEach(item => {
    item.onclick = () => {
      const view = item.dataset.view;
      if (view === 'recent') refreshBrowsingHistory();
      setActiveView(view);
    };
  });
  document.getElementById('mobileNavToggle').addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    const isOpen = document.body.classList.toggle('nav-open');
    document.getElementById('mobileNavToggle').setAttribute('aria-expanded', String(isOpen));
  }, true);
  document.getElementById('mobileNavBackdrop').onclick = event => {
    event.stopPropagation();
    closeMobileNavigation();
  };
}

async function setupEmbeddedSettings() {
  try {
    await window.QuickMarkSettings.mount(
      document.getElementById('embeddedSettingsRoot'),
      { standalone: false }
    );
  } catch (error) {
    console.error('Failed to load settings:', error);
  }
}

function setupLinkSelection() {
  [
    'selectAllCurrentTabs',
    'selectAllSavedTabs',
    'selectAllRecentLinks'
  ].forEach(id => {
    document.getElementById(id).onclick = toggleSelectAllVisible;
  });
  [
    'saveSelectedCurrentTabs',
    'saveSelectedSavedTabs',
    'saveSelectedRecentLinks'
  ].forEach(id => {
    document.getElementById(id).onclick = () => {
      saveLinksAsBookmarks(getSelectedLinks().filter(link => !isBookmarkedUrl(link.url)));
    };
  });
  [
    'removeSelectedCurrentTabs',
    'removeSelectedSavedTabs',
    'removeSelectedRecentLinks'
  ].forEach(id => {
    document.getElementById(id).onclick = removeSelectedBookmarks;
  });
  document.getElementById('emptyTrashBtn').onclick = emptyTrash;
}

function setupGlobalCollapse() {
  const groupToggleBtn = document.getElementById('groupToggleBtn');
  if (!groupToggleBtn) return;

  groupToggleBtn.onclick = () => {
    if (groupToggleBtn.dataset.action === 'expand') {
      collapsedGroups.clear();
    } else {
      const { groupsWithScore } = groupBookmarks();
      groupsWithScore.forEach(g => collapsedGroups.add(g.groupId));
    }
    saveBookmarks(render);
  };
}

function updateGroupToggleButton() {
  const button = document.getElementById('groupToggleBtn');
  if (!button) return;

  const { groupsWithScore } = groupBookmarks();
  const hasGroups = groupsWithScore.length > 0;
  const areAllCollapsed = hasGroups &&
    groupsWithScore.every(group => collapsedGroups.has(group.groupId));
  const action = areAllCollapsed ? 'expand' : 'collapse';
  const translationKey = action === 'expand' ? 'expandAll' : 'collapseAll';
  const text = i18n(translationKey);

  button.dataset.action = action;
  button.disabled = !hasGroups;
  button.setAttribute('data-i18n-title', translationKey);
  button.setAttribute('aria-label', text);
  button.setAttribute('title', text);
  button.setAttribute('data-tooltip', text);
  button.querySelector('svg').innerHTML =
    action === 'expand' ? EXPAND_ALL_ICON : COLLAPSE_ALL_ICON;
  button.querySelector('span').textContent = text;
}

function setupModals() {
  document.getElementById('closeEditModal').onclick = closeEditModal;
  document.getElementById('cancelEdit').onclick = closeEditModal;
  document.getElementById('saveEdit').onclick = saveEditModal;
  
  document.getElementById('closeMoveModal').onclick = closeMoveModal;
  document.getElementById('cancelMove').onclick = closeMoveModal;
  document.getElementById('confirmMove').onclick = confirmMove;
  
  document.getElementById('closeTagModal').onclick = closeTagModal;
  document.getElementById('cancelTag').onclick = closeTagModal;
  document.getElementById('confirmTag').onclick = confirmBatchTag;
  
  setupGroupDropdown();
  setupTagDropdown();
  setupMoveGroupDropdown();
  setupBatchTagDropdown();
  
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.onclick = (e) => {
      if (e.target === overlay) {
        overlay.classList.remove('show');
      }
    };
  });
}

function setupI18n() {
  const batchBtn = document.getElementById('batchBtn');
  const settingsBtn = document.getElementById('settingsBtn');
  const loginBtn = document.getElementById('loginBtn');
  const searchInput = document.getElementById('searchInput');

  if (batchBtn) batchBtn.title = i18n('batchMode');
  if (settingsBtn) settingsBtn.title = i18n('settings');
  if (loginBtn) loginBtn.title = i18n('login');
  if (searchInput) searchInput.placeholder = i18n('searchPlaceholder');
  applySidebarCollapsed(isSidebarCollapsed);
}

async function init() {
  await loadMessages();
  
  loadBookmarks(() => {
    applyI18n();
    setupI18n();
    setupAuth();
    setupSearch();
    setupSort();
    setupBatchMode();
    setupSavedWindows();
    setupSidebarCollapse();
    setupViewNavigation();
    setupLinkSelection();
    setupModals();
    setupGlobalCollapse();
    setupHomeNavigation();
    setupEmbeddedSettings();
    updateSearchAvailability();
    loadCurrentWindowTabs().then(render);
    
    document.body.addEventListener('click', (e) => {
      const input = document.getElementById('searchInput');
      if (isSearchAvailable() &&
          !input.contains(e.target) &&
          !e.target.closest('.bookmark-card') && 
          !e.target.closest('.header-btn') && 
          !e.target.closest('.sort-select') &&
          !e.target.closest('.tag-chip') &&
          !e.target.closest('.modal') &&
          !e.target.closest('.settings-view') &&
          !e.target.closest('button') &&
          !e.target.closest('input') &&
          !e.target.closest('select')) {
        input.focus();
      }
    }, true);
    
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      let shouldRender = false;

      if (area === 'local' && changes.theme) {
        applyTheme(changes.theme.newValue);
      }
      if (changes.linkDisplayMode) {
        applyLinkDisplayMode(changes.linkDisplayMode.newValue);
        shouldRender = true;
      }
      if (changes.sortMode) {
        currentSort = changes.sortMode.newValue || 'recent';
        shouldRender = true;
      }
      if (changes.bookmarks) {
        bookmarks = (changes.bookmarks.newValue || [])
          .map(item => dataApi.normalizeBookmark(item))
          .filter(Boolean);
        shouldRender = true;
      }
      if (changes.groups) {
        groups = changes.groups.newValue || [];
        shouldRender = true;
      }
      if (changes.groupOrder) {
        groupOrder = changes.groupOrder.newValue || [];
        shouldRender = true;
      }
      if (changes.pinnedGroups) {
        pinnedGroups = changes.pinnedGroups.newValue || [];
        shouldRender = true;
      }
      if (changes.collapsedGroups) {
        collapsedGroups = new Set(changes.collapsedGroups.newValue || []);
        shouldRender = true;
      }
      if (changes.savedWindows) {
        savedWindows = (changes.savedWindows.newValue || [])
          .map(item => dataApi.normalizeSession(item))
          .filter(Boolean);
        shouldRender = true;
      }
      if (changes.windowTrash) {
        windowTrash = (changes.windowTrash.newValue || [])
          .map(item => dataApi.normalizeSession(item))
          .filter(Boolean);
        shouldRender = true;
      }
      if (changes.bookmarkTrash) {
        bookmarkTrash = changes.bookmarkTrash.newValue || [];
        shouldRender = true;
      }
      if (changes.recentVisits) {
        recentVisits = (changes.recentVisits.newValue || [])
          .map(item => dataApi.normalizeRecentVisit(item))
          .filter(Boolean);
        shouldRender = true;
      }
      if (changes.sidebarCollapsed) {
        applySidebarCollapsed(changes.sidebarCollapsed.newValue);
      }
      if (shouldRender) {
        render();
      }
    });
    
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      chrome.storage.local.get({ theme: 'light' }, (data) => {
        if (data.theme === 'auto') {
          applyTheme('auto');
        }
      });
    });

    document.addEventListener('quickmark:language-changed', event => {
      currentLang = event.detail?.lang || 'auto';
      applyI18n();
      setupI18n();
      render();
    });
  });
}

async function setupAuth() {
  const loginBtn = document.getElementById('loginBtn');
  const userMenu = document.getElementById('userMenu');
  const userAvatar = document.getElementById('userAvatar');
  const userName = document.getElementById('userName');
  const userEmail = document.getElementById('userEmail');
  const sideNavUserName = document.getElementById('sideNavUserName');
  const sideNavUserButton = document.getElementById('sideNavUserButton');
  const logoutBtn = document.getElementById('logoutBtn');
  const loginLabel = loginBtn.querySelector('.side-nav-label');
  
  const user = await window.FirebaseAuth.init();
  
  function updateUI(user) {
    if (user) {
      loginBtn.classList.add('is-hidden');
      userMenu.classList.remove('is-hidden');
      userAvatar.src = user.photoURL || 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%236366f1"><circle cx="12" cy="8" r="4"/><path d="M12 14c-6 0-8 3-8 6v2h16v-2c0-3-2-6-8-6z"/></svg>';
      userName.textContent = user.displayName || user.email?.split('@')[0];
      userEmail.textContent = user.email;
      sideNavUserName.textContent = user.displayName || user.email?.split('@')[0];
      sideNavUserButton.setAttribute(
        'aria-label',
        user.displayName || user.email?.split('@')[0] || user.email || i18n('login')
      );
    } else {
      loginBtn.classList.remove('is-hidden');
      userMenu.classList.add('is-hidden');
      userMenu.classList.remove('open');
    }
  }
  
  updateUI(user);
  
  loginBtn.onclick = async () => {
    try {
      loginBtn.disabled = true;
      loginLabel.textContent = i18n('loggingIn');
      const user = await window.FirebaseAuth.signInWithGoogle();
      updateUI(user);
      await checkAndAutoSync();
    } catch (err) {
      console.error('Login failed:', err);
      alert(i18n('loginFailed') + ': ' + err.message);
    } finally {
      loginBtn.disabled = false;
      loginLabel.textContent = i18n('login');
    }
  };

  sideNavUserButton.onclick = (event) => {
    event.stopPropagation();
    userMenu.classList.toggle('open');
  };
  document.addEventListener('click', event => {
    if (!userMenu.contains(event.target)) {
      userMenu.classList.remove('open');
    }
  });
  
  logoutBtn.onclick = async () => {
    await window.FirebaseAuth.signOut();
    updateUI(null);
  };
  
  if (user) {
    await checkAndAutoSync();
  }
}

async function checkAndAutoSync() {
  try {
    const shouldSync = await window.FirebaseAuth.shouldAutoSync();
    if (shouldSync) {
      await performManualSync();
    }
  } catch (err) {
    console.error('Auto sync check failed:', err);
  }
}

async function performManualSync() {
  try {
    await window.FirebaseAuth.performSync();
    
    loadBookmarks(() => {
      render();
    });
  } catch (err) {
    console.error('Sync failed:', err);
  }
}

window.addEventListener('resize', () => {
  clearTimeout(window.resizeTimer);
  window.resizeTimer = setTimeout(render, 200);
});

document.addEventListener('DOMContentLoaded', init);
