import fs from 'fs';
import os from 'os';
import path from 'path';
import puppeteer from 'puppeteer';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const extensionDir = path.resolve(__dirname, '..');
const assetsDir = path.join(extensionDir, 'webstore_assets');
const extensionUrl = 'chrome-extension://gaeeamadlnkenibiggoamillnanhldde/newtab.html';
const rawViewport = { width: 1440, height: 810, deviceScaleFactor: 1 };
const listingViewport = { width: 1280, height: 800, deviceScaleFactor: 1 };

const localeContent = {
  en: {
    badge: 'NEW TAB BOOKMARK MANAGER',
    screenshots: [
      {
        view: 'bookmarks',
        file: '01-grouped-bookmarks.png',
        title: 'Your bookmarks, organized at a glance',
        subtitle: 'Grouped cards keep long-term collections easy to scan.'
      },
      {
        view: 'current',
        file: '02-current-window.png',
        title: 'See every tab before you save it',
        subtitle: 'Pick the links you need or save the entire window.'
      },
      {
        view: 'saved',
        file: '03-saved-windows.png',
        title: 'Restore a working session in one click',
        subtitle: 'Saved windows keep related tabs together.'
      },
      {
        view: 'recent',
        file: '04-browsing-history.png',
        title: 'Return to the pages you visited',
        subtitle: 'Sort local browsing history by recency or visit count.'
      },
      {
        view: 'settings',
        file: '05-settings-and-sync.png',
        title: 'Choose how QuickMark works for you',
        subtitle: 'Theme, layout, sync and data controls in one place.'
      }
    ],
    promoTitle: 'Bookmarks and working sessions, together',
    promoSubtitle: 'Save pages, organize collections and restore windows from every new tab.',
    promoFeatures: ['Grouped bookmarks', 'Saved windows', 'Instant search']
  },
  zh_CN: {
    badge: '新标签页智能书签管理器',
    screenshots: [
      {
        view: 'bookmarks',
        file: '01-grouped-bookmarks.png',
        title: '所有收藏，一眼看清',
        subtitle: '分组卡片让长期维护的收藏更容易浏览。'
      },
      {
        view: 'current',
        file: '02-current-window.png',
        title: '保存窗口前，先看清每个标签页',
        subtitle: '选择需要的链接，或一键保存整个窗口。'
      },
      {
        view: 'saved',
        file: '03-saved-windows.png',
        title: '一键恢复完整工作现场',
        subtitle: '已保存窗口把相关标签页持续放在一起。'
      },
      {
        view: 'recent',
        file: '04-browsing-history.png',
        title: '快速找回最近访问过的网页',
        subtitle: '按最近访问或访问次数浏览本机历史记录。'
      },
      {
        view: 'settings',
        file: '05-settings-and-sync.png',
        title: '按你的习惯设置 QuickMark',
        subtitle: '主题、布局、同步和数据管理集中在同一处。'
      }
    ],
    promoTitle: '收藏与工作窗口，集中管理',
    promoSubtitle: '在每个新标签页收藏网页、整理分组，并随时恢复整个窗口。',
    promoFeatures: ['分组收藏', '保存窗口', '即时搜索']
  }
};

const faviconUrls = {
  github: 'https://github.githubassets.com/favicons/favicon.png',
  mdn: 'https://developer.mozilla.org/favicon-48x48.cbbd161b.png',
  stackOverflow: 'https://cdn.sstatic.net/Sites/stackoverflow/Img/favicon.ico?v=ec617d715196',
  vercel: 'https://assets.vercel.com/image/upload/front/favicon/vercel/favicon.ico',
  openai: 'https://openai.com/favicon.ico',
  anthropic: 'https://www.anthropic.com/favicon.ico',
  deepmind: 'https://deepmind.google/favicon.ico',
  figma: 'https://static.figma.com/app/icon/1/favicon.png',
  awwwards: 'https://www.awwwards.com/favicon.ico',
  hackerNews: 'https://news.ycombinator.com/favicon.ico',
  smashing: 'https://www.smashingmagazine.com/images/favicon/favicon.png',
  react: 'https://react.dev/favicon.ico'
};

function ensureDirectory(directory) {
  fs.mkdirSync(directory, { recursive: true });
}

function imageDataUrl(filePath) {
  return `data:image/png;base64,${fs.readFileSync(filePath, 'base64')}`;
}

function bufferDataUrl(buffer) {
  return `data:image/png;base64,${buffer.toString('base64')}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function createSampleData(locale) {
  const now = Date.now();
  const isChinese = locale === 'zh_CN';
  const groups = [
    { id: 'group_research', name: isChinese ? 'AI 研究' : 'AI Research', updatedAt: now },
    { id: 'group_development', name: isChinese ? '开发工具' : 'Developer Tools', updatedAt: now },
    { id: 'group_design', name: isChinese ? '设计灵感' : 'Design & Inspiration', updatedAt: now },
    { id: 'group_reading', name: isChinese ? '稍后阅读' : 'Reading List', updatedAt: now }
  ];
  const entries = [
    ['openai', 'OpenAI Research', 'https://openai.com/research/', faviconUrls.openai, 'group_research', ['AI', 'Research']],
    ['anthropic', 'Anthropic Research', 'https://www.anthropic.com/research', faviconUrls.anthropic, 'group_research', ['AI', 'Safety']],
    ['deepmind', 'Google DeepMind', 'https://deepmind.google/research/', faviconUrls.deepmind, 'group_research', ['AI']],
    ['github', 'GitHub', 'https://github.com/', faviconUrls.github, 'group_development', ['Code']],
    ['mdn', 'MDN Web Docs', 'https://developer.mozilla.org/en-US/', faviconUrls.mdn, 'group_development', ['Docs']],
    ['stackoverflow', 'Stack Overflow', 'https://stackoverflow.com/', faviconUrls.stackOverflow, 'group_development', ['Q&A']],
    ['vercel', 'Vercel Documentation', 'https://vercel.com/docs', faviconUrls.vercel, 'group_development', ['Docs']],
    ['figma', 'Figma Community', 'https://www.figma.com/community', faviconUrls.figma, 'group_design', ['Design']],
    ['awwwards', 'Awwwards', 'https://www.awwwards.com/', faviconUrls.awwwards, 'group_design', ['Inspiration']],
    ['smashing', 'Smashing Magazine', 'https://www.smashingmagazine.com/', faviconUrls.smashing, 'group_design', ['UX']],
    ['hackernews', 'Hacker News', 'https://news.ycombinator.com/', faviconUrls.hackerNews, 'group_reading', ['News']],
    ['react', 'React Blog', 'https://react.dev/blog', faviconUrls.react, 'group_reading', ['Frontend']]
  ];
  const groupNames = Object.fromEntries(groups.map(group => [group.id, group.name]));
  const bookmarks = entries.map((entry, index) => ({
    id: `bookmark_${entry[0]}`,
    title: entry[1],
    url: entry[2],
    favicon: entry[3],
    groupId: entry[4],
    group: groupNames[entry[4]],
    tags: entry[5],
    note: '',
    clickCount: 16 - index,
    lastActiveAt: now - index * 60 * 60 * 1000,
    lastSavedAt: now - index * 2 * 60 * 60 * 1000,
    createdAt: now - (index + 7) * 24 * 60 * 60 * 1000,
    updatedAt: now - index * 60 * 60 * 1000
  }));
  const sessions = [
    {
      id: 'window_release',
      title: isChinese ? '前端发布检查' : 'Frontend release checklist',
      tabs: [
        { title: 'GitHub', url: 'https://github.com/', favicon: faviconUrls.github },
        { title: 'Vercel Documentation', url: 'https://vercel.com/docs', favicon: faviconUrls.vercel },
        { title: 'MDN Web Docs', url: 'https://developer.mozilla.org/en-US/', favicon: faviconUrls.mdn },
        { title: 'Stack Overflow', url: 'https://stackoverflow.com/', favicon: faviconUrls.stackOverflow }
      ],
      createdAt: now - 2 * 24 * 60 * 60 * 1000,
      updatedAt: now - 35 * 60 * 1000,
      lastOpenedAt: now - 35 * 60 * 1000
    },
    {
      id: 'window_research',
      title: isChinese ? 'AI 研究资料' : 'AI research reading',
      tabs: [
        { title: 'OpenAI Research', url: 'https://openai.com/research/', favicon: faviconUrls.openai },
        { title: 'Anthropic Research', url: 'https://www.anthropic.com/research', favicon: faviconUrls.anthropic },
        { title: 'Google DeepMind', url: 'https://deepmind.google/research/', favicon: faviconUrls.deepmind }
      ],
      createdAt: now - 5 * 24 * 60 * 60 * 1000,
      updatedAt: now - 20 * 60 * 60 * 1000,
      lastOpenedAt: now - 20 * 60 * 60 * 1000
    }
  ];
  const recentVisits = entries.slice(0, 9).map((entry, index) => ({
    title: entry[1],
    url: entry[2],
    favicon: entry[3],
    visitCount: 18 - index,
    firstVisitedAt: now - (index + 5) * 24 * 60 * 60 * 1000,
    lastVisitedAt: now - (index + 1) * 20 * 60 * 1000
  }));

  return {
    bookmarks,
    groups,
    groupOrder: groups.map(group => group.id),
    pinnedGroups: ['group_research'],
    collapsedGroups: [],
    savedWindows: sessions,
    windowTrash: [],
    bookmarkTrash: [],
    recentVisits,
    historySortMode: 'recent',
    linkDisplayMode: 'card',
    sortMode: 'recent',
    lang: locale,
    theme: 'light',
    sidebarCollapsed: false,
    autoSyncEnabled: true,
    lastSyncTime: now - 12 * 60 * 1000
  };
}

async function waitForExtensionReady(page) {
  await page.waitForFunction(() => (
    document.querySelectorAll('.bookmark-card').length >= 8 &&
    document.querySelector('#embeddedSettingsRoot')?.children.length > 0
  ), { timeout: 20000 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

async function seedExtension(page, locale) {
  const sampleData = createSampleData(locale);
  await page.evaluate(async data => {
    await chrome.storage.local.clear();
    await chrome.storage.local.set(data);
  }, sampleData);
  await page.reload({ waitUntil: 'load' });
  await waitForExtensionReady(page);
}

async function openSampleTabs(browser) {
  const pages = [
    ['https://github.com/', 'GitHub'],
    ['https://developer.mozilla.org/en-US/docs/Web/JavaScript', 'JavaScript | MDN'],
    ['https://react.dev/', 'React'],
    ['https://vercel.com/docs', 'Vercel Documentation'],
    ['https://stackoverflow.com/questions', 'Newest Questions - Stack Overflow']
  ];
  await Promise.all(pages.map(async ([url, title]) => {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    await page.evaluate(value => {
      document.title = value;
    }, title).catch(() => {});
  }));
}

async function captureView(page, view) {
  await page.bringToFront();
  await page.evaluate(activeView => {
    setActiveView(activeView);
  }, view);
  if (view === 'current') {
    await page.waitForFunction(() => (
      document.querySelectorAll('#currentWindowList .selectable-link-row').length >= 4
    ), { timeout: 10000 });
  } else if (view === 'saved') {
    await page.waitForSelector('#savedWindowsList .saved-window-card');
  } else if (view === 'recent') {
    await page.waitForFunction(() => (
      document.querySelectorAll('#recentVisitsList .selectable-link-row').length >= 6
    ));
  } else if (view === 'settings') {
    await page.waitForSelector('#syncAccountSection');
    await page.evaluate(() => {
      document.querySelector('#syncAccountSection').scrollIntoView({ block: 'center' });
    });
  } else {
    await page.waitForSelector('#masonry .bookmark-card');
  }
  await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  return page.screenshot({ type: 'png', fullPage: false, omitBackground: false });
}

async function renderHtml(page, html, outputPath, viewport) {
  await page.setViewport(viewport);
  await page.setContent(html, { waitUntil: 'load' });
  await page.waitForFunction(() => (
    [...document.images].every(image => image.complete && image.naturalWidth > 0)
  ));
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.screenshot({
    path: outputPath,
    type: 'png',
    fullPage: false,
    omitBackground: false
  });
}

function screenshotHtml(locale, content, imageUrl, iconUrl) {
  return `<!DOCTYPE html>
<html lang="${locale === 'zh_CN' ? 'zh-CN' : 'en'}">
<head>
  <meta charset="utf-8">
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; width: 1280px; height: 800px; overflow: hidden; }
    body {
      background: #eef3f8;
      color: #172033;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      letter-spacing: 0;
    }
    .header {
      height: 152px;
      padding: 32px 80px 24px;
      display: grid;
      grid-template-columns: 260px minmax(0, 1fr);
      align-items: center;
      gap: 36px;
    }
    .brand { display: flex; align-items: center; gap: 14px; }
    .brand img { width: 50px; height: 50px; border-radius: 10px; }
    .brand-name { font-size: 25px; line-height: 1; font-weight: 750; }
    .badge {
      display: inline-flex;
      margin-top: 8px;
      color: #3159a6;
      font-size: 11px;
      line-height: 1.2;
      font-weight: 700;
      text-transform: uppercase;
    }
    .copy { min-width: 0; }
    h1 { margin: 0; font-size: 35px; line-height: 1.16; font-weight: 760; letter-spacing: 0; }
    p { margin: 9px 0 0; color: #596579; font-size: 18px; line-height: 1.35; }
    .stage {
      width: 1120px;
      height: 630px;
      margin: 0 auto;
      border: 1px solid #ccd5e1;
      border-radius: 8px 8px 0 0;
      overflow: hidden;
      background: #ffffff;
      box-shadow: 0 22px 52px rgba(34, 48, 72, 0.18);
    }
    .stage img { display: block; width: 100%; height: 100%; object-fit: cover; }
  </style>
</head>
<body>
  <header class="header">
    <div class="brand">
      <img src="${iconUrl}" alt="">
      <div>
        <div class="brand-name">QuickMark</div>
        <div class="badge">${escapeHtml(content.badge)}</div>
      </div>
    </div>
    <div class="copy">
      <h1>${escapeHtml(content.active.title)}</h1>
      <p>${escapeHtml(content.active.subtitle)}</p>
    </div>
  </header>
  <main class="stage"><img src="${imageUrl}" alt=""></main>
</body>
</html>`;
}

function promoSmallHtml(content, screenshotUrl, iconUrl) {
  return `<!DOCTYPE html>
<html lang="${content === localeContent.zh_CN ? 'zh-CN' : 'en'}">
<head>
  <meta charset="utf-8">
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; width: 440px; height: 280px; overflow: hidden; }
    body {
      position: relative;
      background: #eef3f8;
      color: #172033;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      letter-spacing: 0;
    }
    .brand { position: absolute; top: 24px; left: 28px; display: flex; align-items: center; gap: 11px; z-index: 2; }
    .brand img { width: 43px; height: 43px; border-radius: 9px; }
    .brand strong { font-size: 27px; line-height: 1; }
    .copy { position: absolute; top: 88px; left: 28px; width: 190px; z-index: 2; }
    .copy h1 { margin: 0; font-size: 23px; line-height: 1.24; letter-spacing: 0; }
    .copy p { margin: 10px 0 0; color: #596579; font-size: 13px; line-height: 1.45; }
    .accent { position: absolute; left: 0; bottom: 0; width: 12px; height: 100%; background: #4f7edb; }
    .app {
      position: absolute;
      top: 87px;
      left: 225px;
      width: 420px;
      height: 236px;
      border: 1px solid #c7d1df;
      border-radius: 7px;
      overflow: hidden;
      background: #fff;
      box-shadow: 0 18px 38px rgba(34, 48, 72, 0.22);
    }
    .app img { width: 100%; height: 100%; object-fit: cover; }
  </style>
</head>
<body>
  <div class="accent"></div>
  <div class="brand"><img src="${iconUrl}" alt=""><strong>QuickMark</strong></div>
  <div class="copy">
    <h1>${escapeHtml(content.promoTitle)}</h1>
    <p>${escapeHtml(content.promoSubtitle)}</p>
  </div>
  <div class="app"><img src="${screenshotUrl}" alt=""></div>
</body>
</html>`;
}

function promoMarqueeHtml(content, screenshotUrl, iconUrl) {
  const features = content.promoFeatures
    .map(feature => `<span><i></i>${escapeHtml(feature)}</span>`)
    .join('');
  return `<!DOCTYPE html>
<html lang="${content === localeContent.zh_CN ? 'zh-CN' : 'en'}">
<head>
  <meta charset="utf-8">
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; width: 1400px; height: 560px; overflow: hidden; }
    body {
      position: relative;
      background: #eef3f8;
      color: #172033;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      letter-spacing: 0;
    }
    .bar { position: absolute; inset: 0 auto 0 0; width: 18px; background: #4f7edb; }
    .copy { position: absolute; left: 82px; top: 66px; width: 440px; }
    .brand { display: flex; align-items: center; gap: 16px; }
    .brand img { width: 62px; height: 62px; border-radius: 13px; }
    .brand strong { font-size: 40px; line-height: 1; }
    h1 { margin: 45px 0 0; font-size: 47px; line-height: 1.14; letter-spacing: 0; }
    p { margin: 20px 0 0; color: #596579; font-size: 21px; line-height: 1.5; }
    .features { display: flex; flex-wrap: wrap; gap: 12px 18px; margin-top: 30px; }
    .features span { display: inline-flex; align-items: center; gap: 8px; color: #344156; font-size: 15px; font-weight: 650; }
    .features i { width: 8px; height: 8px; border-radius: 50%; background: #f1b341; }
    .app {
      position: absolute;
      left: 570px;
      top: 54px;
      width: 900px;
      height: 506px;
      border: 1px solid #c7d1df;
      border-radius: 8px 0 0 0;
      overflow: hidden;
      background: #fff;
      box-shadow: 0 24px 56px rgba(34, 48, 72, 0.24);
    }
    .app img { display: block; width: 100%; height: 100%; object-fit: cover; }
  </style>
</head>
<body>
  <div class="bar"></div>
  <section class="copy">
    <div class="brand"><img src="${iconUrl}" alt=""><strong>QuickMark</strong></div>
    <h1>${escapeHtml(content.promoTitle)}</h1>
    <p>${escapeHtml(content.promoSubtitle)}</p>
    <div class="features">${features}</div>
  </section>
  <div class="app"><img src="${screenshotUrl}" alt=""></div>
</body>
</html>`;
}

async function generateAssets() {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quickmark-webstore-'));
  const iconUrl = imageDataUrl(path.join(extensionDir, 'icon128.png'));
  const rawScreenshots = {};
  let browser;

  try {
    browser = await puppeteer.launch({
      headless: true,
      userDataDir: profileDir,
      args: [
        `--disable-extensions-except=${extensionDir}`,
        `--load-extension=${extensionDir}`,
        '--no-first-run',
        '--no-default-browser-check'
      ]
    });
    const extensionPage = await browser.newPage();
    await extensionPage.setViewport(rawViewport);
    await extensionPage.goto(extensionUrl, { waitUntil: 'load' });
    console.log('Seeding English sample data');
    await seedExtension(extensionPage, 'en');
    console.log('Opening current-window sample tabs');
    await openSampleTabs(browser);

    for (const [locale, content] of Object.entries(localeContent)) {
      if (locale !== 'en') {
        console.log(`Seeding ${locale} sample data`);
        await seedExtension(extensionPage, locale);
      }
      rawScreenshots[locale] = {};
      for (const item of content.screenshots) {
        console.log(`Capturing ${locale}/${item.view}`);
        rawScreenshots[locale][item.view] = await captureView(extensionPage, item.view);
      }
    }

    const renderPage = await browser.newPage();
    for (const [locale, content] of Object.entries(localeContent)) {
      const outputDir = path.join(assetsDir, 'screenshots', locale);
      fs.rmSync(outputDir, { recursive: true, force: true });
      ensureDirectory(outputDir);
      for (const item of content.screenshots) {
        console.log(`Rendering screenshots/${locale}/${item.file}`);
        const html = screenshotHtml(
          locale,
          { ...content, active: item },
          bufferDataUrl(rawScreenshots[locale][item.view]),
          iconUrl
        );
        await renderHtml(renderPage, html, path.join(outputDir, item.file), listingViewport);
      }
    }

    const promoDir = path.join(assetsDir, 'promos');
    fs.rmSync(promoDir, { recursive: true, force: true });
    ensureDirectory(promoDir);
    for (const [locale, content] of Object.entries(localeContent)) {
      const screenshotUrl = bufferDataUrl(rawScreenshots[locale].bookmarks);
      console.log(`Rendering promo-small-${locale}`);
      await renderHtml(
        renderPage,
        promoSmallHtml(content, screenshotUrl, iconUrl),
        path.join(promoDir, `promo-small-${locale}-440x280.png`),
        { width: 440, height: 280, deviceScaleFactor: 1 }
      );
      console.log(`Rendering promo-marquee-${locale}`);
      await renderHtml(
        renderPage,
        promoMarqueeHtml(content, screenshotUrl, iconUrl),
        path.join(promoDir, `promo-marquee-${locale}-1400x560.png`),
        { width: 1400, height: 560, deviceScaleFactor: 1 }
      );
    }
  } finally {
    if (browser) await browser.close();
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
}

generateAssets()
  .then(() => {
    console.log(`Chrome Web Store assets generated in ${assetsDir}`);
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
