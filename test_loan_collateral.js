/* test_loan_collateral.js — generate-loan-collateral.js. Offline.
   Run: node test_loan_collateral.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { computeShares, TOKENS } = require('./generate-loan-collateral.js');

function test(name, fn) {
  try { fn(); console.log('  ✓ ' + name); }
  catch (err) { console.error('  ✗ ' + name + '\n    ' + err.message); process.exitCode = 1; }
}
const market = (chain, address, coll, borrow, apy) => ({
  chain: { id: chain }, collateralAsset: { address }, state: { collateralAssetsUsd: coll, borrowAssetsUsd: borrow, borrowApy: apy }
});
const tokens = [{ token: 'aUSD', project: 'a', collateral: ['1:0xaa', '8453:0xbb'], pools: ['p1', 'p2'] }];
const pools = [{ pool: 'p1', tvlUsd: 150 }, { pool: 'p2', tvlUsd: 50 }];

test('sums every chain over all of the token\'s pools, ignoring address case', () => {
  const r = computeShares(tokens, pools, [market(1, '0xAA', 60, 30, 0.04), market(8453, '0xbb', 40, 10, 0.08)]);
  assert.deepStrictEqual(r.p1, { token: 'aUSD', sharePct: 50, collateralUsd: 100, borrowedUsd: 40, borrowApyPct: 5 });
  assert.deepStrictEqual(r.p2, r.p1);
});
test('the same address on another chain, or another token, does not count', () => {
  assert.strictEqual(computeShares(tokens, pools, [market(10, '0xaa', 60, 30, 0.04), market(1, '0xcc', 60, 30, 0.04)]).p1.sharePct, 0);
});
test('more collateral than the token has TVL publishes nothing', () => {
  assert.deepStrictEqual(computeShares(tokens, pools, [market(1, '0xaa', 201, 1, 0.04)]), {});
});
test('the token list has unique pools and lower-case chain:address entries', () => {
  const ids = TOKENS.flatMap(t => t.pools);
  assert.strictEqual(new Set(ids).size, ids.length);
  TOKENS.forEach(t => {
    assert.ok(t.pools.length && t.collateral.length, t.token);
    t.collateral.forEach(c => assert.match(c, /^\d+:0x[0-9a-f]{40}$/));
  });
});
test('a failed run removes the old file and exits non-zero', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loan-'));
  const f = n => path.join(dir, n);
  fs.writeFileSync(f('s.json'), JSON.stringify({ pools: [] }));
  fs.writeFileSync(f('m.json'), '[]');
  fs.writeFileSync(f('out.json'), 'old');
  const r = spawnSync(process.execPath, ['generate-loan-collateral.js', '--snapshot', f('s.json'), '--markets', f('m.json'), '--out', f('out.json')], { cwd: __dirname });
  assert.strictEqual(r.status, 1);
  assert.ok(!fs.existsSync(f('out.json')));
  fs.rmSync(dir, { recursive: true });
});

test('a missing file does not stop the publish, a present one is copied', () => {
  // The copy loop from "Assemble site tree" in sitemap-update.yml, on this one entry.
  const lines = fs.readFileSync(path.join(__dirname, 'scripts', 'site-outputs.txt'), 'utf8').split('\n')
    .filter(l => l.startsWith('data/loan-collateral'));
  assert.strictEqual(lines.length, 1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-'));
  fs.mkdirSync(path.join(dir, 'data'));
  const copy = () => spawnSync('bash', ['-e', '-o', 'pipefail', '-c',
    'shopt -s nullglob; for p in ' + lines[0] + '; do mkdir -p out/data; rsync -a "$p" out/data/; done'], { cwd: dir });
  assert.strictEqual(copy().status, 0);
  fs.writeFileSync(path.join(dir, 'data', 'loan-collateral.json'), '{}');
  assert.strictEqual(copy().status, 0);
  assert.ok(fs.existsSync(path.join(dir, 'out/data/loan-collateral.json')));
  fs.rmSync(dir, { recursive: true });
});
