/**
 * Aegis client: search, results, notes, vault, crawler, settings and the private browser.
 */

(function () {
  'use strict';

  // Application State
  // Only the newest search may write to the page: typing fast or switching tabs mid-request
  // used to let a slower, older response overwrite the results of the newer one.
  let activeSearchController = null;

  const SAFE_LINK_PROTOCOLS = ['http:', 'https:', 'mailto:'];
  // Scratchpad links: [label](url) for http(s) URLs only, so clipped results become clickable.
  const MARKDOWN_LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;

  // One icon set, defined once as <symbol>s at the top of index.html.
  const icon = (name) => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  const downloadFile = (content, type, filename) => {
    const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Clipboard access is refused on plain http and when permission is denied, so say what happened.
  const copyText = async (text, message = 'Copied') => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(message);
      return true;
    } catch (e) {
      showToast('The browser blocked copying. Select the text and copy it yourself.', 'danger');
      return false;
    }
  };

  const withCopyFeedback = (button, getText) => {
    if (!button) return;
    const label = button.textContent;
    button.addEventListener('click', async () => {
      if (!(await copyText(getText()))) return;
      button.textContent = 'Copied';
      setTimeout(() => { button.textContent = label; }, 1800);
    });
  };

  const state = {
    currentQuery: '',
    currentCategory: 'all',
    currentLens: 'all',
    currentTimeFilter: '',
    currentFiletype: '',
    currentRegion: '',
    currentSafeSearch: '-1',
    selectedIndex: -1,
    results: [],
    aiEnabled: localStorage.getItem('aegis_ai_enabled') !== 'false',
    deepResearchEnabled: false,
    linkOpenMode: localStorage.getItem('aegis_link_open_mode') || 'sandboxed',
    aiConfig: loadAiConfig(),
    blockedDomains: loadBlockedDomains(),
    customLenses: loadCustomLenses(),
    metrics: loadLocalMetrics(),
    speechSynthUtterance: null
  };

  // Primary Elements
  const searchForm = document.getElementById('searchForm');
  const searchInput = document.getElementById('searchInput');
  const btnClearSearch = document.getElementById('btnClearSearch');
  const btnToggleAi = document.getElementById('btnToggleAi');
  const btnVoiceSearch = document.getElementById('btnVoiceSearch');
  const btnImageLens = document.getElementById('btnImageLens');
  const suggestionsDropdown = document.getElementById('suggestionsDropdown');
  const searchHero = document.getElementById('searchHero');
  const resultsSection = document.getElementById('resultsSection');
  const resultsFeed = document.getElementById('resultsFeed');
  const imageResultsGrid = document.getElementById('imageResultsGrid');
  const videoResultsGrid = document.getElementById('videoResultsGrid');
  const resultsSkeleton = document.getElementById('resultsSkeleton');
  const resultsCountText = document.getElementById('resultsCountText');
  const instantAnswerContainer = document.getElementById('instantAnswerContainer');
  const aiSynthesisContainer = document.getElementById('aiSynthesisContainer');
  const categoriesBar = document.getElementById('categoriesBar');
  const powerFiltersBar = document.getElementById('powerFiltersBar');

  // Lens Elements
  const btnActiveLens = document.getElementById('btnActiveLens');
  const activeLensName = document.getElementById('activeLensName');
  const lensDropdownMenu = document.getElementById('lensDropdownMenu');

  // Privacy Lab Elements
  const btnPrivacyLabToggle = document.getElementById('btnPrivacyLabToggle');
  const privacyLabModalBackdrop = document.getElementById('privacyLabModalBackdrop');
  const btnClosePrivacyLab = document.getElementById('btnClosePrivacyLab');
  const btnRunPrivacyAudit = document.getElementById('btnRunPrivacyAudit');
  const statusWebRtc = document.getElementById('statusWebRtc');
  const statusCanvas = document.getElementById('statusCanvas');
  const statusReferrer = document.getElementById('statusReferrer');
  const statusAudio = document.getElementById('statusAudio');

  // Research Scratchpad Elements
  const btnScratchpadToggle = document.getElementById('btnScratchpadToggle');
  const scratchpadDrawer = document.getElementById('scratchpadDrawer');
  const btnCloseScratchpad = document.getElementById('btnCloseScratchpad');
  const scratchpadTextarea = document.getElementById('scratchpadTextarea');
  const scratchpadPreviewBody = document.getElementById('scratchpadPreviewBody');
  const scratchpadStats = document.getElementById('scratchpadStats');
  const btnScratchpadToVault = document.getElementById('btnScratchpadToVault');
  const btnExportMarkdownNote = document.getElementById('btnExportMarkdownNote');
  const btnClipReaderToNotes = document.getElementById('btnClipReaderToNotes');

  // EXIF / Visual Lens Elements
  const exifModalBackdrop = document.getElementById('exifModalBackdrop');
  const btnCloseExifModal = document.getElementById('btnCloseExifModal');
  const exifDropzone = document.getElementById('exifDropzone');
  const exifFileInput = document.getElementById('exifFileInput');
  const exifResultArea = document.getElementById('exifResultArea');
  const exifPreviewImg = document.getElementById('exifPreviewImg');
  const exifSummaryText = document.getElementById('exifSummaryText');
  const exifTagsList = document.getElementById('exifTagsList');
  const btnDownloadScrubbedImg = document.getElementById('btnDownloadScrubbedImg');
  const btnSearchCleanKeywords = document.getElementById('btnSearchCleanKeywords');
  let currentScrubbedBlob = null;
  let currentImageName = '';

  // Reader Modal Elements
  const readerModalBackdrop = document.getElementById('readerModalBackdrop');
  const readerModalTitle = document.getElementById('readerModalTitle');
  const readerDocByline = document.getElementById('readerDocByline');
  const readerModalBody = document.getElementById('readerModalBody');
  const readerTrackersCount = document.getElementById('readerTrackersCount');
  const readerReadingTime = document.getElementById('readerReadingTime');
  const readerDirectLink = document.getElementById('readerDirectLink');
  const btnCloseReader = document.getElementById('btnCloseReader');
  const btnReaderPrint = document.getElementById('btnReaderPrint');

  // Vault Drawer & Folder Sync
  const vaultDrawer = document.getElementById('vaultDrawer');
  const btnVaultToggle = document.getElementById('btnVaultToggle');
  const btnCloseVault = document.getElementById('btnCloseVault');
  const vaultForm = document.getElementById('vaultForm');
  const vaultDocList = document.getElementById('vaultDocList');
  const vaultDocCount = document.getElementById('vaultDocCount');
  const btnSearchAllVault = document.getElementById('btnSearchAllVault');
  const watchedFolderPath = document.getElementById('watchedFolderPath');
  const btnSyncFolder = document.getElementById('btnSyncFolder');
  const folderSyncStatusText = document.getElementById('folderSyncStatusText');

  // Settings Modal Elements
  const settingsModalBackdrop = document.getElementById('settingsModalBackdrop');
  const btnSettingsToggle = document.getElementById('btnSettingsToggle');
  const btnCloseSettings = document.getElementById('btnCloseSettings');
  const aiProviderSelect = document.getElementById('aiProviderSelect');
  const geminiKeyGroup = document.getElementById('geminiKeyGroup');
  const geminiApiKeyInput = document.getElementById('geminiApiKeyInput');
  const aiModelInput = document.getElementById('aiModelInput');
  const btnSaveAiSettings = document.getElementById('btnSaveAiSettings');
  const newBlockedDomainInput = document.getElementById('newBlockedDomainInput');
  const btnAddBlockedDomain = document.getElementById('btnAddBlockedDomain');
  const blockedDomainsList = document.getElementById('blockedDomainsList');
  const torStatusText = document.getElementById('torStatusText');
  const btnRefreshTor = document.getElementById('btnRefreshTor');
  const vaultBackupPassword = document.getElementById('vaultBackupPassword');
  const btnExportEncryptedVault = document.getElementById('btnExportEncryptedVault');
  const inputImportEncryptedVault = document.getElementById('inputImportEncryptedVault');
  const btnExportHtmlBookmarks = document.getElementById('btnExportHtmlBookmarks');
  const btnOpenSearchHelper = document.getElementById('btnOpenSearchHelper');

  // Media Modals
  const imageLightboxBackdrop = document.getElementById('imageLightboxBackdrop');
  const lightboxTitle = document.getElementById('lightboxTitle');
  const lightboxImage = document.getElementById('lightboxImage');
  const lightboxDownloadBtn = document.getElementById('lightboxDownloadBtn');
  const lightboxSourceBtn = document.getElementById('lightboxSourceBtn');
  const btnCloseLightbox = document.getElementById('btnCloseLightbox');
  const btnLightboxOpenInBrowser = document.getElementById('btnLightboxOpenInBrowser');
  const btnLightboxCopyAddress = document.getElementById('btnLightboxCopyAddress');
  const btnLightboxPrev = document.getElementById('btnLightboxPrev');
  const btnLightboxNext = document.getElementById('btnLightboxNext');
  let currentLightboxImages = [];
  let currentLightboxIndex = -1;
  let currentLightboxZoom = 1.0;

  const videoModalBackdrop = document.getElementById('videoModalBackdrop');
  const videoModalTitle = document.getElementById('videoModalTitle');
  const videoIframe = document.getElementById('videoIframe');
  const btnCloseVideo = document.getElementById('btnCloseVideo');

  // Shortcuts & Panic
  const shortcutsModalBackdrop = document.getElementById('shortcutsModalBackdrop');
  const btnShortcuts = document.getElementById('btnShortcuts');
  const btnCloseShortcuts = document.getElementById('btnCloseShortcuts');
  const btnPanicWipe = document.getElementById('btnPanicWipe');
  const toastContainer = document.getElementById('toastContainer');

  // Autonomous Web Crawler & Native Search Index Studio
  const btnCrawlerStudioToggle = document.getElementById('btnCrawlerStudioToggle');
  const crawlerStudioModalBackdrop = document.getElementById('crawlerStudioModalBackdrop');
  const btnCloseCrawlerStudio = document.getElementById('btnCloseCrawlerStudio');
  const crawlerHeaderStatusDot = document.getElementById('crawlerHeaderStatusDot');
  const crawlerHudStatus = document.getElementById('crawlerHudStatus');
  const crawlerHudDocs = document.getElementById('crawlerHudDocs');
  const crawlerHudTerms = document.getElementById('crawlerHudTerms');
  const crawlerHudQueue = document.getElementById('crawlerHudQueue');
  const crawlerHudAvgWords = document.getElementById('crawlerHudAvgWords');
  const crawlerSeedUrl = document.getElementById('crawlerSeedUrl');
  const crawlerMaxPages = document.getElementById('crawlerMaxPages');
  const valMaxPages = document.getElementById('valMaxPages');
  const crawlerMaxDepth = document.getElementById('crawlerMaxDepth');
  const valMaxDepth = document.getElementById('valMaxDepth');
  const crawlerDelayMs = document.getElementById('crawlerDelayMs');
  const valDelayMs = document.getElementById('valDelayMs');
  const btnStartCrawl = document.getElementById('btnStartCrawl');
  const btnStopCrawl = document.getElementById('btnStopCrawl');
  const tabCrawlerTerminal = document.getElementById('tabCrawlerTerminal');
  const tabCrawlerDocs = document.getElementById('tabCrawlerDocs');
  const btnClearTerminalLogs = document.getElementById('btnClearTerminalLogs');
  const btnClearCrawlerIndex = document.getElementById('btnClearCrawlerIndex');
  const crawlerTerminalBox = document.getElementById('crawlerTerminalBox');
  const crawlerLogTerminal = document.getElementById('crawlerLogTerminal');
  const crawlerDocsBox = document.getElementById('crawlerDocsBox');
  const crawlerDocsTableBody = document.getElementById('crawlerDocsTableBody');
  const crawlerDocsCountBadge = document.getElementById('crawlerDocsCountBadge');

  const CRAWLER_PRESETS = {
    express: 'https://expressjs.com/en/starter/installing.html',
    sqlite: 'https://www.sqlite.org/docs.html',
    rust: 'https://doc.rust-lang.org/book/',
    arch: 'https://wiki.archlinux.org/title/Main_page'
  };

  let crawlerPollingInterval = null;
  let lastCrawlerLogKey = '';
  let isCrawlerActive = false;

  // Built-In Sandboxed Private Web Browser Elements
  const btnBrowserToggle = document.getElementById('btnBrowserToggle');
  const privateBrowserModalBackdrop = document.getElementById('privateBrowserModalBackdrop');
  const privateBrowserCard = document.getElementById('privateBrowserCard');
  const browserTabsStrip = document.getElementById('browserTabsStrip');
  const browserTabsList = document.getElementById('browserTabsList');
  const btnBrowserNewTab = document.getElementById('btnBrowserNewTab');
  const btnBrowserMaximize = document.getElementById('btnBrowserMaximize');
  const btnCloseBrowser = document.getElementById('btnCloseBrowser');
  const btnBrowserBack = document.getElementById('btnBrowserBack');
  const btnBrowserForward = document.getElementById('btnBrowserForward');
  const btnBrowserReload = document.getElementById('btnBrowserReload');
  const btnBrowserHome = document.getElementById('btnBrowserHome');
  const browserOmniboxForm = document.getElementById('browserOmniboxForm');
  const browserUrlInput = document.getElementById('browserUrlInput');
  const browserBlockedCount = document.getElementById('browserBlockedCount');
  const btnBrowserBurnTab = document.getElementById('btnBrowserBurnTab');
  const btnBrowserClipToNotes = document.getElementById('btnBrowserClipToNotes');
  const btnBrowserReaderToggle = document.getElementById('btnBrowserReaderToggle');
  const btnBrowserExternalLink = document.getElementById('btnBrowserExternalLink');
  const browserLoadingBar = document.getElementById('browserLoadingBar');
  const browserStartPage = document.getElementById('browserStartPage');
  const browserIframe = document.getElementById('browserIframe');
  const btnBrowserCurrentEngine = document.getElementById('btnBrowserCurrentEngine');
  const browserEngineDropdown = document.getElementById('browserEngineDropdown');
  const browserEngineLabel = document.getElementById('browserEngineLabel');
  const browserSuggestionsDropdown = document.getElementById('browserSuggestionsDropdown');

  // Downloads, extensions, developer tools, webviews and the fact card
  const browserWebviewsContainer = document.getElementById('browserWebviewsContainer');
  const btnBrowserDownloads = document.getElementById('btnBrowserDownloads');
  const browserDownloadsBadge = document.getElementById('browserDownloadsBadge');
  const browserDownloadsPopover = document.getElementById('browserDownloadsPopover');
  const btnOpenDownloadsFolder = document.getElementById('btnOpenDownloadsFolder');
  const btnClearDownloadsList = document.getElementById('btnClearDownloadsList');
  const browserDownloadsList = document.getElementById('browserDownloadsList');
  const btnBrowserExtensions = document.getElementById('btnBrowserExtensions');
  const btnBrowserDevTools = document.getElementById('btnBrowserDevTools');
  const extensionsModalBackdrop = document.getElementById('extensionsModalBackdrop');
  const btnCloseExtensionsModal = document.getElementById('btnCloseExtensionsModal');
  const btnLoadUnpackedExtension = document.getElementById('btnLoadUnpackedExtension');
  const extensionsInstalledList = document.getElementById('extensionsInstalledList');
  const extensionsCatalogGrid = document.getElementById('extensionsCatalogGrid');
  const knowledgeGraphSidebar = document.getElementById('knowledgeGraphSidebar');
  const btnZoomInLightbox = document.getElementById('btnZoomInLightbox');
  const btnZoomOutLightbox = document.getElementById('btnZoomOutLightbox');

  // Split View & AI Page Summarizer Elements
  const btnToggleSplitView = document.getElementById('btnToggleSplitView');
  const btnSummarizePage = document.getElementById('btnSummarizePage');
  const browserPrimaryPane = document.getElementById('browserPrimaryPane');
  const browserSplitResizer = document.getElementById('browserSplitResizer');
  const browserSecondaryPane = document.getElementById('browserSecondaryPane');
  const browserSecondaryForm = document.getElementById('browserSecondaryForm');
  const browserSecondaryUrlInput = document.getElementById('browserSecondaryUrlInput');
  const btnSecondarySwap = document.getElementById('btnSecondarySwap');
  const btnSecondaryReload = document.getElementById('btnSecondaryReload');
  const btnSecondaryClose = document.getElementById('btnSecondaryClose');
  const browserSecondaryIframe = document.getElementById('browserSecondaryIframe');
  const secondaryStartPlaceholder = document.getElementById('secondaryStartPlaceholder');

  // Page Summary Drawer Elements
  const pageSummaryDrawer = document.getElementById('pageSummaryDrawer');
  const btnCloseSummaryDrawer = document.getElementById('btnCloseSummaryDrawer');
  const summaryDrawerTitle = document.getElementById('summaryDrawerTitle');
  const summaryEngineBadge = document.getElementById('summaryEngineBadge');
  const summaryLoadingState = document.getElementById('summaryLoadingState');
  const summaryContentState = document.getElementById('summaryContentState');
  const summaryTakeawaysList = document.getElementById('summaryTakeawaysList');
  const summaryMarkdownBody = document.getElementById('summaryMarkdownBody');
  const summaryReadingTime = document.getElementById('summaryReadingTime');
  const summaryWordCount = document.getElementById('summaryWordCount');
  const btnCopySummary = document.getElementById('btnCopySummary');
  const btnClipSummaryToNotes = document.getElementById('btnClipSummaryToNotes');

  // Deep research, workspaces, page protection, passwords and floating video
  const btnToggleDeepResearch = document.getElementById('btnToggleDeepResearch');
  const deepResearchContainer = document.getElementById('deepResearchContainer');
  const browserWorkspacesBar = document.getElementById('browserWorkspacesBar');
  const btnToggleVerticalTabs = document.getElementById('btnToggleVerticalTabs');
  const browserVerticalSidebar = document.getElementById('browserVerticalSidebar');
  const browserVerticalTabsList = document.getElementById('browserVerticalTabsList');
  const btnVerticalNewTab = document.getElementById('btnVerticalNewTab');
  const btnCollapseVerticalSidebar = document.getElementById('btnCollapseVerticalSidebar');
  const browserShieldPill = document.getElementById('browserShieldPill');
  const browserShieldsPopover = document.getElementById('browserShieldsPopover');
  const shieldsTargetSite = document.getElementById('shieldsTargetSite');
  const btnClearSiteData = document.getElementById('btnClearSiteData');
  const btnBrowserScreenshot = document.getElementById('btnBrowserScreenshot');
  const btnBrowserPdfExport = document.getElementById('btnBrowserPdfExport');
  const btnBrowserPiP = document.getElementById('btnBrowserPiP');
  const pipFloatingPlayer = document.getElementById('pipFloatingPlayer');
  const pipDragHeader = document.getElementById('pipDragHeader');
  const pipActiveVideo = document.getElementById('pipActiveVideo');
  const btnPipReturn = document.getElementById('btnPipReturn');
  const btnPipClose = document.getElementById('btnPipClose');

  // Older versions (web archives)
  const btnBrowserTimeMachine = document.getElementById('btnBrowserTimeMachine');
  const timeMachineModalBackdrop = document.getElementById('timeMachineModalBackdrop');
  const btnCloseTimeMachine = document.getElementById('btnCloseTimeMachine');
  const timeMachineTargetUrl = document.getElementById('timeMachineTargetUrl');
  const timeMachineLoading = document.getElementById('timeMachineLoading');
  const timeMachineResult = document.getElementById('timeMachineResult');
  const timeMachineBadge = document.getElementById('timeMachineBadge');
  const timeMachineDate = document.getElementById('timeMachineDate');
  const timeMachineDesc = document.getElementById('timeMachineDesc');
  const btnOpenWaybackInBrowser = document.getElementById('btnOpenWaybackInBrowser');
  const btnOpenWaybackDirect = document.getElementById('btnOpenWaybackDirect');
  const linkArchiveToday = document.getElementById('linkArchiveToday');
  const linkWaybackCalendar = document.getElementById('linkWaybackCalendar');
  let activeTimeMachineSnapshotUrl = '';

  // Highlighter
  const aegisHighlighterToolbar = document.getElementById('aegisHighlighterToolbar');
  const btnHlAddNote = document.getElementById('btnHlAddNote');
  const btnHlClipScratchpad = document.getElementById('btnHlClipScratchpad');
  const btnHlDismiss = document.getElementById('btnHlDismiss');
  const btnScratchpadSyncHighlights = document.getElementById('btnScratchpadSyncHighlights');
  let currentSelectedText = '';
  let currentSelectionRange = null;

  // Browser Search Engines Definition
  const aegisSearchUrl = (q, tabId) => `/browser/search?tabId=${encodeURIComponent(tabId || '')}&q=${encodeURIComponent(q)}`;
  const BROWSER_ENGINES = {
    aegis: { id: 'aegis', label: 'Aegis', resolve: aegisSearchUrl },
    ddg: { id: 'ddg', label: 'DuckDuckGo', resolve: q => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}` },
    brave: { id: 'brave', label: 'Brave Search', resolve: q => `https://search.brave.com/search?q=${encodeURIComponent(q)}` },
    startpage: { id: 'startpage', label: 'Startpage', resolve: q => `https://www.startpage.com/do/dsearch?query=${encodeURIComponent(q)}` },
    bing: { id: 'bing', label: 'Bing', resolve: q => `https://www.bing.com/search?q=${encodeURIComponent(q)}` },
    wikipedia: { id: 'wikipedia', label: 'Wikipedia', resolve: q => `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(q)}` },
    github: { id: 'github', label: 'GitHub', resolve: q => `https://github.com/search?q=${encodeURIComponent(q)}` },
    mdn: { id: 'mdn', label: 'MDN Web Docs', resolve: q => `https://developer.mozilla.org/search?q=${encodeURIComponent(q)}` }
  };

  // Browser Omnibox Bang Shortcuts
  const BROWSER_BANGS = [
    { prefix: '!w', url: 'https://en.wikipedia.org/wiki/Special:Search?search=' },
    { prefix: '!wiki', url: 'https://en.wikipedia.org/wiki/Special:Search?search=' },
    { prefix: '!gh', url: 'https://github.com/search?q=' },
    { prefix: '!b', url: 'https://www.bing.com/search?q=' },
    { prefix: '!bing', url: 'https://www.bing.com/search?q=' },
    { prefix: '!g', url: '/browser/search?q=' },
    { prefix: '!google', url: '/browser/search?q=' },
    { prefix: '!yt', url: 'https://www.youtube.com/results?search_query=' },
    { prefix: '!so', url: 'https://stackoverflow.com/nocache?q=' },
    { prefix: '!mdn', url: 'https://developer.mozilla.org/search?q=' },
    { prefix: '!r', url: 'https://www.reddit.com/search/?q=' },
    { prefix: '!rd', url: 'https://www.reddit.com/search/?q=' },
    { prefix: '!hn', url: 'https://hn.algolia.com/?q=' },
    { prefix: '!ddg', url: 'https://html.duckduckgo.com/html/?q=' },
    { prefix: '!brave', url: 'https://search.brave.com/search?q=' },
    { prefix: '!sp', url: 'https://www.startpage.com/do/dsearch?query=' },
    { prefix: '!npm', url: 'https://www.npmjs.com/search?q=' },
    { prefix: '!pypi', url: 'https://pypi.org/search/?q=' },
    { prefix: '!crates', url: 'https://crates.io/search?q=' },
    { prefix: '!arxiv', url: 'https://arxiv.org/search/?query=' },
    { prefix: '!archive', url: 'https://web.archive.org/web/*/' }
  ];

  // Browser State
  const browserState = {
    tabs: [],
    activeTabId: null,
    isFullscreen: false,
    engine: localStorage.getItem('aegis_browser_engine') || 'aegis',
    activeWorkspace: 'personal',
    isVerticalTabs: false,
    isSplitView: false,
    splitRatio: 50,
    secondaryUrl: '',
    summaryData: null
  };


  function init() {
    initTheme();
    updateHudDisplay();
    updateAiToggleButton();
    initCustomLenses();
    updateBrowserEngineUI();
    attachEventListeners();
    loadVaultDocuments();
    checkWatchedFolderStatus();
    renderBlockedDomainsUI();
    loadScratchpad();
    initPhoneNav();
    initMenus();

    // Check direct query via URL params
    const urlParams = new URLSearchParams(window.location.search);
    const q = urlParams.get('q');
    const cat = urlParams.get('cat') || 'all';
    const lens = urlParams.get('lens') || 'all';
    if (q) {
      searchInput.value = q;
      state.currentCategory = cat;
      state.currentLens = lens;
      updateActiveCategoryTab(cat);
      setLens(lens);
      executeSearch(q, cat);
    } else if (urlParams.has('cat') || urlParams.has('lens')) {
      // App shortcuts open Aegis with a source already chosen but nothing to search yet.
      state.currentCategory = cat;
      updateActiveCategoryTab(cat);
      setLens(lens);
    }
    if (location.hash === '#privacy-lab') btnPrivacyLabToggle.click();
  }

  // =========================================================================
  // Colours: follow the device unless the person picks light or dark in Settings
  // =========================================================================
  function initTheme() {
    const choices = document.querySelectorAll('#themeChoices input[name="theme"]');
    const saved = localStorage.getItem('aegis_theme') || 'auto';
    choices.forEach(choice => {
      choice.checked = choice.value === saved;
      choice.addEventListener('change', () => applyTheme(choice.value));
    });
  }

  function applyTheme(theme) {
    if (theme === 'auto') {
      localStorage.removeItem('aegis_theme');
      delete document.documentElement.dataset.theme;
    } else {
      localStorage.setItem('aegis_theme', theme);
      document.documentElement.dataset.theme = theme;
    }
    syncFrameThemes();
  }

  // Pages Aegis writes into the private browser share its colours, but a frame can't see a theme
  // chosen here. Real websites don't link theme.css and are left alone.
  function syncFrameThemes() {
    const theme = document.documentElement.dataset.theme;
    [browserIframe, browserSecondaryIframe].forEach(frame => {
      let page = null;
      try { page = frame.contentDocument; } catch (e) {}
      if (!page?.querySelector('link[href="/theme.css"]')) return;
      if (theme) page.documentElement.dataset.theme = theme;
      else delete page.documentElement.dataset.theme;
    });
  }

  // =========================================================================
  // Phone navigation: buttons forward to the header button that owns each tool
  // =========================================================================
  function initPhoneNav() {
    const moreSheet = document.getElementById('phoneMoreSheet');
    const closeMore = () => { moreSheet.style.display = 'none'; };
    document.querySelectorAll('[data-opens]').forEach(el => {
      el.addEventListener('click', () => {
        closeMore();
        document.getElementById(el.dataset.opens)?.click();
      });
    });
    document.getElementById('btnPhoneMore').addEventListener('click', () => {
      moreSheet.style.display = moreSheet.style.display === 'none' ? 'flex' : 'none';
    });
    document.getElementById('btnClosePhoneMore').addEventListener('click', closeMore);
    moreSheet.addEventListener('click', (e) => { if (e.target === moreSheet) closeMore(); });
    document.getElementById('btnPhoneSearch').addEventListener('click', () => {
      closeMore();
      closeScreens();
      window.scrollTo({ top: 0 });
      searchInput.focus();
    });
  }

  // =========================================================================
  // Small menus built on <details>: one open at a time, closed by choosing or clicking away
  // =========================================================================
  function initMenus() {
    const closeMenus = (except) => document.querySelectorAll('details.menu[open]').forEach(menu => {
      if (menu !== except) menu.open = false;
    });
    document.addEventListener('click', (e) => {
      const menu = e.target.closest?.('details.menu');
      closeMenus(menu);
      if (menu && e.target.closest('.menu-item')) menu.open = false;
    });
    // Clicks inside an embedded page never reach this document; losing focus is the only signal.
    window.addEventListener('blur', () => closeMenus());
  }

  function attachEventListeners() {
    // Search Form Submit
    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = searchInput.value.trim();
      if (q) {
        closeSuggestions();
        executeSearch(q, state.currentCategory);
      } else {
        searchInput.focus();
      }
    });

    // AI Toggle
    btnToggleAi.addEventListener('click', () => {
      state.aiEnabled = !state.aiEnabled;
      localStorage.setItem('aegis_ai_enabled', state.aiEnabled);
      updateAiToggleButton();
      if (state.aiEnabled && state.currentQuery && state.results.length > 0) {
        triggerAiSynthesis(state.currentQuery, state.results);
      } else if (!state.aiEnabled) {
        aiSynthesisContainer.style.display = 'none';
      }
    });

    // Visual Lens / EXIF
    btnImageLens.addEventListener('click', () => exifModalBackdrop.style.display = 'flex');
    btnCloseExifModal.addEventListener('click', () => exifModalBackdrop.style.display = 'none');
    exifModalBackdrop.addEventListener('click', (e) => {
      if (e.target === exifModalBackdrop) exifModalBackdrop.style.display = 'none';
    });

    exifDropzone.addEventListener('click', () => exifFileInput.click());
    exifFileInput.addEventListener('change', handleExifFileUpload);
    exifDropzone.addEventListener('dragover', (e) => { e.preventDefault(); exifDropzone.classList.add('dragging'); });
    exifDropzone.addEventListener('dragleave', () => exifDropzone.classList.remove('dragging'));
    exifDropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      exifDropzone.classList.remove('dragging');
      if (e.dataTransfer.files?.[0]) processImageForExif(e.dataTransfer.files[0]);
    });
    btnDownloadScrubbedImg.addEventListener('click', downloadScrubbedImage);
    btnSearchCleanKeywords.addEventListener('click', searchByScrubbedKeywords);
    document.getElementById('btnExifChooseAnother').addEventListener('click', () => {
      exifFileInput.value = '';
      exifFileInput.click();
    });

    // Lenses Dropdown
    btnActiveLens.addEventListener('click', (e) => {
      e.stopPropagation();
      const isHidden = lensDropdownMenu.style.display === 'none';
      lensDropdownMenu.style.display = isHidden ? 'block' : 'none';
      btnActiveLens.setAttribute('aria-expanded', String(isHidden));
    });

    const closeLensMenu = () => {
      lensDropdownMenu.style.display = 'none';
      btnActiveLens.setAttribute('aria-expanded', 'false');
    };

    lensDropdownMenu.addEventListener('click', (e) => {
      const opt = e.target.closest('.lens-option');
      if (!opt) return;
      setLens(opt.dataset.lens);
      closeLensMenu();
      if (state.currentQuery) executeSearch(state.currentQuery, state.currentCategory);
    });

    document.addEventListener('click', (e) => {
      if (!btnActiveLens.contains(e.target) && !lensDropdownMenu.contains(e.target)) {
        closeLensMenu();
      }
    });

    // Power Search Filter Chips (Date, Filetype, Region, SafeSearch)
    powerFiltersBar.addEventListener('click', (e) => {
      const chip = e.target.closest('.filter-chip');
      if (!chip) return;

      const filters = { time: 'currentTimeFilter', filetype: 'currentFiletype', region: 'currentRegion', safesearch: 'currentSafeSearch' };
      const kind = Object.keys(filters).find(k => chip.dataset[k] !== undefined);
      if (!kind) return;
      state[filters[kind]] = chip.dataset[kind];

      const menu = chip.closest('details');
      menu.querySelectorAll('.filter-chip').forEach(c => c.classList.toggle('active', c === chip));
      menu.querySelector('summary span').textContent = chip.dataset.summary || chip.textContent.trim();
      menu.querySelector('summary').classList.toggle('active', chip !== menu.querySelector('.filter-chip'));

      if (state.currentQuery) {
        executeSearch(state.currentQuery, state.currentCategory);
      }
    });

    // Privacy Lab Auditor
    btnPrivacyLabToggle.addEventListener('click', () => {
      privacyLabModalBackdrop.style.display = 'flex';
      runPrivacyAudit();
    });
    btnClosePrivacyLab.addEventListener('click', () => privacyLabModalBackdrop.style.display = 'none');
    privacyLabModalBackdrop.addEventListener('click', (e) => {
      if (e.target === privacyLabModalBackdrop) privacyLabModalBackdrop.style.display = 'none';
    });
    btnRunPrivacyAudit.addEventListener('click', runPrivacyAudit);

    // Research Scratchpad
    btnScratchpadToggle.addEventListener('click', () => toggleScratchpad());
    btnCloseScratchpad.addEventListener('click', () => toggleScratchpad(false));
    scratchpadDrawer.addEventListener('click', (e) => { if (e.target === scratchpadDrawer) toggleScratchpad(false); });
    document.getElementById('tabNotesWrite').addEventListener('click', () => showNotesView('write'));
    document.getElementById('tabNotesPreview').addEventListener('click', () => showNotesView('preview'));
    scratchpadTextarea.addEventListener('input', updateScratchpad);
    btnScratchpadToVault.addEventListener('click', saveScratchpadToVault);
    btnExportMarkdownNote.addEventListener('click', exportScratchpadMarkdown);
    btnClipReaderToNotes.addEventListener('click', clipReaderToNotes);

    // Scratchpad Toolbar
    document.querySelectorAll('.tool-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        insertTextAtCursor(scratchpadTextarea, btn.dataset.insert);
        updateScratchpad();
      });
    });

    // Search Input & Suggestions
    let debounceTimer;
    searchInput.addEventListener('input', () => {
      const val = searchInput.value;
      btnClearSearch.style.display = val.length > 0 ? 'flex' : 'none';

      clearTimeout(debounceTimer);
      if (val.trim().length >= 2) {
        debounceTimer = setTimeout(() => fetchSuggestions(val.trim()), 180);
      } else {
        closeSuggestions();
      }
    });

    btnClearSearch.addEventListener('click', () => {
      searchInput.value = '';
      btnClearSearch.style.display = 'none';
      closeSuggestions();
      searchInput.focus();
    });

    // Category Tabs
    categoriesBar.addEventListener('click', (e) => {
      const tab = e.target.closest('.category-tab');
      if (!tab || !tab.dataset.category) return;
      const cat = tab.dataset.category;
      if (cat !== state.currentCategory) {
        state.currentCategory = cat;
        updateActiveCategoryTab(cat);
        if (state.currentQuery) executeSearch(state.currentQuery, cat);
      }
    });

    // Bang Chips
    document.querySelectorAll('.bang-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const bang = chip.dataset.bang;
        searchInput.value = bang;
        searchInput.focus();
        // Shortcuts that end in a space wait for the rest of the question; the others are complete.
        if (!bang.endsWith(' ')) executeSearch(bang, 'all');
      });
    });

    // Global Keydown
    window.addEventListener('keydown', handleGlobalKeydown);

    // Modals
    btnCloseReader.addEventListener('click', closeReaderModal);
    readerModalBackdrop.addEventListener('click', (e) => {
      if (e.target === readerModalBackdrop) closeReaderModal();
    });
    btnReaderPrint.addEventListener('click', () => window.print());

    btnCloseLightbox.addEventListener('click', () => {
      if (imageLightboxBackdrop) imageLightboxBackdrop.style.display = 'none';
    });
    imageLightboxBackdrop.addEventListener('click', (e) => {
      if (e.target === imageLightboxBackdrop) imageLightboxBackdrop.style.display = 'none';
    });

    if (btnLightboxOpenInBrowser) {
      btnLightboxOpenInBrowser.addEventListener('click', () => {
        if (currentLightboxIndex >= 0 && currentLightboxImages[currentLightboxIndex]) {
          const item = currentLightboxImages[currentLightboxIndex];
          const targetUrl = item.sourceUrl || item.proxiedUrl;
          if (imageLightboxBackdrop) imageLightboxBackdrop.style.display = 'none';
          openInPrivateBrowser(targetUrl, item.title);
        }
      });
    }
    if (btnLightboxCopyAddress) {
      btnLightboxCopyAddress.addEventListener('click', async () => {
        if (currentLightboxIndex >= 0 && currentLightboxImages[currentLightboxIndex]) {
          const item = currentLightboxImages[currentLightboxIndex];
          const urlToCopy = item.sourceUrl || item.proxiedUrl;
          copyText(urlToCopy, 'Image address copied');
        }
      });
    }
    if (btnLightboxPrev) {
      btnLightboxPrev.addEventListener('click', () => navigateImageLightbox(-1));
    }
    if (btnLightboxNext) {
      btnLightboxNext.addEventListener('click', () => navigateImageLightbox(1));
    }

    btnCloseVideo.addEventListener('click', closeVideoModal);
    videoModalBackdrop.addEventListener('click', (e) => {
      if (e.target === videoModalBackdrop) closeVideoModal();
    });

    // Vault Drawer
    btnVaultToggle.addEventListener('click', () => toggleVaultDrawer(true));
    btnCloseVault.addEventListener('click', () => toggleVaultDrawer(false));
    vaultDrawer.addEventListener('click', (e) => { if (e.target === vaultDrawer) toggleVaultDrawer(false); });
    vaultForm.addEventListener('submit', handleVaultAdd);
    btnSyncFolder.addEventListener('click', handleFolderSync);
    btnSearchAllVault.addEventListener('click', () => {
      toggleVaultDrawer(false);
      state.currentCategory = 'local';
      updateActiveCategoryTab('local');
      closeScreens();
      searchInput.value = '!doc ';
      searchInput.focus();
    });

    // Settings Modal
    btnSettingsToggle.addEventListener('click', () => {
      if (settingsModalBackdrop.style.display === 'none') openSettingsModal();
      else settingsModalBackdrop.style.display = 'none';
    });
    document.getElementById('brandLogo').addEventListener('click', (e) => {
      e.preventDefault();
      goHome();
      searchInput.focus();
    });
    btnCloseSettings.addEventListener('click', () => settingsModalBackdrop.style.display = 'none');
    settingsModalBackdrop.addEventListener('click', (e) => {
      if (e.target === settingsModalBackdrop) settingsModalBackdrop.style.display = 'none';
    });

    document.querySelectorAll('.settings-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.settings-tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.settings-pane').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        const paneId = btn.dataset.tab.replace('tab', 'pane');
        const pane = document.getElementById(paneId);
        if (pane) pane.classList.add('active');
      });
    });

    aiProviderSelect.addEventListener('change', () => {
      geminiKeyGroup.style.display = aiProviderSelect.value === 'gemini' ? 'block' : 'none';
    });
    btnSaveAiSettings.addEventListener('click', handleSaveAiSettings);

    btnAddBlockedDomain.addEventListener('click', handleAddBlockedDomain);
    newBlockedDomainInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); handleAddBlockedDomain(); }
    });

    btnRefreshTor.addEventListener('click', checkTorStatus);
    btnExportEncryptedVault.addEventListener('click', handleExportEncryptedVault);
    inputImportEncryptedVault.addEventListener('change', handleImportEncryptedVault);
    btnExportHtmlBookmarks.addEventListener('click', exportHtmlBookmarks);

    const searchUrlTemplate = document.getElementById('searchUrlTemplate');
    searchUrlTemplate.value = `${location.origin}/?q=%s`;
    btnOpenSearchHelper.addEventListener('click', () => copyText(searchUrlTemplate.value, 'Search address copied'));

    const linkOpenModeSelect = document.getElementById('linkOpenModeSelect');
    if (linkOpenModeSelect) {
      linkOpenModeSelect.value = state.linkOpenMode;
      linkOpenModeSelect.addEventListener('change', () => {
        state.linkOpenMode = linkOpenModeSelect.value;
        localStorage.setItem('aegis_link_open_mode', state.linkOpenMode);
        showToast(state.linkOpenMode === 'direct' ? 'Results now open in a normal tab' : 'Results now open in the private browser');
      });
    }

    btnShortcuts.addEventListener('click', () => shortcutsModalBackdrop.style.display = 'flex');
    btnCloseShortcuts.addEventListener('click', () => shortcutsModalBackdrop.style.display = 'none');
    shortcutsModalBackdrop.addEventListener('click', (e) => {
      if (e.target === shortcutsModalBackdrop) shortcutsModalBackdrop.style.display = 'none';
    });

    btnPanicWipe.addEventListener('click', () => {
      // One stray click would otherwise destroy every note and saved password. The keyboard
      // shortcut stays immediate for people who need it fast.
      if (confirm('Erase your notes, bookmarks, saved passwords, highlights, settings and open browser tabs from this device? This cannot be undone.')) {
        executePanicWipe();
      }
    });

    // Crawler Studio Event Listeners
    if (btnCrawlerStudioToggle) btnCrawlerStudioToggle.addEventListener('click', () => toggleCrawlerStudio());
    if (btnCloseCrawlerStudio) btnCloseCrawlerStudio.addEventListener('click', () => closeCrawlerStudio());
    if (crawlerStudioModalBackdrop) {
      crawlerStudioModalBackdrop.addEventListener('click', (e) => {
        if (e.target === crawlerStudioModalBackdrop) closeCrawlerStudio();
      });
    }

    document.querySelectorAll('.crawler-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const presetKey = btn.dataset.preset;
        if (CRAWLER_PRESETS[presetKey] && crawlerSeedUrl) {
          crawlerSeedUrl.value = CRAWLER_PRESETS[presetKey];
        }
      });
    });

    if (crawlerMaxPages) {
      crawlerMaxPages.addEventListener('input', () => {
        if (valMaxPages) valMaxPages.textContent = crawlerMaxPages.value;
      });
    }
    if (crawlerMaxDepth) {
      crawlerMaxDepth.addEventListener('input', () => {
        if (valMaxDepth) valMaxDepth.textContent = crawlerMaxDepth.value;
      });
    }
    if (crawlerDelayMs) {
      crawlerDelayMs.addEventListener('input', () => {
        if (valDelayMs) valDelayMs.textContent = `${crawlerDelayMs.value} ms`;
      });
    }

    if (btnStartCrawl) btnStartCrawl.addEventListener('click', handleStartCrawl);
    if (btnStopCrawl) btnStopCrawl.addEventListener('click', handleStopCrawl);
    if (btnClearTerminalLogs) {
      btnClearTerminalLogs.addEventListener('click', () => {
        if (crawlerLogTerminal) crawlerLogTerminal.innerHTML = '';
      });
    }
    if (btnClearCrawlerIndex) btnClearCrawlerIndex.addEventListener('click', handleClearIndex);

    if (tabCrawlerTerminal) {
      tabCrawlerTerminal.addEventListener('click', () => {
        tabCrawlerTerminal.classList.add('active');
        if (tabCrawlerDocs) tabCrawlerDocs.classList.remove('active');
        if (crawlerTerminalBox) crawlerTerminalBox.style.display = 'flex';
        if (crawlerDocsBox) crawlerDocsBox.style.display = 'none';
      });
    }
    if (tabCrawlerDocs) {
      tabCrawlerDocs.addEventListener('click', () => {
        tabCrawlerDocs.classList.add('active');
        if (tabCrawlerTerminal) tabCrawlerTerminal.classList.remove('active');
        if (crawlerTerminalBox) crawlerTerminalBox.style.display = 'none';
        if (crawlerDocsBox) crawlerDocsBox.style.display = 'block';
        fetchCrawlerPages();
      });
    }

    // Built-In Private Browser Event Listeners
    if (btnBrowserToggle) btnBrowserToggle.addEventListener('click', () => togglePrivateBrowser());
    if (btnCloseBrowser) btnCloseBrowser.addEventListener('click', () => closePrivateBrowser());
    if (btnBrowserNewTab) btnBrowserNewTab.addEventListener('click', () => createBrowserTab());
    if (btnBrowserMaximize) btnBrowserMaximize.addEventListener('click', () => toggleBrowserFullscreen());
    if (btnBrowserBack) btnBrowserBack.addEventListener('click', () => browserGoBack());
    if (btnBrowserForward) btnBrowserForward.addEventListener('click', () => browserGoForward());
    if (btnBrowserReload) btnBrowserReload.addEventListener('click', () => browserReload());
    if (btnBrowserHome) btnBrowserHome.addEventListener('click', () => browserGoHome());
    if (browserOmniboxForm) browserOmniboxForm.addEventListener('submit', handleBrowserOmniboxSubmit);
    if (btnBrowserBurnTab) btnBrowserBurnTab.addEventListener('click', () => burnActiveTab());
    if (btnBrowserClipToNotes) btnBrowserClipToNotes.addEventListener('click', () => clipBrowserPageToNotes());
    if (btnBrowserReaderToggle) btnBrowserReaderToggle.addEventListener('click', () => toggleBrowserReaderMode());
    if (btnBrowserExternalLink) {
      btnBrowserExternalLink.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const activeTab = getActiveBrowserTab();
        let targetUrl = activeTab?.url;
        if (targetUrl) {
          if (targetUrl.includes('/api/browser/proxy') || targetUrl.includes('/api/proxy')) {
            try {
              const parsed = new URL(targetUrl, location.origin);
              const unwrapped = parsed.searchParams.get('url');
              if (unwrapped && /^https?:\/\//i.test(unwrapped)) {
                targetUrl = unwrapped;
              }
            } catch(err) {}
          }
          if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
            if (window.aegisDesktop && window.aegisDesktop.isDesktop && typeof window.aegisDesktop.openExternal === 'function') {
              window.aegisDesktop.openExternal(targetUrl);
            } else {
              window.open(targetUrl, '_blank', 'noopener,noreferrer');
            }
          }
        }
      });
    }

    // Browser Engine Selector Listeners
    if (btnBrowserCurrentEngine) {
      btnBrowserCurrentEngine.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleBrowserEngineDropdown();
      });
    }

    if (browserEngineDropdown) {
      browserEngineDropdown.querySelectorAll('.engine-opt').forEach(opt => {
        opt.addEventListener('click', (e) => {
          e.stopPropagation();
          setBrowserEngine(opt.dataset.engine);
        });
      });
    }

    // Browser Omnibox Live Auto-Suggestions
    if (browserUrlInput) {
      browserUrlInput.addEventListener('input', handleBrowserOmniboxInput);
      browserUrlInput.addEventListener('keydown', handleBrowserOmniboxKeydown);
      browserUrlInput.addEventListener('focus', () => {
        browserUrlInput.select();
      });
      browserUrlInput.addEventListener('blur', () => {
        setTimeout(closeBrowserSuggestions, 180);
      });
    }

    document.querySelectorAll('.quick-link-card').forEach(card => {
      card.addEventListener('click', () => {
        const url = card.dataset.url;
        if (url) navigateActiveTab(url);
      });
    });

    window.addEventListener('message', handleBrowserIframeMessage);

    // -----------------------------------------------------------------------
    // Universal Iframe Navigation Tracker
    // Syncs parent URL bar & tab state on ANY navigation inside the iframe,
    // including "Next" buttons, pagination, link clicks, form submits, etc.
    // This fires for all non-Electron (web/iframe) browser sessions.
    // -----------------------------------------------------------------------
    if (browserIframe) {
      browserIframe.addEventListener('load', syncFrameThemes);
      browserSecondaryIframe.addEventListener('load', syncFrameThemes);
      browserIframe.addEventListener('load', () => {
        // Only process when browser modal is open and we have an active tab
        if (!privateBrowserModalBackdrop || privateBrowserModalBackdrop.style.display === 'none') return;
        const activeTab = getActiveBrowserTab();
        if (!activeTab) return;

        // Stop loading bar animation
        triggerLoadingBar(false);

        // Try to extract the real proxied URL from the iframe's current src/location
        // The iframe src could be: /api/browser/proxy?tabId=...&url=<encoded>
        // or it could be an Aegis search page /browser/search?...
        try {
          const iframeSrc = browserIframe.src || '';
          if (!iframeSrc || iframeSrc === 'about:blank') return;

          let realUrl = iframeSrc;
          let displayUrl = iframeSrc;

          if (iframeSrc.includes('/api/browser/proxy') || iframeSrc.includes('/api/proxy')) {
            const u = new URL(iframeSrc, window.location.origin);
            const extracted = u.searchParams.get('url');
            if (extracted && /^https?:\/\//i.test(extracted)) {
              realUrl = extracted;
              displayUrl = extracted;
            }
            // Update tab URL if it changed (navigation happened inside iframe)
            if (activeTab.url !== realUrl) {
              activeTab.url = realUrl;
              // Push to tab history for back/forward support
              if (activeTab.historyIndex < 0 || activeTab.history[activeTab.historyIndex] !== realUrl) {
                if (activeTab.historyIndex < activeTab.history.length - 1) {
                  activeTab.history = activeTab.history.slice(0, activeTab.historyIndex + 1);
                }
                activeTab.history.push(realUrl);
                activeTab.historyIndex = activeTab.history.length - 1;
              }
            }
          } else if (iframeSrc.includes('/browser/search')) {
            realUrl = iframeSrc;
            try {
              const qs = iframeSrc.split('?')[1] || '';
              const params = new URLSearchParams(qs);
              const q = params.get('q');
              displayUrl = q ? q : iframeSrc;
            } catch(e) {}
          }

          // Sync browser URL bar
          if (browserUrlInput && document.activeElement !== browserUrlInput) {
            browserUrlInput.value = formatDisplayUrl(displayUrl);
          }

          // Sync external link button
          updatePageActions(realUrl);

          // Sync the iframe data attributes
          browserIframe.setAttribute('data-loaded-tab-id', activeTab.id);
          browserIframe.setAttribute('data-loaded-url', activeTab.url);

          // Update nav button states
          updateNavButtonStates();
          renderBrowserTabs();
        } catch(err) {
          // silently ignore cross-origin iframe access errors
        }
      });
    }

    // Close floating menus when clicking into iframe or window loses focus
    window.addEventListener('blur', () => {
      closeBrowserSuggestions();
      if (browserEngineDropdown) {
        browserEngineDropdown.style.display = 'none';
        if (btnBrowserCurrentEngine) btnBrowserCurrentEngine.classList.remove('active');
      }
    });

    document.addEventListener('pointerdown', (e) => {
      if (!searchForm.contains(e.target)) closeSuggestions();
      if (browserOmniboxForm && !browserOmniboxForm.contains(e.target)) {
        closeBrowserSuggestions();
      }
      if (browserEngineDropdown && (!btnBrowserCurrentEngine || !btnBrowserCurrentEngine.contains(e.target))) {
        browserEngineDropdown.style.display = 'none';
        if (btnBrowserCurrentEngine) btnBrowserCurrentEngine.classList.remove('active');
      }
    });

    window.addEventListener('keydown', handleGlobalBrowserShortcuts);

    initCommandPalette();
    initBookmarksManager();
    initDossierExporter();
    initReaderPro();
    initChromeDownloads();
    initChromeExtensions();
    initMediaEnhancements();
    initDeepResearch();
    initVoiceSearch();
    initLensOcr();
    initWorkspacesAndVerticalTabs();
    initPageProtection();
    initPasswordVault();
    initBrowserMediaPiP();
    initPageCaptures();
    initSplitViewBrowsing();
    initAiPageSummarizer();
    initTimeMachine();
    initWebHighlighter();
    initSpotlightIntegration();
  }

  // =========================================================================
  // Primary Search Dispatcher
  // =========================================================================
  function clearSearchViews() {
    stopActiveTimer();
    if (resultsFeed) resultsFeed.innerHTML = '';
    if (imageResultsGrid) {
      imageResultsGrid.style.display = 'none';
      imageResultsGrid.innerHTML = '';
    }
    if (videoResultsGrid) {
      videoResultsGrid.style.display = 'none';
      videoResultsGrid.innerHTML = '';
    }
    if (instantAnswerContainer) {
      instantAnswerContainer.style.display = 'none';
      instantAnswerContainer.innerHTML = '';
    }
    if (knowledgeGraphSidebar) {
      knowledgeGraphSidebar.style.display = 'none';
      knowledgeGraphSidebar.innerHTML = '';
    }
    if (aiSynthesisContainer) {
      aiSynthesisContainer.style.display = 'none';
      aiSynthesisContainer.innerHTML = '';
    }
    if (deepResearchContainer && !state.deepResearchEnabled) {
      deepResearchContainer.style.display = 'none';
      deepResearchContainer.innerHTML = '';
    }
  }

  async function executeSearch(query, category = 'all') {
    state.currentQuery = query;
    state.selectedIndex = -1;

    if (!query) return;

    if (activeSearchController) activeSearchController.abort();
    const searchController = new AbortController();
    activeSearchController = searchController;

    // Reset UI
    clearSearchViews();
    searchHero.classList.add('hero-compact');
    document.body.classList.add('has-results');
    resultsSection.style.display = 'block';
    resultsSkeleton.style.display = 'block';
    btnClearSearch.style.display = 'flex';
    resultsCountText.textContent = 'Searching';
    closeScreens();
    document.title = `${query} - Aegis`;

    try {
      const blockedParam = state.blockedDomains.join(',');
      const params = new URLSearchParams({
        q: query,
        cat: category,
        lens: state.currentLens,
        time: state.currentTimeFilter,
        filetype: state.currentFiletype,
        region: state.currentRegion || '',
        safeSearch: state.currentSafeSearch || '',
        blocked: blockedParam
      });

      const res = await fetch(`/api/search?${params.toString()}`, { signal: searchController.signal });
      if (!res.ok) throw new Error(`The search server answered with HTTP ${res.status}.`);
      const data = await res.json();
      if (searchController !== activeSearchController) return;

      resultsSkeleton.style.display = 'none';

      // 1. Bang Redirect
      if (data.isBang && data.redirectUrl) {
        openInPrivateBrowser(data.redirectUrl, data.bang.name);
        resultsCountText.textContent = `Opened ${data.bang.name} in the private browser`;
        return;
      }

      // 2. Instant Answer
      if (data.instantAnswer) {
        renderInstantAnswer(data.instantAnswer);
      } else {
        instantAnswerContainer.style.display = 'none';
        instantAnswerContainer.innerHTML = '';
      }

      // 2.5 Knowledge Graph Sidebar
      if (data.knowledgeGraph) {
        renderKnowledgeGraph(data.knowledgeGraph);
      } else if (knowledgeGraphSidebar) {
        knowledgeGraphSidebar.style.display = 'none';
        knowledgeGraphSidebar.innerHTML = '';
      }

      // 3. Render results
      state.results = data.results || [];

      if (category === 'images') {
        renderImagesGrid(state.results);
        resultsCountText.textContent = describeMediaCount(state.results.length, 'image');
      } else if (category === 'videos') {
        renderVideosGrid(state.results);
        resultsCountText.textContent = describeMediaCount(state.results.length, 'video');
      } else {
        renderResults(state.results, data.query || query, Boolean(data.instantAnswer && instantAnswerContainer.innerHTML));

        // 4. Trigger AI Synthesis or Deep Research
        if (state.deepResearchEnabled && category === 'all') {
          triggerDeepResearch(query);
        } else if (state.aiEnabled && state.results.length > 0 && category === 'all') {
          triggerAiSynthesis(query, state.results);
        }
      }

    } catch (err) {
      if (err.name === 'AbortError' || searchController !== activeSearchController) return;
      resultsSkeleton.style.display = 'none';
      resultsCountText.textContent = '';
      const isNetworkFailure = err instanceof TypeError;
      const reason = isNetworkFailure
        ? 'Aegis could not reach its search server. If you run it yourself, check that it is still running, then try again.'
        : (err.message || 'Something went wrong while fetching results.');
      resultsFeed.innerHTML = `
        <div class="empty" role="alert">
          <h3>The search did not finish</h3>
          <p>${escapeHtml(reason)}</p>
          <button type="button" class="btn btn-primary btn-retry-search">Try again</button>
        </div>
      `;
      resultsFeed.querySelector('.btn-retry-search')?.addEventListener('click', () => executeSearch(query, category));
    }
  }

  function describeMediaCount(count, noun) {
    if (count === 0) return `No ${noun}s found`;
    return `${count} ${noun}${count === 1 ? '' : 's'}`;
  }

  // Result data comes from scraped pages, crawled sites and imported files, so a link's
  // scheme can't be trusted: anything but http(s)/mailto renders as an inert '#'.
  function safeHref(url) {
    if (!url) return '#';
    try {
      const parsed = new URL(url, window.location.origin);
      return SAFE_LINK_PROTOCOLS.includes(parsed.protocol) ? url : '#';
    } catch {
      return '#';
    }
  }

  function setLens(lensId) {
    const option = [...document.querySelectorAll('.lens-option')].find(opt => opt.dataset.lens === lensId);
    state.currentLens = option ? lensId : 'all';
    activeLensName.textContent = option ? option.querySelector('strong').textContent : 'All web';
    document.querySelectorAll('.lens-option').forEach(opt => {
      opt.classList.toggle('active', opt.dataset.lens === state.currentLens);
    });
  }

  // =========================================================================
  // Lenses people make themselves. The server keeps them in memory only, so each
  // start hands it the saved ones again before the first search can use them.
  // =========================================================================
  function initCustomLenses() {
    renderCustomLenses();
    state.customLenses.forEach(registerCustomLens);

    const nameInput = document.getElementById('customLensName');
    const domainsInput = document.getElementById('customLensDomains');
    document.getElementById('btnCreateCustomLens').addEventListener('click', async () => {
      const name = nameInput.value.trim();
      const domains = domainsInput.value.split(/[\s,]+/)
        .map(d => d.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''))
        .filter(d => d.includes('.'));
      if (!name || domains.length === 0) {
        showToast('Give the lens a name and at least one site, such as archlinux.org.', 'danger');
        return;
      }
      const lens = { id: `lens_${Date.now()}`, name, domains };
      if (!(await registerCustomLens(lens))) {
        showToast('The lens was not saved because the Aegis server did not answer.', 'danger');
        return;
      }
      state.customLenses.push(lens);
      saveCustomLenses();
      renderCustomLenses();
      nameInput.value = '';
      domainsInput.value = '';
      showToast(`Lens "${name}" added`);
    });
  }

  async function registerCustomLens(lens) {
    try {
      const res = await fetch('/api/lenses/custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lens)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  }

  function saveCustomLenses() {
    localStorage.setItem('aegis_custom_lenses', JSON.stringify(state.customLenses));
  }

  function renderCustomLenses() {
    document.getElementById('customLensOptions').innerHTML = state.customLenses.map(lens => `
      <button type="button" class="lens-option" data-lens="${escapeHtml(lens.id)}"><strong>${escapeHtml(lens.name)}</strong><small>${escapeHtml(lens.domains.join(', '))}</small></button>
    `).join('');

    const list = document.getElementById('customLensesList');
    list.innerHTML = state.customLenses.map(lens => `
      <span class="tag">${escapeHtml(lens.name)}<button type="button" data-id="${escapeHtml(lens.id)}" aria-label="Remove ${escapeHtml(lens.name)}">${icon('x')}</button></span>
    `).join('');
    list.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        state.customLenses = state.customLenses.filter(lens => lens.id !== btn.dataset.id);
        saveCustomLenses();
        renderCustomLenses();
        setLens(state.currentLens);
      });
    });
  }

  // =========================================================================
  // AI answer beside the results
  // =========================================================================
  async function triggerAiSynthesis(query, results) {
    aiSynthesisContainer.style.display = 'block';
    aiSynthesisContainer.innerHTML = `
      <section class="ai-card" aria-busy="true">
        <h2>AI answer</h2>
        <div class="bone-group"><i></i><i></i><i></i></div>
      </section>
    `;

    try {
      const res = await fetch('/api/ai/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          results: results.slice(0, 5),
          provider: state.aiConfig.provider || 'auto',
          apiKey: state.aiConfig.apiKey || '',
          model: state.aiConfig.model || ''
        })
      });

      const data = await res.json();
      if (query !== state.currentQuery) return;
      if (!data.success) {
        aiSynthesisContainer.style.display = 'none';
        return;
      }

      renderAiCard(data);

    } catch (e) {
      aiSynthesisContainer.style.display = 'none';
    }
  }

  function formatAiOverviewText(text) {
    if (!text) return '';
    const lines = text.split('\n');
    let inList = false;
    let html = '';

    for (let line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        if (inList) {
          html += '</ul>';
          inList = false;
        }
        continue;
      }

      if (trimmed.startsWith('###')) {
        if (inList) {
          html += '</ul>';
          inList = false;
        }
        const title = escapeHtml(trimmed.replace(/^###\s*/, ''));
        html += `<h3>${title}</h3>`;
        continue;
      }

      if (/^[-•*]\s+/.test(trimmed)) {
        if (!inList) {
          html += '<ul>';
          inList = true;
        }
        let itemContent = trimmed.replace(/^[-•*]\s+/, '');
        itemContent = escapeHtml(itemContent)
          .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
          .replace(/\s*\[(\d+)\]/g, '<a href="#result-$1" class="citation-pill" data-target-id="$1">$1</a>');
        html += `<li>${itemContent}</li>`;
        continue;
      }

      if (inList) {
        html += '</ul>';
        inList = false;
      }

      let pContent = escapeHtml(trimmed)
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\s*\[(\d+)\]/g, '<a href="#result-$1" class="citation-pill" data-target-id="$1">$1</a>');
      html += `<p>${pContent}</p>`;
    }

    if (inList) {
      html += '</ul>';
    }
    return html;
  }

  function renderAiCard(data) {
    const citations = data.citations || [];
    const followUps = data.followUps || [];
    const isLong = (data.answer || '').length > 620;
    const author = data.provider === 'extractive' ? 'the built-in offline summarizer' : (data.model || data.provider);

    // No site icons here: the only source for them is a Google address that would see every cited site.
    aiSynthesisContainer.innerHTML = `
      <section class="ai-card">
        <h2>AI answer</h2>
        <div class="ai-text ${isLong ? 'collapsed' : ''}" id="aiCardText">${formatAiOverviewText(data.answer)}</div>
        ${isLong ? '<button type="button" class="link-btn" id="btnToggleAiExpand" aria-expanded="false">Show all of it</button>' : ''}
        ${citations.length ? `
          <ol class="ai-sources">
            ${citations.map(c => `<li><a href="${escapeHtml(safeHref(c.url))}" class="ai-source" data-url="${escapeHtml(c.url)}" data-title="${escapeHtml(c.title)}" title="${escapeHtml(c.title)}">${escapeHtml(c.domain)}</a></li>`).join('')}
          </ol>
        ` : ''}
        <div class="row-actions">
          <button type="button" class="link-btn" id="btnCopyAiOverview">Copy</button>
          <button type="button" class="link-btn" id="btnSpeakAiSummary"><span>Listen</span></button>
        </div>
        ${followUps.length ? `
          <h3>Ask next</h3>
          <ul class="ai-next">${followUps.map(q => `<li><button type="button" class="link-btn ai-followup-chip" data-query="${escapeHtml(q)}">${escapeHtml(q)}</button></li>`).join('')}</ul>
        ` : ''}
        <p class="hint">Written by ${escapeHtml(author)} from the results on this page. Check anything that matters.</p>
      </section>
    `;

    aiSynthesisContainer.querySelectorAll('.ai-source').forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openResult(link.dataset.url, link.dataset.title);
      });
    });

    aiSynthesisContainer.querySelectorAll('.citation-pill').forEach(pill => {
      pill.addEventListener('click', (e) => {
        e.preventDefault();
        const targetCard = resultsFeed.children[parseInt(pill.dataset.targetId, 10) - 1];
        if (!targetCard) return;
        targetCard.classList.add('selected-result');
        targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => targetCard.classList.remove('selected-result'), 2200);
      });
    });

    const btnExpand = document.getElementById('btnToggleAiExpand');
    btnExpand?.addEventListener('click', () => {
      const collapsed = document.getElementById('aiCardText').classList.toggle('collapsed');
      btnExpand.textContent = collapsed ? 'Show all of it' : 'Show less';
      btnExpand.setAttribute('aria-expanded', String(!collapsed));
    });

    const plainAnswer = (data.answer || '').replace(/\s*\[\d+\]/g, '').replace(/[#*]/g, '').trim();
    const btnSpeak = document.getElementById('btnSpeakAiSummary');
    btnSpeak.addEventListener('click', () => toggleSpeechNarration(plainAnswer, btnSpeak));
    document.getElementById('btnCopyAiOverview').addEventListener('click', () => copyText(plainAnswer, 'Answer copied'));

    aiSynthesisContainer.querySelectorAll('.ai-followup-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        searchInput.value = chip.dataset.query;
        executeSearch(chip.dataset.query, state.currentCategory);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  function toggleSpeechNarration(text, btn) {
    if (window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      btn.querySelector('span').textContent = 'Listen';
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.onend = () => { btn.querySelector('span').textContent = 'Listen'; };
    utterance.onerror = () => { btn.querySelector('span').textContent = 'Listen'; };

    btn.querySelector('span').textContent = 'Stop';
    window.speechSynthesis.speak(utterance);
  }

  // =========================================================================
  // Live Privacy Lab & Auditor
  // =========================================================================
  async function runPrivacyAudit() {
    const report = (statusEl, descId, status, tone, description) => {
      statusEl.textContent = status;
      statusEl.className = `check-status ${tone}`;
      document.getElementById(descId).textContent = description;
    };
    const summary = document.getElementById('labSummary');
    btnRunPrivacyAudit.disabled = true;
    summary.textContent = 'Checking this browser.';
    [statusWebRtc, statusCanvas, statusAudio, statusReferrer].forEach(el => {
      el.textContent = 'Checking';
      el.className = 'check-status';
    });

    const [ip, canvas, audio] = await Promise.all([probeLocalAddress(), probeCanvas(), probeAudio()]);
    let exposed = 0;

    if (ip.address) {
      exposed++;
      report(statusWebRtc, 'descWebRtc', 'Visible', 'bad', `WebRTC gives away ${ip.address}. Turn WebRTC off in this browser, or use an extension that limits it.`);
    } else {
      report(statusWebRtc, 'descWebRtc', 'Hidden', 'good', ip.supported
        ? 'WebRTC shows a random name instead of your address on the local network.'
        : 'WebRTC is turned off, so pages cannot ask for your address.');
    }

    if (canvas === 'readable') {
      exposed++;
      report(statusCanvas, 'descCanvas', 'Readable', 'bad', 'Pages can draw a hidden picture and recognise this browser by how it comes out.');
    } else {
      report(statusCanvas, 'descCanvas', canvas === 'noisy' ? 'Disguised' : 'Blocked', 'good', canvas === 'noisy'
        ? 'This browser changes hidden pictures slightly each time, so they cannot be used to recognise you.'
        : 'This browser does not let pages read pictures back.');
    }

    if (audio === 'readable') {
      exposed++;
      report(statusAudio, 'descAudio', 'Readable', 'bad', 'Pages can process a silent sound and recognise this browser by the result.');
    } else {
      report(statusAudio, 'descAudio', audio === 'noisy' ? 'Disguised' : 'Blocked', 'good', audio === 'noisy'
        ? 'This browser changes the result each time, so it cannot be used to recognise you.'
        : 'This browser does not let pages process sound silently.');
    }

    const referrer = await probeReferrer();
    if (referrer === 'sent') {
      exposed++;
      report(statusReferrer, 'descReferrer', 'Sent', 'bad', 'Sites you open from here are told you came from Aegis.');
    } else if (referrer === 'unknown') {
      report(statusReferrer, 'descReferrer', 'Not checked', '', 'The Aegis server did not answer. Run the check again.');
    } else {
      report(statusReferrer, 'descReferrer', 'Not sent', 'good', 'Sites you open from here are not told which page you came from.');
    }

    summary.textContent = exposed === 0
      ? 'Nothing here gives you away.'
      : `${exposed} of 4 checks show something a site could use to recognise this browser.`;
    btnRunPrivacyAudit.disabled = false;
  }

  // No STUN server is configured, so this never leaves the browser: only local candidates appear.
  // Browsers that protect the address report "something.local" instead of an IP.
  function probeLocalAddress() {
    if (!window.RTCPeerConnection) return Promise.resolve({ supported: false });
    return new Promise((resolve) => {
      let pc;
      const finish = (address) => {
        try { pc.close(); } catch (e) {}
        resolve({ supported: true, address });
      };
      try {
        pc = new RTCPeerConnection();
        pc.createDataChannel('');
        pc.onicecandidate = ({ candidate }) => {
          if (!candidate) return finish();
          const address = candidate.address || candidate.candidate.split(' ')[4] || '';
          if (/^[\d.]+$|:/.test(address)) finish(address);
        };
        pc.createOffer().then(offer => pc.setLocalDescription(offer)).catch(() => finish());
        setTimeout(() => finish(), 1500);
      } catch (e) {
        resolve({ supported: false });
      }
    });
  }

  function probeCanvas() {
    const draw = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 180;
      canvas.height = 40;
      const ctx = canvas.getContext('2d');
      ctx.font = '18px serif';
      ctx.fillStyle = '#2b3fc0';
      ctx.fillText('Aegis canvas check', 4, 26);
      return ctx.getImageData(0, 0, 180, 40).data.join();
    };
    try {
      const first = draw();
      if (!/[1-9]/.test(first)) return 'blocked';
      return first === draw() ? 'readable' : 'noisy';
    } catch (e) {
      return 'blocked';
    }
  }

  async function probeAudio() {
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Offline) return 'blocked';
    const render = async () => {
      const ctx = new Offline(1, 2000, 44100);
      const osc = ctx.createOscillator();
      const compressor = ctx.createDynamicsCompressor();
      osc.type = 'triangle';
      osc.frequency.value = 10000;
      osc.connect(compressor);
      compressor.connect(ctx.destination);
      osc.start();
      const buffer = await ctx.startRendering();
      return buffer.getChannelData(0).join();
    };
    try {
      const first = await render();
      if (!/[1-9]/.test(first)) return 'blocked';
      return first === await render() ? 'readable' : 'noisy';
    } catch (e) {
      return 'blocked';
    }
  }

  // The page's own policy header decides what every outgoing link and request reveals.
  async function probeReferrer() {
    try {
      const res = await fetch('/', { method: 'HEAD', cache: 'no-store' });
      const policy = (res.headers.get('Referrer-Policy') || '').toLowerCase();
      return policy.includes('no-referrer') || policy.includes('same-origin') ? 'hidden' : 'sent';
    } catch (e) {
      return 'unknown';
    }
  }

  // =========================================================================
  // Research Scratchpad & Markdown Compiler
  // =========================================================================
  function toggleScratchpad(show) {
    const isShowing = scratchpadDrawer.style.display !== 'none';
    const target = show !== undefined ? show : !isShowing;
    scratchpadDrawer.style.display = target ? 'flex' : 'none';
    if (target) {
      showNotesView('write');
      scratchpadTextarea.focus();
      updateScratchpad();
    }
  }

  function showNotesView(view) {
    const isPreview = view === 'preview';
    document.getElementById('tabNotesWrite').classList.toggle('active', !isPreview);
    document.getElementById('tabNotesPreview').classList.toggle('active', isPreview);
    document.getElementById('paneNotesWrite').style.display = isPreview ? 'none' : 'flex';
    scratchpadPreviewBody.style.display = isPreview ? 'block' : 'none';
  }

  function updateScratchpad() {
    const content = scratchpadTextarea.value;
    localStorage.setItem('aegis_scratchpad', content);

    // Render preview
    const rendered = renderSimpleMarkdown(content);
    scratchpadPreviewBody.innerHTML = rendered || '<p class="hint">Nothing to preview yet.</p>';

    // Words stats
    const words = content.trim() ? content.trim().split(/\s+/).length : 0;
    scratchpadStats.textContent = `${words} word${words === 1 ? '' : 's'}`;
  }

  function loadScratchpad() {
    const saved = localStorage.getItem('aegis_scratchpad');
    if (saved) {
      scratchpadTextarea.value = saved;
      updateScratchpad();
    }
  }

  // Text is escaped first, so the only HTML in the output is what these rules add.
  function renderMarkdownTable(block) {
    const rows = block.trim().split('\n').map(row => row.trim().replace(/^\||\|$/g, '').split('|'));
    const cells = (row, tag) => `<tr>${row.map(cell => `<${tag}>${cell.trim()}</${tag}>`).join('')}</tr>`;
    return `<div class="table-wrap"><table class="table"><thead>${cells(rows[0], 'th')}</thead><tbody>${rows.slice(2).map(row => cells(row, 'td')).join('')}</tbody></table></div>\n`;
  }

  function renderSimpleMarkdown(text) {
    if (!text) return '';
    return escapeHtml(text)
      .replace(/^### (.*$)/gim, '<h3>$1</h3>')
      .replace(/^## (.*$)/gim, '<h2>$1</h2>')
      .replace(/^# (.*$)/gim, '<h1>$1</h1>')
      .replace(MARKDOWN_LINK, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/^&gt; (.*$)/gim, '<blockquote>$1</blockquote>')
      .replace(/^- (.*$)/gim, '<li>$1</li>')
      .replace(/((?:<li>.*<\/li>\n?)+)/g, (list) => `<ul>${list.replace(/\n/g, '')}</ul>`)
      .replace(/(?:^\|.*\|[ \t]*\n)\|[-:| ]+\|[ \t]*\n(?:\|.*\|[ \t]*(?:\n|$))+/gm, renderMarkdownTable)
      .replace(/(<\/(?:h[1-3]|ul|div|blockquote)>)\n+/g, '$1')
      .replace(/\n\n/g, '<p></p>')
      .replace(/\n/g, '<br>');
  }

  function insertTextAtCursor(textarea, textToInsert) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = textarea.value;
    textarea.value = text.substring(0, start) + textToInsert + text.substring(end);
    textarea.selectionStart = textarea.selectionEnd = start + textToInsert.length;
    textarea.focus();
  }

  function appendToNotes(markdown, message = 'Saved to notes') {
    scratchpadTextarea.value += (scratchpadTextarea.value.trim() ? '\n\n' : '') + markdown.trim() + '\n';
    updateScratchpad();
    showToast(message);
  }

  function clipResultToScratchpad(title, url, snippet) {
    appendToNotes(`### ${url ? `[${title}](${url})` : title}\n> ${snippet || ''}`);
  }

  function clipReaderToNotes() {
    const title = readerModalTitle.textContent;
    const url = readerDirectLink.getAttribute('href');
    const text = readerModalBody.innerText.trim();
    const excerpt = text.length > 1000 ? `${text.slice(0, 1000)}...` : text;
    appendToNotes(`## ${url && url !== '#' ? `[${title}](${url})` : title}\n${excerpt.replace(/^/gm, '> ')}`);
  }

  async function saveScratchpadToVault() {
    const content = scratchpadTextarea.value.trim();
    if (!content) {
      showToast('Your notes are empty.', 'danger');
      return;
    }
    const firstLine = content.split('\n')[0].replace(/^#+\s*/, '').replace(MARKDOWN_LINK, '$1') || 'Note';

    try {
      const res = await fetch('/api/vault/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: firstLine, content, tags: ['scratchpad', 'notes'] })
      });
      const data = await res.json();
      if (data.success) {
        showToast('Saved to your vault');
        loadVaultDocuments();
      } else {
        showToast(data.error || 'The vault did not accept the note.', 'danger');
      }
    } catch (e) {
      showToast('Not saved: the Aegis server did not answer.', 'danger');
    }
  }

  function exportScratchpadMarkdown() {
    downloadFile(scratchpadTextarea.value, 'text/markdown', `aegis-notes-${new Date().toISOString().slice(0, 10)}.md`);
  }

  // =========================================================================
  // Visual Lens & On-Device EXIF Scrubber
  // =========================================================================
  function handleExifFileUpload(e) {
    const file = e.target.files?.[0];
    if (file) processImageForExif(file);
  }

  function processImageForExif(file) {
    currentImageName = file.name.replace(/\.[^.]+$/, '');
    const reader = new FileReader();

    reader.onload = (e) => {
      const dataUrl = e.target.result;
      exifPreviewImg.src = dataUrl;
      currentScrubbedBlob = null;
      document.getElementById('exifOcrContainer').style.display = 'none';
      exifSummaryText.textContent = 'Reading the image';
      exifTagsList.textContent = '';
      exifResultArea.style.display = 'grid';
      exifDropzone.style.display = 'none';

      // Perform on-device canvas scrubber
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);

        canvas.toBlob((blob) => {
          currentScrubbedBlob = blob;
          exifSummaryText.textContent = 'The clean copy is ready.';
          const fileKb = Math.ceil(file.size / 1024).toLocaleString();
          exifTagsList.textContent = `${file.name}, ${img.naturalWidth} by ${img.naturalHeight} pixels, ${fileKb} KB. The copy is redrawn from the pixels alone, so nothing stored in the file carries over.`;
        }, 'image/jpeg', 0.92);
      };
      img.onerror = () => {
        exifSummaryText.textContent = 'This file could not be read as an image. Choose another.';
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  function downloadScrubbedImage() {
    if (!currentScrubbedBlob) return;
    downloadFile(currentScrubbedBlob, 'image/jpeg', `clean-${currentImageName}.jpg`);
  }

  function searchByScrubbedKeywords() {
    exifModalBackdrop.style.display = 'none';
    const cleanName = currentImageName.replace(/[_-]/g, ' ');
    searchInput.value = cleanName;
    executeSearch(cleanName, state.currentCategory);
  }

  // =========================================================================
  // Standard Results Feed Rendering
  // =========================================================================
  function openResult(targetUrl, title) {
    if (state.linkOpenMode === 'direct') {
      window.open(safeHref(targetUrl), '_blank', 'noopener,noreferrer');
      return;
    }
    openInPrivateBrowser(targetUrl, title);
  }

  function renderResults(results, query, hasInstantAnswer = false) {
    imageResultsGrid.style.display = 'none';
    videoResultsGrid.style.display = 'none';

    if (!results || results.length === 0) {
      resultsCountText.textContent = '';
      // A calculation or a password is a complete answer; "nothing found" under it would be wrong.
      resultsFeed.innerHTML = hasInstantAnswer ? '' : `
        <div class="empty">
          <h3>Nothing found for ${escapeHtml(query)}</h3>
          <p>${state.currentCategory === 'local'
            ? 'Your vault has no document with these words. Add documents from Vault in the header.'
            : 'Try fewer or different words, or search All web without filters.'}</p>
          ${state.currentCategory !== 'all' || state.currentLens !== 'all' || state.currentTimeFilter || state.currentFiletype || state.currentRegion
            ? '<button type="button" class="btn" id="btnResetSearch">Search everywhere</button>' : ''}
        </div>
      `;
      document.getElementById('btnResetSearch')?.addEventListener('click', () => {
        resetFilters();
        executeSearch(state.currentQuery, 'all');
      });
      return;
    }

    resultsCountText.textContent = `${results.length} result${results.length === 1 ? '' : 's'}`;
    const queryTokens = query.toLowerCase().split(/\s+/).filter(t => t.length > 2);

    resultsFeed.innerHTML = results.map((item, index) => {
      const isLocal = item.isLocalDoc;
      const isNative = item.isNativeDoc || item.source === 'native_engine' || item.category === 'own';
      const where = isLocal ? 'From your vault' : displayAddress(item);

      return `
        <article class="result-card" data-index="${index}">
          <p class="result-url">${escapeHtml(where)}${isNative ? ' <span class="result-own">In your own index</span>' : ''}</p>
          <h3><a href="${escapeHtml(isLocal ? '#' : safeHref(item.url))}" class="result-title-link no-intercept" data-index="${index}">${escapeHtml(item.title)}</a></h3>
          <p class="result-snippet">${highlightText(item.snippet || '', queryTokens)}</p>
          <div class="row-actions">
            ${isLocal
              ? `<button type="button" class="link-btn" data-do="read">Read</button>`
              : `<button type="button" class="link-btn" data-do="private">Open privately</button>`}
            <button type="button" class="link-btn btn-clip-note" data-do="note">Save to notes</button>
            ${isLocal ? '' : `
              <details class="menu">
                <summary class="link-btn">More</summary>
                <div class="menu-pop">
                  <button type="button" class="menu-item btn-proxy-reader" data-do="read">${icon('book')}Read without trackers</button>
                  <button type="button" class="menu-item" data-do="bookmark">${icon('bookmark')}Bookmark</button>
                  <button type="button" class="menu-item" data-do="copy">${icon('copy')}Copy link</button>
                  <button type="button" class="menu-item" data-do="archive">${icon('clock')}Older versions</button>
                  ${item.domain ? `<button type="button" class="menu-item" data-do="block">${icon('ban')}Block ${escapeHtml(item.domain)}</button>` : ''}
                </div>
              </details>
            `}
          </div>
        </article>
      `;
    }).join('');
  }

  function displayAddress(item) {
    try {
      const url = new URL(item.url);
      const path = decodeURIComponent(url.pathname).replace(/\/$/, '');
      return url.hostname.replace(/^www\./, '') + path;
    } catch (e) {
      return item.domain || item.url || '';
    }
  }

  function resetFilters() {
    state.currentCategory = 'all';
    updateActiveCategoryTab('all');
    setLens('all');
    document.querySelectorAll('#powerFiltersBar details').forEach(menu => {
      const first = menu.querySelector('.filter-chip');
      const filters = { time: 'currentTimeFilter', filetype: 'currentFiletype', region: 'currentRegion', safesearch: 'currentSafeSearch' };
      state[filters[menu.dataset.filterMenu]] = first.dataset[menu.dataset.filterMenu];
      menu.querySelectorAll('.filter-chip').forEach(c => c.classList.toggle('active', c === first));
      menu.querySelector('summary span').textContent = first.dataset.summary || first.textContent.trim();
      menu.querySelector('summary').classList.remove('active');
    });
  }

  // One listener for every result: the list is replaced on each search, the container is not.
  resultsFeed.addEventListener('click', (e) => {
    const card = e.target.closest('.result-card');
    const item = card && state.results[parseInt(card.dataset.index, 10)];
    if (!item) return;

    if (e.target.closest('.result-title-link')) {
      // Ctrl, Cmd, Shift and middle click keep their usual meaning of "a normal tab".
      if (!item.isLocalDoc && (e.ctrlKey || e.metaKey || e.shiftKey)) return;
      e.preventDefault();
      e.stopPropagation();
      if (item.isLocalDoc) openVaultDocument(item);
      else openResult(item.url, item.title);
      return;
    }

    const actions = {
      private: () => openInPrivateBrowser(item.url, item.title),
      read: () => (item.isLocalDoc ? openVaultDocument(item) : openProxyReader(item.url, item.title)),
      note: () => clipResultToScratchpad(item.title, item.url, item.snippet),
      bookmark: () => saveBookmark(item),
      copy: () => copyText(item.url, 'Link copied'),
      archive: () => openTimeMachineForUrl(item.url),
      block: () => muteDomain(item.domain)
    };
    actions[e.target.closest('[data-do]')?.dataset.do]?.();
  });

  function openImageLightbox(idx) {
    if (!currentLightboxImages || !currentLightboxImages[idx]) return;
    currentLightboxIndex = idx;
    const item = currentLightboxImages[idx];
    currentLightboxZoom = 1.0;
    if (lightboxImage) {
      lightboxImage.style.transform = 'scale(1)';
      lightboxImage.src = item.proxiedUrl || item.sourceUrl;
      lightboxImage.setAttribute('referrerpolicy', 'no-referrer');
    }
    if (lightboxTitle) {
      lightboxTitle.textContent = item.title || 'Image';
      const size = item.width && item.height ? `${item.width} by ${item.height} pixels` : '';
      document.getElementById('lightboxMeta').textContent = [size, item.domain].filter(Boolean).join(', from ');
    }
    if (lightboxDownloadBtn) {
      lightboxDownloadBtn.href = item.proxiedUrl || item.sourceUrl;
      lightboxDownloadBtn.download = `${(item.title || 'image').replace(/[^a-zA-Z0-9_-]/g, '_')}.jpg`;
    }
    if (lightboxSourceBtn) {
      lightboxSourceBtn.href = item.sourceUrl || item.proxiedUrl || '#';
      lightboxSourceBtn.dataset.url = item.sourceUrl || '';
      lightboxSourceBtn.dataset.title = item.title || '';
    }
    if (imageLightboxBackdrop) {
      imageLightboxBackdrop.style.display = 'flex';
    }
  }

  function navigateImageLightbox(delta) {
    if (!currentLightboxImages || currentLightboxImages.length === 0) return;
    let nextIdx = currentLightboxIndex + delta;
    if (nextIdx < 0) nextIdx = currentLightboxImages.length - 1;
    if (nextIdx >= currentLightboxImages.length) nextIdx = 0;
    openImageLightbox(nextIdx);
  }

  // =========================================================================
  // Media Grids (Images & Videos)
  // =========================================================================
  function renderImagesGrid(images) {
    resultsFeed.innerHTML = '';
    imageResultsGrid.style.display = 'grid';

    currentLightboxImages = images || [];
    currentLightboxIndex = -1;

    if (!images || images.length === 0) {
      imageResultsGrid.innerHTML = `
        <div class="empty">
          <h3>No images found</h3>
          <p>Try fewer or different words.</p>
        </div>
      `;
      return;
    }

    imageResultsGrid.innerHTML = images.map((img, idx) => {
      const displaySrc = img.proxiedUrl || img.sourceUrl || '';
      return `
        <button type="button" class="image-card" data-idx="${idx}">
          <img src="${escapeHtml(displaySrc)}" alt="" loading="lazy" referrerpolicy="no-referrer">
          <strong>${escapeHtml(img.title)}</strong>
          <span>${escapeHtml(img.domain || '')}</span>
        </button>
      `;
    }).join('');

    imageResultsGrid.querySelectorAll('.image-card').forEach(card => {
      card.querySelector('img').addEventListener('error', () => card.classList.add('no-picture'));
      card.addEventListener('click', () => {
        const idx = parseInt(card.dataset.idx, 10);
        openImageLightbox(idx);
      });
    });
  }

  function renderVideosGrid(videos) {
    resultsFeed.innerHTML = '';
    videoResultsGrid.style.display = 'grid';

    if (!videos || videos.length === 0) {
      videoResultsGrid.innerHTML = `
        <div class="empty">
          <h3>No videos found</h3>
          <p>Try fewer or different words.</p>
        </div>
      `;
      return;
    }

    videoResultsGrid.innerHTML = videos.map((vid, idx) => `
      <button type="button" class="video-card" data-idx="${idx}">
        <span class="video-thumb"><img src="${escapeHtml(vid.thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer">${icon('play')}</span>
        <strong>${escapeHtml(vid.title)}</strong>
        <span>${escapeHtml(vid.source)}</span>
      </button>
    `).join('');

    videoResultsGrid.querySelectorAll('.video-card').forEach(card => {
      card.addEventListener('click', () => {
        const idx = parseInt(card.dataset.idx, 10);
        const item = videos[idx];
        if (!item) return;

        videoModalTitle.textContent = item.title;
        videoIframe.src = safeHref(item.embedUrl);
        document.getElementById('btnVideoOpenInBrowser').onclick = () => {
          closeVideoModal();
          openInPrivateBrowser(item.url || item.embedUrl, item.title);
        };
        videoModalBackdrop.style.display = 'flex';
      });
    });
  }

  function closeVideoModal() {
    videoModalBackdrop.style.display = 'none';
    videoIframe.src = 'about:blank';
  }

  // =========================================================================
  // Anonymous Proxy Reader Modal
  // =========================================================================
  // Page HTML comes from strangers and is shown inside Aegis itself, next to saved passwords.
  // The server strips scripts; this keeps only plain reading markup on top of that, and fetches
  // pictures through Aegis so the original site never sees this browser.
  const READER_TAGS = new Set(['A', 'ABBR', 'B', 'BLOCKQUOTE', 'BR', 'CAPTION', 'CITE', 'CODE', 'DD', 'DEL', 'DIV', 'DL', 'DT', 'EM', 'FIGCAPTION', 'FIGURE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR', 'I', 'IMG', 'KBD', 'LI', 'MARK', 'OL', 'P', 'PRE', 'Q', 'S', 'SAMP', 'SECTION', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TIME', 'TR', 'U', 'UL', 'VAR']);
  const READER_DROP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'SVG', 'MATH', 'LINK', 'META', 'BASE', 'NAV', 'AUDIO', 'VIDEO', 'CANVAS', 'NOSCRIPT']);

  function cleanReaderHtml(html) {
    const source = new DOMParser().parseFromString(html, 'text/html').body;
    const copyChildren = (from, to) => from.childNodes.forEach(node => {
      if (node.nodeType === Node.TEXT_NODE) {
        to.appendChild(document.createTextNode(node.data));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.tagName.toUpperCase();
      if (READER_DROP.has(tag)) return;
      if (!READER_TAGS.has(tag)) {
        copyChildren(node, to);
        return;
      }
      const el = document.createElement(tag);
      if (tag === 'IMG') {
        const src = node.getAttribute('src') || '';
        if (!/^https?:\/\//i.test(src)) return;
        el.src = `/api/proxy/image?url=${encodeURIComponent(src)}`;
        el.alt = node.getAttribute('alt') || '';
        el.loading = 'lazy';
        el.addEventListener('error', () => el.remove());
      } else if (tag === 'A') {
        const href = safeHref(node.getAttribute('href'));
        if (href !== '#') {
          el.href = href;
          el.rel = 'noopener noreferrer';
        }
      } else if (tag === 'TD' || tag === 'TH') {
        ['colspan', 'rowspan'].forEach(name => { if (/^\d+$/.test(node.getAttribute(name))) el.setAttribute(name, node.getAttribute(name)); });
      }
      copyChildren(node, el);
      to.appendChild(el);
    });
    const clean = document.createDocumentFragment();
    copyChildren(source, clean);
    return clean;
  }

  function showReader(title, byline) {
    readerModalBackdrop.style.display = 'flex';
    readerModalTitle.textContent = title;
    readerDocByline.textContent = byline;
    readerTrackersCount.textContent = '';
    readerReadingTime.textContent = '';
  }

  function openVaultDocument(doc) {
    showReader(doc.title, 'From your vault');
    readerDirectLink.style.display = 'none';
    readerDirectLink.setAttribute('href', '#');
    readerModalBody.innerHTML = renderSimpleMarkdown(doc.content || doc.snippet || '');
  }

  async function openProxyReader(url, title) {
    showReader(title || 'Loading', 'Fetching the page and taking out trackers');
    readerDirectLink.style.display = '';
    readerDirectLink.href = safeHref(url);
    readerModalBody.innerHTML = '<div class="bone-group"><i></i><i></i><i></i></div><div class="bone-group"><i></i><i></i><i></i></div>';

    try {
      const res = await fetch(`/api/proxy?url=${encodeURIComponent(url)}`);
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'The page could not be read.');

      readerModalTitle.textContent = data.title || title;
      readerDocByline.textContent = data.author && data.author !== data.domain ? `${data.author}, ${data.domain}` : data.domain;
      readerReadingTime.textContent = data.readingTime;
      readerModalBody.replaceChildren(cleanReaderHtml(data.sanitizedHtml));

      if (data.trackersBlocked > 0) {
        readerTrackersCount.textContent = `${data.trackersBlocked} tracker${data.trackersBlocked === 1 ? '' : 's'} and ads removed`;
        addTrackersRemoved(data.trackersBlocked);
      }
    } catch (err) {
      readerModalTitle.textContent = title || 'This page could not be read';
      readerDocByline.textContent = '';
      readerModalBody.innerHTML = `
        <p>The site refused the request or took too long, so there is nothing to show here.</p>
        <p><button type="button" class="btn btn-primary" id="btnReaderFallback">Open in the private browser</button></p>
      `;
      document.getElementById('btnReaderFallback').addEventListener('click', () => {
        closeReaderModal();
        openInPrivateBrowser(url, title);
      });
    }
  }

  function closeReaderModal() {
    readerModalBackdrop.style.display = 'none';
    readerModalBody.innerHTML = '';
    if (window.speechSynthesis && window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      const btnSpeak = document.getElementById('btnReaderSpeak');
      if (btnSpeak && btnSpeak.querySelector('span')) {
        btnSpeak.querySelector('span').textContent = 'Listen';
      }
    }
  }

  // =========================================================================
  // Local Document Vault & Folder Watcher
  // =========================================================================
  function toggleVaultDrawer(show) {
    vaultDrawer.style.display = show ? 'flex' : 'none';
    if (show) {
      loadVaultDocuments();
      checkWatchedFolderStatus();
    }
  }

  async function loadVaultDocuments() {
    try {
      const res = await fetch('/api/vault/list');
      const data = await res.json();
      if (data.documents) {
        vaultDocCount.textContent = data.documents.length;
        renderVaultList(data.documents);
      }
    } catch (e) {}
  }

  function renderVaultList(docs) {
    if (!docs || docs.length === 0) {
      vaultDocList.innerHTML = '<p class="empty-line">No documents yet. Add one above, or keep a folder in sync.</p>';
      return;
    }

    vaultDocList.innerHTML = docs.map(doc => `
      <article class="item">
        <h4><button type="button" class="link-btn btn-vault-open" data-id="${escapeHtml(doc.id)}">${escapeHtml(doc.title)}</button></h4>
        <p>${escapeHtml(doc.snippet)}</p>
        ${doc.tags?.length ? `<p class="hint">${escapeHtml(doc.tags.join(', '))}</p>` : ''}
        <button type="button" class="btn-icon btn-vault-del" data-id="${escapeHtml(doc.id)}" data-title="${escapeHtml(doc.title)}" title="Delete" aria-label="Delete ${escapeHtml(doc.title)}">${icon('trash')}</button>
      </article>
    `).join('');

    vaultDocList.querySelectorAll('.btn-vault-del').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!confirm(`Delete "${btn.dataset.title}" from your vault?`)) return;
        await fetch(`/api/vault/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
        showToast('Document deleted');
        loadVaultDocuments();
      });
    });

    vaultDocList.querySelectorAll('.btn-vault-open').forEach(btn => {
      btn.addEventListener('click', () => openVaultDocument(docs.find(doc => String(doc.id) === btn.dataset.id)));
    });
  }

  async function handleVaultAdd(e) {
    e.preventDefault();
    const title = document.getElementById('vaultDocTitle').value.trim();
    const tags = document.getElementById('vaultDocTags').value.trim();
    const content = document.getElementById('vaultDocContent').value.trim();
    if (!title || !content) return;

    try {
      const res = await fetch('/api/vault/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, tags, content })
      });
      const data = await res.json();
      if (data.success) {
        showToast(`"${title}" added to your vault`);
        vaultForm.reset();
        document.getElementById('vaultAddDetails').open = false;
        loadVaultDocuments();
      } else {
        showToast(data.error || 'The vault did not accept the document.', 'danger');
      }
    } catch (err) {
      showToast('Not added: the Aegis server did not answer.', 'danger');
    }
  }

  async function handleFolderSync() {
    const folder = watchedFolderPath.value.trim();
    if (!folder) {
      showToast('Enter the full path of a folder, such as /home/you/notes.', 'danger');
      return;
    }

    folderSyncStatusText.textContent = 'Reading the folder';

    try {
      const res = await fetch('/api/vault/watch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderPath: folder })
      });

      const data = await res.json();
      if (!data.success) {
        folderSyncStatusText.textContent = data.error;
        return;
      }

      folderSyncStatusText.textContent = `${data.status.indexedFilesCount} files in sync from ${data.status.watchedPath}`;
      loadVaultDocuments();

    } catch (e) {
      folderSyncStatusText.textContent = 'Not connected: the Aegis server did not answer.';
    }
  }

  async function checkWatchedFolderStatus() {
    try {
      const res = await fetch('/api/vault/watch/status');
      const data = await res.json();
      if (data.active) {
        watchedFolderPath.value = data.watchedPath;
        folderSyncStatusText.textContent = `${data.indexedFilesCount} files in sync from ${data.watchedPath}`;
      }
    } catch (e) {}
  }

  // =========================================================================
  // Settings Modal & Tor Checking
  // =========================================================================
  function openSettingsModal() {
    settingsModalBackdrop.style.display = 'flex';
    aiProviderSelect.value = state.aiConfig.provider || 'auto';
    geminiApiKeyInput.value = state.aiConfig.apiKey || '';
    aiModelInput.value = state.aiConfig.model || '';
    geminiKeyGroup.style.display = aiProviderSelect.value === 'gemini' ? 'block' : 'none';
    const linkOpenModeSelect = document.getElementById('linkOpenModeSelect');
    if (linkOpenModeSelect) linkOpenModeSelect.value = state.linkOpenMode;
    checkTorStatus();
  }

  function handleSaveAiSettings() {
    state.aiConfig = {
      provider: aiProviderSelect.value,
      apiKey: geminiApiKeyInput.value.trim(),
      model: aiModelInput.value.trim()
    };
    localStorage.setItem('aegis_ai_config', JSON.stringify(state.aiConfig));
    showToast('Changes saved');
  }

  async function checkTorStatus() {
    torStatusText.textContent = 'Checking';
    try {
      const res = await fetch('/api/tor/status');
      const data = await res.json();
      if (data.active) {
        torStatusText.textContent = `Tor is running on port ${data.port}.`;
      } else {
        torStatusText.textContent = 'Tor is not running on this machine. Start the Tor service or Tor Browser, then check again.';
      }
    } catch (e) {
      torStatusText.textContent = 'The Aegis server did not answer.';
    }
  }

  // =========================================================================
  // SEO Spam Filter
  // =========================================================================
  function handleAddBlockedDomain() {
    const d = newBlockedDomainInput.value.trim();
    if (!d) return;
    muteDomain(d);
    newBlockedDomainInput.value = '';
  }

  function muteDomain(domain) {
    if (!domain) return;
    const clean = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
    if (!clean.includes('.')) {
      showToast('Enter a site, such as pinterest.com.', 'danger');
      return;
    }
    if (!state.blockedDomains.includes(clean)) {
      state.blockedDomains.push(clean);
      saveBlockedDomains();
      renderBlockedDomainsUI();
      showToast(`${clean} is blocked`);
      if (state.currentQuery && settingsModalBackdrop.style.display === 'none') executeSearch(state.currentQuery, state.currentCategory);
    }
  }

  function renderBlockedDomainsUI() {
    if (!blockedDomainsList) return;
    blockedDomainsList.innerHTML = state.blockedDomains.map(d => `
      <span class="tag">${escapeHtml(d)}<button type="button" data-domain="${escapeHtml(d)}" aria-label="Unblock ${escapeHtml(d)}">${icon('x')}</button></span>
    `).join('');

    blockedDomainsList.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        const d = btn.dataset.domain;
        state.blockedDomains = state.blockedDomains.filter(item => item !== d);
        saveBlockedDomains();
        renderBlockedDomainsUI();
      });
    });
  }

  function loadBlockedDomains() {
    try {
      const stored = localStorage.getItem('aegis_blocked_domains');
      if (stored) return JSON.parse(stored);
    } catch (e) {}
    return ['pinterest.com', 'quora.com', 'expertvillage.com'];
  }

  function saveBlockedDomains() {
    try {
      localStorage.setItem('aegis_blocked_domains', JSON.stringify(state.blockedDomains));
    } catch (e) {}
  }

  function loadCustomLenses() {
    try {
      const stored = localStorage.getItem('aegis_custom_lenses');
      if (stored) return JSON.parse(stored);
    } catch (e) {}
    return [];
  }

  // =========================================================================
  // Client-Side AES-GCM 256-Bit Encrypted Vault Export / Import
  // =========================================================================
  async function handleExportEncryptedVault() {
    const password = vaultBackupPassword.value;
    if (!password || password.length < 8) {
      showToast('Enter a passphrase of at least 8 characters.', 'danger');
      return;
    }

    const payload = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      bookmarks: JSON.parse(localStorage.getItem('aegis_bookmarks') || '[]'),
      scratchpad: localStorage.getItem('aegis_scratchpad') || '',
      blockedDomains: state.blockedDomains,
      aiConfig: state.aiConfig,
      metrics: state.metrics
    };

    try {
      const encrypted = await encryptData(JSON.stringify(payload), password);
      const blob = new Blob([encrypted], { type: 'application/octet-stream' });
      downloadFile(blob, '', `aegis-backup-${new Date().toISOString().slice(0, 10)}.aegis`);
      vaultBackupPassword.value = '';
      showToast('Backup downloaded. Keep the passphrase: the file cannot be opened without it.');
    } catch (err) {
      showToast(`The backup could not be made: ${err.message}`, 'danger');
    }
  }

  async function handleImportEncryptedVault(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    e.target.value = '';
    // Use the passphrase already typed on the same screen; prompt() would show it in the clear.
    const password = vaultBackupPassword.value;
    if (!password) {
      showToast('Type the passphrase for this backup first, then choose the file again.', 'danger');
      vaultBackupPassword.focus();
      return;
    }

    try {
      const text = await file.text();
      const decryptedJson = await decryptData(text, password);
      const data = JSON.parse(decryptedJson);

      if (data.bookmarks) localStorage.setItem('aegis_bookmarks', JSON.stringify(data.bookmarks));
      if (data.scratchpad) {
        localStorage.setItem('aegis_scratchpad', data.scratchpad);
        loadScratchpad();
      }
      if (data.blockedDomains) {
        state.blockedDomains = data.blockedDomains;
        saveBlockedDomains();
        renderBlockedDomainsUI();
      }
      if (data.aiConfig) {
        state.aiConfig = data.aiConfig;
        localStorage.setItem('aegis_ai_config', JSON.stringify(data.aiConfig));
      }

      updateBookmarkBadge();
      vaultBackupPassword.value = '';
      showToast('Backup restored');
    } catch (err) {
      showToast('That passphrase does not open this file, or the file is damaged.', 'danger');
    }
  }

  async function encryptData(plaintext, password) {
    const enc = new TextEncoder();
    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const iv = window.crypto.getRandomValues(new Uint8Array(12));

    const keyMaterial = await window.crypto.subtle.importKey('raw', enc.encode(password), { name: 'PBKDF2' }, false, ['deriveKey']);
    const key = await window.crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );

    const ciphertext = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext));

    return JSON.stringify({
      salt: Array.from(salt),
      iv: Array.from(iv),
      data: Array.from(new Uint8Array(ciphertext))
    });
  }

  async function decryptData(encryptedStr, password) {
    const parsed = JSON.parse(encryptedStr);
    const salt = new Uint8Array(parsed.salt);
    const iv = new Uint8Array(parsed.iv);
    const data = new Uint8Array(parsed.data);

    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey('raw', enc.encode(password), { name: 'PBKDF2' }, false, ['deriveKey']);
    const key = await window.crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const decrypted = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
    return new TextDecoder().decode(decrypted);
  }

  function exportHtmlBookmarks() {
    exportBookmarksHtml();
  }

  // =========================================================================
  // Keyboard Shortcuts & Navigation
  // =========================================================================
  function handleGlobalKeydown(e) {
    // Panic Button: Ctrl+Shift+X
    if (e.ctrlKey && e.shiftKey && (e.key === 'X' || e.key === 'x')) {
      e.preventDefault();
      executePanicWipe();
      return;
    }

    // Toggle Scratchpad: Alt+N
    if (e.altKey && (e.key === 'N' || e.key === 'n')) {
      e.preventDefault();
      toggleScratchpad();
      return;
    }

    // Toggle Crawler Studio: Ctrl+Shift+C
    if (e.ctrlKey && e.shiftKey && (e.key === 'C' || e.key === 'c')) {
      e.preventDefault();
      toggleCrawlerStudio();
      return;
    }

    // Toggle Private Browser: Ctrl+Shift+B
    if (e.ctrlKey && e.shiftKey && (e.key === 'B' || e.key === 'b')) {
      e.preventDefault();
      togglePrivateBrowser();
      return;
    }

    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;

    // '/' to focus search
    if (e.key === '/') {
      e.preventDefault();
      closeScreens();
      searchInput.focus();
      searchInput.select();
      return;
    }

    // '?' for shortcuts
    if (e.key === '?') {
      e.preventDefault();
      shortcutsModalBackdrop.style.display = 'flex';
      return;
    }

    // ',' for settings
    if (e.key === ',') {
      e.preventDefault();
      openSettingsModal();
      return;
    }

    // 'v' to toggle Vault
    if (e.key === 'v' || e.key === 'V') {
      e.preventDefault();
      toggleVaultDrawer(vaultDrawer.style.display === 'none');
      return;
    }

    // Results navigation: 'j' / 'k'. Not while something covers the results, and a button that
    // has focus keeps its own Enter key.
    if (topDialog() || (e.key === 'Enter' && document.activeElement.closest('button, a, summary'))) return;
    if (state.results.length > 0 && state.currentCategory !== 'images' && state.currentCategory !== 'videos') {
      if (e.key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        cycleResults(1);
      } else if (e.key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        cycleResults(-1);
      } else if (e.key === 'Enter' && state.selectedIndex >= 0) {
        e.preventDefault();
        const card = resultsFeed.children[state.selectedIndex];
        if (card) {
          card.querySelector('.result-title-link')?.click();
        }
      } else if ((e.key === 'p' || e.key === 'P') && state.selectedIndex >= 0) {
        e.preventDefault();
        const card = resultsFeed.children[state.selectedIndex];
        if (card) {
          const proxyBtn = card.querySelector('.btn-proxy-reader');
          if (proxyBtn) proxyBtn.click();
        }
      }
    }
  }

  function cycleResults(direction) {
    const cards = resultsFeed.querySelectorAll('.result-card');
    if (!cards.length) return;

    if (state.selectedIndex >= 0 && cards[state.selectedIndex]) {
      cards[state.selectedIndex].classList.remove('selected-result');
    }

    state.selectedIndex = Math.max(0, Math.min(cards.length - 1, state.selectedIndex + direction));
    const target = cards[state.selectedIndex];
    target.classList.add('selected-result');
    target.querySelector('a').focus({ preventScroll: true });
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // =========================================================================
  // Suggestions & Autocomplete
  // =========================================================================
  async function fetchSuggestions(query) {
    try {
      const res = await fetch(`/api/suggest?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      // The answer may arrive after the search was sent or the text changed.
      if (searchInput.value.trim() === query && document.activeElement === searchInput) renderSuggestions(data.suggestions || []);
    } catch (e) {
      closeSuggestions();
    }
  }

  function renderSuggestions(suggestions) {
    if (!suggestions || suggestions.length === 0) {
      closeSuggestions();
      return;
    }

    suggestionsDropdown.style.display = 'block';
    suggestionsDropdown.innerHTML = suggestions.map((s, idx) => `
      <button type="button" class="suggestion-item menu-item" data-index="${idx}" data-text="${escapeHtml(s.text)}">
        ${s.type === 'bang' ? `<code>${escapeHtml(s.text.trim())}</code>` : `${icon('search')}<span>${escapeHtml(s.text)}</span>`}
        ${s.type === 'bang' ? `<span class="hint">${escapeHtml(s.description || '')}</span>` : ''}
      </button>
    `).join('');

    suggestionsDropdown.querySelectorAll('.suggestion-item').forEach(item => {
      item.addEventListener('click', () => {
        searchInput.value = item.dataset.text;
        closeSuggestions();
        if (item.dataset.text.endsWith(' ')) searchInput.focus();
        else executeSearch(item.dataset.text, state.currentCategory);
      });
    });
  }

  // Arrow keys move through the list; Enter and Escape work from the field or the list.
  function handleSuggestionKeys(e) {
    const items = [...suggestionsDropdown.querySelectorAll('.suggestion-item')];
    if (items.length === 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = items.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
      (next < 0 ? searchInput : items[Math.min(next, items.length - 1)]).focus();
    }
  }
  searchForm.addEventListener('keydown', handleSuggestionKeys);

  function closeSuggestions() {
    suggestionsDropdown.style.display = 'none';
    suggestionsDropdown.innerHTML = '';
  }

  // =========================================================================
  // Metrics & Panic Wipe
  // =========================================================================
  // Only real counts reported by the server are added, and only for this browser tab's session.
  function loadLocalMetrics() {
    return { trackersBlocked: parseInt(sessionStorage.getItem('aegis_trackers_removed'), 10) || 0 };
  }

  function addTrackersRemoved(amount) {
    state.metrics.trackersBlocked += amount;
    try {
      sessionStorage.setItem('aegis_trackers_removed', state.metrics.trackersBlocked);
    } catch (e) {}
    updateHudDisplay();
  }

  function updateHudDisplay() {
    document.getElementById('ledgerTrackers').textContent = state.metrics.trackersBlocked.toLocaleString();
  }

  function updateAiToggleButton() {
    btnToggleAi.classList.toggle('active', state.aiEnabled);
    btnToggleAi.setAttribute('aria-pressed', String(state.aiEnabled));
  }

  function loadAiConfig() {
    try {
      const stored = localStorage.getItem('aegis_ai_config');
      if (stored) return JSON.parse(stored);
    } catch (e) {}
    return { provider: 'auto', apiKey: '', model: '' };
  }

  function executePanicWipe() {
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch (e) {}
    window.caches?.keys().then(keys => keys.forEach(key => caches.delete(key))).catch(() => {});

    if (activeSearchController) activeSearchController.abort();
    state.metrics = { trackersBlocked: 0 };
    state.currentQuery = '';
    state.results = [];
    state.blockedDomains = loadBlockedDomains();
    state.customLenses = [];
    state.aiConfig = loadAiConfig();
    state.linkOpenMode = 'sandboxed';
    renderBlockedDomainsUI();
    renderCustomLenses();
    resetFilters();
    clearSearchViews();
    lockKeyring();
    closeAllBrowserTabs();
    window.aegisDesktop?.clearAllSiteData?.().catch(() => showToast('The desktop app could not remove its site data.', 'danger'));
    renderBookmarksList();
    applyTheme('auto');
    document.querySelectorAll('#themeChoices input').forEach(choice => { choice.checked = choice.value === 'auto'; });
    scratchpadTextarea.value = '';
    updateScratchpad();
    localStorage.removeItem('aegis_scratchpad');
    updateHudDisplay();
    searchInput.value = '';

    playSweep();
    document.querySelectorAll(DIALOG_SELECTOR).forEach(dialog => { dialog.style.display = 'none'; });
    goHome();
    showToast('Everything Aegis saved in this browser is erased');
  }

  // The one big motion in Aegis: the envelope pattern sweeps across and takes the page with it.
  function playSweep(target = document.body) {
    const sweep = document.getElementById('wipeSweep');
    const box = target.getBoundingClientRect();
    Object.assign(sweep.style, {
      top: `${Math.max(0, box.top)}px`,
      height: `${Math.min(window.innerHeight, box.height || window.innerHeight)}px`
    });
    sweep.classList.remove('run');
    void sweep.offsetWidth;
    sweep.classList.add('run');
    sweep.addEventListener('animationend', () => sweep.classList.remove('run'), { once: true });
  }

  function goHome() {
    closeScreens();
    if (activeSearchController) activeSearchController.abort();
    state.currentQuery = '';
    searchInput.value = '';
    btnClearSearch.style.display = 'none';
    resultsSection.style.display = 'none';
    searchHero.classList.remove('hero-compact');
    document.body.classList.remove('has-results');
    document.title = 'Aegis private search';
    closeSuggestions();
    window.scrollTo({ top: 0 });
  }

  function saveBookmark(item) {
    if (!item) return;
    try {
      const list = JSON.parse(localStorage.getItem('aegis_bookmarks') || '[]');
      if (!list.some(b => b.url === item.url)) {
        list.push({ title: item.title, url: item.url, domain: item.domain, date: new Date().toLocaleDateString() });
        localStorage.setItem('aegis_bookmarks', JSON.stringify(list));
        updateBookmarkBadge();
        showToast('Bookmarked. Find it in Vault, under Bookmarks.');
      } else {
        showToast('Already bookmarked');
      }
    } catch (e) {}
  }

  function updateActiveCategoryTab(cat) {
    document.querySelectorAll('.category-tab[data-category]').forEach(tab => {
      const isActive = tab.dataset.category === cat;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-pressed', String(isActive));
      if (isActive && tab.offsetParent) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    const moreTabs = document.getElementById('moreTabs');
    const chosen = moreTabs.querySelector('.menu-item.active');
    moreTabs.querySelector('summary').classList.toggle('active', Boolean(chosen));
    moreTabs.querySelector('summary span').textContent = chosen ? chosen.textContent : 'More';
  }

  // Marks are added to the raw text piece by piece, so a search for "mark" or "amp" can't hit
  // the markup or the escapes themselves.
  function highlightText(text, tokens) {
    if (!tokens || tokens.length === 0) return escapeHtml(text);
    const pattern = new RegExp(`(${tokens.map(escapeRegex).join('|')})`, 'gi');
    return String(text).split(pattern)
      .map((part, i) => (i % 2 ? `<mark>${escapeHtml(part)}</mark>` : escapeHtml(part)))
      .join('');
  }

  const UNIT_ALIASES = {
    mile: 'mi', miles: 'mi', meter: 'm', meters: 'm', metre: 'm', metres: 'm', kilometer: 'km', kilometers: 'km', kilometre: 'km', kilometres: 'km',
    centimeter: 'cm', centimeters: 'cm', feet: 'ft', foot: 'ft', inch: 'in', inches: 'in', yard: 'yd', yards: 'yd',
    kilogram: 'kg', kilograms: 'kg', gram: 'g', grams: 'g', pound: 'lb', pounds: 'lb', lbs: 'lb', ounce: 'oz', ounces: 'oz',
    celsius: 'c', fahrenheit: 'f', kelvin: 'k'
  };
  const LENGTH_UNITS = ['m', 'km', 'cm', 'mm', 'mi', 'yd', 'ft', 'in'];

  function weatherIcon(condition) {
    if (/rain|shower|storm/i.test(condition)) return 'rain';
    if (/fog|haz/i.test(condition)) return 'fog';
    if (/cloud|overcast/i.test(condition)) return 'cloud';
    return 'sun';
  }

  const INSTANT_CARDS = {
    calculator: (a) => ['Calculator', `
      <div class="calc-screen"><span id="calcScreenExpr">${escapeHtml(a.expression || '')}</span><output id="calcScreenVal">${escapeHtml(a.result || '0')}</output></div>
      <div class="calc-keypad-grid">
        ${['7', '8', '9', ['/', '÷'], ['clear', 'C'], '4', '5', '6', ['*', '×'], ['backspace', '⌫'], '1', '2', '3', ['-', '−'], '(', '0', '.', '%', '+', ')', '='].map(k => {
          const [key, label] = Array.isArray(k) ? k : [k, k];
          const name = { clear: 'Clear', backspace: 'Delete last', '/': 'Divide', '*': 'Multiply', '-': 'Subtract', '+': 'Add', '=': 'Equals' }[key];
          return `<button type="button" class="calc-key ${/^[\d.]$/.test(key) ? '' : 'calc-op'} ${key === '=' ? 'calc-equals' : ''}" data-key="${key}"${name ? ` aria-label="${name}"` : ''}>${label}</button>`;
        }).join('')}
      </div>`],

    unit_conversion: (a) => {
      const units = a.units || LENGTH_UNITS;
      const unitOf = (u) => { const key = String(u || '').toLowerCase(); return units.includes(key) ? key : UNIT_ALIASES[key]; };
      const from = unitOf(a.fromUnit);
      const to = unitOf(a.toUnit);
      if (!a.isInteractive || !from || !to) return ['Conversion', `<p class="big">${escapeHtml(a.result)}</p><p class="hint">${escapeHtml(a.from)}</p>`];
      const options = (chosen) => units.map(u => `<option value="${u}" ${u === chosen ? 'selected' : ''}>${/^[cfk]$/.test(u) ? `°${u.toUpperCase()}` : u}</option>`).join('');
      return ['Conversion', `
        <div class="converter">
          <div class="field-row"><input type="number" step="any" class="field" id="convVal1" aria-label="From" value="${escapeHtml(a.val1 ?? a.fromVal ?? 1)}"><select class="field" id="convUnit1" aria-label="From unit">${options(from)}</select></div>
          <span>=</span>
          <div class="field-row"><input type="number" step="any" class="field" id="convVal2" aria-label="To" value="${escapeHtml(a.val2 ?? '')}"><select class="field" id="convUnit2" aria-label="To unit">${options(to)}</select></div>
        </div>`];
    },

    weather: (a) => [`Weather in ${a.city}`, `
      <div class="weather-now">
        ${icon(weatherIcon(a.condition))}
        <p class="big" id="weatherTempDisplay">${a.tempC} °C</p>
        <p>${escapeHtml(a.condition)}</p>
        <div class="segments"><button type="button" class="segment active" id="btnWeatherC">°C</button><button type="button" class="segment" id="btnWeatherF">°F</button></div>
      </div>
      <dl class="facts"><div><dt>Humidity</dt><dd>${escapeHtml(a.humidity || '')}</dd></div><div><dt>Wind</dt><dd>${escapeHtml(a.wind || '')}</dd></div></dl>
      ${a.live
        ? `<dl class="facts">${a.forecast.map(d => `<div><dt>${escapeHtml(d.day)}</dt><dd>${escapeHtml(d.condition)}, ${d.highC}° / ${d.lowC}°</dd></div>`).join('')}</dl><p class="hint">From ${escapeHtml(a.source)}.</p>`
        : `<p class="notice">${icon('alert')}The weather service did not answer. These are typical figures stored in Aegis, not today&rsquo;s weather.</p>
      <button type="button" class="btn" id="btnLiveWeather">Look up the live forecast</button>`}`],

    dictionary: (a) => [a.word, `
      <p class="hint">${escapeHtml(a.phonetic || '')} ${escapeHtml(a.partOfSpeech || '')} <button type="button" class="btn-icon" id="btnSpeakWord" title="Say it" aria-label="Say ${escapeHtml(a.word)}">${icon('sound')}</button></p>
      <ol class="definitions">${(a.definitions || []).map(d => `<li>${escapeHtml(d.definition)}${d.example ? `<br><em>${escapeHtml(d.example)}</em>` : ''}</li>`).join('')}</ol>
      ${a.synonyms?.length ? `<p>Similar: ${a.synonyms.map(s => `<button type="button" class="link-btn dict-syn-chip" data-word="${escapeHtml(s)}">${escapeHtml(s)}</button>`).join(', ')}</p>` : ''}`],

    timer: (a) => [a.mode === 'stopwatch' ? 'Stopwatch' : 'Timer', `
      <p class="big timer" id="timerDigitsDisplay" role="timer">${escapeHtml(a.display || '00:00')}</p>
      <div class="sheet-foot"><button type="button" class="btn btn-primary" id="btnTimerStart">Start</button><button type="button" class="btn" id="btnTimerReset">Reset</button></div>`],

    maps: (a) => [`Map of ${a.location}`, `
      <p class="lead">Maps open on OpenStreetMap, which does not use your location.</p>
      <button type="button" class="btn btn-primary" id="btnOpenMapTab" data-url="${escapeHtml(a.mapUrl)}">${icon('pin')}Open the map privately</button>`],

    currency: (a) => [`${a.fromAmount} ${a.fromCurrency}`, `
      <p class="big">${escapeHtml(a.result)}</p>
      ${a.live
        ? `<p class="hint">${escapeHtml(a.rateInfo || '')}, from ${escapeHtml(a.source)}.</p>`
        : `<p class="notice">${icon('alert')}The rate service did not answer. This is a fixed rate stored in Aegis (${escapeHtml(a.rateInfo || '')}), not today&rsquo;s rate.</p>`}`],

    cheatsheet: (a) => [a.title, `<p class="lead">${escapeHtml(a.description)}</p>${copyBlock(a.code)}`],
    crypto_tool: (a) => [a.algorithm || a.title, `${/UUID/.test(a.algorithm) ? '' : `<p class="hint">For ${escapeHtml(a.input)}</p>`}${copyBlock(a.result)}`],
    url_codec_tool: (a) => [`URL ${String(a.action || '').toLowerCase()}`, `<p class="hint">For ${escapeHtml(a.input)}</p>${copyBlock(a.result)}`],
    world_clock: (a) => [a.title, `<p class="big">${escapeHtml(a.time)}</p><p class="hint">${escapeHtml(a.date)}, ${escapeHtml(a.timezone)}</p>`],

    qr_tool: (a) => {
      const svg = window.aegisQr.toSvg(a.payload);
      return ['QR code', svg
        ? `<div class="qr">${svg}<div><p class="mono">${escapeHtml(a.payload)}</p><p class="hint">Made in this browser. The text is not sent to a QR service.</p><button type="button" class="btn" id="btnDownloadQr">Download SVG</button></div></div>`
        : '<p>This text is too long for a QR code. Keep it under 2,300 characters.</p>'];
    },

    privacy_card: () => ['Your IP address', `
      <p>Aegis does not look it up. Search engines see the address of the machine that runs the Aegis server, which is yours when you run it at home.</p>
      <button type="button" class="btn" id="btnAnswerPrivacy">Run the privacy check</button>`],

    knowledge_card: (a) => [a.title, `<p>${escapeHtml(a.description)}</p><button type="button" class="btn" id="btnAnswerAbout">About Aegis</button>`],

    password_tool: (a) => {
      const isPhrase = /passphrase/i.test(a.badge);
      const bits = parseInt(a.entropy, 10) || 0;
      return [isPhrase ? 'Passphrase' : 'Password', `
        ${copyBlock(a.password)}
        <p class="${bits < 60 ? 'notice' : 'hint'}">${bits < 60
          ? `${icon('alert')}Only ${bits} bits of randomness. Easy to remember, but too weak for an account. Search for "password 20" instead.`
          : `${bits} bits of randomness. Made by your Aegis server and not stored.`}</p>
        <button type="button" class="btn" id="btnRegenPassword">Make another</button>`];
    },

    json_tool: (a) => (a.status === 'valid'
      ? ['Valid JSON', copyBlock(a.formatted)]
      : ['This JSON has a mistake', `<p class="notice">${icon('alert')}${escapeHtml(a.error)}</p><pre class="code-block">${escapeHtml(a.raw)}</pre>`]),

    color_tool: (a) => ['Colour', `
      <div class="colour"><span class="swatch" id="colourSwatch"></span><dl class="facts">
        ${[['Hex', a.hex], ['RGB', a.rgb], ['HSL', a.hsl]].map(([name, value]) => `<div><dt>${name}</dt><dd><code>${escapeHtml(value)}</code> <button type="button" class="link-btn" data-copy="${escapeHtml(value)}">Copy</button></dd></div>`).join('')}
      </dl></div>`]
  };

  function copyBlock(value) {
    return `<div class="copy-block"><pre class="code-block">${escapeHtml(value)}</pre><button type="button" class="btn" data-copy="${escapeHtml(value)}">Copy</button></div>`;
  }

  function renderInstantAnswer(answer) {
    // The server attaches a banner to its own-index and Tor searches; the chosen tab already says that.
    const isBanner = ['own', 'onion', 'local'].includes(state.currentCategory) && ['privacy_card', 'bang_info'].includes(answer.type);
    const build = INSTANT_CARDS[answer.type];
    if (!build || isBanner) {
      instantAnswerContainer.style.display = 'none';
      instantAnswerContainer.innerHTML = '';
      return;
    }

    const [title, body] = build(answer);
    instantAnswerContainer.style.display = 'block';
    instantAnswerContainer.innerHTML = `<section class="answer answer-${answer.type}"><h2>${escapeHtml(title)}</h2>${body}</section>`;

    instantAnswerContainer.querySelectorAll('[data-copy]').forEach(btn => withCopyFeedback(btn, () => btn.dataset.copy));
    const on = (id, action) => document.getElementById(id)?.addEventListener('click', action);

    const setups = {
      calculator: initInteractiveCalculator,
      unit_conversion: initInteractiveConverter,
      weather: initInteractiveWeather,
      dictionary: initInteractiveDictionary,
      timer: initInteractiveTimer,
      color_tool: () => { document.getElementById('colourSwatch').style.backgroundColor = answer.previewHex; }
    };
    setups[answer.type]?.(answer);

    on('btnOpenMapTab', () => openInPrivateBrowser(answer.mapUrl, title));
    on('btnLiveWeather', () => openInPrivateBrowser(`https://wttr.in/${encodeURIComponent(answer.city)}`, title));
    on('btnRegenPassword', () => executeSearch(state.currentQuery, state.currentCategory));
    on('btnAnswerPrivacy', () => btnPrivacyLabToggle.click());
    on('btnAnswerAbout', () => btnFooterAegisAbout.click());
    on('btnDownloadQr', () => downloadFile(window.aegisQr.toSvg(answer.payload), 'image/svg+xml', 'aegis-qr-code.svg'));
  }

  function evaluateCalcExpression(expr) {
    if (!expr) return '0';
    try {
      const sanitized = expr
        .replace(/×/g, '*')
        .replace(/÷/g, '/')
        .replace(/−/g, '-')
        .replace(/,/g, '');
      if (!/^[0-9+\-*/().\s%]+$/.test(sanitized)) return 'Error';
      const pctClean = sanitized.replace(/(\d+(\.\d+)?)%/g, '($1/100)');
      const fn = new Function(`'use strict'; return (${pctClean})`);
      const res = fn();
      if (typeof res === 'number' && !isNaN(res) && isFinite(res)) {
        return Number.isInteger(res) ? String(res) : parseFloat(res.toFixed(6)).toString();
      }
      return 'Error';
    } catch (e) {
      return '';
    }
  }

  function initInteractiveCalculator(answer) {
    const screenExpr = document.getElementById('calcScreenExpr');
    const screenVal = document.getElementById('calcScreenVal');
    const keypad = document.querySelector('.calc-keypad-grid');
    if (!screenExpr || !screenVal || !keypad) return;

    let expr = (answer.expression || '').replace(/=/g, '').trim();

    keypad.querySelectorAll('.calc-key').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.key;
        if (key === 'clear') {
          expr = '';
          screenExpr.textContent = '';
          screenVal.textContent = '0';
        } else if (key === 'backspace') {
          expr = expr.slice(0, -1);
          screenExpr.textContent = expr;
          const live = evaluateCalcExpression(expr);
          screenVal.textContent = live && live !== 'Error' ? live : (expr || '0');
        } else if (key === '=') {
          const res = evaluateCalcExpression(expr);
          if (res && res !== 'Error') {
            screenVal.textContent = res;
            screenExpr.textContent = expr + ' =';
            expr = res;
          }
        } else {
          expr += (btn.textContent || key).trim();
          screenExpr.textContent = expr;
          const live = evaluateCalcExpression(expr);
          if (live && live !== 'Error') {
            screenVal.textContent = live;
          }
        }
      });
    });
  }

  function initInteractiveConverter(answer) {
    const input1 = document.getElementById('convVal1');
    const sel1 = document.getElementById('convUnit1');
    const input2 = document.getElementById('convVal2');
    const sel2 = document.getElementById('convUnit2');
    if (!input1 || !sel1 || !input2 || !sel2) return;

    const UNIT_FACTORS = {
      m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254,
      kg: 1, g: 0.001, mg: 0.000001, lb: 0.453592, oz: 0.0283495,
      'm/s': 1, 'km/h': 0.277778, mph: 0.44704, knot: 0.514444,
      b: 1, kb: 1024, mb: 1048576, gb: 1073741824, tb: 1099511627776
    };

    function convertTemp(v, from, to) {
      let c = v;
      if (from === 'f') c = (v - 32) * (5 / 9);
      else if (from === 'k') c = v - 273.15;
      if (to === 'c') return c;
      if (to === 'f') return c * (9 / 5) + 32;
      if (to === 'k') return c + 273.15;
      return c;
    }

    function doConvert(source) {
      const u1 = (sel1.value || '').toLowerCase();
      const u2 = (sel2.value || '').toLowerCase();

      if (source === 1) {
        const v1 = parseFloat(input1.value);
        if (isNaN(v1)) { input2.value = ''; return; }

        if (['c', 'f', 'k'].includes(u1) && ['c', 'f', 'k'].includes(u2)) {
          const res = convertTemp(v1, u1, u2);
          input2.value = parseFloat(res.toFixed(4));
        } else if (UNIT_FACTORS[u1] && UNIT_FACTORS[u2]) {
          const base = v1 * UNIT_FACTORS[u1];
          const res = base / UNIT_FACTORS[u2];
          input2.value = parseFloat(res.toFixed(6));
        }
      } else {
        const v2 = parseFloat(input2.value);
        if (isNaN(v2)) { input1.value = ''; return; }

        if (['c', 'f', 'k'].includes(u1) && ['c', 'f', 'k'].includes(u2)) {
          const res = convertTemp(v2, u2, u1);
          input1.value = parseFloat(res.toFixed(4));
        } else if (UNIT_FACTORS[u1] && UNIT_FACTORS[u2]) {
          const base = v2 * UNIT_FACTORS[u2];
          const res = base / UNIT_FACTORS[u1];
          input1.value = parseFloat(res.toFixed(6));
        }
      }

    }

    doConvert(1);
    input1.addEventListener('input', () => doConvert(1));
    sel1.addEventListener('change', () => doConvert(1));
    input2.addEventListener('input', () => doConvert(2));
    sel2.addEventListener('change', () => doConvert(1));
  }

  function initInteractiveWeather(answer) {
    const btnC = document.getElementById('btnWeatherC');
    const btnF = document.getElementById('btnWeatherF');
    const tempDisp = document.getElementById('weatherTempDisplay');
    if (!btnC || !btnF || !tempDisp) return;

    btnC.addEventListener('click', () => {
      btnC.classList.add('active');
      btnF.classList.remove('active');
      tempDisp.textContent = `${answer.tempC} °C`;
    });

    btnF.addEventListener('click', () => {
      btnF.classList.add('active');
      btnC.classList.remove('active');
      tempDisp.textContent = `${answer.tempF} °F`;
    });
  }

  function initInteractiveDictionary(answer) {
    const btnSpeak = document.getElementById('btnSpeakWord');
    if (btnSpeak && 'speechSynthesis' in window) {
      btnSpeak.addEventListener('click', () => {
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(answer.word);
          u.lang = 'en-US';
          window.speechSynthesis.speak(u);
        } catch (e) {}
      });
    }

    document.querySelectorAll('.dict-syn-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const syn = chip.dataset.word;
        if (syn) {
          searchInput.value = `define ${syn}`;
          executeSearch(`define ${syn}`);
        }
      });
    });
  }

  let activeTimerId = null;

  function stopActiveTimer() {
    clearInterval(activeTimerId);
    activeTimerId = null;
  }

  function initInteractiveTimer(answer) {
    const display = document.getElementById('timerDigitsDisplay');
    const btnStart = document.getElementById('btnTimerStart');
    const btnReset = document.getElementById('btnTimerReset');
    const countsUp = answer.mode === 'stopwatch';
    const total = countsUp ? 0 : (answer.seconds || 300);
    let shown = total;
    let startedAt = 0;
    let shownAtStart = total;

    const render = () => {
      const pad = (n) => String(n).padStart(2, '0');
      const hours = Math.floor(shown / 3600);
      display.textContent = `${hours ? `${hours}:` : ''}${pad(Math.floor(shown / 60) % 60)}:${pad(shown % 60)}`;
    };
    const stop = () => {
      stopActiveTimer();
      btnStart.textContent = 'Start';
    };

    const playChime = () => {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        osc.frequency.setValueAtTime(880, ctx.currentTime + 0.15);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
        osc.start();
        osc.stop(ctx.currentTime + 0.8);
      } catch (e) {}
    };

    // Measured against the clock: browsers slow timers down in background tabs.
    const tick = () => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      shown = countsUp ? shownAtStart + elapsed : Math.max(0, shownAtStart - elapsed);
      render();
      if (!countsUp && shown === 0) {
        stop();
        playChime();
        showToast('Time is up');
      }
    };

    btnStart.addEventListener('click', () => {
      if (activeTimerId) {
        stop();
        return;
      }
      if (!countsUp && shown === 0) shown = total;
      shownAtStart = shown;
      startedAt = Date.now();
      btnStart.textContent = 'Pause';
      activeTimerId = setInterval(tick, 250);
      render();
    });

    btnReset.addEventListener('click', () => {
      stop();
      shown = total;
      render();
    });
    render();
  }

  function renderKnowledgeGraph(kg) {
    if (!knowledgeGraphSidebar) return;
    if (!kg || !kg.title) {
      knowledgeGraphSidebar.style.display = 'none';
      knowledgeGraphSidebar.innerHTML = '';
      return;
    }

    knowledgeGraphSidebar.style.display = 'block';
    knowledgeGraphSidebar.innerHTML = `
      <section class="kg-card">
        <h2>${escapeHtml(kg.title)}</h2>
        <p class="hint">${escapeHtml(kg.subtitle || '')}</p>
        <p>${escapeHtml(kg.description || '')}</p>
        ${kg.attributes?.length ? `<dl class="facts">${kg.attributes.map(a => `<div><dt>${escapeHtml(a.label)}</dt><dd>${escapeHtml(a.value)}</dd></div>`).join('')}</dl>` : ''}
        <div class="sheet-foot">
          ${kg.officialWebsite ? `<button type="button" class="btn" id="btnKgOpenSite" data-url="${escapeHtml(kg.officialWebsite)}">Visit website</button>` : ''}
          <button type="button" class="btn" id="btnKgResearch" data-query="${escapeHtml(kg.title)}">Research this</button>
        </div>
        ${kg.sources?.length ? `<p class="hint">From ${kg.sources.map(s => `<a href="${escapeHtml(safeHref(s.url))}">${escapeHtml(s.name)}</a>`).join(', ')}</p>` : ''}
      </section>
    `;

    const btnSite = document.getElementById('btnKgOpenSite');
    if (btnSite) {
      btnSite.addEventListener('click', (e) => {
        e.stopPropagation();
        const url = btnSite.dataset.url;
        if (url) {
          openInPrivateBrowser(url, kg.title);
        }
      });
    }

    const btnResearch = document.getElementById('btnKgResearch');
    if (btnResearch) {
      btnResearch.addEventListener('click', () => {
        const q = btnResearch.dataset.query;
        if (q) {
          searchInput.value = q;
          setDeepResearch(true);
          executeSearch(q);
        }
      });
    }
  }



  const TOAST_LIFETIME_MS = 4500;

  function showToast(message, type = 'success') {
    const isProblem = type === 'danger' || type === 'warning';
    const toast = document.createElement('div');
    toast.className = `toast${isProblem ? ' toast-danger' : ''}`;
    toast.innerHTML = `${icon(isProblem ? 'alert' : 'check')}<span>${escapeHtml(message)}</span>`;
    // Three at once is the most anyone can read.
    while (toastContainer.children.length > 2) toastContainer.firstElementChild.remove();
    toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), TOAST_LIFETIME_MS);
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // =========================================================================
  // Autonomous Web Crawler & Native Inverted Index Controller
  // =========================================================================
  function toggleCrawlerStudio(show) {
    const isShowing = crawlerStudioModalBackdrop && crawlerStudioModalBackdrop.style.display !== 'none';
    const target = show !== undefined ? show : !isShowing;
    if (target) {
      openCrawlerStudio();
    } else {
      closeCrawlerStudio();
    }
  }

  function openCrawlerStudio() {
    if (!crawlerStudioModalBackdrop) return;
    crawlerStudioModalBackdrop.style.display = 'flex';
    fetchCrawlerStats();
    fetchCrawlerPages();
    startCrawlerPolling();
  }

  function closeCrawlerStudio() {
    if (!crawlerStudioModalBackdrop) return;
    crawlerStudioModalBackdrop.style.display = 'none';
    if (!isCrawlerActive) {
      stopCrawlerPolling();
    }
  }

  function startCrawlerPolling() {
    if (crawlerPollingInterval) clearInterval(crawlerPollingInterval);
    pollCrawlerStatus();
    crawlerPollingInterval = setInterval(pollCrawlerStatus, 900);
  }

  function stopCrawlerPolling() {
    if (crawlerPollingInterval) {
      clearInterval(crawlerPollingInterval);
      crawlerPollingInterval = null;
    }
  }

  async function pollCrawlerStatus() {
    try {
      const res = await fetch('/api/crawler/status');
      const data = await res.json();
      if (!data) return;

      const wasActive = isCrawlerActive;
      isCrawlerActive = !!data.isCrawling;
      if (crawlerHeaderStatusDot) crawlerHeaderStatusDot.classList.toggle('active', isCrawlerActive);
      if (btnStartCrawl) btnStartCrawl.disabled = isCrawlerActive;
      if (btnStopCrawl) btnStopCrawl.disabled = !isCrawlerActive;

      if (crawlerHudStatus) {
        crawlerHudStatus.textContent = isCrawlerActive ? `Reading page ${data.crawledCount} of ${data.maxPages}` : 'Idle';
      }
      if (crawlerHudQueue) crawlerHudQueue.textContent = (data.queue || []).length;

      // The server sends its newest 30 lines first, so everything above the last one shown is new.
      const logs = data.recentLogs || [];
      const keyOf = (entry) => `${entry.time}|${entry.tag}|${entry.message}`;
      const lastShown = logs.findIndex(entry => keyOf(entry) === lastCrawlerLogKey);
      const fresh = lastShown === -1 ? logs : logs.slice(0, lastShown);
      fresh.slice().reverse().forEach(appendCrawlerLog);
      if (logs.length) lastCrawlerLogKey = keyOf(logs[0]);

      // The list of pages and the counts change together when a crawl ends.
      if (wasActive && !isCrawlerActive) {
        fetchCrawlerPages();
        if (crawlerStudioModalBackdrop.style.display === 'none') {
          stopCrawlerPolling();
          showToast('The crawl has finished');
        }
      }

      // Update metrics
      if (data.stats) {
        if (crawlerHudDocs) crawlerHudDocs.textContent = data.stats.totalDocs || 0;
        if (crawlerHudTerms) crawlerHudTerms.textContent = data.stats.totalTerms || 0;
        if (crawlerHudAvgWords) crawlerHudAvgWords.textContent = `${data.stats.avgDocLength || 0} words`;
        if (crawlerDocsCountBadge) crawlerDocsCountBadge.textContent = data.stats.totalDocs || 0;
      }
    } catch (e) {}
  }



  function appendCrawlerLog(entry) {
    if (!crawlerLogTerminal) return;
    const line = document.createElement('div');
    const isProblem = ['ERROR', 'WARN', 'SKIP'].includes(entry.tag);
    line.className = `log-line${isProblem ? ' log-problem' : ''}`;
    line.innerHTML = `<span class="log-time">${escapeHtml(entry.time)}</span><span class="log-msg">${escapeHtml(entry.message)}</span>`;
    const isAtEnd = crawlerLogTerminal.scrollHeight - crawlerLogTerminal.scrollTop - crawlerLogTerminal.clientHeight < 40;
    crawlerLogTerminal.appendChild(line);
    if (isAtEnd) crawlerLogTerminal.scrollTop = crawlerLogTerminal.scrollHeight;
  }

  async function fetchCrawlerStats() {
    try {
      const res = await fetch('/api/crawler/stats');
      const stats = await res.json();
      if (stats) {
        if (crawlerHudDocs) crawlerHudDocs.textContent = stats.totalDocs || 0;
        if (crawlerHudTerms) crawlerHudTerms.textContent = stats.totalTerms || 0;
        if (crawlerHudAvgWords) crawlerHudAvgWords.textContent = `${stats.avgDocLength || 0} words`;
        if (crawlerDocsCountBadge) crawlerDocsCountBadge.textContent = stats.totalDocs || 0;
      }
    } catch (e) {}
  }

  async function fetchCrawlerPages() {
    try {
      const res = await fetch('/api/crawler/pages');
      const docs = await res.json();
      renderCrawlerDocsTable(docs);
    } catch (e) {}
  }

  function renderCrawlerDocsTable(docs) {
    if (!crawlerDocsTableBody) return;
    if (!docs || docs.length === 0) {
      crawlerDocsTableBody.innerHTML = `
        <tr>
          <td colspan="4" class="empty-line">No pages yet. Enter an address and start a crawl.</td>
        </tr>
      `;
      return;
    }

    crawlerDocsTableBody.innerHTML = docs.map(doc => `
      <tr>
        <td>
          <a href="${escapeHtml(safeHref(doc.url))}">${escapeHtml(doc.title || doc.url)}</a>
          <span class="result-url">${escapeHtml(displayAddress(doc))}</span>
        </td>
        <td>${(doc.wordCount || 0).toLocaleString()}</td>
        <td>${(doc.pageRankBoost || 1).toFixed(2)}</td>
        <td><button type="button" class="btn-icon btn-del-doc" data-url="${escapeHtml(doc.url)}" title="Remove" aria-label="Remove ${escapeHtml(doc.title || doc.url)}">${icon('trash')}</button></td>
      </tr>
    `).join('');

    crawlerDocsTableBody.querySelectorAll('.btn-del-doc').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const res = await fetch('/api/crawler/page', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: btn.dataset.url })
        }).catch(() => null);
        showToast(res?.ok ? 'Page removed from your index' : 'The page was not removed. Try again.', res?.ok ? 'success' : 'danger');
        fetchCrawlerStats();
        fetchCrawlerPages();
      });
    });
  }

  async function handleStartCrawl() {
    const seedUrl = crawlerSeedUrl.value.trim();
    if (!seedUrl || !seedUrl.startsWith('http')) {
      showToast('Enter a full address that starts with https://', 'danger');
      return;
    }
    const maxPages = Number(crawlerMaxPages.value);
    const maxDepth = Number(crawlerMaxDepth.value);
    const delayMs = Number(crawlerDelayMs.value);

    try {
      const res = await fetch('/api/crawler/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seedUrl, maxPages, maxDepth, delayMs })
      });
      const data = await res.json();
      if (!data.success) {
        showToast(data.error || 'The crawl did not start.', 'danger');
        return;
      }

      lastCrawlerLogKey = '';
      crawlerLogTerminal.innerHTML = '';
      startCrawlerPolling();
    } catch (e) {
      showToast('The Aegis server did not answer.', 'danger');
    }
  }

  async function handleStopCrawl() {
    try {
      const res = await fetch('/api/crawler/stop', { method: 'POST' });
      await res.json();
      showToast('Crawl stopped');
      pollCrawlerStatus();
    } catch (e) {}
  }



  async function handleClearIndex() {
    if (!confirm('Remove every page you crawled and go back to the starter pages?')) {
      return;
    }
    try {
      const res = await fetch('/api/crawler/index', { method: 'DELETE' });
      await res.json();
      showToast('Index reset');
      fetchCrawlerStats();
      fetchCrawlerPages();
    } catch (e) {}
  }

  // =========================================================================
  // Built-In Sandboxed Private Web Browser Controller
  // =========================================================================
  function togglePrivateBrowser(show) {
    const isShowing = privateBrowserModalBackdrop && privateBrowserModalBackdrop.style.display !== 'none';
    const target = show !== undefined ? show : !isShowing;
    if (target) {
      openPrivateBrowser();
    } else {
      closePrivateBrowser();
    }
  }

  function openPrivateBrowser() {
    if (!privateBrowserModalBackdrop) return;
    closeDialogsExcept(privateBrowserModalBackdrop);
    privateBrowserModalBackdrop.style.display = 'flex';
    if (browserState.tabs.length === 0) {
      createBrowserTab();
    }
  }

  function closePrivateBrowser() {
    if (!privateBrowserModalBackdrop) return;
    if (browserState.isFullscreen) toggleBrowserFullscreen();
    closePageSummaryDrawer();
    privateBrowserModalBackdrop.style.display = 'none';
  }



  function toggleBrowserFullscreen() {
    browserState.isFullscreen = !browserState.isFullscreen;
    privateBrowserModalBackdrop.classList.toggle('fullscreen-mode', browserState.isFullscreen);
    const label = browserState.isFullscreen ? 'Show the Aegis header' : 'Full window';
    btnBrowserMaximize.title = label;
    btnBrowserMaximize.setAttribute('aria-label', label);
    btnBrowserMaximize.setAttribute('aria-pressed', String(browserState.isFullscreen));
  }

  function createBrowserTab(url = null, title = '', workspace = null) {
    let cleanUrl = url || '';
    if (cleanUrl.includes('/api/browser/proxy') || cleanUrl.includes('/api/proxy')) {
      try {
        const parsed = new URL(cleanUrl, location.origin);
        const unwrapped = parsed.searchParams.get('url');
        if (unwrapped && /^https?:\/\//i.test(unwrapped)) {
          cleanUrl = unwrapped;
        }
      } catch(e) {}
    }
    const tabId = 'tab_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const newTab = {
      id: tabId,
      workspace: workspace || browserState.activeWorkspace || 'personal',
      url: cleanUrl,
      title: title || (cleanUrl ? formatDisplayUrl(cleanUrl) : 'New tab'),
      favicon: '',
      history: cleanUrl ? [cleanUrl] : [],
      historyIndex: cleanUrl ? 0 : -1,
      blockedTrackers: 0
    };

    browserState.tabs.push(newTab);
    renderBrowserTabs();
    if (typeof renderVerticalTabs === 'function') renderVerticalTabs();
    if (typeof updateWorkspacePillBadges === 'function') updateWorkspacePillBadges();
    switchBrowserTab(tabId);
    return tabId;
  }

  // Site icons go through the Aegis server. Loading them directly would show every site this
  // browser's own address, which is what the private browser exists to avoid.
  function tabIconHtml(tab) {
    if (!tab.url) return icon('plus');
    const remote = /^https?:\/\//i.test(tab.favicon) && !tab.favicon.startsWith(location.origin);
    if (!remote) return icon(tab.url.includes('/browser/search') ? 'search' : 'globe');
    return `<img src="/api/proxy/image?url=${encodeURIComponent(tab.favicon)}" alt="" width="16" height="16">`;
  }

  function renderTabList(container, tabs) {
    container.innerHTML = tabs.map(tab => {
      const isActive = tab.id === browserState.activeTabId;
      const title = tab.title || 'New tab';
      return `
        <div class="browser-tab ${isActive ? 'active' : ''}" data-tab-id="${escapeHtml(tab.id)}">
          <button type="button" class="tab-open" title="${escapeHtml(title)}"${isActive ? ' aria-current="true"' : ''}>${tabIconHtml(tab)}<span>${escapeHtml(title)}</span></button>
          <button type="button" class="tab-close" title="Close tab" aria-label="Close ${escapeHtml(title)}">${icon('x')}</button>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.browser-tab').forEach(el => {
      el.querySelector('.tab-open').addEventListener('click', () => switchBrowserTab(el.dataset.tabId));
      el.querySelector('.tab-close').addEventListener('click', () => closeBrowserTab(el.dataset.tabId));
      el.addEventListener('auxclick', (e) => { if (e.button === 1) closeBrowserTab(el.dataset.tabId); });
      el.querySelector('img')?.addEventListener('error', (e) => { e.target.outerHTML = icon('globe'); });
    });
  }

  const workspaceTabs = () => browserState.tabs.filter(tab => tab.workspace === browserState.activeWorkspace);

  function renderBrowserTabs() {
    renderTabList(browserTabsList, workspaceTabs());
    browserTabsList.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    renderVerticalTabs();
    updateWorkspacePillBadges();
  }

  const isOwnPage = (url) => /^\/|^about:/.test(url || '') || (url || '').startsWith(`${location.origin}/`);
  const isWebPage = (url) => /^https?:\/\//i.test(url || '') && !isOwnPage(url);

  // Actions that need a page are switched off on the new tab page instead of failing when used.
  function updatePageActions(url) {
    const isPage = isWebPage(url);
    [btnBrowserExternalLink, btnBrowserReaderToggle, btnBrowserClipToNotes, btnBrowserTimeMachine, btnBrowserPdfExport, btnBrowserPiP, btnSummarizePage]
      .forEach(button => { button.disabled = !isPage; });
    document.querySelector('[data-opens="btnSummarizePage"]').disabled = !isPage;
  }

  function getOrCreateWebviewForTab(tab) {
    if (!browserWebviewsContainer) return null;
    let wv = document.getElementById(`wv_${tab.id}`);
    if (wv) return wv;

    wv = document.createElement('webview');
    wv.id = `wv_${tab.id}`;
    wv.className = 'browser-webview-tab';
    wv.setAttribute('allowpopups', 'true');
    wv.setAttribute('webpreferences', 'contextIsolation=yes');
    wv.setAttribute('partition', 'persist:aegis_user');
    wv.setAttribute('useragent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36');
    wv.style.display = 'none';

    wv.addEventListener('did-start-loading', () => {
      if (browserState.activeTabId === tab.id) {
        triggerLoadingBar(true);
      }
    });

    wv.addEventListener('did-stop-loading', () => {
      if (browserState.activeTabId === tab.id) {
        triggerLoadingBar(false);
        updateNavButtonStates();
      }
    });

    // Set while a refused certificate still needs explaining: Electron would leave the tab blank.
    let refusedHost = '';
    const explainRefusal = () => {
      if (!refusedHost) return;
      const text = [
        'This connection is not secure',
        `Aegis did not open ${refusedHost} because its certificate could not be verified. Someone on your network could be intercepting the connection, or the site is set up wrongly.`
      ];
      refusedHost = '';
      wv.executeJavaScript(`document.body.replaceChildren(...${JSON.stringify(text)}.map((line, i) => {
        const el = document.createElement(i ? 'p' : 'h1');
        el.textContent = line;
        return el;
      }));
      document.body.style.cssText = 'font: 16px/1.5 system-ui, sans-serif; max-width: 34rem; margin: 4rem auto; padding: 0 1rem; background: #fff; color: #161b33';`).catch(() => {});
    };

    wv.addEventListener('did-fail-load', (e) => {
      if (e.errorCode === -3) return;
      console.warn('Webview failed to load:', e.validatedURL, e.errorDescription);
      triggerLoadingBar(false);
      // Chromium numbers its certificate errors -200 to -299.
      if (e.isMainFrame && e.errorCode <= -200 && e.errorCode > -300) {
        refusedHost = new URL(e.validatedURL).host;
        showToast(`${refusedHost} has an invalid certificate and was not opened.`, 'danger');
      }
    });
    wv.addEventListener('did-stop-loading', explainRefusal);

    wv.addEventListener('page-title-updated', (e) => {
      if (e.title) {
        tab.title = e.title;
        renderBrowserTabs();
      }
    });

    wv.addEventListener('page-favicon-updated', (e) => {
      if (e.favicons && e.favicons.length > 0) {
        tab.favicon = e.favicons[0];
        renderBrowserTabs();
      }
    });

    wv.addEventListener('will-navigate', (e) => {
      if (e.url) {
        // If webview is directed to proxy endpoint, unwrap to direct URL for native Chromium fidelity
        if (e.url.includes('/api/browser/proxy') || e.url.includes('/api/proxy')) {
          try {
            const parsed = new URL(e.url, location.origin);
            const targetUrl = parsed.searchParams.get('url');
            if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
              e.preventDefault();
              wv.loadURL(targetUrl);
              return;
            }
          } catch(err) {}
        }
        tab.url = e.url;
        if (browserState.activeTabId === tab.id) {
          if (browserUrlInput) browserUrlInput.value = formatDisplayUrl(e.url);
          updatePageActions(e.url);
          triggerLoadingBar(true);
          updateNavButtonStates();
        }
      }
    });

    wv.addEventListener('did-navigate', (e) => {
      let resolvedUrl = e.url;
      if (resolvedUrl.includes('/api/browser/proxy') || resolvedUrl.includes('/api/proxy')) {
        try {
          const parsed = new URL(resolvedUrl, location.origin);
          const targetUrl = parsed.searchParams.get('url');
          if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
            resolvedUrl = targetUrl;
          }
        } catch(err) {}
      }
      tab.url = resolvedUrl;
      // Remembered so that burning the tab can clear these sites.
      if (isWebPage(resolvedUrl)) (tab.visited ||= new Set()).add(new URL(resolvedUrl).origin);
      if (browserState.activeTabId === tab.id) {
        if (browserUrlInput) browserUrlInput.value = formatDisplayUrl(resolvedUrl);
        updatePageActions(resolvedUrl);
        updateNavButtonStates();
      }
    });

    wv.addEventListener('did-navigate-in-page', (e) => {
      let resolvedUrl = e.url;
      if (resolvedUrl.includes('/api/browser/proxy') || resolvedUrl.includes('/api/proxy')) {
        try {
          const parsed = new URL(resolvedUrl, location.origin);
          const targetUrl = parsed.searchParams.get('url');
          if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
            resolvedUrl = targetUrl;
          }
        } catch(err) {}
      }
      tab.url = resolvedUrl;
      if (browserState.activeTabId === tab.id) {
        if (browserUrlInput) browserUrlInput.value = formatDisplayUrl(resolvedUrl);
        updateNavButtonStates();
      }
    });

    wv.addEventListener('new-window', (e) => {
      e.preventDefault();
      if (e.url) {
        createBrowserTab(e.url);
      }
    });

    browserWebviewsContainer.appendChild(wv);

    if (tab.url) {
      let startUrl = tab.url;
      if (startUrl.includes('/api/browser/proxy') || startUrl.includes('/api/proxy')) {
        try {
          const parsed = new URL(startUrl, location.origin);
          const targetUrl = parsed.searchParams.get('url');
          if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
            startUrl = targetUrl;
            tab.url = targetUrl;
          }
        } catch(err) {}
      }
      wv.src = startUrl.startsWith('/browser/search') ? (location.origin + startUrl) : startUrl;
    }

    return wv;
  }

  function switchBrowserTab(tabId) {
    const tab = browserState.tabs.find(t => t.id === tabId);
    if (!tab) return;

    browserState.activeTabId = tabId;
    renderBrowserTabs();

    if (browserUrlInput) {
      browserUrlInput.value = formatDisplayUrl(tab.url);
    }
    updateShieldsUI();
    updatePageActions(tab.url);

    closeBrowserSuggestions();
    updateNavButtonStates();

    const isDesktop = Boolean(window.aegisDesktop?.isDesktop);

    if (isDesktop) {
      browserIframe.style.display = 'none';
      if (browserWebviewsContainer) {
        browserWebviewsContainer.querySelectorAll('webview').forEach(el => {
          el.style.display = 'none';
        });
      }

      if (tab.url) {
        browserStartPage.style.display = 'none';
        browserWebviewsContainer.style.display = 'block';
        const wv = getOrCreateWebviewForTab(tab);
        if (wv) {
          wv.style.display = 'flex';
          let targetWvSrc = tab.url;
          if (targetWvSrc.includes('/api/browser/proxy') || targetWvSrc.includes('/api/proxy')) {
            try {
              const parsed = new URL(targetWvSrc, location.origin);
              const targetUrl = parsed.searchParams.get('url');
              if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
                targetWvSrc = targetUrl;
                tab.url = targetUrl;
              }
            } catch(err) {}
          }
          targetWvSrc = targetWvSrc.startsWith('/browser/search')
            ? (location.origin + targetWvSrc)
            : targetWvSrc;
          if (!wv.src || wv.src === 'about:blank' || (wv.src !== targetWvSrc && !wv.src.endsWith(encodeURIComponent(tab.url)))) {
            triggerLoadingBar(true);
            wv.src = targetWvSrc;
          }
        }
      } else {
        browserStartPage.style.display = 'flex';
        browserWebviewsContainer.style.display = 'none';
        triggerLoadingBar(false);
      }
    } else {
      if (browserWebviewsContainer) browserWebviewsContainer.style.display = 'none';
      if (tab.url) {
        browserStartPage.style.display = 'none';
        browserIframe.style.display = 'block';
        const finalIframeUrl = tab.url.startsWith('/browser/search')
          ? tab.url
          : `/api/browser/proxy?tabId=${encodeURIComponent(tab.id)}&url=${encodeURIComponent(tab.url)}`;
        const loadedTabId = browserIframe.getAttribute('data-loaded-tab-id');
        const loadedUrl = browserIframe.getAttribute('data-loaded-url');
        if (loadedTabId !== tab.id || loadedUrl !== tab.url) {
          triggerLoadingBar(true);
          browserIframe.setAttribute('data-loaded-tab-id', tab.id);
          browserIframe.setAttribute('data-loaded-url', tab.url);
          browserIframe.src = finalIframeUrl;
        }
      } else {
        browserStartPage.style.display = 'flex';
        browserIframe.style.display = 'none';
        browserIframe.removeAttribute('data-loaded-tab-id');
        browserIframe.removeAttribute('data-loaded-url');
        browserIframe.src = 'about:blank';
        triggerLoadingBar(false);
      }
    }
  }

  function closeBrowserTab(tabId) {
    const idx = browserState.tabs.findIndex(t => t.id === tabId);
    if (idx === -1) return;

    // Burn session cookies for this closed tab
    requestBurn(tabId).catch(() => {});

    const wv = document.getElementById(`wv_${tabId}`);
    if (wv) wv.remove();

    browserState.tabs.splice(idx, 1);

    // Stay in the same workspace: its neighbour, or a fresh tab when it was the last one.
    const remaining = workspaceTabs();
    if (remaining.length === 0) {
      createBrowserTab();
    } else if (browserState.activeTabId === tabId) {
      const next = browserState.tabs.slice(idx).find(t => t.workspace === browserState.activeWorkspace) || remaining[remaining.length - 1];
      switchBrowserTab(next.id);
    } else {
      renderBrowserTabs();
    }
  }

  const requestBurn = (tabId) => fetch('/api/browser/burn-tab', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tabId })
  });

  // The desktop app's pages keep their cookies and storage inside Electron, not on the server.
  const clearDesktopSites = async (tab) => {
    const origins = new Set(tab.visited);
    if (isWebPage(tab.url)) origins.add(new URL(tab.url).origin);
    // The page goes first, so that it cannot write its data again.
    document.getElementById(`wv_${tab.id}`)?.remove();
    await window.aegisDesktop.clearSiteData([...origins]);
    tab.visited = new Set();
    return origins.size;
  };

  async function burnActiveTab() {
    const activeTab = getActiveBrowserTab();
    if (!activeTab) return;

    playSweep(document.getElementById('browserViewport'));
    closePageSummaryDrawer();
    let message = 'Tab burned';
    try {
      const data = await (await requestBurn(activeTab.id)).json();
      const cookies = data.cookiesBurnt || 0;
      if (cookies) message = `Tab burned, with ${cookies} cookie${cookies === 1 ? '' : 's'}`;
    } catch (e) {
      message = 'The tab is cleared, but the Aegis server did not answer, so its cookies may remain.';
    }
    if (window.aegisDesktop?.isDesktop) {
      try {
        const sites = await clearDesktopSites(activeTab);
        message = sites ? 'Tab burned, with its cookies and site data' : 'Tab burned';
      } catch (e) {
        message = 'The tab is cleared, but its site data could not be removed.';
      }
    }
    document.getElementById(`wv_${activeTab.id}`)?.remove();

    Object.assign(activeTab, { url: '', title: 'New tab', favicon: '', history: [], historyIndex: -1, blockedTrackers: 0 });
    browserState.summaryData = null;
    switchBrowserTab(activeTab.id);
    showToast(message);
  }

  function closeAllBrowserTabs() {
    browserState.tabs.forEach(tab => {
      requestBurn(tab.id).catch(() => {});
      document.getElementById(`wv_${tab.id}`)?.remove();
    });
    browserState.tabs = [];
    browserState.activeTabId = null;
    browserState.secondaryUrl = '';
    browserState.summaryData = null;
    browserIframe.removeAttribute('data-loaded-url');
    browserIframe.src = 'about:blank';
    browserSecondaryIframe.src = 'about:blank';
    browserSecondaryIframe.style.display = 'none';
    browserSecondaryUrlInput.value = '';
    secondaryStartPlaceholder.style.display = 'grid';
    if (browserState.isSplitView) toggleSplitView(false);
    renderBrowserTabs();
  }

  function getActiveBrowserTab() {
    return browserState.tabs.find(t => t.id === browserState.activeTabId);
  }

  function formatDisplayUrl(url) {
    if (!url) return '';
    if (url.startsWith('/browser/search')) {
      try {
        const qs = url.split('?')[1] || '';
        const params = new URLSearchParams(qs);
        const q = params.get('q');
        if (q) return q;
      } catch (e) {}
      return '';
    }
    if (url.includes('/api/browser/proxy') || url.includes('/api/proxy')) {
      try {
        const u = new URL(url, window.location.origin);
        const realTarget = u.searchParams.get('url');
        if (realTarget) return realTarget;
      } catch(e) {}
    }
    return url;
  }

  // Engine Picker Methods
  function updateBrowserEngineUI() {
    // "google" was offered before; it always used Aegis itself.
    const eng = BROWSER_ENGINES[browserState.engine] || BROWSER_ENGINES.aegis;
    browserEngineLabel.textContent = eng.label;
    browserEngineDropdown.querySelectorAll('.engine-opt').forEach(opt => {
      opt.classList.toggle('active', opt.dataset.engine === eng.id);
    });
  }

  function setBrowserEngine(engineKey) {
    if (BROWSER_ENGINES[engineKey]) {
      browserState.engine = engineKey;
      localStorage.setItem('aegis_browser_engine', engineKey);
      updateBrowserEngineUI();
      if (browserEngineDropdown) browserEngineDropdown.style.display = 'none';
      if (btnBrowserCurrentEngine) btnBrowserCurrentEngine.classList.remove('active');
    }
  }

  function toggleBrowserEngineDropdown() {
    if (!browserEngineDropdown) return;
    const isVisible = browserEngineDropdown.style.display !== 'none';
    browserEngineDropdown.style.display = isVisible ? 'none' : 'flex';
    if (btnBrowserCurrentEngine) {
      btnBrowserCurrentEngine.classList.toggle('active', !isVisible);
    }
  }

  // Omnibox Auto-Suggest Handlers
  let browserSuggestTimer = null;
  let browserSuggestSelectedIndex = -1;
  let browserSuggestAbort = null;

  function handleBrowserOmniboxInput() {
    if (!browserUrlInput || document.activeElement !== browserUrlInput) {
      closeBrowserSuggestions();
      return;
    }

    const val = browserUrlInput.value.trim();
    clearTimeout(browserSuggestTimer);
    if (browserSuggestAbort) {
      browserSuggestAbort.abort();
      browserSuggestAbort = null;
    }

    if (!val || val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/') || val.startsWith('www.')) {
      closeBrowserSuggestions();
      return;
    }

    browserSuggestTimer = setTimeout(async () => {
      if (!browserUrlInput || document.activeElement !== browserUrlInput || browserUrlInput.value.trim() !== val) {
        closeBrowserSuggestions();
        return;
      }

      try {
        browserSuggestAbort = new AbortController();
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(val)}`, {
          signal: browserSuggestAbort.signal
        });
        const data = await res.json();

        if (browserUrlInput && document.activeElement === browserUrlInput && browserUrlInput.value.trim() === val) {
          renderBrowserSuggestions(data.suggestions || [], val);
        } else {
          closeBrowserSuggestions();
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          closeBrowserSuggestions();
        }
      }
    }, 160);
  }

  function renderBrowserSuggestions(suggestions, query) {
    if (!browserSuggestionsDropdown) return;
    if (!suggestions || suggestions.length === 0 || document.activeElement !== browserUrlInput) {
      closeBrowserSuggestions();
      return;
    }

    browserSuggestSelectedIndex = -1;
    browserSuggestionsDropdown.style.display = 'block';
    browserSuggestionsDropdown.innerHTML = suggestions.slice(0, 6).map((s, idx) => `
      <button type="button" class="b-suggest-item menu-item" tabindex="-1" data-idx="${idx}" data-text="${escapeHtml(s.text)}">
        ${s.type === 'bang' ? `<code>${escapeHtml(s.text.trim())}</code><span class="hint">${escapeHtml(s.description || '')}</span>` : `${icon('search')}<span>${escapeHtml(s.text)}</span>`}
      </button>
    `).join('');

    browserSuggestionsDropdown.querySelectorAll('.b-suggest-item').forEach(item => {
      item.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const text = item.dataset.text;
        if (browserUrlInput) browserUrlInput.value = text;
        closeBrowserSuggestions();
        if (!text.endsWith(' ')) navigateActiveTab(text);
      });
    });
  }

  function handleBrowserOmniboxKeydown(e) {
    if (e.key === 'Escape') {
      closeBrowserSuggestions();
      return;
    }

    if (!browserSuggestionsDropdown || browserSuggestionsDropdown.style.display === 'none') return;
    const items = browserSuggestionsDropdown.querySelectorAll('.b-suggest-item');
    if (!items.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      browserSuggestSelectedIndex = (browserSuggestSelectedIndex + 1) % items.length;
      updateBrowserSuggestionHighlight(items);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      browserSuggestSelectedIndex = (browserSuggestSelectedIndex - 1 + items.length) % items.length;
      updateBrowserSuggestionHighlight(items);
    } else if (e.key === 'Enter') {
      if (browserSuggestSelectedIndex >= 0 && items[browserSuggestSelectedIndex]) {
        e.preventDefault();
        const chosen = items[browserSuggestSelectedIndex].dataset.text;
        if (browserUrlInput) browserUrlInput.value = chosen;
        closeBrowserSuggestions();
        navigateActiveTab(chosen);
      }
    }
  }

  function updateBrowserSuggestionHighlight(items) {
    items.forEach((item, idx) => {
      const isSelected = idx === browserSuggestSelectedIndex;
      item.classList.toggle('selected', isSelected);
      if (isSelected && browserUrlInput) {
        browserUrlInput.value = item.dataset.text;
      }
    });
  }

  function closeBrowserSuggestions() {
    clearTimeout(browserSuggestTimer);
    if (browserSuggestAbort) {
      try { browserSuggestAbort.abort(); } catch(e) {}
      browserSuggestAbort = null;
    }
    if (browserSuggestionsDropdown) {
      browserSuggestionsDropdown.style.display = 'none';
      browserSuggestionsDropdown.innerHTML = '';
    }
    browserSuggestSelectedIndex = -1;
  }

  function navigateActiveTab(input, pushHistory = true) {
    const activeTab = getActiveBrowserTab();
    if (!activeTab) return;

    let raw = (input || '').trim();
    if (!raw) return;

    closeBrowserSuggestions();

    // 1. Check for Bang shortcuts (!w, !gh, !yt, etc.)
    const parts = raw.split(/\s+/);
    const firstWord = parts[0].toLowerCase();
    const queryPart = raw.substring(parts[0].length).trim();

    let targetUrl = raw;

    if (firstWord === '!aegis') {
      const q = queryPart || '';
      targetUrl = `/browser/search?tabId=${encodeURIComponent(activeTab.id)}&q=${encodeURIComponent(q)}`;
    } else {
      const bangMatch = BROWSER_BANGS.find(b => b.prefix === firstWord);
      if (bangMatch && queryPart) {
        targetUrl = bangMatch.url + encodeURIComponent(queryPart);
      } else if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://') && !targetUrl.startsWith('/browser/search')) {
        if (targetUrl.includes('.') && !targetUrl.includes(' ')) {
          targetUrl = 'https://' + targetUrl;
        } else {
          const eng = BROWSER_ENGINES[browserState.engine] || BROWSER_ENGINES.aegis;
          targetUrl = eng.resolve(targetUrl, activeTab.id) || `/browser/search?tabId=${encodeURIComponent(activeTab.id)}&q=${encodeURIComponent(targetUrl)}`;
        }
      }
    }

    if (targetUrl.includes('/api/browser/proxy') || targetUrl.includes('/api/proxy')) {
      try {
        const parsed = new URL(targetUrl, location.origin);
        const unwrapped = parsed.searchParams.get('url');
        if (unwrapped && /^https?:\/\//i.test(unwrapped)) {
          targetUrl = unwrapped;
        }
      } catch(e) {}
    }

    activeTab.url = targetUrl;
    try {
      const parsed = new URL(targetUrl, location.origin);
      // A search tab is easier to find by what was searched than by the engine's name.
      activeTab.title = ['q', 'query', 'search'].map(name => parsed.searchParams.get(name)).find(Boolean) || parsed.hostname.replace(/^www\./, '');
    } catch(e) {
      activeTab.title = targetUrl;
    }

    if (pushHistory) {
      if (activeTab.historyIndex < activeTab.history.length - 1) {
        activeTab.history = activeTab.history.slice(0, activeTab.historyIndex + 1);
      }
      activeTab.history.push(targetUrl);
      activeTab.historyIndex = activeTab.history.length - 1;
    }

    if (browserUrlInput) {
      browserUrlInput.value = formatDisplayUrl(targetUrl);
    }
    activeTab.favicon = '';
    activeTab.blockedTrackers = 0;
    updateShieldsUI();
    updatePageActions(targetUrl);

    browserStartPage.style.display = 'none';

    if (window.aegisDesktop?.isDesktop) {
      browserIframe.style.display = 'none';
      if (browserWebviewsContainer) browserWebviewsContainer.style.display = 'block';
      const wv = getOrCreateWebviewForTab(activeTab);
      if (wv) {
        wv.style.display = 'flex';
        triggerLoadingBar(true);
        const targetWvSrc = targetUrl.startsWith('/browser/search')
          ? (location.origin + targetUrl)
          : targetUrl;
        wv.src = targetWvSrc;
      }
    } else {
      browserIframe.style.display = 'block';
      triggerLoadingBar(true);
      const finalIframeUrl = targetUrl.startsWith('/browser/search')
        ? targetUrl
        : `/api/browser/proxy?tabId=${encodeURIComponent(activeTab.id)}&url=${encodeURIComponent(targetUrl)}`;
      browserIframe.setAttribute('data-loaded-tab-id', activeTab.id);
      browserIframe.setAttribute('data-loaded-url', targetUrl);
      browserIframe.src = finalIframeUrl;
    }

    renderBrowserTabs();
    updateNavButtonStates();
  }

  function updateNavButtonStates() {
    const activeTab = getActiveBrowserTab();
    if (!activeTab) return;

    if (window.aegisDesktop?.isDesktop) {
      const wv = document.getElementById(`wv_${activeTab.id}`);
      if (wv && typeof wv.canGoBack === 'function') {
        // A page that has just been created throws until it is ready; it has no history yet either way.
        let back = false;
        let forward = false;
        try {
          back = wv.canGoBack();
          forward = wv.canGoForward();
        } catch (e) {}
        if (btnBrowserBack) btnBrowserBack.disabled = !back;
        if (btnBrowserForward) btnBrowserForward.disabled = !forward;
        return;
      }
    }

    if (btnBrowserBack) {
      btnBrowserBack.disabled = activeTab.historyIndex <= 0;
    }
    if (btnBrowserForward) {
      btnBrowserForward.disabled = activeTab.historyIndex >= activeTab.history.length - 1;
    }
  }

  function browserGoBack() {
    const activeTab = getActiveBrowserTab();
    if (!activeTab) return;

    if (window.aegisDesktop?.isDesktop) {
      const wv = document.getElementById(`wv_${activeTab.id}`);
      if (wv && typeof wv.canGoBack === 'function' && wv.canGoBack()) {
        wv.goBack();
        return;
      }
    }

    if (activeTab.historyIndex > 0) {
      activeTab.historyIndex--;
      navigateActiveTab(activeTab.history[activeTab.historyIndex], false);
    }
  }

  function browserGoForward() {
    const activeTab = getActiveBrowserTab();
    if (!activeTab) return;

    if (window.aegisDesktop?.isDesktop) {
      const wv = document.getElementById(`wv_${activeTab.id}`);
      if (wv && typeof wv.canGoForward === 'function' && wv.canGoForward()) {
        wv.goForward();
        return;
      }
    }

    if (activeTab.historyIndex < activeTab.history.length - 1) {
      activeTab.historyIndex++;
      navigateActiveTab(activeTab.history[activeTab.historyIndex], false);
    }
  }

  function browserReload() {
    const activeTab = getActiveBrowserTab();
    if (!activeTab) return;

    if (window.aegisDesktop?.isDesktop) {
      const wv = document.getElementById(`wv_${activeTab.id}`);
      if (wv && typeof wv.reload === 'function') {
        triggerLoadingBar(true);
        wv.reload();
        return;
      }
    }

    if (activeTab.url) {
      triggerLoadingBar(true);
      const finalUrl = activeTab.url.startsWith('/browser/search')
        ? activeTab.url
        : `/api/browser/proxy?tabId=${encodeURIComponent(activeTab.id)}&url=${encodeURIComponent(activeTab.url)}&_t=${Date.now()}`;
      browserIframe.src = finalUrl;
    }
  }

  function browserGoHome() {
    const activeTab = getActiveBrowserTab();
    if (activeTab) {
      activeTab.url = '';
      activeTab.title = 'New tab';
      activeTab.favicon = '';
      switchBrowserTab(activeTab.id);
    }
  }

  function handleBrowserOmniboxSubmit(e) {
    e.preventDefault();
    closeBrowserSuggestions();
    if (browserUrlInput) {
      browserUrlInput.blur();
      navigateActiveTab(browserUrlInput.value);
    }
  }

  function triggerLoadingBar(isLoading) {
    if (!browserLoadingBar) return;
    if (isLoading) {
      browserLoadingBar.style.opacity = '1';
      browserLoadingBar.style.width = '35%';
      setTimeout(() => { if (browserLoadingBar.style.width === '35%') browserLoadingBar.style.width = '75%'; }, 400);
    } else {
      browserLoadingBar.style.width = '100%';
      setTimeout(() => {
        browserLoadingBar.style.opacity = '0';
        setTimeout(() => { browserLoadingBar.style.width = '0%'; }, 250);
      }, 300);
    }
  }

  function handleBrowserIframeMessage(e) {
    const data = e.data;
    if (!data || typeof data !== 'object') return;
    // Only the two browser frames may drive the tabs.
    if (e.source !== browserIframe.contentWindow && e.source !== browserSecondaryIframe.contentWindow) return;
    closeBrowserSuggestions();

    if (data.type === 'AEGIS_BROWSER_NAV') {
      const tab = browserState.tabs.find(t => t.id === data.tabId);
      if (tab) {
        if (data.title) tab.title = data.title.replace(/^🔍 /u, '');
        if (data.favicon) tab.favicon = data.favicon;
        if (Number.isFinite(data.blockedTrackers)) {
          // A page can report more than once while it loads; only add what is new.
          const isSamePage = tab.countedUrl === data.targetUrl;
          addTrackersRemoved(Math.max(0, data.blockedTrackers - (isSamePage ? tab.blockedTrackers : 0)));
          tab.blockedTrackers = data.blockedTrackers;
          tab.countedUrl = data.targetUrl;
        }

        // Resolve the real URL — prefer targetUrl, fall back to unwrapping proxied url
        let resolvedTargetUrl = data.targetUrl || '';
        if (!resolvedTargetUrl && data.url) {
          if (data.url.includes('/api/browser/proxy') || data.url.includes('/api/proxy')) {
            try {
              const u = new URL(data.url, window.location.origin);
              const extracted = u.searchParams.get('url');
              if (extracted && /^https?:\/\//i.test(extracted)) resolvedTargetUrl = extracted;
            } catch(e) {}
          } else {
            resolvedTargetUrl = data.url;
          }
        }

        if (resolvedTargetUrl) {
          const isNewUrl = resolvedTargetUrl !== tab.url;
          tab.url = resolvedTargetUrl;
          if (isNewUrl) {
            // Show loading bar for new navigation
            triggerLoadingBar(true);
            if (tab.historyIndex === -1 || tab.history[tab.historyIndex] !== resolvedTargetUrl) {
              if (tab.historyIndex < tab.history.length - 1) {
                tab.history = tab.history.slice(0, tab.historyIndex + 1);
              }
              tab.history.push(resolvedTargetUrl);
              tab.historyIndex = tab.history.length - 1;
            }
          } else {
            // Same URL means page loaded, stop the bar
            triggerLoadingBar(false);
          }
          if (browserIframe && tab.id === browserState.activeTabId) {
            browserIframe.setAttribute('data-loaded-tab-id', tab.id);
            browserIframe.setAttribute('data-loaded-url', tab.url);
          }
        } else {
          // No URL data means page finished loading
          triggerLoadingBar(false);
        }

        if (tab.id === browserState.activeTabId) {
          if (browserUrlInput && document.activeElement !== browserUrlInput) {
            browserUrlInput.value = formatDisplayUrl(tab.url);
          }
          updatePageActions(tab.url);
          updateShieldsUI();
          updateNavButtonStates();
        }
        renderBrowserTabs();
      }
    } else if (data.type === 'AEGIS_BROWSER_NAVIGATE_REQUEST') {
      const tab = browserState.tabs.find(t => t.id === data.tabId);
      if (tab) {
        if (data.url) {
          if (tab.id !== browserState.activeTabId) {
            switchBrowserTab(tab.id);
          }
          navigateActiveTab(data.url);
        } else {
          browserGoHome();
        }
      }
    } else if (data.type === 'AEGIS_BROWSER_OPEN_EXTERNAL') {
      if (data.url) {
        createBrowserTab(data.url, data.title);
      }
    } else if (data.type === 'AEGIS_BROWSER_OPEN_READER') {
      if (data.url) {
        openProxyReader(data.url, data.title);
      }
    } else if (data.type === 'AEGIS_BROWSER_OPEN_TAB') {
      if (data.url) {
        createBrowserTab(data.url, data.title);
      }
    }
  }

  // Pro Global & Browser Keyboard Shortcuts
  function handleGlobalBrowserShortcuts(e) {
    if (imageLightboxBackdrop && imageLightboxBackdrop.style.display === 'flex') {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        navigateImageLightbox(-1);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        navigateImageLightbox(1);
        return;
      }
    }

    if (topDialog() !== privateBrowserModalBackdrop) return;

    // Ctrl+T / Cmd+T: New Tab
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
      e.preventDefault();
      createBrowserTab();
      if (browserUrlInput) {
        browserUrlInput.focus();
        browserUrlInput.select();
      }
      return;
    }

    // Ctrl+W / Cmd+W: Close Tab
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
      e.preventDefault();
      closeBrowserTab(browserState.activeTabId);
      return;
    }

    // Ctrl+L or Alt+D: Focus Address Bar
    if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') || (e.altKey && e.key.toLowerCase() === 'd')) {
      e.preventDefault();
      if (browserUrlInput) {
        browserUrlInput.focus();
        browserUrlInput.select();
      }
      return;
    }

    // Ctrl+Shift+K: Shred / Burn Tab
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      burnActiveTab();
      return;
    }

    // Ctrl+\ or Alt+S: Toggle Split View
    if (((e.ctrlKey || e.metaKey) && e.key === '\\') || (e.altKey && e.key.toLowerCase() === 's')) {
      e.preventDefault();
      toggleSplitView();
      return;
    }

    // Alt+Z: 1-Click AI Page Summarizer
    if (e.altKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      handleSummarizePage();
      return;
    }

    // Alt+Left: Back
    if (e.altKey && e.key === 'ArrowLeft') {
      e.preventDefault();
      browserGoBack();
      return;
    }

    // Alt+Right: Forward
    if (e.altKey && e.key === 'ArrowRight') {
      e.preventDefault();
      browserGoForward();
      return;
    }

  }

  function openInPrivateBrowser(url, title) {
    if (!privateBrowserModalBackdrop) return;
    closeDialogsExcept(privateBrowserModalBackdrop);
    privateBrowserModalBackdrop.style.display = 'flex';

    const activeTab = getActiveBrowserTab();
    if (activeTab && (!activeTab.url || activeTab.url === 'about:blank')) {
      navigateActiveTab(url);
      if (title) {
        activeTab.title = title;
        renderBrowserTabs();
      }
    } else {
      createBrowserTab(url, title);
    }
  }

  // Expose to window for Electron Main Process & External Handlers
  window.openInPrivateBrowser = openInPrivateBrowser;

  function clipBrowserPageToNotes() {
    const activeTab = getActiveBrowserTab();
    if (!activeTab?.url) return;
    appendToNotes(`### [${activeTab.title || activeTab.url}](${activeTab.url})\nSaved on ${new Date().toLocaleDateString()}`);
  }

  function toggleBrowserReaderMode() {
    const activeTab = getActiveBrowserTab();
    if (activeTab && activeTab.url) {
      openProxyReader(activeTab.url, activeTab.title);
    }
  }

  // ==========================================================================
  // Universal Link Interception: Route ALL web links into Aegis Private Browser
  // ==========================================================================
  document.addEventListener('click', (e) => {
    const anchor = e.target.closest('a');
    if (!anchor) return;
    const href = anchor.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;

    // Never intercept download links, explicit target="_blank", or specific internal UI action triggers
    if (
      anchor.hasAttribute('download') ||
      anchor.closest('.no-intercept') ||
      anchor.classList.contains('result-title-link') ||
      anchor.classList.contains('action-ext') ||
      anchor.classList.contains('btn-open-external-pill') ||
      anchor.id === 'btnBrowserExternalLink' ||
      anchor.target === '_blank'
    ) {
      return;
    }

    // Check if it's an external web URL or document link
    if (href.startsWith('http://') || href.startsWith('https://')) {
      const currentOrigin = window.location.origin;
      // Allow internal app routes (like /opensearch.xml or internal assets) unless they are proxy/search links
      if (href.startsWith(currentOrigin) && !href.includes('/api/browser/proxy') && !href.includes('/browser/search')) {
        return;
      }
      
      e.preventDefault();
      e.stopPropagation();
      const title = anchor.getAttribute('title') || anchor.textContent.trim() || href;
      openInPrivateBrowser(href, title);
    }
  }, true);

  // ==========================================================================
  // Standalone Desktop App (Electron) Integration
  // ==========================================================================
  if (window.aegisDesktop && window.aegisDesktop.isDesktop) {
    const desktopBar = document.getElementById('desktopTitlebar');
    if (desktopBar) desktopBar.style.display = 'flex';

    const btnMin = document.getElementById('btnDesktopMinimize');
    const btnMax = document.getElementById('btnDesktopMaximize');
    const btnClose = document.getElementById('btnDesktopClose');

    if (btnMin) btnMin.addEventListener('click', () => window.aegisDesktop.minimize());
    if (btnMax) btnMax.addEventListener('click', () => window.aegisDesktop.maximize());
    if (btnClose) btnClose.addEventListener('click', () => window.aegisDesktop.close());

    // Desktop pages load directly, not through the server, so the new tab page must not promise that.
    document.getElementById('startPageLead').textContent = 'In the desktop app, pages load directly. Every site works, and sites see this computer\u2019s own address.';
  }

  // ==========================================================================
  // Progressive Web App (PWA) Standalone Installation
  // ==========================================================================
  let deferredInstallPrompt = null;
  const btnInstallPwa = document.getElementById('btnInstallPwa');

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (btnInstallPwa && (!window.aegisDesktop || !window.aegisDesktop.isDesktop)) {
      btnInstallPwa.style.display = 'inline-flex';
    }
  });

  if (btnInstallPwa) {
    btnInstallPwa.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === 'accepted') {
          showToast('Aegis is installed');
          btnInstallPwa.style.display = 'none';
        }
        deferredInstallPrompt = null;
      } else {
        showToast('Choose Install from your browser\u2019s menu.');
      }
    });
  }

  // Register Service Worker safely
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('SW registration skipped:', err);
      });
    });
  }

  // ==========================================================================
  // Universal Command Palette Controller (Ctrl+K)
  // ==========================================================================
  function initCommandPalette() {
    const backdrop = document.getElementById('commandPaletteModalBackdrop');
    const input = document.getElementById('cmdPaletteInput');
    const resultsContainer = document.getElementById('cmdPaletteResults');
    const btnClose = document.getElementById('btnCmdPaletteClose');
    const btnTrigger = document.getElementById('btnOpenCommandPalette');

    if (!backdrop || !input || !resultsContainer) return;

    let selectedIndex = 0;
    let filteredItems = [];

    const typeInSearch = (text, runNow) => () => {
      closeScreens();
      searchInput.value = text;
      searchInput.focus();
      if (runNow) executeSearch(text);
    };
    const group = (category, rows) => rows.map(([title, desc, action, shortcut]) => ({ category, title, desc, action, shortcut }));

    const PALETTE_ITEMS = [
      ...group('Open', [
        ['Private browser', 'Browse through the Aegis server', () => togglePrivateBrowser(true), 'Ctrl Shift B'],
        ['Notes', 'Your page of Markdown', () => toggleScratchpad(true), 'Alt N'],
        ['Vault', 'Documents you can search', () => { toggleVaultDrawer(true); showVaultPane('Notes'); }, 'V'],
        ['Bookmarks', 'Results you saved', () => { toggleVaultDrawer(true); showVaultPane('Bookmarks'); }],
        ['Passwords', 'Logins, encrypted in this browser', () => { toggleVaultDrawer(true); showVaultPane('Passwords'); }],
        ['Crawler', 'Read a site into your own index', () => toggleCrawlerStudio(true), 'Ctrl Shift C'],
        ['Privacy check', 'What this browser gives away', () => btnPrivacyLabToggle.click()],
        ['Clean an image', 'Remove location and camera details', () => btnImageLens.click()],
        ['Settings', 'Appearance, AI, lenses, Tor and backup', openSettingsModal, ','],
        ['Keyboard shortcuts', 'Every key Aegis listens for', () => btnShortcuts.click(), '?']
      ]),
      ...group('Do', [
        ['Add my highlights to notes', 'Everything you marked, with sources', () => btnScratchpadSyncHighlights.click()],
        ['Older versions of this page', 'Look up the open tab in web archives', () => btnBrowserTimeMachine.click(), 'Alt H'],
        ['Wipe everything saved here', 'Notes, bookmarks, passwords, settings and tabs', () => btnPanicWipe.click()]
      ]),
      ...group('Make or convert', [
        ['Make a password', '24 random characters', typeInSearch('password 24', true)],
        ['Make a passphrase', 'Four random words', typeInSearch('passphrase', true)],
        ['Make a UUID', 'Version 4, random', typeInSearch('uuid', true)],
        ['Make a QR code', 'From any text or link', typeInSearch('qr ')],
        ['Format JSON', 'Check and tidy it', typeInSearch('json {"status": "ok"}')],
        ['Base64', 'Encode or decode text', typeInSearch('base64: ')],
        ['SHA-256', 'Hash a piece of text', typeInSearch('sha256: ')],
        ['URL encoding', 'Encode or decode a link', typeInSearch('urlencode ')],
        ['Convert a colour', 'Hex to RGB and HSL', typeInSearch('#2b3fc0 to rgb', true)],
        ['Time in a city', 'For example, Tokyo', typeInSearch('time in tokyo', true)]
      ]),
      ...group('Limit the search to', [...document.querySelectorAll('#lensDropdownMenu .lens-option')].map(option => [
        option.querySelector('strong').textContent,
        option.querySelector('small').textContent,
        () => {
          setLens(option.dataset.lens);
          if (state.currentQuery) executeSearch(state.currentQuery, state.currentCategory);
          else searchInput.focus();
        }
      ])),
      ...group('Search one site', [
        ['Wikipedia', '!w', typeInSearch('!w ')],
        ['GitHub', '!gh', typeInSearch('!gh ')],
        ['Hacker News', '!hn', typeInSearch('!hn ')],
        ['PyPI', '!pypi', typeInSearch('!pypi ')],
        ['crates.io', '!crates', typeInSearch('!crates ')],
        ['Tor sites', '!onion', typeInSearch('!onion ')]
      ])
    ];

    function openPalette() {
      backdrop.style.display = 'flex';
      input.value = '';
      selectedIndex = 0;
      filterPalette('');
      input.focus();
    }
    window.openAegisPalette = openPalette;

    function closePalette() {
      backdrop.style.display = 'none';
      input.blur();
    }

    function filterPalette(term) {
      const q = term.trim().toLowerCase();
      if (!q) {
        filteredItems = [...PALETTE_ITEMS];
      } else {
        const matches = PALETTE_ITEMS.filter(item =>
          item.title.toLowerCase().includes(q) ||
          item.desc.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
        const searchItem = {
          category: 'Search',
          title: `Search for ${term.trim()}`,
          desc: '',
          action: () => {
            closePalette();
            searchInput.value = term.trim();
            executeSearch(term.trim());
          }
        };
        // A command that starts with what was typed is what Enter should run.
        const isNamed = matches.some(item => item.title.toLowerCase().startsWith(q));
        filteredItems = isNamed ? [...matches, searchItem] : [searchItem, ...matches];
        if (isNamed) filteredItems.sort((a, b) => b.title.toLowerCase().startsWith(q) - a.title.toLowerCase().startsWith(q));
      }
      if (selectedIndex >= filteredItems.length) selectedIndex = 0;
      renderPaletteResults();
    }

    function renderPaletteResults() {
      if (filteredItems.length === 0) {
        resultsContainer.innerHTML = '<p class="empty-line">Nothing matches.</p>';
        return;
      }

      let html = '';
      let currentCat = '';

      filteredItems.forEach((item, index) => {
        if (item.category !== currentCat) {
          currentCat = item.category;
          html += `<div class="palette-group" role="presentation">${escapeHtml(currentCat)}</div>`;
        }

        const isSelected = index === selectedIndex;
        html += `
          <div class="palette-item ${isSelected ? 'selected' : ''}" data-idx="${index}" id="cmdPaletteOption${index}" role="option" aria-selected="${isSelected}">
            <strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.desc)}</span>
            ${item.shortcut ? `<span class="palette-keys">${item.shortcut.split(' ').map(key => `<kbd>${escapeHtml(key)}</kbd>`).join(' ')}</span>` : ''}
          </div>
        `;
      });

      resultsContainer.innerHTML = html;
      const paletteInput = document.getElementById('cmdPaletteInput');
      if (paletteInput) {
        if (selectedIndex >= 0 && filteredItems.length) paletteInput.setAttribute('aria-activedescendant', `cmdPaletteOption${selectedIndex}`);
        else paletteInput.removeAttribute('aria-activedescendant');
      }

      // Click listener
      resultsContainer.querySelectorAll('.palette-item').forEach(el => {
        el.addEventListener('click', () => {
          const idx = parseInt(el.dataset.idx, 10);
          executePaletteItem(filteredItems[idx]);
        });
      });

      // Scroll selected item into view
      const selectedEl = resultsContainer.querySelector('.palette-item.selected');
      if (selectedEl) {
        selectedEl.scrollIntoView({ block: 'nearest' });
      }
    }

    function executePaletteItem(item) {
      if (!item) return;
      closePalette();
      if (typeof item.action === 'function') {
        item.action();
      }
    }

    // Input typing listener
    input.addEventListener('input', () => {
      selectedIndex = 0;
      filterPalette(input.value);
    });

    // Keyboard navigation
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (filteredItems.length > 0) {
          selectedIndex = (selectedIndex + 1) % filteredItems.length;
          renderPaletteResults();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (filteredItems.length > 0) {
          selectedIndex = (selectedIndex - 1 + filteredItems.length) % filteredItems.length;
          renderPaletteResults();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filteredItems.length > 0 && filteredItems[selectedIndex]) {
          executePaletteItem(filteredItems[selectedIndex]);
        }
      }
    });

    if (btnTrigger) btnTrigger.addEventListener('click', openPalette);
    if (btnClose) btnClose.addEventListener('click', closePalette);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closePalette();
    });

    // Global Hotkey (Ctrl+K or Cmd+K)
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (backdrop.style.display === 'flex') {
          closePalette();
        } else {
          openPalette();
        }
      }
    });
  }

  // ==========================================================================
  // Private Bookmarks Manager
  // ==========================================================================
  function initBookmarksManager() {
    const filterInput = document.getElementById('bookmarkSearchInput');
    filterInput.addEventListener('input', () => renderBookmarksList(filterInput.value));
    document.getElementById('btnExportBookmarksHtml').addEventListener('click', exportBookmarksHtml);
    document.getElementById('btnExportBookmarksJson').addEventListener('click', exportBookmarksJson);
    document.getElementById('btnClearAllBookmarks').addEventListener('click', clearAllBookmarks);
    ['Notes', 'Bookmarks', 'Passwords'].forEach(name => {
      document.getElementById(`tabVault${name}`).addEventListener('click', () => showVaultPane(name));
    });
    updateBookmarkBadge();
  }

  function showVaultPane(name) {
    document.querySelectorAll('.vault-seg-tab').forEach(tab => tab.classList.toggle('active', tab.id === `tabVault${name}`));
    document.querySelectorAll('.vault-pane').forEach(pane => { pane.style.display = pane.id === `paneVault${name}` ? 'flex' : 'none'; });
    if (name === 'Bookmarks') renderBookmarksList();
  }

  const loadBookmarks = () => {
    try {
      return JSON.parse(localStorage.getItem('aegis_bookmarks')) || [];
    } catch (e) {
      return [];
    }
  };



  function updateBookmarkBadge() {
    document.getElementById('vaultBookmarkCountBadge').textContent = loadBookmarks().length;
  }

  function renderBookmarksList(filter = '') {
    const container = document.getElementById('vaultBookmarksList');
    updateBookmarkBadge();

    const q = filter.trim().toLowerCase();
    const list = loadBookmarks().filter(b => !q || `${b.title} ${b.domain}`.toLowerCase().includes(q));
    if (list.length === 0) {
      container.innerHTML = `<p class="empty-line">${q ? 'No bookmark matches.' : 'No bookmarks yet. Choose Bookmark under More on any result.'}</p>`;
      return;
    }

    container.innerHTML = list.map((b, idx) => `
      <article class="item" data-idx="${idx}">
        <h4><button type="button" class="link-btn" data-do="open">${escapeHtml(b.title || b.url)}</button></h4>
        <p class="result-url">${escapeHtml(displayAddress(b))}</p>
        <div class="row-actions">
          <button type="button" class="link-btn" data-do="read">Read without trackers</button>
          <button type="button" class="link-btn" data-do="copy">Copy link</button>
        </div>
        <button type="button" class="btn-icon" data-do="delete" title="Delete" aria-label="Delete bookmark ${escapeHtml(b.title || b.url)}">${icon('trash')}</button>
      </article>
    `).join('');

    container.onclick = (e) => {
      const action = e.target.closest('[data-do]')?.dataset.do;
      const bookmark = list[e.target.closest('.item')?.dataset.idx];
      if (!action || !bookmark) return;
      const actions = {
        open: () => openResult(bookmark.url, bookmark.title),
        read: () => openProxyReader(bookmark.url, bookmark.title),
        copy: () => copyText(bookmark.url, 'Link copied'),
        delete: () => {
          localStorage.setItem('aegis_bookmarks', JSON.stringify(loadBookmarks().filter(item => item.url !== bookmark.url)));
          renderBookmarksList(filter);
        }
      };
      actions[action]();
    };
  }

  function exportBookmarksHtml() {
    const list = loadBookmarks();
    if (list.length === 0) {
      showToast('There are no bookmarks to export.', 'danger');
      return;
    }
    const now = Math.floor(Date.now() / 1000);
    const itemsHtml = list.map(b => `    <DT><A HREF="${escapeHtml(b.url)}" ADD_DATE="${now}">${escapeHtml(b.title || b.url)}</A>`).join('\n');
    downloadFile(`<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- This is an automatically generated file. It will be read and overwritten. Do Not Edit! -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
${itemsHtml}
</DL><p>`, 'text/html', 'aegis-bookmarks.html');
  }

  function exportBookmarksJson() {
    const list = loadBookmarks();
    if (list.length === 0) {
      showToast('There are no bookmarks to export.', 'danger');
      return;
    }
    downloadFile(JSON.stringify(list, null, 2), 'application/json', 'aegis-bookmarks.json');
  }

  function clearAllBookmarks() {
    if (!confirm('Delete every bookmark?')) return;
    localStorage.removeItem('aegis_bookmarks');
    renderBookmarksList();
  }

  // ==========================================================================
  // Research Dossier Exporter
  // ==========================================================================
  function initDossierExporter() {
    const button = document.getElementById('btnDossierExport');
    const menu = document.getElementById('dossierMenu');
    button.addEventListener('click', () => {
      menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
    });
    document.addEventListener('pointerdown', (e) => {
      if (!button.contains(e.target) && !menu.contains(e.target)) menu.style.display = 'none';
    });

    const filename = (extension) => `aegis-${(state.currentQuery || 'search').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60)}.${extension}`;
    const links = () => state.results.map(r => `- [${r.title}](${r.url || r.sourceUrl || ''})`).join('\n');
    // A leading = + - or @ makes spreadsheets run the cell as a formula; result titles are untrusted.
    const csvCell = (value) => `"${String(value || '').replace(/^(?=[=+\-@\t\r])/, "'").replace(/"/g, '""')}"`;

    const exporters = {
      btnExportMarkdown: () => downloadFile([
        `# ${state.currentQuery}`,
        `${state.results.length} results from Aegis, ${new Date().toLocaleString()}`,
        ...state.results.map((r, i) => `## ${i + 1}. [${r.title}](${r.url || r.sourceUrl || ''})\n\n${r.snippet || ''}`)
      ].join('\n\n') + '\n', 'text/markdown', filename('md')),
      btnExportJson: () => downloadFile(JSON.stringify({
        query: state.currentQuery,
        exportedAt: new Date().toISOString(),
        results: state.results
      }, null, 2), 'application/json', filename('json')),
      btnExportCsv: () => downloadFile([
        ['Title', 'Site', 'Address', 'Summary'],
        ...state.results.map(r => [r.title, r.domain, r.url || r.sourceUrl, r.snippet])
      ].map(row => row.map(csvCell).join(',')).join('\n'), 'text/csv', filename('csv')),
      btnCopyMarkdownLinks: () => copyText(links(), 'Links copied')
    };

    Object.entries(exporters).forEach(([id, run]) => {
      document.getElementById(id).addEventListener('click', () => {
        menu.style.display = 'none';
        if (!state.results.length) showToast('There are no results to export.', 'danger');
        else run();
      });
    });
  }

  // ==========================================================================
  // Reader Pro Controls (Speech, Theme, Font Size)
  // ==========================================================================
  function initReaderPro() {
    const btnSpeak = document.getElementById('btnReaderSpeak');
    const themeSelector = document.getElementById('readerThemeSelector');
    const btnSmaller = document.getElementById('btnReaderFontSmaller');
    const btnBigger = document.getElementById('btnReaderFontBigger');
    const readerModalBackdrop = document.getElementById('readerModalBackdrop');
    const readerModalBody = document.getElementById('readerModalBody');

    // Themes
    const savedTheme = localStorage.getItem('aegis_reader_theme') || 'auto';
    applyReaderTheme(savedTheme);

    if (themeSelector) {
      themeSelector.querySelectorAll('.reader-theme-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const theme = btn.dataset.theme;
          applyReaderTheme(theme);
          localStorage.setItem('aegis_reader_theme', theme);
        });
      });
    }

    function applyReaderTheme(theme) {
      if (!readerModalBackdrop) return;
      readerModalBackdrop.classList.remove('reader-theme-dark', 'reader-theme-sepia', 'reader-theme-paper');
      if (theme !== 'auto') readerModalBackdrop.classList.add(`reader-theme-${theme}`);
      if (themeSelector) {
        themeSelector.querySelectorAll('.reader-theme-btn').forEach(btn => {
          btn.classList.toggle('active', btn.dataset.theme === theme);
        });
      }
    }

    // Font Sizing
    const fontSizes = ['sm', 'md', 'lg', 'xl'];
    let currentSizeIdx = 1; // 'md' default

    if (btnSmaller && btnBigger) {
      btnSmaller.addEventListener('click', () => {
        if (currentSizeIdx > 0) {
          currentSizeIdx--;
          applyFontSize();
        }
      });
      btnBigger.addEventListener('click', () => {
        if (currentSizeIdx < fontSizes.length - 1) {
          currentSizeIdx++;
          applyFontSize();
        }
      });
    }

    function applyFontSize() {
      if (!readerModalBackdrop) return;
      fontSizes.forEach(s => readerModalBackdrop.classList.remove(`reader-font-${s}`));
      readerModalBackdrop.classList.add(`reader-font-${fontSizes[currentSizeIdx]}`);
    }

    // Speech Synthesis
    let readerUtterance = null;
    if (btnSpeak) {
      btnSpeak.addEventListener('click', () => {
        if (window.speechSynthesis.speaking) {
          window.speechSynthesis.cancel();
          btnSpeak.querySelector('span').textContent = 'Listen';
          return;
        }

        const text = readerModalBody ? readerModalBody.innerText : '';
        if (!text || text.trim().length === 0) {
          showToast('There is no text to read aloud.', 'danger');
          return;
        }

        readerUtterance = new SpeechSynthesisUtterance(text.substring(0, 4000));
        readerUtterance.rate = 1.0;
        readerUtterance.pitch = 1.0;
        readerUtterance.onend = () => { btnSpeak.querySelector('span').textContent = 'Listen'; };
        readerUtterance.onerror = () => { btnSpeak.querySelector('span').textContent = 'Listen'; };

        btnSpeak.querySelector('span').textContent = 'Stop';
        window.speechSynthesis.speak(readerUtterance);
      });
    }
  }

  // ==========================================================================
  // About Aegis
  // ==========================================================================
  const btnFooterAegisAbout = document.getElementById('btnFooterAegisAbout');
  const aboutAegisModalBackdrop = document.getElementById('aboutAegisModalBackdrop');
  const btnAboutAegisClose = document.getElementById('btnAboutAegisClose');
  const btnAboutAegisDone = document.getElementById('btnAboutAegisDone');

  const closeAboutAegis = () => { aboutAegisModalBackdrop.style.display = 'none'; };
  btnFooterAegisAbout.addEventListener('click', () => { aboutAegisModalBackdrop.style.display = 'flex'; });
  btnAboutAegisClose.addEventListener('click', closeAboutAegis);
  btnAboutAegisDone.addEventListener('click', closeAboutAegis);
  aboutAegisModalBackdrop.addEventListener('click', (e) => {
    if (e.target === aboutAegisModalBackdrop) closeAboutAegis();
  });

  // ==========================================================================
  // Chrome Downloads Manager Pipeline
  // ==========================================================================
  const downloadsState = {
    items: [],
    isOpen: false
  };

  function initChromeDownloads() {
    if (!window.aegisDesktop?.downloads) {
      // In a web browser, downloads belong to that browser; these three need the desktop app.
      [btnBrowserDownloads, btnBrowserDevTools, btnBrowserScreenshot].forEach(button => { button.style.display = 'none'; });
      return;
    }

    window.aegisDesktop.downloads.onStarted((item) => {
      const existing = downloadsState.items.find(i => i.id === item.id);
      if (!existing) {
        downloadsState.items.unshift(item);
      } else {
        Object.assign(existing, item);
      }
      updateDownloadsBadge();
      renderDownloadsList();
      toggleDownloadsPopover(true);
    });

    window.aegisDesktop.downloads.onProgress((item) => {
      const existing = downloadsState.items.find(i => i.id === item.id);
      if (existing) {
        Object.assign(existing, item);
      } else {
        downloadsState.items.unshift(item);
      }
      updateDownloadsBadge();
      renderDownloadsList();
    });

    window.aegisDesktop.downloads.onCompleted((item) => {
      const existing = downloadsState.items.find(i => i.id === item.id);
      if (existing) {
        Object.assign(existing, item);
      } else {
        downloadsState.items.unshift(item);
      }
      updateDownloadsBadge();
      renderDownloadsList();
      if (item.state === 'completed') {
        showToast(`${item.filename} downloaded`);
      } else if (item.state === 'cancelled' || item.state === 'interrupted') {
        showToast(`${item.filename} was not downloaded`, 'danger');
      }
    });

    if (btnBrowserDownloads) {
      btnBrowserDownloads.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleDownloadsPopover();
      });
    }

    if (btnOpenDownloadsFolder) {
      btnOpenDownloadsFolder.addEventListener('click', async () => {
        try {
          const dir = await window.aegisDesktop.downloads.getDownloadsDir();
          if (dir) {
            window.aegisDesktop.downloads.showInFolder(dir);
          }
        } catch (e) {}
      });
    }

    if (btnClearDownloadsList) {
      btnClearDownloadsList.addEventListener('click', () => {
        downloadsState.items = downloadsState.items.filter(i => i.state === 'progressing');
        updateDownloadsBadge();
        renderDownloadsList();
      });
    }

    document.addEventListener('click', (e) => {
      if (browserDownloadsPopover && !browserDownloadsPopover.contains(e.target) && e.target !== btnBrowserDownloads && !btnBrowserDownloads.contains(e.target)) {
        browserDownloadsPopover.style.display = 'none';
        downloadsState.isOpen = false;
      }
    });
  }

  function toggleDownloadsPopover(forceState) {
    if (!browserDownloadsPopover) return;
    downloadsState.isOpen = typeof forceState === 'boolean' ? forceState : (browserDownloadsPopover.style.display === 'none');
    browserDownloadsPopover.style.display = downloadsState.isOpen ? 'block' : 'none';
    if (downloadsState.isOpen) {
      renderDownloadsList();
    }
  }

  function updateDownloadsBadge() {
    if (!browserDownloadsBadge) return;
    const active = downloadsState.items.filter(i => i.state === 'progressing').length;
    if (active > 0) {
      browserDownloadsBadge.textContent = active;
      browserDownloadsBadge.style.display = 'inline-block';
    } else {
      browserDownloadsBadge.style.display = 'none';
    }
  }

  function formatDownloadBytes(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  function renderDownloadsList() {
    if (!browserDownloadsList) return;
    if (downloadsState.items.length === 0) {
      browserDownloadsList.innerHTML = '<p class="empty-line">Nothing downloaded yet.</p>';
      return;
    }

    const describe = (item) => ({
      progressing: () => `${formatDownloadBytes(item.receivedBytes)} of ${formatDownloadBytes(item.totalBytes)}, ${formatDownloadBytes(item.speed)} a second`,
      paused: () => `Paused at ${item.percent}%`,
      completed: () => formatDownloadBytes(item.totalBytes || item.receivedBytes),
      cancelled: () => 'Cancelled',
      interrupted: () => 'Stopped before it finished'
    }[item.state]?.() || '');
    const button = (action, label) => `<button type="button" class="link-btn" data-do="${action}">${label}</button>`;
    const buttons = {
      progressing: button('pause', 'Pause') + button('cancel', 'Cancel'),
      paused: button('resume', 'Resume') + button('cancel', 'Cancel'),
      completed: button('open', 'Open') + button('folder', 'Show in folder')
    };

    browserDownloadsList.innerHTML = downloadsState.items.map((item, idx) => `
      <article class="item" data-idx="${idx}">
        <h4>${escapeHtml(item.filename)}</h4>
        <p class="hint">${escapeHtml(describe(item))}</p>
        ${item.state === 'progressing' ? `<progress max="100" value="${Number(item.percent) || 0}"></progress>` : ''}
        <div class="row-actions">${buttons[item.state] || ''}</div>
      </article>
    `).join('');

    browserDownloadsList.onclick = (e) => {
      const item = downloadsState.items[e.target.closest('.item')?.dataset.idx];
      const api = window.aegisDesktop?.downloads;
      if (!item || !api) return;
      ({
        pause: () => api.pause(item.id),
        resume: () => api.resume(item.id),
        cancel: () => api.cancel(item.id),
        open: () => api.openFile(item.path),
        folder: () => api.showInFolder(item.path)
      })[e.target.closest('[data-do]')?.dataset.do]?.();
    };
  }

  // ==========================================================================
  // Chrome Extensions Integration
  // ==========================================================================
  function initChromeExtensions() {
    if (btnBrowserExtensions) {
      btnBrowserExtensions.addEventListener('click', () => {
        loadExtensionsUI();
      });
    }

    if (btnCloseExtensionsModal && extensionsModalBackdrop) {
      btnCloseExtensionsModal.addEventListener('click', () => {
        extensionsModalBackdrop.style.display = 'none';
      });
      extensionsModalBackdrop.addEventListener('click', (e) => {
        if (e.target === extensionsModalBackdrop) extensionsModalBackdrop.style.display = 'none';
      });
    }

    if (btnLoadUnpackedExtension) {
      btnLoadUnpackedExtension.addEventListener('click', async () => {
        if (!window.aegisDesktop?.extensions?.loadUnpacked) {
          showToast('Extensions need the Aegis desktop app.', 'danger');
          return;
        }
        const res = await window.aegisDesktop.extensions.loadUnpacked();
        if (res && res.success) {
          showToast(`${res.extension?.name || 'Extension'} loaded`);
          loadExtensionsUI();
        } else if (res && res.error && !res.canceled) {
          showToast(`The extension did not load: ${res.error}`, 'danger');
        }
      });
    }
  }

  async function loadExtensionsUI() {
    if (!extensionsModalBackdrop) return;
    extensionsModalBackdrop.style.display = 'flex';

    if (!window.aegisDesktop?.extensions) {
      extensionsInstalledList.innerHTML = '<p class="empty-line">Extensions run in the Aegis desktop app, not in a web browser.</p>';
      document.getElementById('extensionsCatalogSection').style.display = 'none';
      btnLoadUnpackedExtension.style.display = 'none';
      return;
    }

    try {
      const [installed, catalog] = await Promise.all([
        window.aegisDesktop.extensions.list(),
        window.aegisDesktop.extensions.getCatalog()
      ]);

      renderInstalledExtensions(installed || []);
      renderExtensionsCatalog(catalog || []);
    } catch (e) {
      console.error('Failed to load extensions:', e);
    }
  }

  function renderInstalledExtensions(list) {
    extensionsInstalledList.innerHTML = list.map(ext => `
      <article class="item">
        <h4>${escapeHtml(ext.name)}</h4>
        <p>${escapeHtml(ext.description || '')}</p>
        <p class="hint">Version ${escapeHtml(ext.version)}</p>
        <button type="button" class="btn-icon btn-remove-ext" data-id="${escapeHtml(ext.id)}" title="Remove" aria-label="Remove ${escapeHtml(ext.name)}">${icon('trash')}</button>
      </article>
    `).join('') || '<p class="empty-line">None yet. Load one from a folder on this computer.</p>';

    extensionsInstalledList.querySelectorAll('.btn-remove-ext').forEach(btn => {
      btn.addEventListener('click', async () => {
        const res = await window.aegisDesktop.extensions.remove(btn.dataset.id);
        if (res?.success) loadExtensionsUI();
        else showToast(`The extension was not removed: ${res?.error || 'unknown reason'}`, 'danger');
      });
    });
  }

  function renderExtensionsCatalog(catalog) {
    if (!extensionsCatalogGrid) return;
    extensionsCatalogGrid.innerHTML = catalog.map(item => `
      <article class="item">
        <h4>${escapeHtml(item.name)}</h4>
        <p>${escapeHtml(item.description)}</p>
        <button type="button" class="link-btn btn-ext-catalog-visit" data-url="${escapeHtml(item.storeUrl)}">See it in the Chrome Web Store</button>
      </article>
    `).join('');

    extensionsCatalogGrid.querySelectorAll('.btn-ext-catalog-visit').forEach(btn => {
      btn.addEventListener('click', () => {
        extensionsModalBackdrop.style.display = 'none';
        openInPrivateBrowser(btn.dataset.url);
      });
    });
  }

  // ==========================================================================
  // Media Lightbox, Video Modal & DevTools Controls
  // ==========================================================================
  function initMediaEnhancements() {
    let currentLightboxZoom = 1;
    // The image is the source of truth, so zoom resets cleanly whenever a new image opens.
    const readLightboxZoom = () => parseFloat((lightboxImage.style.transform.match(/scale\(([\d.]+)\)/) || [])[1]) || 1;

    if (btnZoomInLightbox && lightboxImage) {
      btnZoomInLightbox.addEventListener('click', () => {
        currentLightboxZoom = Math.min(readLightboxZoom() + 0.3, 3);
        lightboxImage.style.transform = `scale(${currentLightboxZoom})`;
      });
    }

    if (btnZoomOutLightbox && lightboxImage) {
      btnZoomOutLightbox.addEventListener('click', () => {
        currentLightboxZoom = Math.max(readLightboxZoom() - 0.3, 0.5);
        lightboxImage.style.transform = `scale(${currentLightboxZoom})`;
      });
    }

    btnBrowserDevTools.addEventListener('click', () => window.aegisDesktop?.toggleDevTools?.());
  }

  // =========================================================================
  // Deep research: several searches, one report
  // =========================================================================
  function setDeepResearch(enabled) {
    state.deepResearchEnabled = enabled;
    btnToggleDeepResearch.classList.toggle('active', enabled);
    btnToggleDeepResearch.setAttribute('aria-pressed', String(enabled));
    if (!enabled) deepResearchContainer.style.display = 'none';
  }

  function initDeepResearch() {
    btnToggleDeepResearch.addEventListener('click', () => {
      setDeepResearch(!state.deepResearchEnabled);
      // On the results page the switch applies at once; on the home page it waits for the search.
      if (state.deepResearchEnabled && state.currentQuery) executeSearch(state.currentQuery, state.currentCategory);
    });
  }

  async function triggerDeepResearch(query) {
    deepResearchContainer.style.display = 'block';
    deepResearchContainer.innerHTML = `
      <section class="research" aria-busy="true">
        <h2>Deep research</h2>
        <p class="loading-note"><span class="spinner"></span>Searching from several angles. This takes longer than a normal search.</p>
      </section>
    `;

    try {
      const { provider, apiKey, model } = state.aiConfig;
      const res = await fetch('/api/deep-research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, provider, apiKey, model })
      });
      const data = await res.json();
      if (query !== state.currentQuery) return;
      if (!data.success || !data.dossierMarkdown) throw new Error(data.error || 'The server returned no report.');

      deepResearchContainer.innerHTML = `
        <section class="research">
          <h2>Deep research</h2>
          <div class="prose collapsed" id="deepDossierBody">${renderSimpleMarkdown(data.dossierMarkdown)}</div>
          <div class="row-actions">
            <button type="button" class="link-btn" id="btnExpandDossier" aria-expanded="false">Read the full report</button>
            <button type="button" class="link-btn" id="btnCopyDossier">Copy</button>
            <button type="button" class="link-btn" id="btnDownloadDossier">Download .md</button>
            <button type="button" class="link-btn" id="btnNoteDossier">Save to notes</button>
          </div>
        </section>
      `;
      const expand = document.getElementById('btnExpandDossier');
      expand.addEventListener('click', () => {
        const collapsed = document.getElementById('deepDossierBody').classList.toggle('collapsed');
        expand.textContent = collapsed ? 'Read the full report' : 'Show less';
        expand.setAttribute('aria-expanded', String(!collapsed));
      });
      document.getElementById('btnCopyDossier').addEventListener('click', () => copyText(data.dossierMarkdown, 'Report copied'));
      document.getElementById('btnDownloadDossier').addEventListener('click', () =>
        downloadFile(data.dossierMarkdown, 'text/markdown', `research-${query.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.md`));
      document.getElementById('btnNoteDossier').addEventListener('click', () => appendToNotes(data.dossierMarkdown));
    } catch (err) {
      if (query !== state.currentQuery) return;
      deepResearchContainer.innerHTML = `
        <section class="research" role="alert">
          <h2>Deep research</h2>
          <p class="notice">${icon('alert')}The report could not be made. ${escapeHtml(err.message)}</p>
          <button type="button" class="btn" id="btnRetryDossier">Try again</button>
        </section>
      `;
      document.getElementById('btnRetryDossier').addEventListener('click', () => triggerDeepResearch(query));
    }
  }

  // =========================================================================
  // Voice search
  // =========================================================================
  function initVoiceSearch() {
    if (!btnVoiceSearch) return;

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      btnVoiceSearch.style.display = 'none';
      return;
    }

    let recognition = null;
    let isListening = false;

    try {
      recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = navigator.language || 'en-US';

      recognition.onstart = () => {
        isListening = true;
        btnVoiceSearch.classList.add('active');
        searchInput.placeholder = 'Listening. Say what to search for';
      };

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          searchInput.value = transcript;
          executeSearch(transcript);
        }
      };

      recognition.onerror = (event) => {
        isListening = false;
        if (event.error === 'not-allowed') showToast('Allow the microphone for this page to search by voice.', 'danger');
        else if (event.error !== 'no-speech' && event.error !== 'aborted') showToast('Your browser\u2019s speech service did not answer.', 'danger');
      };

      recognition.onend = () => {
        isListening = false;
        btnVoiceSearch.classList.remove('active');
        searchInput.placeholder = 'Search or ask a question';
      };

      btnVoiceSearch.addEventListener('click', () => {
        if (isListening) {
          recognition.stop();
        } else {
          try {
            recognition.start();
          } catch (e) {
            recognition.stop();
          }
        }
      });
    } catch (e) {
      // Speech recognition fallback
    }
  }

  // =========================================================================
  // Reading text in an image, with the browser's own text detector where it has one
  // =========================================================================
  function initLensOcr() {
    const btnExtract = document.getElementById('btnExtractImageOcr');
    const container = document.getElementById('exifOcrContainer');
    const output = document.getElementById('exifOcrText');
    const btnSearchText = document.getElementById('btnSearchOcrText');

    if (!('TextDetector' in window)) {
      btnExtract.style.display = 'none';
      return;
    }

    btnExtract.addEventListener('click', async () => {
      container.style.display = 'block';
      btnSearchText.style.display = 'none';
      output.textContent = 'Reading';
      try {
        const blocks = await new window.TextDetector().detect(exifPreviewImg);
        const text = blocks.map(block => block.rawValue).join('\n').trim();
        output.textContent = text || 'No text found in this image.';
        btnSearchText.style.display = text ? '' : 'none';
      } catch (err) {
        output.textContent = 'This browser could not read the text in this image.';
      }
    });

    btnSearchText.addEventListener('click', () => {
      const query = output.textContent.replace(/\s+/g, ' ').trim().slice(0, 100);
      exifModalBackdrop.style.display = 'none';
      searchInput.value = query;
      executeSearch(query);
    });
  }

  // =========================================================================
  // Workspaces and side tabs
  // =========================================================================
  function initWorkspacesAndVerticalTabs() {
    if (browserWorkspacesBar) {
      browserWorkspacesBar.querySelectorAll('.workspace-pill').forEach(pill => {
        pill.addEventListener('click', () => {
          switchWorkspace(pill.dataset.workspace);
        });
      });
    }

    if (btnToggleVerticalTabs) {
      btnToggleVerticalTabs.addEventListener('click', () => {
        toggleVerticalTabs();
      });
    }

    if (btnVerticalNewTab) {
      btnVerticalNewTab.addEventListener('click', () => {
        createBrowserTab();
      });
    }

    if (btnCollapseVerticalSidebar && browserVerticalSidebar) {
      btnCollapseVerticalSidebar.addEventListener('click', () => {
        toggleVerticalTabs();
      });
    }

    updateWorkspacePillBadges();
  }

  function switchWorkspace(wsId) {
    if (!wsId) return;
    browserState.activeWorkspace = wsId;
    let name = wsId;
    browserWorkspacesBar.querySelectorAll('.workspace-pill').forEach(pill => {
      const isActive = pill.dataset.workspace === wsId;
      pill.classList.toggle('active', isActive);
      if (isActive) name = pill.querySelector('span').textContent;
    });
    document.getElementById('activeWorkspaceName').textContent = name;
    document.getElementById('verticalWsName').textContent = name;

    const tabs = workspaceTabs();
    if (tabs.length === 0) createBrowserTab();
    else switchBrowserTab(tabs[tabs.length - 1].id);
  }

  function toggleVerticalTabs() {
    browserState.isVerticalTabs = !browserState.isVerticalTabs;
    const viewport = document.getElementById('browserViewport');
    if (viewport) {
      viewport.classList.toggle('vertical-tabs-active', browserState.isVerticalTabs);
    }
    if (browserVerticalSidebar) {
      browserVerticalSidebar.style.display = browserState.isVerticalTabs ? 'flex' : 'none';
    }
    if (btnToggleVerticalTabs) {
      btnToggleVerticalTabs.classList.toggle('active', browserState.isVerticalTabs);
      btnToggleVerticalTabs.setAttribute('aria-pressed', String(browserState.isVerticalTabs));
    }
    renderVerticalTabs();
  }

  function renderVerticalTabs() {
    const tabs = workspaceTabs();
    renderTabList(browserVerticalTabsList, tabs);
    document.getElementById('verticalTabsCountBadge').textContent = `${tabs.length} tab${tabs.length === 1 ? '' : 's'}`;
  }

  function updateWorkspacePillBadges() {
    if (!browserWorkspacesBar) return;
    const counts = { personal: 0, work: 0, research: 0, dev: 0 };
    browserState.tabs.forEach(t => {
      const ws = t.workspace || 'personal';
      if (counts[ws] !== undefined) counts[ws]++;
    });

    browserWorkspacesBar.querySelectorAll('.workspace-pill').forEach(pill => {
      const ws = pill.dataset.workspace;
      let badge = pill.querySelector('.ws-badge');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'ws-badge count';
        pill.appendChild(badge);
      }
      badge.textContent = counts[ws] || 0;
    });
  }

  // =========================================================================
  // What Aegis does to the open page
  // =========================================================================
  function initPageProtection() {
    browserShieldPill.addEventListener('click', () => {
      const isOpen = browserShieldsPopover.style.display !== 'none';
      browserShieldsPopover.style.display = isOpen ? 'none' : 'block';
      browserShieldPill.setAttribute('aria-expanded', String(!isOpen));
      updateShieldsUI();
    });
    document.addEventListener('pointerdown', (e) => {
      if (!browserShieldsPopover.contains(e.target) && !browserShieldPill.contains(e.target)) closeShieldsPopover();
    });
    window.addEventListener('blur', closeShieldsPopover);

    btnClearSiteData.addEventListener('click', async () => {
      const tab = getActiveBrowserTab();
      closeShieldsPopover();
      if (window.aegisDesktop?.isDesktop) {
        try {
          await clearDesktopSites(tab);
          showToast('Cookies and site data cleared');
          switchBrowserTab(tab.id);
        } catch (e) {
          showToast('Not cleared: the desktop app did not respond.', 'danger');
        }
        return;
      }
      try {
        const data = await (await requestBurn(tab.id)).json();
        const cookies = data.cookiesBurnt || 0;
        showToast(cookies ? `${cookies} cookie${cookies === 1 ? '' : 's'} cleared` : 'This tab had no cookies');
        browserReload();
      } catch (e) {
        showToast('Not cleared: the Aegis server did not answer.', 'danger');
      }
    });
    updateShieldsUI();
    updatePageActions('');
  }

  function closeShieldsPopover() {
    browserShieldsPopover.style.display = 'none';
    browserShieldPill.setAttribute('aria-expanded', 'false');
  }

  function updateShieldsUI() {
    const tab = getActiveBrowserTab();
    const isPage = isWebPage(tab?.url);
    const isDesktop = Boolean(window.aegisDesktop?.isDesktop);
    const removed = tab?.blockedTrackers || 0;
    browserBlockedCount.textContent = removed;
    browserBlockedCount.style.display = isPage && !isDesktop ? '' : 'none';

    shieldsTargetSite.textContent = isPage ? new URL(tab.url).hostname : 'No page open';
    const facts = isDesktop
      ? [['Your IP address', 'Visible to the site'], ['Trackers', 'Not filtered']]
      : [['Trackers removed', isPage ? removed : 'None yet'], ['Your IP address', 'The site sees the server\u2019s'], ['Cookies', 'Kept for this tab only']];
    document.getElementById('shieldsFacts').innerHTML = facts.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('');
    document.getElementById('shieldsNote').textContent = isDesktop
      ? 'The desktop app opens pages directly so that every site works. Use Reader view for a cleaned copy.'
      : 'If you run Aegis at home, the server\u2019s address is your own. Run it elsewhere, or use Tor, to hide it.';
    btnClearSiteData.style.display = isPage ? '' : 'none';
  }

  // =========================================================================
  // Saved passwords, encrypted with AES-256-GCM
  // =========================================================================
  let vaultKeyringMemory = null;
  let vaultActiveMasterPass = null;

  async function deriveVaultKey(passphrase, salt) {
    const enc = new TextEncoder();
    const baseKey = await window.crypto.subtle.importKey(
      'raw',
      enc.encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return window.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt,
        iterations: 100000,
        hash: 'SHA-256'
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptVaultPayload(dataObj, passphrase) {
    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveVaultKey(passphrase, salt);
    const enc = new TextEncoder();
    const plaintext = enc.encode(JSON.stringify(dataObj));
    const ciphertext = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv },
      key,
      plaintext
    );
    return {
      salt: Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join(''),
      iv: Array.from(iv).map(b => b.toString(16).padStart(2, '0')).join(''),
      data: Array.from(new Uint8Array(ciphertext)).map(b => b.toString(16).padStart(2, '0')).join('')
    };
  }

  async function decryptVaultPayload(payload, passphrase) {
    const salt = new Uint8Array(payload.salt.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
    const iv = new Uint8Array(payload.iv.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
    const ciphertext = new Uint8Array(payload.data.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
    const key = await deriveVaultKey(passphrase, salt);
    const decrypted = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv },
      key,
      ciphertext
    );
    const dec = new TextDecoder();
    return JSON.parse(dec.decode(decrypted));
  }

  function initPasswordVault() {
    const vaultMasterUnlockForm = document.getElementById('vaultMasterUnlockForm');
    const vaultMasterPassInput = document.getElementById('vaultMasterPassInput');
    const vaultPasswordLockedState = document.getElementById('vaultPasswordLockedState');
    const vaultPasswordUnlockedState = document.getElementById('vaultPasswordUnlockedState');
    const btnLockKeyring = document.getElementById('btnLockKeyring');

    if (vaultMasterUnlockForm) {
      vaultMasterUnlockForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const pass = vaultMasterPassInput.value;
        if (!pass) return;

        const storedRaw = localStorage.getItem('aegis_keyring_enc');
        if (!storedRaw) {
          vaultKeyringMemory = [];
          vaultActiveMasterPass = pass;
          const encPayload = await encryptVaultPayload([], pass);
          localStorage.setItem('aegis_keyring_enc', JSON.stringify(encPayload));
          showToast('Your password list is ready. Keep the passphrase safe.');
        } else {
          try {
            const payload = JSON.parse(storedRaw);
            vaultKeyringMemory = await decryptVaultPayload(payload, pass);
            vaultActiveMasterPass = pass;
          } catch (err) {
            showToast('That passphrase is not right.', 'danger');
            return;
          }
        }

        if (vaultPasswordLockedState) vaultPasswordLockedState.style.display = 'none';
        if (vaultPasswordUnlockedState) vaultPasswordUnlockedState.style.display = 'block';
        vaultMasterPassInput.value = '';
        renderVaultCredentials();
      });
    }

    if (btnLockKeyring) {
      btnLockKeyring.addEventListener('click', lockKeyring);
    }

    const btnGeneratePassword = document.getElementById('btnGeneratePassword');
    const credPassword = document.getElementById('credPassword');
    if (btnGeneratePassword && credPassword) {
      btnGeneratePassword.addEventListener('click', () => {
        const charset = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*()_+-=';
        let pass = '';
        const randVals = window.crypto.getRandomValues(new Uint32Array(20));
        for (let i = 0; i < 20; i++) {
          pass += charset[randVals[i] % charset.length];
        }
        credPassword.value = pass;
        credPassword.type = 'text';
      });
    }

    const btnToggleCredPassword = document.getElementById('btnToggleCredPassword');
    if (btnToggleCredPassword && credPassword) {
      btnToggleCredPassword.addEventListener('click', () => {
        credPassword.type = credPassword.type === 'password' ? 'text' : 'password';
      });
    }

    const vaultCredentialForm = document.getElementById('vaultCredentialForm');
    const credSiteDomain = document.getElementById('credSiteDomain');
    const credUsername = document.getElementById('credUsername');
    const credNotes = document.getElementById('credNotes');

    if (vaultCredentialForm) {
      vaultCredentialForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!vaultKeyringMemory || !vaultActiveMasterPass) {
          showToast('Unlock your passwords first.', 'warning');
          return;
        }

        const newCred = {
          id: 'cred_' + Date.now(),
          domain: credSiteDomain.value.trim().toLowerCase(),
          username: credUsername.value.trim(),
          password: credPassword.value,
          notes: credNotes.value.trim(),
          updatedAt: new Date().toLocaleDateString()
        };

        vaultKeyringMemory.unshift(newCred);
        const encPayload = await encryptVaultPayload(vaultKeyringMemory, vaultActiveMasterPass);
        localStorage.setItem('aegis_keyring_enc', JSON.stringify(encPayload));

        credSiteDomain.value = '';
        credUsername.value = '';
        credPassword.value = '';
        credNotes.value = '';

        const details = document.getElementById('vaultAddCredentialDetails');
        if (details) details.open = false;

        renderVaultCredentials();
        showToast(`Login for ${newCred.domain} saved`);
      });
    }

    const vaultCredSearchInput = document.getElementById('vaultCredSearchInput');
    if (vaultCredSearchInput) {
      vaultCredSearchInput.addEventListener('input', () => {
        renderVaultCredentials(vaultCredSearchInput.value.trim());
      });
    }
  }

  function lockKeyring() {
    vaultKeyringMemory = null;
    vaultActiveMasterPass = null;
    document.getElementById('vaultCredentialsList').innerHTML = '';
    document.getElementById('vaultCredentialForm').reset();
    document.getElementById('vaultPasswordUnlockedState').style.display = 'none';
    document.getElementById('vaultPasswordLockedState').style.display = 'block';
    document.getElementById('vaultPasswordCountBadge').hidden = true;
  }

  function renderVaultCredentials(filter = '') {
    const list = document.getElementById('vaultCredentialsList');
    if (!vaultKeyringMemory) return;

    const badge = document.getElementById('vaultPasswordCountBadge');
    badge.hidden = false;
    badge.textContent = vaultKeyringMemory.length;

    const q = filter.toLowerCase();
    const shown = vaultKeyringMemory.filter(c => `${c.domain} ${c.username}`.toLowerCase().includes(q));
    list.innerHTML = shown.map(c => `
      <article class="item" data-id="${escapeHtml(c.id)}">
        <h4>${escapeHtml(c.domain)}</h4>
        <p>${escapeHtml(c.username)}</p>
        ${c.notes ? `<p class="hint">${escapeHtml(c.notes)}</p>` : ''}
        <div class="row-actions">
          <button type="button" class="link-btn" data-do="password">Copy password</button>
          <button type="button" class="link-btn" data-do="username">Copy username</button>
        </div>
        <button type="button" class="btn-icon" data-do="delete" title="Delete" aria-label="Delete login for ${escapeHtml(c.domain)}">${icon('trash')}</button>
      </article>
    `).join('') || `<p class="empty-line">${filter ? 'No login matches.' : 'No logins yet. Add the first one above.'}</p>`;

    list.onclick = async (e) => {
      const action = e.target.closest('[data-do]')?.dataset.do;
      const login = vaultKeyringMemory?.find(c => c.id === e.target.closest('.item')?.dataset.id);
      if (!action || !login) return;
      if (action === 'password') copyText(login.password, 'Password copied. Clear your clipboard when you are done.');
      if (action === 'username') copyText(login.username, 'Username copied');
      if (action === 'delete' && confirm(`Delete the login for ${login.domain}?`)) {
        vaultKeyringMemory = vaultKeyringMemory.filter(c => c.id !== login.id);
        localStorage.setItem('aegis_keyring_enc', JSON.stringify(await encryptVaultPayload(vaultKeyringMemory, vaultActiveMasterPass)));
        renderVaultCredentials(filter);
      }
    };
  }

  // =========================================================================
  // Floating video
  // =========================================================================
  function initBrowserMediaPiP() {
    if (btnBrowserPiP) {
      btnBrowserPiP.addEventListener('click', () => {
        togglePictureInPicture();
      });
    }

    if (btnPipClose && pipFloatingPlayer) {
      btnPipClose.addEventListener('click', () => {
        pipFloatingPlayer.style.display = 'none';
        if (pipActiveVideo) {
          pipActiveVideo.pause();
          pipActiveVideo.removeAttribute('src');
          pipActiveVideo.load();
        }
      });
    }

    if (btnPipReturn) {
      btnPipReturn.addEventListener('click', () => {
        if (pipFloatingPlayer) pipFloatingPlayer.style.display = 'none';
        togglePrivateBrowser(true);
      });
    }

    if (pipDragHeader && pipFloatingPlayer) {
      let isDragging = false;
      let startX = 0, startY = 0, initialLeft = 0, initialTop = 0;

      pipDragHeader.addEventListener('mousedown', (e) => {
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        const rect = pipFloatingPlayer.getBoundingClientRect();
        initialLeft = rect.left;
        initialTop = rect.top;
        pipFloatingPlayer.style.bottom = 'auto';
        pipFloatingPlayer.style.right = 'auto';
        pipFloatingPlayer.style.left = `${initialLeft}px`;
        pipFloatingPlayer.style.top = `${initialTop}px`;
      });

      window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        pipFloatingPlayer.style.left = `${initialLeft + dx}px`;
        pipFloatingPlayer.style.top = `${initialTop + dy}px`;
      });

      window.addEventListener('mouseup', () => {
        isDragging = false;
      });
    }
  }

  // Pages come through this server, so the video element inside the frame is reachable. The
  // browser's own floating window is used where it exists; the Aegis one is the fallback.
  async function togglePictureInPicture() {
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture();
      return;
    }
    let video = null;
    let frameDocument = null;
    try {
      frameDocument = browserIframe.contentDocument;
      const videos = [...frameDocument.querySelectorAll('video')];
      video = videos.find(v => !v.paused) || videos[0];
    } catch (e) {}

    if (!video) {
      showToast('There is no video on this page that Aegis can float.', 'danger');
      return;
    }
    try {
      if (frameDocument.pictureInPictureEnabled) {
        await video.requestPictureInPicture();
        return;
      }
    } catch (e) {}

    if (!/^https?:/.test(video.currentSrc)) {
      showToast('This site does not let its video be moved.', 'danger');
      return;
    }
    pipActiveVideo.src = video.currentSrc;
    pipActiveVideo.currentTime = video.currentTime;
    video.pause();
    document.getElementById('pipEmptyPlaceholder').style.display = 'none';
    document.getElementById('pipTitleText').textContent = getActiveBrowserTab()?.title || 'Floating video';
    pipFloatingPlayer.style.display = 'flex';
    pipActiveVideo.play().catch(() => {});
  }

  // =========================================================================
  // Screenshot and PDF
  // =========================================================================
  function initPageCaptures() {
    const saveWithDesktop = async (run, what) => {
      try {
        const res = await run();
        if (!res?.success) throw new Error(res?.error || 'no file was written');
        showToast(`${res.fileName} is in your Downloads folder`);
      } catch (e) {
        showToast(`The ${what} was not saved: ${e.message}`, 'danger');
      }
    };

    btnBrowserScreenshot.addEventListener('click', () => {
      if (window.aegisDesktop?.captureScreenshot) saveWithDesktop(window.aegisDesktop.captureScreenshot, 'screenshot');
    });

    btnBrowserPdfExport.addEventListener('click', () => {
      if (window.aegisDesktop?.exportPDF) {
        saveWithDesktop(window.aegisDesktop.exportPDF, 'PDF');
        return;
      }
      // Print the page itself, not Aegis around it.
      try {
        browserIframe.contentWindow.print();
      } catch (e) {
        showToast('This page cannot be printed from here. Open it in a normal tab first.', 'danger');
      }
    });
  }

  // =========================================================================
  // Feature: Split View (Dual Browsing Side-by-Side)
  // =========================================================================
  function initSplitViewBrowsing() {
    if (btnToggleSplitView) {
      btnToggleSplitView.addEventListener('click', () => toggleSplitView());
    }

    if (btnSecondaryClose) {
      btnSecondaryClose.addEventListener('click', () => toggleSplitView(false));
    }

    if (btnSecondaryReload) {
      btnSecondaryReload.addEventListener('click', () => {
        if (browserSecondaryIframe && browserSecondaryIframe.src && browserSecondaryIframe.src !== 'about:blank') {
          const current = browserSecondaryIframe.src;
          browserSecondaryIframe.src = 'about:blank';
          setTimeout(() => { browserSecondaryIframe.src = current; }, 50);
        }
      });
    }

    if (btnSecondarySwap) {
      btnSecondarySwap.addEventListener('click', () => swapSplitPanes());
    }

    if (browserSecondaryForm) {
      browserSecondaryForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = browserSecondaryUrlInput ? browserSecondaryUrlInput.value.trim() : '';
        if (val) navigateSecondaryPane(val);
      });
    }

    if (browserSecondaryPane) {
      browserSecondaryPane.querySelectorAll('.secondary-chip').forEach(chip => {
        chip.addEventListener('click', () => {
          const url = chip.getAttribute('data-url');
          if (url) navigateSecondaryPane(url);
        });
      });
    }

    initSplitDividerDrag();
  }

  function toggleSplitView(forceState) {
    const nextState = forceState !== undefined ? forceState : !browserState.isSplitView;
    browserState.isSplitView = nextState;

    const viewport = document.getElementById('browserViewport');
    if (viewport) {
      viewport.classList.toggle('split-view-active', browserState.isSplitView);
      viewport.style.setProperty('--split-ratio', `${browserState.splitRatio || 50}%`);
    }

    btnToggleSplitView.classList.toggle('active', browserState.isSplitView);
    btnToggleSplitView.setAttribute('aria-pressed', String(browserState.isSplitView));

    if (browserSplitResizer) {
      browserSplitResizer.style.display = browserState.isSplitView ? 'flex' : 'none';
    }
    if (browserSecondaryPane) {
      browserSecondaryPane.style.display = browserState.isSplitView ? 'flex' : 'none';
    }

    if (browserState.isSplitView) {
      if (!browserState.secondaryUrl && browserSecondaryUrlInput) {
        setTimeout(() => browserSecondaryUrlInput.focus(), 100);
      }
    }
  }

  function navigateSecondaryPane(inputUrl) {
    if (!inputUrl) return;
    let finalUrl = inputUrl.trim();

    const isUrl = finalUrl.startsWith('http://') ||
                  finalUrl.startsWith('https://') ||
                  finalUrl.startsWith('localhost') ||
                  finalUrl.startsWith('127.0.0.1') ||
                  (/^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(:\d+)?(\/.*)?$/).test(finalUrl);

    let targetHref = '';
    if (isUrl) {
      if (!/^https?:\/\//i.test(finalUrl)) {
        finalUrl = 'https://' + finalUrl;
      }
      targetHref = `/api/browser/proxy?url=${encodeURIComponent(finalUrl)}`;
    } else {
      targetHref = `/browser/search?q=${encodeURIComponent(finalUrl)}`;
    }

    browserState.secondaryUrl = finalUrl;
    if (browserSecondaryUrlInput) {
      browserSecondaryUrlInput.value = finalUrl;
    }

    if (secondaryStartPlaceholder) {
      secondaryStartPlaceholder.style.display = 'none';
    }
    if (browserSecondaryIframe) {
      browserSecondaryIframe.style.display = 'block';
      browserSecondaryIframe.src = targetHref;
    }
  }

  function swapSplitPanes() {
    const activeTab = getActiveBrowserTab();
    const primaryUrl = activeTab ? activeTab.url : '';
    const secondaryUrl = browserState.secondaryUrl;

    if (!primaryUrl && !secondaryUrl) {
      showToast('Open a page on one side first.', 'warning');
      return;
    }

    // Secondary gets primary's URL
    if (primaryUrl) {
      navigateSecondaryPane(primaryUrl);
    } else {
      browserState.secondaryUrl = '';
      if (browserSecondaryUrlInput) browserSecondaryUrlInput.value = '';
      if (secondaryStartPlaceholder) secondaryStartPlaceholder.style.display = 'grid';
      if (browserSecondaryIframe) {
        browserSecondaryIframe.style.display = 'none';
        browserSecondaryIframe.src = 'about:blank';
      }
    }

    // Primary gets secondary's URL
    if (secondaryUrl) {
      if (activeTab) {
        navigateActiveTab(secondaryUrl);
      } else {
        createBrowserTab(secondaryUrl);
      }
    }
  }

  function initSplitDividerDrag() {
    if (!browserSplitResizer) return;
    let isDragging = false;

    browserSplitResizer.addEventListener('mousedown', (e) => {
      e.preventDefault();
      isDragging = true;
      browserSplitResizer.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      if (browserIframe) browserIframe.style.pointerEvents = 'none';
      if (browserSecondaryIframe) browserSecondaryIframe.style.pointerEvents = 'none';
      if (browserWebviewsContainer) browserWebviewsContainer.style.pointerEvents = 'none';
    });

    // The divider is a real separator, so arrow keys move it too.
    browserSplitResizer.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -5, ArrowRight: 5 }[e.key];
      if (!step) return;
      e.preventDefault();
      browserState.splitRatio = Math.max(20, Math.min(80, browserState.splitRatio + step));
      document.getElementById('browserViewport').style.setProperty('--split-ratio', `${browserState.splitRatio}%`);
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const viewport = document.getElementById('browserViewport');
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      const offsetX = e.clientX - rect.left;
      const percentage = Math.max(20, Math.min(80, (offsetX / rect.width) * 100));
      browserState.splitRatio = Math.round(percentage);
      viewport.style.setProperty('--split-ratio', `${browserState.splitRatio}%`);
    });

    window.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false;
        browserSplitResizer.classList.remove('dragging');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        if (browserIframe) browserIframe.style.pointerEvents = 'auto';
        if (browserSecondaryIframe) browserSecondaryIframe.style.pointerEvents = 'auto';
        if (browserWebviewsContainer) browserWebviewsContainer.style.pointerEvents = 'auto';
      }
    });
  }

  // =========================================================================
  // Feature: 1-Click AI Page Summarizer
  // =========================================================================
  function initAiPageSummarizer() {
    if (btnSummarizePage) {
      btnSummarizePage.addEventListener('click', () => handleSummarizePage());
    }

    if (btnCloseSummaryDrawer) {
      btnCloseSummaryDrawer.addEventListener('click', () => closePageSummaryDrawer());
    }

    if (btnCopySummary) {
      btnCopySummary.addEventListener('click', () => copySummaryToClipboard());
    }

    if (btnClipSummaryToNotes) {
      btnClipSummaryToNotes.addEventListener('click', () => clipSummaryToNotes());
    }
  }

  function openPageSummaryDrawer(title) {
    if (pageSummaryDrawer) {
      pageSummaryDrawer.style.display = 'flex';
      if (btnSummarizePage) btnSummarizePage.classList.add('active');
    }
    if (title && summaryDrawerTitle) {
      summaryDrawerTitle.textContent = title;
    }
  }

  function closePageSummaryDrawer() {
    if (pageSummaryDrawer) {
      pageSummaryDrawer.style.display = 'none';
      if (btnSummarizePage) btnSummarizePage.classList.remove('active');
    }
  }

  async function handleSummarizePage() {
    const activeTab = getActiveBrowserTab();
    const url = activeTab?.url || '';
    const title = activeTab?.title || (url ? formatDisplayUrl(url) : 'Active Page');

    if (!url || url === 'about:blank') {
      showToast('Open a page first, then summarize it.', 'warning');
      return;
    }

    openPageSummaryDrawer(title);

    if (summaryLoadingState) summaryLoadingState.style.display = 'flex';
    if (summaryContentState) summaryContentState.style.display = 'none';

    try {
      const res = await fetch('/api/ai/summarize-page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          title,
          provider: state.aiConfig.provider,
          apiKey: state.aiConfig.apiKey,
          model: state.aiConfig.model
        })
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'The server returned no summary.');
      }

      browserState.summaryData = { ...data, title, url };

      if (summaryTakeawaysList) {
        summaryTakeawaysList.innerHTML = '';
        (data.takeaways || []).forEach(item => {
          const li = document.createElement('li');
          li.textContent = item;
          summaryTakeawaysList.appendChild(li);
        });
      }

      if (summaryMarkdownBody) {
        summaryMarkdownBody.innerHTML = renderSimpleMarkdown(data.summary || '');
      }

      if (summaryReadingTime) {
        summaryReadingTime.textContent = `${data.readingTimeMinutes || 1} min`;
      }
      if (summaryWordCount) {
        summaryWordCount.textContent = `${(data.wordCount || 0).toLocaleString()} words`;
      }
      if (summaryEngineBadge) {
        const providerName = data.provider === 'ollama'
          ? 'Ollama on this machine'
          : data.provider === 'gemini'
            ? 'Google Gemini'
            : 'Built-in summarizer';
        summaryEngineBadge.textContent = providerName;
      }

      if (summaryLoadingState) summaryLoadingState.style.display = 'none';
      if (summaryContentState) summaryContentState.style.display = 'flex';

    } catch (err) {
      if (summaryLoadingState) summaryLoadingState.style.display = 'none';
      closePageSummaryDrawer();
      showToast(`This page could not be summarized. ${err.message}`, 'danger');
    }
  }



  function summaryAsMarkdown() {
    const data = browserState.summaryData;
    const points = (data.takeaways || []).map(point => `- ${point}`).join('\n');
    return `### [${data.title}](${data.url})\n${points}\n\n${data.summary || ''}`;
  }

  function copySummaryToClipboard() {
    if (browserState.summaryData) copyText(summaryAsMarkdown(), 'Summary copied');
  }

  function clipSummaryToNotes() {
    if (browserState.summaryData) appendToNotes(summaryAsMarkdown());
  }

  // =========================================================================
  // Older versions of a page, from web archives
  // =========================================================================

  function initTimeMachine() {
    if (btnBrowserTimeMachine) {
      btnBrowserTimeMachine.addEventListener('click', () => {
        const activeTab = getActiveBrowserTab();
        const urlToLookup = activeTab?.url;
        if (!/^https?:/i.test(urlToLookup || '')) {
          showToast('Open a page in the private browser first.', 'warning');
          return;
        }
        openTimeMachineForUrl(urlToLookup);
      });
    }

    if (btnCloseTimeMachine) {
      btnCloseTimeMachine.addEventListener('click', () => {
        if (timeMachineModalBackdrop) timeMachineModalBackdrop.style.display = 'none';
      });
    }

    if (timeMachineModalBackdrop) {
      timeMachineModalBackdrop.addEventListener('click', (e) => {
        if (e.target === timeMachineModalBackdrop) {
          timeMachineModalBackdrop.style.display = 'none';
        }
      });
    }

    if (btnOpenWaybackInBrowser) {
      btnOpenWaybackInBrowser.addEventListener('click', () => {
        if (activeTimeMachineSnapshotUrl) {
          if (timeMachineModalBackdrop) timeMachineModalBackdrop.style.display = 'none';
          openInPrivateBrowser(activeTimeMachineSnapshotUrl, `Archived: ${displayAddress({ url: timeMachineTargetUrl.textContent })}`);
        }
      });
    }

    // Hotkey: Alt+H in browser
    window.addEventListener('keydown', (e) => {
      if (e.altKey && (e.key === 'h' || e.key === 'H')) {
        const isBrowserOpen = privateBrowserModalBackdrop && privateBrowserModalBackdrop.style.display !== 'none';
        if (isBrowserOpen) {
          e.preventDefault();
          const activeTab = getActiveBrowserTab();
          if (activeTab?.url) openTimeMachineForUrl(activeTab.url);
        }
      }
    });
  }

  function showArchiveResult(label, date, description) {
    timeMachineBadge.textContent = label;
    timeMachineDate.textContent = date;
    timeMachineDesc.textContent = description;
  }

  async function openTimeMachineForUrl(targetUrl) {
    if (!targetUrl) return;
    const clean = targetUrl.trim();
    if (timeMachineModalBackdrop) timeMachineModalBackdrop.style.display = 'flex';
    if (timeMachineTargetUrl) timeMachineTargetUrl.textContent = clean;
    if (timeMachineLoading) timeMachineLoading.style.display = 'flex';
    if (timeMachineResult) timeMachineResult.style.display = 'none';

    // Set fallback links immediately
    if (linkArchiveToday) linkArchiveToday.href = `https://archive.today/newest/${clean}`;
    if (linkWaybackCalendar) linkWaybackCalendar.href = `https://web.archive.org/web/*/${clean}`;

    try {
      const res = await fetch(`/api/wayback?url=${encodeURIComponent(clean)}`);
      const data = await res.json();

      if (timeMachineLoading) timeMachineLoading.style.display = 'none';
      if (timeMachineResult) timeMachineResult.style.display = 'block';

      if (data.available && data.snapshotUrl) {
        activeTimeMachineSnapshotUrl = data.snapshotUrl;
        showArchiveResult('Most recent copy', data.formattedDate || 'Date not given', 'Saved by the Internet Archive. Parts of the page may be missing.');
        if (btnOpenWaybackDirect) btnOpenWaybackDirect.href = data.snapshotUrl;
      } else {
        activeTimeMachineSnapshotUrl = data.waybackLatestUrl || `https://web.archive.org/web/${clean}`;
        showArchiveResult('', 'No copy listed', 'The Internet Archive did not list a copy of this exact address. It may still have one, and other archives are linked below.');
        if (btnOpenWaybackDirect) btnOpenWaybackDirect.href = activeTimeMachineSnapshotUrl;
      }
    } catch (err) {
      if (timeMachineLoading) timeMachineLoading.style.display = 'none';
      if (timeMachineResult) timeMachineResult.style.display = 'block';
      activeTimeMachineSnapshotUrl = `https://web.archive.org/web/${clean}`;
      showArchiveResult('', 'The archive did not answer', 'You can still try opening the address there directly.');
      if (btnOpenWaybackDirect) btnOpenWaybackDirect.href = activeTimeMachineSnapshotUrl;
    }
  }

  // =========================================================================
  // Highlighting text in results, summaries and the reader
  // =========================================================================

  function loadSavedAnnotations() {
    try {
      const raw = localStorage.getItem('aegis_annotations');
      return raw ? JSON.parse(raw) : [];
    } catch(e) {
      return [];
    }
  }

  function saveAnnotations(list) {
    try {
      localStorage.setItem('aegis_annotations', JSON.stringify(list));
    } catch(e) {}
  }

  function initWebHighlighter() {
    // Selection listener across document
    document.addEventListener('pointerup', handleTextSelection);
    document.addEventListener('keyup', handleTextSelection);

    // Dismiss button
    if (btnHlDismiss) {
      btnHlDismiss.addEventListener('click', hideHighlighterToolbar);
    }

    // Color Swatches
    if (aegisHighlighterToolbar) {
      aegisHighlighterToolbar.querySelectorAll('.hl-swatch').forEach(swatch => {
        swatch.addEventListener('click', () => {
          const color = swatch.dataset.color || 'yellow';
          applyHighlightToSelection(color);
        });
      });
    }

    // Add Note button
    if (btnHlAddNote) {
      btnHlAddNote.addEventListener('click', () => {
        if (!currentSelectedText) return;
        const note = prompt('Your note on this passage:', '');
        if (note !== null) {
          applyHighlightToSelection('yellow', note.trim());
        }
      });
    }

    // Clip to Scratchpad button
    if (btnHlClipScratchpad) {
      btnHlClipScratchpad.addEventListener('click', () => {
        if (!currentSelectedText) return;
        const { url, title } = sourceOfSelection(currentSelectionRange);
        appendToNotes(`> ${currentSelectedText.replace(/\n+/g, '\n> ')}\n\nFrom ${url ? `[${title}](${url})` : title}`);
        hideHighlighterToolbar();
      });
    }

    // Sync all highlights to Scratchpad
    if (btnScratchpadSyncHighlights) {
      btnScratchpadSyncHighlights.addEventListener('click', () => {
        const list = loadSavedAnnotations();
        if (list.length === 0) {
          showToast('No highlights yet. Select text in a result or the reader, then pick a colour.', 'warning');
          return;
        }
        const lines = list.slice().reverse().map(item => [
          `> ${item.text.replace(/\n+/g, '\n> ')}`,
          item.note,
          item.url ? `From [${item.title || item.url}](${item.url})` : ''
        ].filter(Boolean).join('\n\n'));
        appendToNotes(`## Highlights\n\n${lines.join('\n\n')}`, `${list.length} highlight${list.length === 1 ? '' : 's'} added to notes`);
        toggleScratchpad(true);
      });
    }
  }

  const HIGHLIGHTABLE = '#readerModalBody, .result-card, #aiCardText, #deepDossierBody, .summary-content';
  const elementOf = (node) => (node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement);

  // A highlight belongs to the page it was read from, which is not always the open browser tab.
  function sourceOfSelection(range) {
    const element = elementOf(range.commonAncestorContainer);
    const pageUrl = (href) => (/^https?:/i.test(href || '') ? href : '');
    if (element?.closest('#readerModalBody')) return { url: pageUrl(readerDirectLink.getAttribute('href')), title: readerModalTitle.textContent };
    if (element?.closest('.summary-content')) return { url: browserState.summaryData?.url || '', title: browserState.summaryData?.title || 'Page summary' };
    const item = state.results[element?.closest('.result-card')?.dataset.index];
    if (item) return { url: pageUrl(item.url), title: item.title };
    return { url: '', title: `Aegis answer for ${state.currentQuery}` };
  }

  function handleTextSelection(e) {
    // If click was inside toolbar itself, ignore
    if (aegisHighlighterToolbar && aegisHighlighterToolbar.contains(e.target)) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      hideHighlighterToolbar();
      return;
    }

    const text = sel.toString().trim();
    if (text.length < 3 || !elementOf(sel.getRangeAt(0).commonAncestorContainer)?.closest(HIGHLIGHTABLE)) {
      hideHighlighterToolbar();
      return;
    }

    currentSelectedText = text;
    currentSelectionRange = sel.getRangeAt(0).cloneRange();

    // Calculate position
    const rect = currentSelectionRange.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      showHighlighterToolbar(rect);
    }
  }

  function showHighlighterToolbar(rect) {
    const toolbar = aegisHighlighterToolbar;
    toolbar.style.display = 'flex';
    const gap = 8;
    const { width, height } = toolbar.getBoundingClientRect();
    const above = rect.top - height - gap;
    toolbar.style.top = `${above > gap ? above : Math.min(rect.bottom + gap, window.innerHeight - height - gap)}px`;
    toolbar.style.left = `${Math.max(gap, Math.min(window.innerWidth - width - gap, rect.left + rect.width / 2 - width / 2))}px`;
  }

  function hideHighlighterToolbar() {
    if (aegisHighlighterToolbar) {
      aegisHighlighterToolbar.style.display = 'none';
    }
  }

  function applyHighlightToSelection(color = 'yellow', note = '') {
    if (!currentSelectedText || !currentSelectionRange) return;
    const source = sourceOfSelection(currentSelectionRange);
    const annotation = {
      id: `hl_${Date.now()}`,
      text: currentSelectedText,
      color,
      note,
      url: source.url,
      title: source.title,
      createdAt: new Date().toISOString()
    };
    saveAnnotations([...loadSavedAnnotations(), annotation]);

    // Wrap each piece of text separately, so links and paragraphs inside the selection survive.
    const range = currentSelectionRange;
    const root = elementOf(range.commonAncestorContainer);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const pieces = [];
    while (walker.nextNode()) if (range.intersectsNode(walker.currentNode) && walker.currentNode.data.trim()) pieces.push(walker.currentNode);
    const { startContainer, startOffset, endContainer, endOffset } = range;
    pieces.forEach(node => {
      const end = node === endContainer ? endOffset : node.length;
      const start = node === startContainer ? startOffset : 0;
      if (end <= start) return;
      node.splitText(end);
      const marked = start > 0 ? node.splitText(start) : node;
      const mark = document.createElement('mark');
      mark.className = `aegis-highlight hl-${color}`;
      if (note) mark.title = note;
      marked.replaceWith(mark);
      mark.appendChild(marked);
    });

    window.getSelection()?.removeAllRanges();
    hideHighlighterToolbar();
    showToast(note ? 'Highlight and note saved' : 'Highlight saved');
  }

  // =========================================================================
  // Global shortcut from the desktop app, and Alt+Space inside the page
  // =========================================================================
  function initSpotlightIntegration() {
    // 1. Electron Global Hotkey IPC Trigger
    if (window.aegisDesktop && typeof window.aegisDesktop.onSpotlightTrigger === 'function') {
      window.aegisDesktop.onSpotlightTrigger(() => {
        openSpotlightSearch();
      });
    }

    // 2. Browser in-window global hotkey: Alt+Space
    window.addEventListener('keydown', (e) => {
      if (e.altKey && (e.code === 'Space' || e.keyCode === 32)) {
        e.preventDefault();
        openSpotlightSearch();
      }
    });
  }

  function openSpotlightSearch() {
    window.openAegisPalette?.();
  }


  // Horizontal scrollers (category tabs, filter rows) fade at the edge that still has content,
  // so a clipped tab reads as "scroll for more" rather than a layout bug.
  const SCROLL_EDGE_SELECTOR = '.tabs, .filters';
  const SCROLL_EDGE_TOLERANCE_PX = 2;

  const updateScrollEdges = (el) => {
    const maxScroll = el.scrollWidth - el.clientWidth;
    el.classList.toggle('has-more-start', el.scrollLeft > SCROLL_EDGE_TOLERANCE_PX);
    el.classList.toggle('has-more-end', maxScroll - el.scrollLeft > SCROLL_EDGE_TOLERANCE_PX);
  };

  const initScrollEdges = () => {
    const scrollers = document.querySelectorAll(SCROLL_EDGE_SELECTOR);
    scrollers.forEach(el => {
      el.addEventListener('scroll', () => updateScrollEdges(el), { passive: true });
      updateScrollEdges(el);
    });
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(entries => entries.forEach(entry => updateScrollEdges(entry.target)));
      scrollers.forEach(el => observer.observe(el));
    }
  };

  // Dialog focus management: every modal and drawer here opens by flipping style.display,
  // so one observer handles them all. On open, focus moves inside (unless the panel already
  // focused something itself); Tab cycles within the top-most open panel; on close, focus
  // returns to whatever opened it so keyboard users don't land back at the top of the page.
  const DIALOG_SELECTOR = '.dialog';
  const FOCUSABLE_SELECTOR = [
    'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])', 'textarea:not([disabled])', 'iframe', '[tabindex]:not([tabindex="-1"])'
  ].join(',');
  const PREFERRED_INITIAL_FOCUS = 'input:not([type="hidden"]):not([type="file"]):not([type="range"]):not([type="checkbox"]), textarea, select';

  const openDialogStack = [];
  const dialogOpeners = new WeakMap();
  // Panels that focus their own field synchronously steal focus before the observer fires,
  // so remember the last element focused outside any panel as the fallback opener.
  let lastFocusOutsideDialogs = null;

  // Function declarations, because code that runs before this line calls them.
  function topDialog() {
    return [...document.querySelectorAll(DIALOG_SELECTOR)].filter(isShown)
      .sort((a, b) => openDialogStack.indexOf(a) - openDialogStack.indexOf(b)).pop();
  }

  // Each panel's own close button also does its clean-up (stop a video, stop polling), so use that.
  function closeDialogsExcept(keep, selector = DIALOG_SELECTOR) {
    document.querySelectorAll(selector).forEach(dialog => {
      if (dialog === keep || dialog.style.display === 'none') return;
      const closer = dialog.querySelector('[data-close], #btnClosePhoneMore');
      if (closer) closer.click();
      else dialog.style.display = 'none';
    });
  }

  function closeScreens() {
    closeDialogsExcept(null);
  }

  const isShown = (el) => getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;

  const focusableWithin = (container) =>
    [...container.querySelectorAll(FOCUSABLE_SELECTOR)].filter(isShown);

  const focusInitialElement = (dialog) => {
    if (dialog.contains(document.activeElement)) return;
    const visible = focusableWithin(dialog);
    const preferred = visible.find(el => el.matches(PREFERRED_INITIAL_FOCUS));
    const target = preferred || visible[0];
    if (target) target.focus({ preventScroll: true });
  };

  const reflectOpenDialogs = () => {
    const screenOpen = openDialogStack.some(dialog => dialog.matches('.screen'));
    document.getElementById('mainContent').inert = screenOpen;
    document.querySelector('.app-footer').inert = screenOpen;
    document.body.classList.toggle('dialog-open', openDialogStack.length > 0);
    document.querySelectorAll('[data-screen]').forEach(button => {
      const isOpen = openDialogStack.some(dialog => dialog.id === button.dataset.screen);
      button.classList.toggle('active', isOpen);
      button.setAttribute('aria-expanded', String(isOpen));
    });
    document.getElementById('btnPhoneSearch').classList.toggle('active', openDialogStack.length === 0);
  };

  const handleDialogOpened = (dialog) => {
    if (openDialogStack.includes(dialog)) return;
    const active = document.activeElement;
    const opener = active && active !== document.body && !dialog.contains(active) ? active : lastFocusOutsideDialogs;
    if (opener) dialogOpeners.set(dialog, opener);
    openDialogStack.push(dialog);
    // Full screens replace each other, and side sheets replace each other. A sheet may open over
    // a screen, so notes can be read beside a page.
    if (dialog.matches('.screen')) closeDialogsExcept(dialog);
    else if (dialog.matches('.sheet')) closeDialogsExcept(dialog, '.dialog.sheet');
    reflectOpenDialogs();
    // Let the panel's own open handler run first; it may focus a specific field.
    requestAnimationFrame(() => focusInitialElement(dialog));
  };

  const handleDialogClosed = (dialog) => {
    const index = openDialogStack.indexOf(dialog);
    if (index === -1) return;
    openDialogStack.splice(index, 1);
    reflectOpenDialogs();
    const focusWasLost = document.activeElement === document.body || dialog.contains(document.activeElement);
    const opener = dialogOpeners.get(dialog);
    if (focusWasLost && opener && opener.isConnected && isShown(opener)) opener.focus({ preventScroll: true });
  };

  const syncDialogState = (dialog) => (isShown(dialog) ? handleDialogOpened(dialog) : handleDialogClosed(dialog));

  const trapTabInTopDialog = (event) => {
    if (event.key !== 'Tab' || openDialogStack.length === 0) return;
    const dialog = openDialogStack[openDialogStack.length - 1];
    // Full screens leave the header in reach, so they don't hold the focus.
    if (dialog.matches('.screen')) return;
    const visible = focusableWithin(dialog);
    if (visible.length === 0) return;
    const first = visible[0];
    const last = visible[visible.length - 1];
    const focusOutside = !dialog.contains(document.activeElement);
    if (event.shiftKey && (document.activeElement === first || focusOutside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || focusOutside)) {
      event.preventDefault();
      first.focus();
    }
  };

  // Escape closes one thing at a time: the smallest thing that is open.
  const closeOnEscape = (event) => {
    if (event.key !== 'Escape') return;
    const menu = document.querySelector('details.menu[open]');
    const small = [
      [suggestionsDropdown, () => { closeSuggestions(); searchInput.focus(); }],
      [browserSuggestionsDropdown, closeBrowserSuggestions],
      [browserEngineDropdown, toggleBrowserEngineDropdown],
      [browserShieldsPopover, closeShieldsPopover],
      [browserDownloadsPopover, () => toggleDownloadsPopover(false)],
      [document.getElementById('lensDropdownMenu'), () => btnActiveLens.click()],
      [document.getElementById('dossierMenu'), () => document.getElementById('btnDossierExport').click()],
      [aegisHighlighterToolbar, hideHighlighterToolbar]
    ].find(([el]) => isShown(el));
    const top = topDialog();

    if (menu) {
      menu.open = false;
      menu.querySelector('summary').focus();
    } else if (small) {
      small[1]();
    } else if (top === privateBrowserModalBackdrop && isShown(pageSummaryDrawer)) {
      closePageSummaryDrawer();
    } else if (top) {
      (top.querySelector('[data-close], #btnClosePhoneMore')).click();
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  const initDialogFocus = () => {
    const dialogs = document.querySelectorAll(DIALOG_SELECTOR);
    const observer = new MutationObserver(mutations => mutations.forEach(m => syncDialogState(m.target)));
    dialogs.forEach(dialog => observer.observe(dialog, { attributes: true, attributeFilter: ['style', 'class'] }));
    document.addEventListener('keydown', trapTabInTopDialog);
    window.addEventListener('keydown', closeOnEscape, true);
    reflectOpenDialogs();
    document.addEventListener('focusin', (event) => {
      if (!event.target.closest(DIALOG_SELECTOR)) lastFocusOutsideDialogs = event.target;
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initScrollEdges);
  } else {
    initScrollEdges();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDialogFocus);
  } else {
    initDialogFocus();
  }

  // Last, so everything above exists before the first search runs.
  init();
})();
