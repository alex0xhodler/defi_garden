/* Playwright gate: /?pool=<id> links the pool's and the protocol's analytics pages
   when those pages exist, shows the loan-collateral note when measured, and renders
   none of it otherwise.
   Run: node test_pool_analytics_links.js */
const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const PORT = 8867;
const ROOT = __dirname;
const MIME = {
  '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.png': 'image/png', '.txt': 'text/plain', '.xml': 'application/xml'
};
const CHROMIUM_EXECUTABLE = fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
const IGNORABLE_ERROR_PATTERN = /mp\.defi\.garden|cdn\.mxpnl\.com|mixpanel|icons\.llamao\.fi|api\.llama\.fi|yields\.llama\.fi\/chart|fontshare\.com|www\.google\.com\/s2\/favicons|coingecko/i;

const FIXTURE_POOLS = [
  { pool: 'aaaaaaaa-0000-4000-8000-000000000001', project: 'morpho-blue', symbol: 'USDC', chain: 'Ethereum', tvlUsd: 250_000_000, apyBase: 5.4, apyReward: 0, apyMean30d: 5.3 },
  { pool: 'aaaaaaaa-0000-4000-8000-000000000002', project: 'ondo-yield-assets', symbol: 'USDY', chain: 'Ethereum', tvlUsd: 1_200_000_000, apyBase: 3.6, apyReward: 0, apyMean30d: 3.6 },
  // Volatile: current vs 30d mean >= 1.5x renders the rate-volatility honesty note.
  { pool: 'aaaaaaaa-0000-4000-8000-000000000003', project: 'aave-v3', symbol: 'USDT', chain: 'Arbitrum', tvlUsd: 40_000_000, apyBase: 12.5, apyReward: 0, apyMean30d: 5.0 }
];
function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      const filePath = path.join(ROOT, urlPath === '/' ? 'home.html' : urlPath);
      fs.readFile(filePath, (err, data) => {
        if (err) { res.writeHead(404); res.end('not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(PORT, () => resolve(server));
  });
}

const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
const [LINKED, PROTOCOL_ONLY, NONE] = FIXTURE_POOLS;

async function open(browser, pool, lang) {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  const errors = [];
  page.on('pageerror', (e) => { if (!IGNORABLE_ERROR_PATTERN.test(e.message)) errors.push(e.message); });
  await page.route('https://icons.llamao.fi/**', (r) => r.abort());
  await page.route('**/data/pools-snapshot*', (r) => r.fulfill({ status: 404, body: '' }));
  await page.route('**/data/tvl-check.json', (r) => r.fulfill({ status: 404, body: '' }));
  await page.route('https://yields.llama.fi/pools', (r) => r.fulfill(json({ status: 'success', data: FIXTURE_POOLS })));
  await page.route('https://api.llama.fi/protocols', (r) => r.fulfill(json([])));
  await page.route('**/data/pool-pages.json', (r) => r.fulfill(json({ pages: [{ slug: 'morpho-usdc', pool: LINKED.pool }] })));
  await page.route('**/data/protocol-pages.json', (r) => r.fulfill(json({ pages: [
    { slug: 'morpho-blue', project: 'morpho-blue', name: 'Morpho Blue', pools: 247 },
    { slug: 'ondo-yield-assets', project: 'ondo-yield-assets', name: 'Ondo Yield Assets', pools: 9 }] })));
  await page.route('**/data/loan-collateral.json', (r) => r.fulfill(json({ pools: {
    [LINKED.pool]: { token: 'aUSD', sharePct: 75.9, collateralUsd: 3e8, borrowedUsd: 2e8, borrowApyPct: 4.24 } } })));
  await page.goto(`http://localhost:${PORT}/?pool=${pool.pool}&lang=${lang}`, { waitUntil: 'load' });
  await page.waitForSelector('.pool-hero-card', { timeout: 20000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => ({
    hrefs: [...document.querySelectorAll('.pool-analytics-link')].map((a) => a.getAttribute('href')),
    loan: (document.querySelector('.pool-loan-collateral') || {}).innerText || null,
    overflow: document.documentElement.scrollWidth > window.innerWidth
  }));
  await page.close();
  assert.deepStrictEqual(errors, []);
  assert.strictEqual(seen.overflow, false);
  return seen;
}

(async () => {
  const server = await startServer();
  const browser = await chromium.launch({ executablePath: CHROMIUM_EXECUTABLE });
  try {
    const want = {
      en: ['/pools/morpho-usdc', '/protocols/morpho-blue'],
      ko: ['/ko/pools/morpho-usdc', '/ko/protocols/morpho-blue'],
      pt: ['/pt/pools/morpho-usdc', '/protocols/morpho-blue'],
      es: ['/es/pools/morpho-usdc', '/protocols/morpho-blue']
    };
    for (const lang of Object.keys(want)) {
      const seen = await open(browser, LINKED, lang);
      assert.deepStrictEqual(seen.hrefs, want[lang], lang);
      assert.match(seen.loan, /75\.9%/);
      assert.match(seen.loan, /4\.24%/);
      console.log('  ✓ ' + lang);
    }
    const only = await open(browser, PROTOCOL_ONLY, 'en');
    assert.deepStrictEqual([only.hrefs, only.loan], [['/protocols/ondo-yield-assets'], null]);
    assert.deepStrictEqual((await open(browser, NONE, 'en')).hrefs, []);
    console.log('  ✓ no link without a page, no note without a measurement');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
