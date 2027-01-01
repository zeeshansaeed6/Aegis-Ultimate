/**
 * Test Suite: UI shell integrity
 * Validates:
 * 1. Every element id that app.js looks up exists in index.html or is created by app.js itself
 * 2. theme.css is linked after styles.css, and the files the shell needs are pre-cached
 * 3. Lightbox zoom controls exist (the zoom handlers in app.js depend on them)
 * 4. Text colours meet WCAG AA contrast (4.5:1) on every surface, in the light and dark themes,
 *    and both ways of reaching the dark theme use the same colours
 * 5. Nothing is loaded from another host: no scripts, no stylesheets, no fonts
 * 6. Components take their colours from theme.css, so neither theme can end up with unreadable text
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const html = read('public', 'index.html');
const js = read('public', 'app.js');
const theme = read('public', 'theme.css');
const sw = read('public', 'sw.js');

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const block = (selector) => {
  const at = theme.indexOf(`${selector} {`);
  assert(at !== -1, `theme.css must have a ${selector} block`);
  const body = theme.slice(at, theme.indexOf('}', at));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};

function run() {
  console.log('🧪 Starting UI Shell Integrity Test Suite...\n');

  // Test 1
  console.log('1. Checking element ids used by app.js...');
  const shellIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const usedIds = new Set([...js.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]));
  const createdByScript = (id) => js.includes(`id="${id}"`) || js.includes(`id='${id}'`) || js.includes(`id=\\"${id}`);
  const missing = [...usedIds].filter((id) => !shellIds.has(id) && !createdByScript(id));
  assert.deepStrictEqual(missing, [], `app.js references ids that exist nowhere: ${missing.join(', ')}`);
  console.log(`   ✓ ${usedIds.size} ids checked, none missing.`);

  // Test 2
  console.log('2. Checking theme.css wiring...');
  const stylesAt = html.indexOf('href="styles.css"');
  const themeAt = html.indexOf('href="theme.css"');
  assert(stylesAt !== -1 && themeAt > stylesAt, 'theme.css must be linked after styles.css');
  assert(sw.includes("'/theme.css'"), 'service worker must pre-cache /theme.css');
  assert(fs.existsSync(path.join(__dirname, '..', 'public', 'theme.css')), 'public/theme.css must exist');
  const precached = [...sw.matchAll(/^  '(\/[^']+\.\w+)'/gm)].map((m) => m[1]);
  for (const file of precached) assert(fs.existsSync(path.join(__dirname, '..', 'public', file)), `sw.js pre-caches ${file}, which does not exist`);
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) assert(precached.includes(`/${src}`), `sw.js must pre-cache /${src}`);
  console.log(`   ✓ theme.css loads after styles.css; ${precached.length} pre-cached files all exist.`);

  // Test 3
  console.log('3. Checking lightbox zoom controls...');
  assert(html.includes('id="btnZoomInLightbox"'), 'lightbox needs a zoom-in button');
  assert(html.includes('id="btnZoomOutLightbox"'), 'lightbox needs a zoom-out button');
  assert(/aria-label="Zoom in"/.test(html) && /aria-label="Zoom out"/.test(html), 'zoom buttons need accessible names');
  console.log('   ✓ Zoom buttons present and labelled.');

  // Test 4
  console.log('4. Checking text contrast (WCAG AA, 4.5:1)...');
  const themes = { light: block(':root'), dark: block(':root[data-theme="dark"]') };
  const surfaces = ['paper', 'sheet', 'tint'];
  const texts = ['ink', 'slate', 'blue', 'red'];
  let pairs = 0;
  const check = (name, text, surface) => {
    const [a, b] = [themes[name][text], themes[name][surface]];
    assert(/^#[0-9a-f]{6}$/i.test(a) && /^#[0-9a-f]{6}$/i.test(b), `--${text} and --${surface} must be 6-digit hex in the ${name} theme`);
    const ratio = contrast(a, b);
    assert(ratio >= 4.5, `${name}: --${text} on --${surface} is ${ratio.toFixed(2)}:1, below 4.5:1`);
    pairs++;
  };
  for (const name of Object.keys(themes)) {
    for (const t of texts) for (const s of surfaces) check(name, t, s);
    check(name, 'ink', 'panel');
    check(name, 'on-blue', 'blue');
    check(name, 'on-blue', 'blue-deep');
    for (const hl of ['hl-yellow', 'hl-emerald', 'hl-cyan', 'hl-magenta']) check(name, 'ink', hl);
  }
  assert.deepStrictEqual(block(':root:not([data-theme])'), themes.dark, 'the automatic dark theme must match the chosen one');
  console.log(`   ✓ ${pairs} colour pairs across both themes.`);

  // Test 5
  console.log('5. Checking external resources...');
  assert(!/<script[^>]+src=["']?(?:https?:)?\/\//.test(html), 'index.html must not load third-party scripts');
  assert(!/<link[^>]+rel=["'](?:stylesheet|preconnect|preload|dns-prefetch)["'][^>]+href=["'](?:https?:)?\/\//.test(html)
    && !/<link[^>]+href=["'](?:https?:)?\/\/[^>]+rel=["'](?:stylesheet|preconnect|preload|dns-prefetch)/.test(html), 'index.html must not load third-party stylesheets or fonts');
  const sheets = { 'styles.css': read('public', 'styles.css'), 'pages.css': read('public', 'pages.css'), 'theme.css': theme };
  for (const [file, css] of Object.entries(sheets)) {
    for (const [, url] of css.matchAll(/url\("?([^")]+)"?\)/g)) {
      assert(!/^(?:https?:)?\/\//.test(url), `${file} loads ${url} from another host`);
      assert(fs.existsSync(path.join(__dirname, '..', 'public', url)), `${file} needs ${url}, which does not exist`);
    }
    assert(!/@import/.test(css), `${file} must not import other stylesheets`);
  }
  console.log('   ✓ Everything the shell needs is served by Aegis itself.');

  // Test 6
  console.log('6. Checking that components use theme colours...');
  const defined = new Set([...Object.values(sheets).join('\n').matchAll(/--([\w-]+)\s*:/g)].map((m) => m[1]));
  for (const [file, css] of Object.entries(sheets)) {
    for (const [, name] of css.matchAll(/var\(--([\w-]+)\)/g)) assert(defined.has(name), `${file} uses --${name}, which is not defined`);
  }
  // Fixed colours are right only where the thing itself is fixed: reader papers, video, web pages, print.
  const fixedByDesign = /reader-theme|card-reader|video|browser-iframe/;
  const offenders = [];
  for (const file of ['styles.css', 'pages.css']) {
    for (const m of sheets[file].matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
      const selector = m[1].trim().split('\n').pop().trim();
      if (/(?<![\w-])(?:color|background|border(?:-\w+)?|fill|stroke):[^;]*#[0-9a-f]{3,6}/i.test(m[2]) && !fixedByDesign.test(selector)) offenders.push(`${file}: ${selector}`);
    }
  }
  for (const file of ['browserSearch.js', 'browserProxy.js']) {
    if (/<style>/.test(read('server', file))) offenders.push(`server/${file}: inline <style>`);
  }
  assert.deepStrictEqual(offenders, [], `fixed colours outside theme.css: ${offenders.join('; ')}`);
  console.log('   ✓ No fixed colours outside theme.css.');

  console.log('\n🎉 ALL UI SHELL INTEGRITY TESTS PASSED!\n');
}

try {
  run();
} catch (err) {
  console.error('❌ Test Suite Failed:', err.message);
  process.exit(1);
}
