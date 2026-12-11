/**
 * Test Suite: UI shell integrity
 * Validates:
 * 1. Every element id that app.js looks up exists in index.html or is created by app.js itself
 * 2. theme.css is linked after styles.css and pre-cached by the service worker
 * 3. Lightbox zoom controls exist (the zoom handlers in app.js depend on them)
 * 4. Text colour tokens meet WCAG AA contrast (4.5:1) on every surface token
 * 5. Stylesheets load only from Google Fonts and no third-party scripts are loaded
 * 6. No rule sets white text on the brass accent (2.2:1, unreadable)
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const html = read('public', 'index.html');
const js = read('public', 'app.js');
const theme = read('public', 'theme.css');
const sw = read('public', 'sw.js');

// Ids that app.js looks up but that exist nowhere in the shell. Their handlers are
// guarded with `if (el && ...)`, so they are inert. New entries should not be added here.
const KNOWN_INERT_IDS = new Set([
  'btnLightboxCopyUrl',
  'btnLightboxOpenInTab',
  'btnVideoOpenInTab'
]);

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const token = (name) => {
  const m = theme.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  assert(m, `theme.css must define --${name} as a 6-digit hex colour`);
  return m[1];
};

function run() {
  console.log('🧪 Starting UI Shell Integrity Test Suite...\n');

  // Test 1
  console.log('1. Checking element ids used by app.js...');
  const shellIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const usedIds = new Set([...js.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]));
  const createdByScript = (id) => js.includes(`id="${id}"`) || js.includes(`id='${id}'`) || js.includes(`id=\\"${id}`);
  const missing = [...usedIds].filter((id) => !shellIds.has(id) && !createdByScript(id) && !KNOWN_INERT_IDS.has(id));
  assert.deepStrictEqual(missing, [], `app.js references ids that exist nowhere: ${missing.join(', ')}`);
  console.log(`   ✓ ${usedIds.size} ids checked, none missing.`);

  // Test 2
  console.log('2. Checking theme.css wiring...');
  const stylesAt = html.indexOf('href="styles.css"');
  const themeAt = html.indexOf('href="theme.css"');
  assert(stylesAt !== -1 && themeAt > stylesAt, 'theme.css must be linked after styles.css');
  assert(sw.includes("'/theme.css'"), 'service worker must pre-cache /theme.css');
  assert(fs.existsSync(path.join(__dirname, '..', 'public', 'theme.css')), 'public/theme.css must exist');
  console.log('   ✓ theme.css loads after styles.css and is pre-cached.');

  // Test 3
  console.log('3. Checking lightbox zoom controls...');
  assert(html.includes('id="btnZoomInLightbox"'), 'lightbox needs a zoom-in button');
  assert(html.includes('id="btnZoomOutLightbox"'), 'lightbox needs a zoom-out button');
  assert(/aria-label="Zoom in"/.test(html) && /aria-label="Zoom out"/.test(html), 'zoom buttons need accessible names');
  console.log('   ✓ Zoom buttons present and labelled.');

  // Test 4
  console.log('4. Checking text contrast (WCAG AA, 4.5:1)...');
  const surfaces = ['bg-oled', 'bg-surface', 'bg-surface-elevated'].map(token);
  const texts = ['text-primary', 'text-secondary', 'text-tertiary', 'accent-emerald', 'accent-cyan'];
  for (const t of texts) {
    for (const s of surfaces) {
      const ratio = contrast(token(t), s);
      assert(ratio >= 4.5, `--${t} on ${s} is ${ratio.toFixed(2)}:1, below 4.5:1`);
    }
  }
  const ink = contrast(token('ink-on-accent'), token('accent-emerald'));
  assert(ink >= 4.5, `ink on accent is ${ink.toFixed(2)}:1, below 4.5:1`);
  console.log(`   ✓ ${texts.length} text tokens x ${surfaces.length} surfaces, plus ink on accent (${ink.toFixed(1)}:1).`);

  // Test 5
  console.log('5. Checking external resources...');
  const hosts = new Set([...html.matchAll(/<link[^>]+href="(https?:\/\/[^"/]+)/g)].map((m) => m[1]));
  const allowed = new Set(['https://fonts.googleapis.com', 'https://fonts.gstatic.com']);
  for (const h of hosts) assert(allowed.has(h), `unexpected external stylesheet host ${h}`);
  assert(!/<script[^>]+src="https?:/.test(html), 'index.html must not load third-party scripts');
  console.log('   ✓ Only Google Fonts is loaded from outside; no third-party scripts.');

  // Test 6
  console.log('6. Checking for white text on the accent fill...');
  const offenders = [];
  for (const file of [['public', 'styles.css'], ['server', 'browserSearch.js'], ['server', 'browserProxy.js']]) {
    const src = read(...file);
    for (const m of src.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
      const body = m[2];
      const onAccent = /background(?:-color)?:\s*(?:#d2a85a|var\(--accent-emerald\)|linear-gradient\([^)]*(?:#d2a85a|accent-emerald))/.test(body);
      const whiteText = /(?<![-\w])color:\s*(?:#fff\b|#ffffff|white)/.test(body);
      if (onAccent && whiteText) offenders.push(`${file.join('/')}: ${m[1].trim().split('\n').pop().trim()}`);
    }
  }
  assert.deepStrictEqual(offenders, [], `white text on the accent fill: ${offenders.join('; ')}`);
  console.log('   ✓ No white-on-brass rules.');

  console.log('\n🎉 ALL UI SHELL INTEGRITY TESTS PASSED!\n');
}

try {
  run();
} catch (err) {
  console.error('❌ Test Suite Failed:', err.message);
  process.exit(1);
}
