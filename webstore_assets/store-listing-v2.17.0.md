# QuickMark v2.17.0 Chrome Web Store Submission

## Upload Package

`quickmark-new-tab-bookmark-manager-v2.17.0.zip`

## English Listing

### Name

QuickMark - New Tab Bookmark Manager

### Short Description

Save pages and windows from your new tab, organize them with groups and tags, and optionally sync across devices.

Character count: 113

### Detailed Description

Turn every new tab into a clear workspace for bookmarks and browsing sessions.

QuickMark lets you save the current page with one click or a keyboard shortcut, organize bookmarks with groups and tags, and find any saved link with instant search. Grouped cards keep long-term collections easy to scan, while focused lists make current tabs, saved windows, browsing history and deleted items easy to review.

Key features:

- Save the current page from the toolbar or with `Ctrl+Shift+S` (`Command+Shift+S` on macOS)
- Organize bookmarks with custom groups, tags, pinning and drag-and-drop ordering
- Save an entire browser window and restore its tabs later
- Select individual links from the current window or a saved window
- Search bookmarks, window sessions and locally loaded browsing history
- Recover removed bookmarks and saved windows from Trash
- Choose light, dark or system theme
- Import and export a local JSON backup
- Optionally sign in with Google to sync bookmarks, groups and saved windows across devices
- Use the interface in English or Simplified Chinese

Privacy is built into the workflow. Bookmark data is stored locally by default. Browsing history access is optional, read-only and requested only when you open the Browsing History view. Browsing history stays on this device and is not included in cloud sync. Google sign-in and cloud sync are optional.

### What's New in v2.17.0

- Added dedicated views for the current window, saved windows, browsing history and Trash
- Added window saving, selective link saving and one-click session restore
- Added optional read-only browsing history with recent and most-visited sorting
- Added recoverable deletion for bookmarks and saved windows
- Added a responsive side navigation and embedded settings workspace
- Updated Google sign-in to use the extension OAuth callback
- Unified link rows, favicons, titles, metadata and action controls across all five views
- Refined light and dark themes for clearer hierarchy on desktop and mobile

### Single Purpose

QuickMark replaces the new tab page with a workspace for saving, organizing, finding and restoring bookmarks and browser window sessions.

### Permission Justifications

`storage`

Stores bookmarks, groups, tags, saved windows, Trash items, preferences and optional authentication state locally in the browser.

`tabs`

Reads the active page when the user saves it, lists tabs in the current window, opens saved links, restores saved windows and updates the toolbar state for bookmarked pages.

`identity`

Starts the optional Google sign-in flow for users who choose cloud sync. QuickMark works without signing in.

`alarms`

Schedules optional background synchronization every 12 hours when automatic sync is enabled.

`favicon`

Displays page icons through Chrome's local favicon service in bookmark, window and history lists. This avoids sending visited URLs to a third-party favicon provider.

`history` (optional)

Reads up to 500 entries from the last 90 days only after the user opens Browsing History and grants permission. The extension does not add, edit or delete Chrome history. Loaded history remains local and is not cloud-synced.

### Data Use and Privacy

- Local by default: bookmarks, saved windows, settings, Trash and loaded browsing history are stored in `chrome.storage.local`.
- Optional sync: after Google sign-in, bookmarks, groups, ordering, pinned groups, deletion metadata and saved windows are synchronized through Firebase.
- Account data: Google email, display name and authentication tokens are used only to maintain the optional signed-in sync session.
- Browsing history is not sent to Firebase and is not shared across devices.
- QuickMark does not sell user data, run advertising or use browsing data for profiling.
- Users can export a local backup, sign out, clear cloud data and clear local data from Settings.

### Reviewer Notes

1. Installing the extension replaces the Chrome new tab page with QuickMark.
2. Click the toolbar icon or use the shortcut to save the active page.
3. Open a new tab to test grouped bookmarks, current-window links, saved windows and Trash.
4. Browsing History requests the optional `history` permission only when that menu is opened. Denying it does not affect bookmark or window features.
5. Google sign-in is optional. The extension can be reviewed without an account; local bookmark and window features remain fully usable.
6. The OAuth redirect uses `https://gaeeamadlnkenibiggoamillnanhldde.chromiumapp.org/`.

## 中文商店信息

### 名称

QuickMark - 新标签页智能书签管理器与收藏夹

### 简短说明

在新标签页收藏网页和窗口，用分组与标签统一管理，并可选通过 Google 账号跨设备同步。

字符数：45

### 详细说明

把每个新标签页变成清晰的收藏与工作窗口管理中心。

QuickMark 支持通过一次点击或快捷键收藏当前网页，使用分组和标签整理收藏，并通过即时搜索快速找回链接。“全部收藏”使用分组卡片展示长期维护的收藏；当前窗口、已保存窗口、访问历史和回收站则使用更适合逐项浏览的连续列表。

主要功能：

- 点击工具栏图标或使用 `Ctrl+Shift+S`（macOS 为 `Command+Shift+S`）收藏当前网页
- 使用自定义分组、标签、置顶和拖拽排序整理收藏
- 保存整个浏览器窗口，之后一键恢复全部标签页
- 从当前窗口或已保存窗口中选择部分链接收藏
- 搜索收藏、窗口会话和已加载到本机的访问历史
- 从回收站恢复误删的收藏和窗口
- 选择浅色、深色或跟随系统主题
- 导入和导出本地 JSON 备份
- 可选使用 Google 账号跨设备同步收藏、分组和已保存窗口
- 支持简体中文与英文界面

QuickMark 默认将数据保存在本机。访问历史权限为可选、只读，并且仅在打开“访问历史”时请求；加载的访问历史只保存在当前设备，不参与云同步。Google 登录与云同步同样是可选功能。

### v2.17.0 更新说明

- 新增当前窗口、已保存窗口、访问历史和回收站视图
- 新增窗口保存、按链接选择收藏和一键恢复窗口
- 新增可选的只读访问历史，并支持按最近访问或访问次数排序
- 新增收藏与窗口的回收站恢复
- 新增响应式侧栏导航和工作区内设置页面
- Google 登录改用扩展 OAuth 回调
- 统一五个视图的链接行、favicon、标题、元信息和操作控件
- 优化桌面端与移动端的浅色、深色主题层级

### 单一用途说明

QuickMark 用一个新标签页工作区帮助用户收藏、整理、查找并恢复网页书签和浏览器窗口会话。

### 权限用途说明

`storage`

在浏览器本机保存收藏、分组、标签、窗口、回收站、偏好设置和可选登录状态。

`tabs`

在用户收藏时读取当前网页，列出当前窗口标签页，打开已保存链接，恢复窗口，并更新当前网页的收藏状态。

`identity`

在用户主动选择云同步时发起 Google 登录。未登录时仍可完整使用本地功能。

`alarms`

在开启自动同步后，每 12 小时安排一次可选的后台同步。

`favicon`

通过 Chrome 本机 favicon 服务在收藏、窗口和历史列表中显示网页图标，避免把访问 URL 发送给第三方图标服务。

`history`（可选）

仅在用户打开“访问历史”并授权后，读取最近 90 天内最多 500 条历史记录。扩展不会新增、修改或删除 Chrome 历史；读取结果只保存在本机，不参与云同步。

### 数据使用与隐私说明

- 默认本地保存：收藏、窗口、设置、回收站和已加载的访问历史保存在 `chrome.storage.local`。
- 可选云同步：登录 Google 后，通过 Firebase 同步收藏、分组、排序、置顶状态、删除标记和已保存窗口。
- 账号数据：Google 邮箱、显示名称和登录令牌仅用于维持可选的同步会话。
- 访问历史不会发送到 Firebase，也不会跨设备共享。
- QuickMark 不出售用户数据、不投放广告，也不使用浏览数据建立用户画像。
- 用户可在设置中导出本地备份、退出登录、清除云端数据和清除本地数据。

### 审核备注

1. 安装后，Chrome 新标签页会替换为 QuickMark。
2. 点击工具栏图标或使用快捷键可收藏当前网页。
3. 打开新标签页即可测试分组收藏、当前窗口、已保存窗口和回收站。
4. 只有打开“访问历史”菜单时才会请求可选的 `history` 权限；拒绝授权不影响收藏与窗口功能。
5. Google 登录为可选功能。无需账号即可审核全部本地收藏与窗口功能。
6. OAuth 回调地址为 `https://gaeeamadlnkenibiggoamillnanhldde.chromiumapp.org/`。
