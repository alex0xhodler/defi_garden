/* Pure Node regression suite for the canonical NL search + live typeahead
   engine (`search-nl.js`, shared by landing.js and app.js).
   Run: node test_search_nl.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const SearchNL = require('./search-nl.js');
const TRUST_RAILS = require('./trust-rails.js');
const { translations, SUPPORTED_LANGUAGES } = require('./translations.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ✓ ' + name);
  } catch (err) {
    console.error('  ✗ ' + name + '\n    ' + err.message);
    process.exitCode = 1;
  }
}

const FIXTURE_POOLS = [
  {
    pool: 'usdc-base-aave',
    project: 'aave-v3',
    symbol: 'USDC',
    chain: 'Base',
    tvlUsd: 45_000_000,
    apyBase: 4.2,
    apyReward: 0,
    defiScore: { score: 84.2, rating: 'AA' }
  },
  {
    pool: 'usdc-eth-morpho',
    project: 'morpho-blue',
    symbol: 'USDC',
    chain: 'Ethereum',
    tvlUsd: 55_000_000,
    apyBase: 5.9,
    apyReward: 0,
    poolMeta: 'Lending'
  },
  {
    pool: 'usdc-sol-kamino',
    project: 'kamino-lend',
    symbol: 'USDC',
    chain: 'Solana',
    tvlUsd: 80_000_000,
    apyBase: 7.5,
    apyReward: 0
  },
  {
    pool: 'eth-eth-lido',
    project: 'lido',
    symbol: 'STETH',
    chain: 'Ethereum',
    tvlUsd: 200_000_000,
    apyBase: 3.1,
    apyReward: 0
  },
  {
    pool: 'eth-arb-aave',
    project: 'aave-v3',
    symbol: 'ETH',
    chain: 'Arbitrum',
    tvlUsd: 60_000_000,
    apyBase: 2.4,
    apyReward: 0
  },
  {
    pool: 'eth-eth-binance',
    project: 'binance-staked-eth',
    symbol: 'WBETH',
    chain: 'Ethereum',
    tvlUsd: 500_000_000,
    apyBase: 2.2,
    apyReward: 0
  },
  {
    pool: 'usdc-eth-fluid',
    project: 'fluid-lending',
    symbol: 'USDC',
    chain: 'Ethereum',
    tvlUsd: 90_000_000,
    apyBase: 5.1,
    apyReward: 0
  },
  {
    pool: 'pt-susdai-oct',
    project: 'pendle',
    symbol: 'PT-SUSDAI-22OCT2026',
    chain: 'Ethereum',
    tvlUsd: 40_000_000,
    apyBase: 9.2,
    apyReward: 0
  },
  {
    pool: 'usdy-eth-ondo',
    project: 'ondo-yield-assets',
    symbol: 'USDY',
    chain: 'Ethereum',
    tvlUsd: 120_000_000,
    apyBase: 4.8,
    apyReward: 0
  },
  // Below TVL floor -> dropped by trust rails
  {
    pool: 'dust-base-aave',
    project: 'aave-v3',
    symbol: 'USDC',
    chain: 'Base',
    tvlUsd: TRUST_RAILS.DEFAULT_MIN_TVL - 1,
    apyBase: 50.0,
    apyReward: 0
  },
  // Above APY sanity ceiling -> dropped by trust rails
  {
    pool: 'anom-base-aave',
    project: 'aave-v3',
    symbol: 'USDC',
    chain: 'Base',
    tvlUsd: 20_000_000,
    apyBase: TRUST_RAILS.APY_SANITY_LIMIT + 50,
    apyReward: 0
  }
];

const index = SearchNL.buildSearchIndex(FIXTURE_POOLS);

test('trust rails drop dust (<$100K) and anomalous (>1000% APY) pools from index & filtering', () => {
  assert.ok(!index.railedPools.some((p) => p.pool === 'dust-base-aave'), 'dust pool dropped');
  assert.ok(!index.railedPools.some((p) => p.pool === 'anom-base-aave'), 'anomalous pool dropped');
  const res = SearchNL.filterPools(FIXTURE_POOLS, { token: 'USDC', chain: 'Base' }, index.protocols);
  assert.strictEqual(res.count, 1, 'only healthy USDC Base pool counted');
  assert.strictEqual(res.totalTvl, 45_000_000);
  assert.strictEqual(res.maxApy, 4.2);
});

test('NL parser keeps bare "ETH" across all chains and avoids "Binance staked eth" false match', () => {
  const parsed = SearchNL.parseNaturalLanguageQuery('ETH', index.tokens, index.chains, index.protocols);
  assert.strictEqual(parsed.token, 'ETH');
  assert.strictEqual(parsed.chain, '');
  assert.deepStrictEqual(parsed.protocols, []);
});

test('NL parser handles chain collision queries: "eth on base" and "best yields on eth"', () => {
  const ethOnBase = SearchNL.parseNaturalLanguageQuery('eth on base', index.tokens, index.chains, index.protocols);
  assert.strictEqual(ethOnBase.token, 'ETH');
  assert.strictEqual(ethOnBase.chain, 'Base');

  const yieldsOnEth = SearchNL.parseNaturalLanguageQuery('best yields on eth', index.tokens, index.chains, index.protocols);
  assert.strictEqual(yieldsOnEth.token, '');
  assert.strictEqual(yieldsOnEth.chain, 'Ethereum');
});

test('NL parser preserves PT family, Kamino lenders, RWA, Pendle, and negative non-matches', () => {
  const kamino = SearchNL.parseNaturalLanguageQuery('kamino lenders', index.tokens, index.chains, index.protocols);
  assert.strictEqual(kamino.token, '');
  assert.deepStrictEqual(kamino.poolTypes, ['Lending']);
  assert.deepStrictEqual(kamino.protocols, ['Kamino lend']);

  const rwa = SearchNL.parseNaturalLanguageQuery('rwa', index.tokens, index.chains, index.protocols);
  assert.strictEqual(rwa.token, '');
  assert.deepStrictEqual(rwa.poolTypes, ['RWA']);

  const pendle = SearchNL.parseNaturalLanguageQuery('pendle', index.tokens, index.chains, index.protocols);
  assert.strictEqual(pendle.token, '');
  assert.deepStrictEqual(pendle.poolTypes, ['Yield Derivatives']);
  assert.deepStrictEqual(pendle.protocols, ['Pendle']);

  const pt = SearchNL.parseNaturalLanguageQuery('PT-SUSDAI', ['PT', 'SUSDAI', 'USDC'], ['Ethereum'], []);
  assert.strictEqual(pt.token, 'PT-SUSDAI');

  for (const q of ['compare rates', 'global yields', 'joel wants some yield', 'balance my portfolio']) {
    const neg = SearchNL.parseNaturalLanguageQuery(q, index.tokens, index.chains, index.protocols);
    assert.strictEqual(neg.token, '', q + ' token');
    assert.strictEqual(neg.chain, '', q + ' chain');
    assert.deepStrictEqual(neg.protocols, [], q + ' protocols');
    assert.deepStrictEqual(neg.poolTypes, [], q + ' poolTypes');
  }
});

test('typeahead exposes NL summary chips, live counts, APY, TVL, facets, and scored pools', () => {
  const model = SearchNL.buildTypeaheadModel('usdc on base', FIXTURE_POOLS, index, {
    lang: 'en',
    hasPoolData: true
  });
  assert.strictEqual(model.isOpen, true);
  assert.ok(model.summary, 'intent summary present');
  assert.strictEqual(model.summary.kind, 'intent');
  assert.deepStrictEqual(model.summary.chips, [
    { role: 'token', value: 'USDC' },
    { role: 'chain', value: 'Base' }
  ]);
  assert.strictEqual(model.summary.count, 1);
  assert.strictEqual(model.summary.maxApy, 4.2);
  assert.strictEqual(model.summary.totalTvl, 45_000_000);
  assert.strictEqual(model.summary.href, '/?token=USDC&chain=Base');
  assert.strictEqual(model.pools.length, 1);
  assert.strictEqual(model.pools[0].poolId, 'usdc-base-aave');
  assert.strictEqual(model.pools[0].defiScore.score, 84.2);
  assert.strictEqual(model.pools[0].href, '/?pool=usdc-base-aave');
});

test('landing submit skips /?app=1 and goes directly to filtered results across NL, partial facets, and fallback', () => {
  assert.strictEqual(
    SearchNL.resolveLandingSubmitHref('usdc on base', FIXTURE_POOLS, index, 'en').href,
    '/?token=USDC&chain=Base'
  );
  assert.strictEqual(
    SearchNL.resolveLandingSubmitHref('kamino lenders', FIXTURE_POOLS, index, 'en').href,
    '/?chain=All&poolTypes=Lending&protocols=Kamino+lend'
  );
  assert.strictEqual(
    SearchNL.resolveLandingSubmitHref('flui', FIXTURE_POOLS, index, 'en').href,
    '/?chain=All&protocols=Fluid+lending'
  );
  assert.strictEqual(
    SearchNL.resolveLandingSubmitHref('compare rates', FIXTURE_POOLS, index, 'en').href,
    '/?chain=All'
  );
  assert.strictEqual(
    SearchNL.resolveLandingSubmitHref('usdc on base', FIXTURE_POOLS, index, 'ko').href,
    '/?token=USDC&chain=Base&lang=ko'
  );
});

test('SearchNL.getPoolType matches PoolDetail.js getPoolTypeShared', () => {
  const poolDetailSrc = fs.readFileSync(path.join(__dirname, 'PoolDetail.js'), 'utf8');
  const start = poolDetailSrc.indexOf('const LENDING_PROTOCOLS');
  const end = poolDetailSrc.indexOf('\nfunction PoolDetail', start);
  assert.ok(start > -1 && end > start, 'PoolDetail.js classifier slice found');
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(poolDetailSrc.slice(start, end), ctx);
  for (const p of FIXTURE_POOLS) {
    assert.strictEqual(SearchNL.getPoolType(p), ctx.getPoolTypeShared(p), 'parity for ' + p.pool);
  }
});

test('translations.js provides complete searchUi copy across all supported languages', () => {
  const enKeys = Object.keys(translations.en.searchUi).sort();
  assert.ok(enKeys.length >= 15, 'expected complete searchUi dictionary');
  for (const lang of SUPPORTED_LANGUAGES) {
    assert.ok(translations[lang].searchUi, lang + ' has searchUi');
    assert.deepStrictEqual(Object.keys(translations[lang].searchUi).sort(), enKeys, lang + ' keys match en');
  }
});

console.log(`\n${passed} search-nl assertions passed`);
