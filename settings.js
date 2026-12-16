(() => {
const dataApi = window.QuickMarkData;

let currentLang = 'auto';
let currentTheme = 'light';
let isStandalone = false;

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
  if (isStandalone) {
    document.title = `QuickMark - ${i18n('settings')}`;
  }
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
  
  document.querySelectorAll('.theme-option').forEach(btn => {
    const isActive = btn.dataset.theme === theme;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });
}

function showToast(message, type = '') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = 'toast show ' + type;
  
  setTimeout(() => {
    toast.classList.remove('show');
  }, 2000);
}

function loadSettings() {
  chrome.storage.local.get({
    lang: 'auto',
    theme: 'light',
    linkDisplayMode: 'card',
    sortMode: 'recent'
  }, (data) => {
    currentLang = data.lang;
    currentTheme = data.theme;
    
    document.getElementById('langSelect').value = data.lang;
    document.getElementById('linkDisplayMode').value =
      ['card', 'list'].includes(data.linkDisplayMode) ? data.linkDisplayMode : 'card';
    document.getElementById('defaultSort').value = data.sortMode;
    
    applyTheme(data.theme);
    applyI18n();
  });
}

function saveSettings(key, value) {
  chrome.storage.local.set({ [key]: value }, () => {
    showToast(i18n('saved'), 'success');
  });
}

function exportBookmarks() {
  chrome.storage.local.get({ bookmarks: [], groups: [], groupOrder: [], pinnedGroups: [], savedWindows: [], windowTrash: [], bookmarkTrash: [] }, (data) => {
    const exportData = {
      version: 3,
      bookmarks: data.bookmarks,
      groups: data.groups || [],
      groupOrder: data.groupOrder,
      pinnedGroups: data.pinnedGroups || [],
      savedWindows: data.savedWindows || [],
      windowTrash: data.windowTrash || [],
      bookmarkTrash: data.bookmarkTrash || [],
      exportedAt: new Date().toISOString()
    };
    
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quickmark-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    
    showToast(i18n('exportSuccess'), 'success');
  });
}

function importBookmarks() {
  document.getElementById('importFile').click();
}

function handleImport(e) {
  const file = e.target.files[0];
  if (!file) return;
  
  const reader = new FileReader();
  reader.onload = (event) => {
    try {
      const parsed = JSON.parse(event.target.result);
      
      let importedBookmarks = [];
      let importedGroups = [];
      let groupOrder = [];
      let pinnedGroups = [];
      let importedSavedWindows = [];
      
      if (Array.isArray(parsed)) {
        importedBookmarks = parsed;
      } else if (parsed.bookmarks && Array.isArray(parsed.bookmarks)) {
        importedBookmarks = parsed.bookmarks;
        importedGroups = parsed.groups || [];
        groupOrder = parsed.groupOrder || [];
        pinnedGroups = parsed.pinnedGroups || [];
        importedSavedWindows = parsed.savedWindows || [];
      } else {
        throw new Error('Invalid format');
      }
      
      if (importedBookmarks.length === 0) {
        throw new Error('No bookmarks found');
      }
      
      chrome.storage.local.get({ bookmarks: [], groups: [], groupOrder: [], pinnedGroups: [], savedWindows: [] }, (existing) => {
        const existingUrls = new Set(
          existing.bookmarks.map(b => b.canonicalUrl || dataApi.canonicalizeUrl(b.url))
        );
        const existingGroupIds = new Set((existing.groups || []).map(g => g.id));
        
        let newBookmarks = importedBookmarks.filter(b => {
          const canonicalUrl = dataApi.canonicalizeUrl(b.url);
          return canonicalUrl && !existingUrls.has(canonicalUrl);
        });
        
        const localGroups = [...(existing.groups || [])];
        
        if (importedGroups.length > 0) {
          importedGroups.forEach(g => {
            if (g.id && !existingGroupIds.has(g.id)) {
              localGroups.push(g);
            }
          });
        }
        
        newBookmarks = migrateBookmarks(newBookmarks, localGroups);
        
        const merged = [...existing.bookmarks, ...newBookmarks];
        const mergedGroupOrder = groupOrder.length > 0 ? groupOrder : existing.groupOrder;
        const mergedPinnedGroups = pinnedGroups.length > 0 ? pinnedGroups : (existing.pinnedGroups || []);
        const mergedSavedWindows = dataApi.mergeSessions(
          existing.savedWindows || [],
          importedSavedWindows
        );
        
        chrome.storage.local.set({ 
          bookmarks: merged,
          groups: localGroups,
          groupOrder: mergedGroupOrder,
          pinnedGroups: mergedPinnedGroups,
          savedWindows: mergedSavedWindows
        }, () => {
          showToast(i18n('importSuccess').replace('{count}', newBookmarks.length), 'success');
        });
      });
    } catch (err) {
      console.error('Import error:', err);
      showToast(i18n('importFailed'), 'error');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

function generateGroupId() {
  return 'grp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
}

function migrateBookmarks(bookmarkList, groupList) {
  return bookmarkList.map(b => {
    if (b.groupId) return b;
    const groupName = b.group || '';
    if (!groupName) return b;
    let group = groupList.find(g => g.name === groupName);
    if (!group) {
      group = { id: generateGroupId(), name: groupName, updatedAt: Date.now() };
      groupList.push(group);
    }
    return { ...b, groupId: group.id };
  });
}

async function clearAllData() {
  if (confirm(i18n('confirmClearAll'))) {
    try {
      const user = await window.FirebaseAuth.getCurrentUser();
      
      if (user) {
        const response = await chrome.runtime.sendMessage({ action: 'firebase_clearCloud' });
        if (response.error) {
          console.warn('Cloud clear failed:', response.error);
        }
      }
      
      chrome.storage.local.remove([
        'bookmarks',
        'groups',
        'groupOrder',
        'pinnedGroups',
        'deletedUrls',
        'savedWindows',
        'windowTrash',
        'bookmarkTrash',
        'recentVisits',
        'historySortMode',
        'linkDisplayMode',
        'sortMode',
        'theme',
        'language',
        'lastSyncTime'
      ], () => {
        showToast(i18n('dataCleared'), 'success');
        setTimeout(() => location.reload(), 1000);
      });
    } catch (err) {
      showToast(i18n('clearFailed') + ': ' + err.message, 'error');
    }
  }
}

async function init(options = {}) {
  isStandalone = Boolean(options.standalone);
  await loadMessages();
  loadSettings();
  
  const manifest = chrome.runtime.getManifest();
  document.getElementById('versionText').textContent = 'v' + manifest.version;
  
  document.getElementById('themeSelector').addEventListener('click', (e) => {
    const btn = e.target.closest('.theme-option');
    if (!btn) return;
    
    const theme = btn.dataset.theme;
    currentTheme = theme;
    applyTheme(theme);
    saveSettings('theme', theme);
  });
  
  document.getElementById('langSelect').addEventListener('change', (e) => {
    currentLang = e.target.value;
    saveSettings('lang', currentLang);
    applyI18n();
    document.dispatchEvent(new CustomEvent('quickmark:language-changed', {
      detail: { lang: currentLang }
    }));
  });
  
  document.getElementById('defaultSort').addEventListener('change', (e) => {
    saveSettings('sortMode', e.target.value);
  });

  document.getElementById('linkDisplayMode').addEventListener('change', (e) => {
    saveSettings('linkDisplayMode', e.target.value);
  });
  
  document.getElementById('exportBtn').addEventListener('click', exportBookmarks);
  document.getElementById('importBtn').addEventListener('click', importBookmarks);
  document.getElementById('importFile').addEventListener('change', handleImport);
  document.getElementById('clearAllBtn').addEventListener('click', clearAllData);
  
  setupSyncSection();
  
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (currentTheme === 'auto') {
      applyTheme('auto');
    }
  });
}

async function setupSyncSection() {
  const syncLoginBtn = document.getElementById('syncLoginBtn');
  const syncLogoutBtn = document.getElementById('syncLogoutBtn');
  const autoSyncSection = document.getElementById('autoSyncSection');
  const manualSyncSection = document.getElementById('manualSyncSection');
  const autoSyncToggle = document.getElementById('autoSyncToggle');
  const manualSyncBtn = document.getElementById('manualSyncBtn');
  const syncAccountLabel = document.getElementById('syncAccountLabel');
  const lastSyncTime = document.getElementById('lastSyncTime');
  
  const user = await window.FirebaseAuth.init();
  
  function updateSyncUI(user) {
    if (user) {
      syncLoginBtn.classList.add('is-hidden');
      syncLogoutBtn.classList.remove('is-hidden');
      autoSyncSection.classList.remove('is-hidden');
      manualSyncSection.classList.remove('is-hidden');
      syncAccountLabel.textContent = user.email;
      updateLastSyncTime();
    } else {
      syncLoginBtn.classList.remove('is-hidden');
      syncLogoutBtn.classList.add('is-hidden');
      autoSyncSection.classList.add('is-hidden');
      manualSyncSection.classList.add('is-hidden');
      syncAccountLabel.textContent = i18n('googleAccount');
    }
  }
  
  async function updateLastSyncTime() {
    const stored = await chrome.storage.local.get(['lastSyncTime']);
    if (stored.lastSyncTime) {
      const date = new Date(stored.lastSyncTime);
      lastSyncTime.textContent = i18n('lastSync') + ': ' + date.toLocaleString();
    } else {
      lastSyncTime.textContent = i18n('lastSync') + ': -';
    }
  }
  
  updateSyncUI(user);
  
  chrome.storage.local.get({ autoSyncEnabled: true }, (data) => {
    autoSyncToggle.checked = data.autoSyncEnabled;
  });
  
  syncLoginBtn.onclick = async () => {
    try {
      syncLoginBtn.disabled = true;
      syncLoginBtn.textContent = i18n('loggingIn');
      const user = await window.FirebaseAuth.signInWithGoogle();
      updateSyncUI(user);
      showToast(i18n('syncSuccess'), 'success');
    } catch (err) {
      console.error('Login failed:', err);
      showToast(i18n('loginFailed') + ': ' + err.message, 'error');
    } finally {
      syncLoginBtn.disabled = false;
      syncLoginBtn.textContent = i18n('login');
    }
  };
  
  syncLogoutBtn.onclick = async () => {
    await window.FirebaseAuth.signOut();
    updateSyncUI(null);
    showToast(i18n('logout'), 'success');
  };
  
  autoSyncToggle.onchange = () => {
    chrome.storage.local.set({ autoSyncEnabled: autoSyncToggle.checked });
  };
  
  manualSyncBtn.onclick = async () => {
    try {
      manualSyncBtn.disabled = true;
      manualSyncBtn.textContent = i18n('syncing');
      
      await window.FirebaseAuth.performSync();
      
      updateLastSyncTime();
      showToast(i18n('syncSuccess'), 'success');
    } catch (err) {
      console.error('Sync failed:', err);
      showToast(i18n('syncFailed') + ': ' + err.message, 'error');
    } finally {
      manualSyncBtn.disabled = false;
      manualSyncBtn.textContent = i18n('syncNow');
    }
  };
}

async function mount(container, options = {}) {
  if (!container || container.dataset.settingsMounted === 'true') return;
  const response = await fetch(chrome.runtime.getURL('settings-content.html'));
  container.innerHTML = await response.text();
  container.dataset.settingsMounted = 'true';
  await init(options);
}

window.QuickMarkSettings = { mount };
})();
