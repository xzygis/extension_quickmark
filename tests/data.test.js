import test from 'node:test';
import assert from 'node:assert/strict';

await import('../data.js');
const data = globalThis.QuickMarkData;

test('canonicalizeUrl removes fragments and tracking parameters', () => {
  assert.equal(
    data.canonicalizeUrl('https://Example.com/docs/?utm_source=test&id=7#section'),
    'https://example.com/docs?id=7'
  );
});

test('upsertBookmark is idempotent for equivalent URLs', () => {
  const first = data.upsertBookmark([], {
    url: 'https://example.com/docs/?utm_source=test#intro',
    title: 'Docs'
  }, 100);
  const second = data.upsertBookmark(first.bookmarks, {
    url: 'https://example.com/docs',
    title: 'Updated Docs'
  }, 200);

  assert.equal(second.created, false);
  assert.equal(second.bookmarks.length, 1);
  assert.equal(second.bookmark.title, 'Updated Docs');
  assert.equal(second.bookmark.lastSavedAt, 200);
});

test('bookmarks move to trash with a recoverable deletion timestamp', () => {
  const created = data.upsertBookmark([], {
    id: 'bookmark_docs',
    url: 'https://example.com/docs',
    title: 'Docs'
  }, 100);
  const removed = data.moveBookmarksToTrash(
    created.bookmarks,
    [],
    ['bookmark_docs'],
    200
  );

  assert.equal(removed.bookmarks.length, 0);
  assert.equal(removed.removed[0].id, 'bookmark_docs');
  assert.equal(removed.trash[0].deletedAt, 200);
});

test('upsertSession deduplicates tabs and equivalent windows', () => {
  const first = data.upsertSession([], {
    title: 'Research',
    tabs: [
      { url: 'https://example.com/a?utm_source=test', title: 'A' },
      { url: 'https://example.com/a#section', title: 'A duplicate' },
      { url: 'https://example.com/b', title: 'B' }
    ]
  }, 100);
  const second = data.upsertSession(first.sessions, {
    title: 'Research updated',
    tabs: [
      { url: 'https://example.com/b', title: 'B' },
      { url: 'https://example.com/a', title: 'A' }
    ]
  }, 200);

  assert.equal(first.session.tabs.length, 2);
  assert.equal(second.created, false);
  assert.equal(second.sessions.length, 1);
  assert.equal(second.session.title, 'Research updated');
});

test('saved windows can move to trash and restore', () => {
  const created = data.upsertSession([], {
    title: 'Work',
    tabs: [{ url: 'https://example.com', title: 'Example' }]
  }, 100);
  const sessionId = created.session.id;
  const removed = data.moveSessionsToTrash(created.sessions, [], [sessionId], 200);

  assert.equal(removed.sessions.length, 0);
  assert.equal(removed.trash[0].deletedAt, 200);

  const restored = data.restoreSession(removed.sessions, removed.trash, sessionId, 300);
  assert.equal(restored.sessions.length, 1);
  assert.equal(restored.trash.length, 0);
  assert.equal(restored.restored.deletedAt, 0);
});

test('recent visits aggregate equivalent URLs and keep the latest page data', () => {
  const first = data.recordRecentVisit([], {
    url: 'https://example.com/docs?utm_source=mail#intro',
    title: 'Old title'
  }, 100);
  const second = data.recordRecentVisit(first, {
    url: 'https://example.com/docs',
    title: 'Current title'
  }, 200);

  assert.equal(second.length, 1);
  assert.equal(second[0].title, 'Current title');
  assert.equal(second[0].visitCount, 2);
  assert.equal(second[0].lastVisitedAt, 200);
});

test('Chrome history merges without inflating counts on repeated refresh', () => {
  const localVisits = [{
    url: 'https://example.com/docs',
    title: 'Local title',
    visitCount: 2,
    firstVisitedAt: 100,
    lastVisitedAt: 200
  }];
  const historyItems = [
    {
      url: 'https://example.com/docs?utm_source=mail',
      title: 'History title',
      visitCount: 5,
      lastVisitTime: 300
    },
    {
      url: 'https://example.com/docs#intro',
      title: 'History title',
      visitCount: 3,
      lastVisitTime: 250
    },
    {
      url: 'chrome://settings',
      title: 'Unsupported URL',
      visitCount: 10,
      lastVisitTime: 400
    }
  ];

  const firstMerge = data.mergeHistoryVisits(localVisits, historyItems, 500);
  const secondMerge = data.mergeHistoryVisits(firstMerge, historyItems, 600);

  assert.equal(firstMerge.length, 1);
  assert.equal(firstMerge[0].title, 'History title');
  assert.equal(firstMerge[0].visitCount, 8);
  assert.equal(firstMerge[0].firstVisitedAt, 100);
  assert.equal(firstMerge[0].lastVisitedAt, 300);
  assert.equal(secondMerge[0].visitCount, 8);
});

test('visit history supports recent and most visited sorting', () => {
  const visits = [
    {
      url: 'https://example.com/frequent',
      title: 'Frequent',
      visitCount: 8,
      lastVisitedAt: 100
    },
    {
      url: 'https://example.com/recent',
      title: 'Recent',
      visitCount: 3,
      lastVisitedAt: 200
    }
  ];
  const recent = data.sortRecentVisits(visits, 'recent');
  const most = data.sortRecentVisits(visits, 'most');

  assert.equal(recent[0].title, 'Recent');
  assert.equal(most[0].title, 'Frequent');
});

test('Google OAuth URL targets the extension callback', () => {
  const authUrl = new URL(data.buildGoogleAuthUrl(
    'client-id.apps.googleusercontent.com',
    'https://extension-id.chromiumapp.org/',
    'state-token'
  ));

  assert.equal(authUrl.origin, 'https://accounts.google.com');
  assert.equal(authUrl.pathname, '/o/oauth2/v2/auth');
  assert.equal(authUrl.searchParams.get('redirect_uri'), 'https://extension-id.chromiumapp.org/');
  assert.equal(authUrl.searchParams.get('response_type'), 'token');
  assert.equal(authUrl.searchParams.get('state'), 'state-token');
});

test('Google OAuth response requires matching state and access token', () => {
  const token = data.parseGoogleAuthResponse(
    'https://extension-id.chromiumapp.org/#access_token=google-token&state=state-token',
    'state-token'
  );

  assert.equal(token, 'google-token');
  assert.throws(
    () => data.parseGoogleAuthResponse(
      'https://extension-id.chromiumapp.org/#access_token=google-token&state=wrong-state',
      'state-token'
    ),
    /OAuth state mismatch/
  );
  assert.throws(
    () => data.parseGoogleAuthResponse(
      'https://extension-id.chromiumapp.org/#state=state-token',
      'state-token'
    ),
    /No access token/
  );
});
