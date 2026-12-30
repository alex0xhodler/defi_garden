/* test_check_allocation.js — the check_allocation MCP tool and the receipt on
   every tool answer. Offline: synthetic snapshot served through the real handler.

   Run: node test_check_allocation.js */
'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log('  ✓ ' + name); }
  catch (err) { failed++; console.error('  ✗ ' + name + '\n    ' + err.message); process.exitCode = 1; }
}

const mk = (pool, project, tvlUsd, apyBase) => ({ pool, project, tvlUsd, apyBase, apyReward: 0, chain: 'Base', symbol: 'USDC' });
const POOLS = [
  mk('vault-a', 'morpho-blue', 10000000, 5), mk('vault-b', 'morpho-blue', 20000000, 4), mk('lend', 'aave-v3', 50000000, 3),
  mk('hot', 'farm', 5000000, 1500), mk('odd', 'odd-lender', 3000000, 7), mk('buidl', 'blackrock-buidl', 900000000, 4)
];
const hoursAgo = h => new Date(Date.now() - h * 3600000).toISOString();
const realRead = fs.readFileSync;

/** Handler over a synthetic snapshot; `asOf` null = undated snapshot. */
function serve(asOf) {
  const snapshot = JSON.stringify({ generatedAt: asOf, pools: POOLS });
  const files = {
    'pools-snapshot.json': snapshot,
    'pools-snapshot-meta.json': JSON.stringify({ generatedAt: asOf }),
    'tvl-check.json': JSON.stringify({ blocked: [], flagged: [{ project: 'odd-lender' }], unknownProjects: 1 })
  };
  files['loan-collateral.json'] = JSON.stringify({ pools: { 'vault-a': { sharePct: 76 } } });
  const file = path.join(__dirname, 'api', 'mcp.js');
  delete require.cache[file];
  const handler = require(file);
  const call = (name, args) => new Promise(resolve => {
    fs.readFileSync = (p, ...rest) => files[path.basename(String(p))] || realRead(p, ...rest);
    const req = Object.assign(new EventEmitter(), { method: 'POST', headers: {} });
    handler(req, { writeHead() {}, end(t) { fs.readFileSync = realRead; resolve(JSON.parse(JSON.parse(t).result.content[0].text)); } });
    req.emit('data', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }));
    req.emit('end');
  });
  return { call, snapshotId: 'sha256:' + crypto.createHash('sha256').update(snapshot).digest('hex') };
}

async function main() {
  const { call, snapshotId } = serve(hoursAgo(5));
  const check = extra => call('check_allocation', Object.assign({ pool_id: 'vault-a', amount_usd: 500, limits: { max_per_pool_usd: 1000 } }, extra));
  const failedRules = r => r.checks.filter(c => !c.pass).map(c => `${c.source}:${c.rule}`);
  const denies = async (extra, rule) => {
    const r = await check(extra);
    assert.strictEqual(r.decision, 'deny');
    assert.deepStrictEqual(failedRules(r), [rule]);
    assert.strictEqual(r.reasons.length, 1);
    return r;
  };

  console.log("caller's limits");
  await test('inside every limit: allow, with the checks listed', async () => {
    const r = await check({ limits: { max_per_pool_usd: 500, max_per_protocol_usd: 500, min_tvl_usd: 10000000, max_share_of_pool_pct: 1 } });
    assert.strictEqual(r.decision, 'allow');
    assert.deepStrictEqual(r.reasons, []);
    assert.strictEqual(r.checks.filter(c => c.source === 'caller').length, 4);
    assert.match(r.enforcement, /Advisory/);
  });
  await test('an existing position in the pool counts toward the pool limit', async () => {
    const r = await denies({ positions: [{ pool_id: 'VAULT-A', amount_usd: 501 }] }, 'caller:max_per_pool_usd');
    assert.strictEqual(r.checks.find(c => c.rule === 'max_per_pool_usd').actual, 1001);
  });
  await test('sibling pools count toward the protocol limit, other protocols do not', async () => {
    const limits = { max_per_protocol_usd: 1000 };
    await denies({ limits, positions: [{ pool_id: 'vault-b', amount_usd: 501 }] }, 'caller:max_per_protocol_usd');
    assert.strictEqual((await check({ limits, positions: [{ pool_id: 'lend', amount_usd: 9999 }] })).decision, 'allow');
  });
  await test('minimum TVL and share of pool', async () => {
    await denies({ limits: { min_tvl_usd: 10000001 } }, 'caller:min_tvl_usd');
    await denies({ amount_usd: 200000, limits: { max_share_of_pool_pct: 1 } }, 'caller:max_share_of_pool_pct');
  });

  await test('loan collateral limit: over denies, under allows, not measured denies', async () => {
    await denies({ limits: { max_loan_collateral_pct: 50 } }, 'caller:max_loan_collateral_pct');
    assert.strictEqual((await check({ limits: { max_loan_collateral_pct: 80 } })).decision, 'allow');
    const r = await denies({ pool_id: 'vault-b', limits: { max_loan_collateral_pct: 80 } }, 'caller:max_loan_collateral_pct');
    assert.match(r.reasons[0], /do not measure/);
  });

  console.log('fails closed');
  await test('unknown pool', async () => { assert.strictEqual((await denies({ pool_id: 'nope' }, 'rail:pool_known')).pool, null); });
  await test('APY above the sanity limit', () => denies({ pool_id: 'hot' }, 'rail:max_apy_pct'));
  await test('unconfirmed TVL', () => denies({ pool_id: 'odd' }, 'rail:tvl_confirmed'));
  await test('restricted pool, unless the caller says it is cleared', async () => {
    await denies({ pool_id: 'buidl' }, 'rail:open_access');
    assert.strictEqual((await check({ pool_id: 'buidl', allow_restricted: true })).decision, 'allow');
  });
  await test('a position we cannot place makes the protocol total unknown', () =>
    denies({ limits: { max_per_protocol_usd: 100000 }, positions: [{ pool_id: 'gone', amount_usd: 1 }] }, 'caller:max_per_protocol_usd'));
  await test('stale, undated or future-dated data', async () => {
    for (const asOf of [hoursAgo(49), null, hoursAgo(-1)]) {
      const r = await serve(asOf).call('check_allocation', { pool_id: 'vault-a', amount_usd: 1, limits: { max_per_pool_usd: 10 } });
      assert.strictEqual(r.decision, 'deny', String(asOf));
      assert.deepStrictEqual(failedRules(r), ['rail:data_age_hours']);
    }
  });
  await test('bad input is an error, never a decision', async () => {
    const bad = [
      { limits: undefined }, { limits: {} }, { limits: { max_per_pol_usd: 5 } }, { limits: { max_per_pool_usd: '1000' } },
      { limits: { min_tvl_usd: -1 } }, { limits: { constructor: 1 } }, { amount_usd: 0 }, { amount_usd: '500' }, { pool_id: '' },
      { positions: {} }, { positions: [{ pool_id: 'vault-b' }] }, { positions: [{ pool_id: 'vault-b', amount_usd: -900 }] }, { allow_restricted: 'yes' }
    ];
    for (const extra of bad) {
      const r = await check(extra);
      assert.strictEqual(r.error, 'invalid_argument', JSON.stringify(extra));
      assert.ok(!('decision' in r));
    }
  });

  console.log('receipts');
  await test('every tool answer names the snapshot it was read from', async () => {
    const calls = { find_pools: {}, get_pool: { pool_id: 'lend' }, get_pool_score: { pool_id: 'lend' }, forever_number: { monthly: 10 }, explain_rails: {},
      check_allocation: { pool_id: 'lend', amount_usd: 1, limits: { max_per_pool_usd: 5 } } };
    assert.deepStrictEqual(Object.keys(calls).sort(), require('./api/mcp.js').MCP_TOOLS.map(t => t.name).sort());
    for (const [name, args] of Object.entries(calls)) {
      const { receipt } = await call(name, args);
      assert.strictEqual(receipt.snapshot_id, snapshotId, name);
      assert.strictEqual(receipt.pool_history_url, args.pool_id && 'https://yields.llama.fi/chart/lend', name);
    }
  });
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
}
main().catch(e => { console.error(e); process.exit(1); });
