/* test_reality_check.js — pure core of scripts/reality-check.js. Offline.

   Run: node test_reality_check.js */
'use strict';

const assert = require('assert');
const rc = require('./scripts/reality-check.js');

function test(name, fn) {
  try { fn(); console.log('  ✓ ' + name); }
  catch (err) { console.error('  ✗ ' + name + '\n    ' + err.message); process.exitCode = 1; }
}

const aave = (id, token, tvlUsd, apyBase) => ({ pool: id, project: 'aave-v3', chain: 'Base', symbol: id, tvlUsd, apyBase, underlyingTokens: [token] });
const vault = (id, symbol, tvlUsd) => ({ pool: id, project: 'morpho-blue', chain: 'Base', symbol, tvlUsd, apyBase: 9, underlyingTokens: ['0xU'] });
const refA = (token, tvlUsd, apy) => ({ key: rc.aaveKey('Base', token), tvlUsd, apy });
const refM = (symbol, tvlUsd) => ({ key: rc.morphoKey('Base', symbol, '0xu'), tvlUsd });

test('matching ignores letter case', () => {
  assert.strictEqual(rc.matchPools([aave('a', '0xAB', 1, 1), vault('v', 'STEAKUSDC', 1)], [refA('0xab', 1, 1), refM('steakUSDC', 1)]).length, 2);
});
test('an ambiguous match on either side is left out, never guessed', () => {
  assert.strictEqual(rc.matchPools([vault('v', 'X', 1)], [refM('X', 1), refM('X', 9)]).length, 0);
  assert.strictEqual(rc.matchPools([vault('v', 'X', 1), vault('w', 'X', 2)], [refM('X', 1)]).length, 0);
});

const one = (ours, ref, now) => rc.compare({ pool: ours, ref }, new Map(now ? [[ours.pool, now]] : []));
test('tolerances: 10% on TVL, 0.5 points on APY', () => {
  assert.strictEqual(one(aave('a', '0x1', 110, 3), refA('0x1', 100, 3.5)).miss, false);
  assert.strictEqual(one(aave('a', '0x1', 111, 3), refA('0x1', 100, 3)).miss, true);
  assert.strictEqual(one(aave('a', '0x1', 100, 3), refA('0x1', 100, 3.6)).miss, true);
});
test('a source without a comparable APY is judged on TVL only', () => {
  const row = one(vault('v', 'X', 100), refM('X', 100));
  assert.strictEqual(row.miss, false);
  assert.strictEqual(row.ours.apy, null);
  assert.strictEqual(row.apyGapPoints, null);
});
test('every miss says whether the feed has caught up since', () => {
  const ours = aave('a', '0x1', 200, 3);
  const ref = refA('0x1', 100, 3);
  assert.strictEqual(one(ours, ref, aave('a', '0x1', 101, 3)).cause, 'moved');
  assert.strictEqual(one(ours, ref, aave('a', '0x1', 200, 3)).cause, 'feed_disagrees');
  assert.strictEqual(one(ours, ref).cause, 'feed_missing');
});

const pools = Array.from({ length: 60 }, (_, i) => aave('p' + i, '0x' + i, 1000 * (i + 1), 2)).concat([vault('lonely', 'NOPE', 5000)]);
const run = extra => rc.buildRun(Object.assign({
  pools, references: pools.slice(0, 60).map((p, i) => refA('0x' + i, p.tvlUsd * (i < 30 ? 1 : 2), 2)), feed: pools, unavailable: ['lido'],
  snapshotId: 'sha256:aa', snapshotAsOf: '2026-12-28T02:00:00Z', now: new Date('2026-12-28T05:00:00Z'), size: 25
}, extra));
test('the same week and snapshot give the same sample; another snapshot does not', () => {
  const ids = r => r.results.map(x => x.pool).join();
  assert.strictEqual(ids(run({})), ids(run({ pools: pools.slice().reverse() })));
  assert.notStrictEqual(ids(run({})), ids(run({ snapshotId: 'sha256:bb' })));
});
test('a run reports its misses, its coverage and any source that was down', () => {
  const r = run({ size: 1000 });
  assert.strictEqual(r.checked, 60);
  assert.strictEqual(r.misses, 30);
  assert.deepStrictEqual([r.coverage.checkablePools, r.coverage.allPools], [60, 61]);
  assert.deepStrictEqual(r.unavailableSources, ['lido']);
});
test('ISO weeks across the new year', () => {
  assert.strictEqual(rc.isoWeek(new Date('2026-12-29T12:00:00Z')), '2026-W53');
  assert.strictEqual(rc.isoWeek(new Date('2027-01-03T23:00:00Z')), '2026-W53');
  assert.strictEqual(rc.isoWeek(new Date('2027-01-04T00:00:00Z')), '2027-W01');
});
