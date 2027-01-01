/**
 * Aegis Native In-Browser Search Results Engine
 * Self-hosted, tracker-free, aggregated search results page designed specifically
 * for in-browser sandboxed private exploration.
 */

const { aggregateSearch } = require('./metaSearch');
const { resolveInstantAnswer } = require('./instantAnswers');
const { nativeEngine } = require('./nativeEngine');
const { vaultEngine } = require('./localIndex');
const { spamFilter } = require('./spamFilter');
const { searchImages, searchVideos } = require('./mediaSearch');
const { searchAhmiaOnion } = require('./torProxy');

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Handles GET /browser/search?q=<query>&cat=<category>&tabId=<tabId>&lens=<lens>
 */
async function handleBrowserSearch(req, res) {
  const query = (req.query.q || '').trim();
  const category = (req.query.cat || 'all').toLowerCase();
  const lens = (req.query.lens || 'all').toLowerCase();
  const tabId = req.query.tabId || 'browser_tab';
  const startTime = Date.now();

  if (!query) {
    return res.redirect('/#browser');
  }

  // 1. Instant Answer
  const instantAnswer = resolveInstantAnswer(query);

  let results = [];
  let errorMsg = null;

  try {
    if (category === 'images') {
      results = await searchImages(query);
    } else if (category === 'videos') {
      results = await searchVideos(query);
    } else if (category === 'onion') {
      results = await searchAhmiaOnion(query);
    } else if (category === 'vault' || category === 'local') {
      results = vaultEngine.search(query, 20);
    } else if (category === 'own' || category === 'native') {
      results = nativeEngine.search(query, 25);
    } else {
      // General web search
      const webResults = await aggregateSearch(query, category, { lens });
      const { filtered } = spamFilter.filterResults(webResults, []);

      // Also weave in top native crawled and vault results
      const topNative = nativeEngine.search(query, 2);
      const topLocal = vaultEngine.search(query, 1);
      const additions = [];
      if (topNative.length > 0 && topNative[0].score > 0.5) additions.push(...topNative);
      if (topLocal.length > 0 && topLocal[0].score > 1.0) additions.push(...topLocal);

      results = [...additions, ...filtered];
    }
  } catch (err) {
    errorMsg = err.message || 'Error aggregating search results';
  }

  const durationSec = ((Date.now() - startTime) / 1000).toFixed(2);
  const totalCount = results.length;

  // Build Instant Answer HTML Card
  let instantCardHtml = '';
  if (instantAnswer) {
    let cardBody = '';
    if (instantAnswer.type === 'calculator') {
      cardBody = `
        <div class="ia-calc-val">${escapeHtml(instantAnswer.result)}</div>
        <div class="ia-calc-expr">${escapeHtml(instantAnswer.expression)}</div>
      `;
    } else if (instantAnswer.type === 'cheat_sheet') {
      cardBody = `
        <div class="ia-title">${escapeHtml(instantAnswer.title)}</div>
        <pre class="ia-code"><code>${escapeHtml(instantAnswer.code)}</code></pre>
        <p class="ia-desc">${escapeHtml(instantAnswer.description)}</p>
      `;
    } else if (instantAnswer.type === 'unit_conversion') {
      cardBody = `
        <div class="ia-calc-val">${escapeHtml(instantAnswer.result)}</div>
        <div class="ia-calc-expr">${escapeHtml(instantAnswer.from)}</div>
      `;
    } else if (instantAnswer.type === 'currency') {
      // The rates are constants in instantAnswers.js, so the card must not read as today's rate.
      cardBody = `
        <div class="ia-calc-val">${escapeHtml(instantAnswer.result)}</div>
        <div class="ia-calc-expr">${escapeHtml(`${instantAnswer.fromAmount} ${instantAnswer.fromCurrency}`)}</div>
        <p class="ia-desc">Uses a fixed rate stored in Aegis (${escapeHtml(instantAnswer.rate)}), not today's rate.</p>
      `;
    } else if (instantAnswer.type === 'tool_result') {
      cardBody = `
        <div class="ia-title">${escapeHtml(instantAnswer.title)}</div>
        <pre class="ia-code"><code>${escapeHtml(instantAnswer.value)}</code></pre>
        <p class="ia-desc">${escapeHtml(instantAnswer.subtitle || '')}</p>
      `;
    } else {
      cardBody = `
        <div class="ia-title">${escapeHtml(instantAnswer.title || '')}</div>
        <p class="ia-desc">${escapeHtml(instantAnswer.description || '')}</p>
      `;
    }

    instantCardHtml = `
      <div class="instant-answer-card">
        <div class="ia-header">
          <span class="ia-badge">⚡ ${escapeHtml(instantAnswer.badge || 'Instant Answer')}</span>
        </div>
        ${cardBody}
      </div>
    `;
  }

  // Build Results Feed HTML
  let resultsListHtml = '';

  if (category === 'images') {
    const fallbackSvg = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%2364748b'><rect width='24' height='24' rx='4' fill='%231e293b'/><circle cx='8.5' cy='8.5' r='1.5'/><polyline points='21 15 16 10 5 21'/></svg>`;
    resultsListHtml = `
      <div class="images-grid" id="imagesGrid">
        ${results.map((img, idx) => {
          const proxyImgUrl = img.proxiedUrl || `/api/proxy/image?url=${encodeURIComponent(img.sourceUrl || '')}`;
          const proxyTargetUrl = `/api/browser/proxy?tabId=${encodeURIComponent(tabId)}&url=${encodeURIComponent(img.sourceUrl || '')}`;
          const dim = `${img.width || 800} × ${img.height || 600}`;
          return `
            <div class="image-card" data-idx="${idx}" data-img-url="${escapeHtml(proxyImgUrl)}" data-source-url="${escapeHtml(proxyTargetUrl)}" data-title="${escapeHtml(img.title)}" data-domain="${escapeHtml(img.domain || 'image source')}" data-dim="${dim}" title="${escapeHtml(img.title)}">
              <img src="${proxyImgUrl}" alt="${escapeHtml(img.title)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.src='${fallbackSvg}'">
              <div class="image-card-footer">
                <span class="img-meta">${escapeHtml(img.domain || 'image')}</span>
                <span class="img-dim">${dim}</span>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <!-- Google Images-Style Side Drawer / Theater Lightbox -->
      <div class="google-img-theater" id="googleImgTheater" style="display: none;">
        <div class="theater-content">
          <div class="theater-top">
            <div class="theater-info">
              <span class="theater-domain" id="theaterDomain">domain.com</span>
              <h3 class="theater-title" id="theaterTitle">Image Title</h3>
              <span class="theater-dim" id="theaterDim">1920 × 1080 px</span>
            </div>
            <div class="theater-controls">
              <button type="button" class="theater-btn" id="btnTheaterClose" title="Close Preview (Esc)">✕</button>
            </div>
          </div>
          <div class="theater-view-stage">
            <button type="button" class="theater-nav-arrow theater-prev" id="btnTheaterPrev" title="Previous Image (Left Arrow)">❮</button>
            <div class="theater-img-wrap">
              <img id="theaterMainImg" src="" alt="High resolution preview" referrerpolicy="no-referrer">
            </div>
            <button type="button" class="theater-nav-arrow theater-next" id="btnTheaterNext" title="Next Image (Right Arrow)">❯</button>
          </div>
          <div class="theater-actions-bar">
            <a id="btnTheaterVisit" href="#" target="_blank" rel="noopener noreferrer" class="theater-action-btn primary" title="Visit Page Directly in New Tab">
              🌐 Visit Page ↗
            </a>
            <a id="btnTheaterOpenImg" href="#" target="_blank" rel="noopener noreferrer" class="theater-action-btn" title="Open Full Image in New Tab">
              🖼️ Open Full Image ↗
            </a>
            <button type="button" class="theater-action-btn" id="btnTheaterCopyLink" title="Copy Image Address">
              📋 Copy Link
            </button>
            <a id="btnTheaterDownload" href="#" download class="theater-action-btn" title="Download Image">
              ⬇️ Download
            </a>
          </div>
        </div>
      </div>
    `;
  } else if (category === 'videos') {
    resultsListHtml = `
      <div class="videos-grid">
        ${results.map(vid => {
          const proxyTargetUrl = `/api/browser/proxy?tabId=${encodeURIComponent(tabId)}&url=${encodeURIComponent(vid.url)}`;
          return `
            <a href="${proxyTargetUrl}" class="video-card">
              <div class="video-thumb-wrap">
                <img src="${escapeHtml(vid.thumbnail)}" alt="${escapeHtml(vid.title)}" loading="lazy" onerror="this.style.opacity='0.2'">
                <span class="video-badge">${escapeHtml(vid.duration || 'Video')}</span>
              </div>
              <div class="video-info">
                <strong>${escapeHtml(vid.title)}</strong>
                <small>${escapeHtml(vid.domain || 'video source')}</small>
              </div>
            </a>
          `;
        }).join('')}
      </div>
    `;
  } else if (results.length === 0) {
    resultsListHtml = `
      <div class="empty-state">
        <div class="empty-icon">🛡️</div>
        <h3>No results found for "${escapeHtml(query)}"</h3>
        <p>Try searching with broader terms or use DuckDuckGo-style bangs to jump directly:</p>
        <div class="bang-suggestions">
          <a href="/browser/search?tabId=${encodeURIComponent(tabId)}&q=!w+${encodeURIComponent(query)}" class="bang-pill">!w (Wikipedia)</a>
          <a href="/browser/search?tabId=${encodeURIComponent(tabId)}&q=!gh+${encodeURIComponent(query)}" class="bang-pill">!gh (GitHub)</a>
          <a href="/browser/search?tabId=${encodeURIComponent(tabId)}&q=!so+${encodeURIComponent(query)}" class="bang-pill">!so (StackOverflow)</a>
          <a href="/browser/search?tabId=${encodeURIComponent(tabId)}&q=!mdn+${encodeURIComponent(query)}" class="bang-pill">!mdn (MDN Docs)</a>
        </div>
      </div>
    `;
  } else {
    resultsListHtml = `
      <div class="results-list">
        ${results.map(item => {
          const targetUrl = item.url || '#';
          const proxyHref = `/api/browser/proxy?tabId=${encodeURIComponent(tabId)}&url=${encodeURIComponent(targetUrl)}`;
          const sourceBadge = item.source || (item.category === 'own' ? '⚡ Native Index' : 'Web');
          const domain = item.domain || (targetUrl.startsWith('http') ? new URL(targetUrl).hostname : 'aegis');

          return `
            <article class="result-entry">
              <div class="entry-meta">
                <span class="meta-domain">${escapeHtml(domain)}</span>
                <span class="meta-source">${escapeHtml(sourceBadge)}</span>
                <span class="meta-badge">A+ Encrypted</span>
              </div>
              <h3 class="entry-title">
                <a href="${proxyHref}" class="entry-link" data-real-url="${escapeHtml(targetUrl)}">${escapeHtml(item.title || targetUrl)}</a>
              </h3>
              <p class="entry-snippet">${escapeHtml(item.snippet || '')}</p>
              <div class="entry-actions">
                <a href="${proxyHref}" class="action-btn" data-real-url="${escapeHtml(targetUrl)}">🛡️ Open Sandboxed</a>
                <a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="action-btn action-ext no-intercept" data-real-url="${escapeHtml(targetUrl)}" onclick="try{window.open('${escapeHtml(targetUrl)}','_blank','noopener,noreferrer');return false;}catch(e){}">↗️ Official Website</a>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>🔍 ${escapeHtml(query)} - Aegis Search</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="/pages.css">
  <link rel="stylesheet" href="/theme.css">
</head>
<body>

  <!-- Top Search Bar Header -->
  <header class="search-header">
    <div class="header-main-row">
      <a href="/browser/search?tabId=${encodeURIComponent(tabId)}&q=" class="brand-logo" title="Aegis Private Search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
        </svg>
        <span>AEGIS</span>
      </a>

      <form class="search-input-form" action="/browser/search" method="GET">
        <input type="hidden" name="tabId" value="${escapeHtml(tabId)}">
        <input type="hidden" name="cat" value="${escapeHtml(category)}">
        <input type="text" name="q" class="search-field" value="${escapeHtml(query)}" placeholder="Search privately with Aegis Engine..." autofocus spellcheck="false">
        <button type="submit" class="search-btn" title="Search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
        </button>
      </form>
    </div>

    <!-- Category Tabs -->
    <nav class="category-nav">
      <a href="/browser/search?tabId=${encodeURIComponent(tabId)}&q=${encodeURIComponent(query)}&cat=all" class="cat-link ${category === 'all' ? 'active' : ''}">🌐 All Web</a>
      <a href="/browser/search?tabId=${encodeURIComponent(tabId)}&q=${encodeURIComponent(query)}&cat=images" class="cat-link ${category === 'images' ? 'active' : ''}">🖼️ Images</a>
      <a href="/browser/search?tabId=${encodeURIComponent(tabId)}&q=${encodeURIComponent(query)}&cat=videos" class="cat-link ${category === 'videos' ? 'active' : ''}">🎬 Videos</a>
      <a href="/browser/search?tabId=${encodeURIComponent(tabId)}&q=${encodeURIComponent(query)}&cat=tech" class="cat-link ${category === 'tech' ? 'active' : ''}">💻 Tech & Code</a>
      <a href="/browser/search?tabId=${encodeURIComponent(tabId)}&q=${encodeURIComponent(query)}&cat=vault" class="cat-link ${category === 'vault' ? 'active' : ''}">📁 Vault Notes</a>
      <a href="/browser/search?tabId=${encodeURIComponent(tabId)}&q=${encodeURIComponent(query)}&cat=onion" class="cat-link ${category === 'onion' ? 'active' : ''}">🧅 Tor Onion</a>
    </nav>
  </header>

  <!-- Main Content Container -->
  <main class="main-container">
    <div class="stats-bar">
      <span>About ${totalCount} results retrieved in ${durationSec}s • Zero telemetry</span>
      <span>Aegis Native Aggregator</span>
    </div>

    ${instantCardHtml}

    ${resultsListHtml}
  </main>

  <script id="aegis-browser-shield">
    (function() {
      // Notify parent Aegis Browser of navigation title & URL
      try {
        window.parent.postMessage({
          type: 'AEGIS_BROWSER_NAV',
          tabId: ${JSON.stringify(tabId)},
          url: window.location.href,
          targetUrl: window.location.href,
          title: ${JSON.stringify('🔍 ' + query)},
          favicon: '/favicon.ico'
        }, '*');
      } catch(e) {}

      // Click interceptor for in-page search result navigation
      document.addEventListener('click', function(e) {
        const link = e.target.closest('a');
        if (!link) return;
        const realTarget = link.getAttribute('data-real-url');
        if (realTarget && realTarget !== '#' && !realTarget.startsWith('javascript:')) {
          if (window.parent && window.parent !== window) {
            e.preventDefault();
            window.parent.postMessage({
              type: 'AEGIS_BROWSER_NAVIGATE_REQUEST',
              tabId: ${JSON.stringify(tabId)},
              url: realTarget
            }, '*');
          }
        }
      });

      // Interactive Google Images-Style Theater Lightbox
      const theater = document.getElementById('googleImgTheater');
      if (theater) {
        const mainImg = document.getElementById('theaterMainImg');
        const titleEl = document.getElementById('theaterTitle');
        const domainEl = document.getElementById('theaterDomain');
        const dimEl = document.getElementById('theaterDim');
        const btnVisit = document.getElementById('btnTheaterVisit');
        const btnOpenImg = document.getElementById('btnTheaterOpenImg');
        const btnDownload = document.getElementById('btnTheaterDownload');
        const btnCopy = document.getElementById('btnTheaterCopyLink');
        const btnClose = document.getElementById('btnTheaterClose');
        const btnPrev = document.getElementById('btnTheaterPrev');
        const btnNext = document.getElementById('btnTheaterNext');
        const cards = Array.from(document.querySelectorAll('.image-card'));
        let currentIdx = -1;

        function showTheater(idx) {
          if (idx < 0 || idx >= cards.length) return;
          currentIdx = idx;
          cards.forEach((c, i) => c.classList.toggle('active', i === idx));
          const card = cards[idx];
          const imgSrc = card.dataset.imgUrl;
          const sourceUrl = card.dataset.sourceUrl;
          const title = card.dataset.title || 'Image';
          const domain = card.dataset.domain || '';
          const dim = card.dataset.dim || '';

          mainImg.src = imgSrc;
          titleEl.textContent = title;
          domainEl.textContent = domain;
          dimEl.textContent = dim;
          btnVisit.href = sourceUrl;
          btnOpenImg.href = imgSrc;
          btnDownload.href = imgSrc;
          btnDownload.download = (title.replace(/[^a-zA-Z0-9_-]/g, '_') || 'image') + '.jpg';

          theater.style.display = 'flex';
        }

        cards.forEach((card, idx) => {
          card.addEventListener('click', (e) => {
            e.preventDefault();
            showTheater(idx);
          });
        });

        if (btnClose) btnClose.addEventListener('click', () => theater.style.display = 'none');
        if (theater) theater.addEventListener('click', (e) => {
          if (e.target === theater) theater.style.display = 'none';
        });
        if (btnPrev) btnPrev.addEventListener('click', () => {
          let prev = currentIdx - 1;
          if (prev < 0) prev = cards.length - 1;
          showTheater(prev);
        });
        if (btnNext) btnNext.addEventListener('click', () => {
          let next = currentIdx + 1;
          if (next >= cards.length) next = 0;
          showTheater(next);
        });
        if (btnCopy) btnCopy.addEventListener('click', async () => {
          if (currentIdx >= 0 && cards[currentIdx]) {
            const url = cards[currentIdx].dataset.imgUrl;
            try {
              await navigator.clipboard.writeText(url);
              const orig = btnCopy.textContent;
              btnCopy.textContent = '✓ Copied!';
              setTimeout(() => btnCopy.textContent = orig, 1500);
            } catch(e) {}
          }
        });

        window.addEventListener('keydown', (e) => {
          if (theater.style.display === 'flex') {
            if (e.key === 'Escape') theater.style.display = 'none';
            if (e.key === 'ArrowLeft') {
              let prev = currentIdx - 1;
              if (prev < 0) prev = cards.length - 1;
              showTheater(prev);
            }
            if (e.key === 'ArrowRight') {
              let next = currentIdx + 1;
              if (next >= cards.length) next = 0;
              showTheater(next);
            }
          }
        });
      }
    })();
  </script>
</body>
</html>
  `;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Frame-Options', 'ALLOWALL');
  return res.send(html);
}

module.exports = { handleBrowserSearch };
