#!/usr/bin/env node
/* scripts/reality-check.js — weekly public check of our numbers against the
 * protocols' own APIs, which do not go through DefiLlama.
 *
 * Takes a random sample of pools from the LIVE production snapshot, compares TVL
 * (and APY where both sides measure it the same way) and appends the run, misses
 * included, to data/reality-checks.json. Runs are never edited or removed.
 *
 * Sources: Aave v3 (TVL = supplied - borrowed, base APY), Morpho vaults (TVL
 * only: its APY uses a different averaging window) and Lido (TVL, APR). A pool
 * whose match is missing or ambiguous is not checkable, and is counted as such
 * rather than guessed.
 *
 * The sample is seeded by the ISO week and the snapshot hash, so anyone with the
 * snapshot can reproduce the pick. A snapshot is up to a day old, so every miss
 * also records what DefiLlama's feed says now: `moved` means the feed has since
 * caught up with the protocol, `feed_disagrees` means it has not.
 *
 * Usage: node scripts/reality-check.js [--dry-run] [--size 25]
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const llama = require('../llama-endpoints.js');

const SNAPSHOT_URL = 'https://www.defi.garden/data/pools-snapshot.json';
const LOG_PATH = path.join(__dirname, '..', 'data', 'reality-checks.json');
const SAMPLE_SIZE = 25;
// Calibrated 2026-12-29 on every matchable pool: 95% were within 4.3% on TVL and
// 0.05 points on Aave APY, so these mark real gaps and not timing noise.
const TVL_TOLERANCE_PCT = 10;
const APY_TOLERANCE_POINTS = 0.5;

const CHAIN_NAMES = {
  1: 'Ethereum', 10: 'OP Mainnet', 56: 'BSC', 100: 'Gnosis', 130: 'Unichain', 137: 'Polygon', 143: 'Monad',
  999: 'Hyperliquid L1', 4663: 'Robinhood Chain', 8453: 'Base', 42161: 'Arbitrum', 43114: 'Avalanche', 747474: 'Katana'
};
const AAVE_CHAIN_IDS = [1, 10, 56, 100, 137, 8453, 42161, 43114];

const lower = v => String(v || '').toLowerCase();
const tokenOf = p => lower((p.underlyingTokens || [])[0]);
const aaveKey = (chain, token) => ['aave-v3', chain, lower(token)].join('|');
const morphoKey = (chain, symbol, token) => ['morpho-blue', chain, lower(symbol), lower(token)].join('|');

function keyOf(pool) {
  if (pool.project === 'aave-v3') return aaveKey(pool.chain, tokenOf(pool));
  if (pool.project === 'morpho-blue') return morphoKey(pool.chain, pool.symbol, tokenOf(pool));
  return pool.project === 'lido' && pool.symbol === 'STETH' ? 'lido' : null;
}

/** Pools with exactly one counterpart, sorted by id so sampling is stable.
 *  Ambiguity on EITHER side disqualifies a pair. */
function matchPools(pools, references) {
  const group = (rows, key) => rows.reduce((m, r) => {
    const k = key(r);
    if (k) m.set(k, (m.get(k) || []).concat([r]));
    return m;
  }, new Map());
  const refs = group(references, r => r.key);
  const pairs = [];
  group(pools, keyOf).forEach((ours, key) => {
    const theirs = refs.get(key) || [];
    if (ours.length === 1 && theirs.length === 1) pairs.push({ pool: ours[0], ref: theirs[0] });
  });
  return pairs.sort((a, b) => (a.pool.pool < b.pool.pool ? -1 : 1));
}

/** `size` items, ordered by a hash of seed + pool id. */
function pickSample(pairs, seed, size) {
  const rank = p => crypto.createHash('sha256').update(seed + '|' + p.pool.pool).digest('hex');
  return pairs.map(p => [rank(p), p]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(0, size).map(x => x[1]);
}

function gaps(pool, ref) {
  const tvlPct = Math.abs(Number(pool.tvlUsd) - ref.tvlUsd) / ref.tvlUsd * 100;
  const apyPoints = ref.apy === undefined ? null : Math.abs((Number(pool.apyBase) || 0) - ref.apy);
  return { tvlPct, apyPoints, miss: tvlPct > TVL_TOLERANCE_PCT || (apyPoints !== null && apyPoints > APY_TOLERANCE_POINTS) };
}

const round = (v, digits) => (v === null || v === undefined ? null : Number(v.toFixed(digits)));

/** @param feedById pool id -> row of DefiLlama's feed right now, used for misses */
function compare({ pool, ref }, feedById) {
  const g = gaps(pool, ref);
  const row = {
    pool: pool.pool, project: pool.project, chain: pool.chain, symbol: pool.symbol,
    ours: { tvlUsd: Math.round(pool.tvlUsd), apy: ref.apy === undefined ? null : round(Number(pool.apyBase) || 0, 3) },
    protocol: { tvlUsd: Math.round(ref.tvlUsd), apy: round(ref.apy, 3) },
    tvlGapPct: round(g.tvlPct, 2), apyGapPoints: round(g.apyPoints, 3), miss: g.miss
  };
  if (g.miss) {
    const now = feedById.get(pool.pool);
    row.cause = !now ? 'feed_missing' : (gaps(now, ref).miss ? 'feed_disagrees' : 'moved');
  }
  return row;
}

function isoWeek(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const week = Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function buildRun({ pools, snapshotId, snapshotAsOf, references, unavailable, feed, now, size }) {
  const pairs = matchPools(pools, references);
  const week = isoWeek(now);
  const seed = `${week}|${snapshotId}`;
  const feedById = new Map(feed.map(p => [p.pool, p]));
  const results = pickSample(pairs, seed, size).map(p => compare(p, feedById));
  const tvl = rows => Math.round(rows.reduce((s, p) => s + (Number(p.tvlUsd) || 0), 0));
  return {
    week, checkedAt: now.toISOString(), snapshotId, snapshotAsOf, seed,
    tolerance: { tvlPct: TVL_TOLERANCE_PCT, apyPoints: APY_TOLERANCE_POINTS },
    coverage: { checkablePools: pairs.length, allPools: pools.length, checkableTvlUsd: tvl(pairs.map(p => p.pool)), allTvlUsd: tvl(pools) },
    unavailableSources: unavailable,
    checked: results.length, misses: results.filter(r => r.miss).length, results
  };
}

// --- network ----------------------------------------------------------------
async function request(url, init) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, Object.assign({ signal: AbortSignal.timeout(90000) }, init));
      if (res.ok) return await res.text();
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (e) { lastErr = e; }
    await new Promise(r => setTimeout(r, attempt * 2000));
  }
  throw new Error(`${url}: ${lastErr.message}`);
}
const getJson = async (url, init) => JSON.parse(await request(url, init));
async function graphql(url, query) {
  const body = await getJson(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query }) });
  if (!body.data || body.errors) throw new Error(`${url}: ${JSON.stringify(body.errors || body).slice(0, 200)}`);
  return body.data;
}

const SOURCES = {
  async aave() {
    const data = await graphql('https://api.v3.aave.com/graphql', `{ markets(request:{chainIds:[${AAVE_CHAIN_IDS}]}) { chain{chainId}
      reserves { underlyingToken{address} size{usd} borrowInfo{total{usd}} supplyInfo{apy{value}} } } }`);
    return data.markets.flatMap(m => m.reserves.map(r => ({
      key: aaveKey(CHAIN_NAMES[m.chain.chainId], r.underlyingToken.address),
      tvlUsd: Number(r.size.usd) - (r.borrowInfo ? Number(r.borrowInfo.total.usd) : 0),
      apy: Number(r.supplyInfo.apy.value) * 100
    })));
  },
  async morpho() {
    const rows = [];
    // Old and new vaults can share a symbol: both lists are needed to spot it.
    for (const [list, tvlField] of [['vaults', 'state{totalAssetsUsd}'], ['vaultV2s', 'totalAssetsUsd']]) {
      for (let skip = 0, page = [null]; page.length > 0; skip += 500) {
        page = (await graphql('https://api.morpho.org/graphql',
          `{ ${list}(first:500, skip:${skip}) { items { symbol asset{address} chain{id} ${tvlField} } } }`))[list].items;
        rows.push(...page.map(v => ({
          key: morphoKey(CHAIN_NAMES[v.chain.id], v.symbol, v.asset.address),
          tvlUsd: Number((v.state || v).totalAssetsUsd)
        })));
      }
    }
    return rows;
  },
  async lido() {
    const stats = await getJson('https://eth-api.lido.fi/v1/protocol/steth/stats');
    const apr = await getJson('https://eth-api.lido.fi/v1/protocol/steth/apr/last');
    return [{ key: 'lido', tvlUsd: Number(stats.marketCap), apy: Number(apr.data.apr) }];
  }
};

async function main(argv) {
  const dryRun = argv.includes('--dry-run');
  const size = argv.includes('--size') ? Number(argv[argv.indexOf('--size') + 1]) : SAMPLE_SIZE;

  const text = await request(SNAPSHOT_URL);
  const snapshot = JSON.parse(text);
  const references = [];
  const unavailable = [];
  for (const [name, load] of Object.entries(SOURCES)) {
    try { references.push(...await load()); }
    catch (e) { unavailable.push(name); console.error(`⚠️  ${name} unavailable: ${e.message}`); }
  }
  // Below $50K a gap says nothing useful, and dust vaults would create false ambiguity.
  const usable = references.filter(r => Number.isFinite(r.tvlUsd) && r.tvlUsd >= 50000 && (r.apy === undefined || Number.isFinite(r.apy)));
  const run = buildRun({
    pools: snapshot.pools, snapshotAsOf: snapshot.generatedAt,
    snapshotId: 'sha256:' + crypto.createHash('sha256').update(text).digest('hex'),
    references: usable, unavailable, feed: (await getJson(llama.pools())).data, now: new Date(), size
  });
  if (run.checked === 0) throw new Error('nothing could be checked; no run recorded');

  console.log(`${run.week}: ${run.misses} of ${run.checked} missed · checkable ${run.coverage.checkablePools}/${run.coverage.allPools} pools, ` +
    `$${(run.coverage.checkableTvlUsd / 1e9).toFixed(1)}B of $${(run.coverage.allTvlUsd / 1e9).toFixed(1)}B`);
  run.results.filter(r => r.miss).forEach(r => console.log(`  MISS ${r.project} ${r.chain} ${r.symbol}: ours $${r.ours.tvlUsd} vs $${r.protocol.tvlUsd} ` +
    `(${r.tvlGapPct}%), APY gap ${r.apyGapPoints} [${r.cause}]`));
  if (dryRun) return;
  const log = fs.existsSync(LOG_PATH) ? JSON.parse(fs.readFileSync(LOG_PATH, 'utf8')) : { schemaVersion: 1, runs: [] };
  log.runs.push(run);
  fs.writeFileSync(LOG_PATH, JSON.stringify(log, null, 1) + '\n');
}

module.exports = { matchPools, pickSample, compare, buildRun, isoWeek, aaveKey, morphoKey };
if (require.main === module) main(process.argv.slice(2)).catch(e => { console.error('❌', e.message); process.exit(1); });
