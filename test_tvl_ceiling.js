/* test_tvl_ceiling.js — the TVL ceiling rail (tvl-ceiling.js) end to end:
   rule, snapshot build, MCP answers and the browser live-feed fallbacks.
   Offline. Figures mirror DefiLlama on 2026-12-29, when DeDust's pools summed to
   ~$594B against a ~$3M protocol.

   Run: node test_tvl_ceiling.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { execFileSync } = require('child_process');
const { checkTvl, dropBlocked } = require('./tvl-ceiling.js');
const rails = require('./trust-rails.js');
const planner = require('./planner.js');

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('  ✓ ' + name); }
  catch (err) { failed++; console.error('  ✗ ' + name + '\n    ' + err.message); process.exitCode = 1; }
}

const pool = (id, project, tvlUsd, apyBase, extra) => Object.assign({
  pool: id, chain: 'Ethereum', project, symbol: 'USDC', tvlUsd, apyBase, apyReward: 0,
  apyMean30d: apyBase, exposure: 'single', ilRisk: 'no'
}, extra);
const LP = { chain: 'TON', exposure: 'multi', ilRisk: 'yes' };
const POOLS = [
  pool('fake-big', 'dedust', 46767386434, 0, Object.assign({ symbol: 'GOVNO-GRAM' }, LP)),
  pool('fake-apy', 'dedust', 2013000000, 215.4, Object.assign({ symbol: 'UNIC-DFC' }, LP)),
  pool('fake-small', 'dedust', 150000, 9, Object.assign({ symbol: 'TON-USDT' }, LP)),
  pool('aave', 'aave-v3', 400000000, 4),
  pool('lend', 'busy-lender', 100000000, 5),
  pool('buidl', 'blackrock-buidl', 2500000000, 4),
  pool('new', 'not-listed', 5000000, 6),
  pool('odd', 'odd-lender', 3800000, 7),
  pool('real-lp', 'uniswap-v3', 71000000, 45, { symbol: 'WETH-USDC', exposure: 'multi', ilRisk: 'yes' })
];
const PROTOCOLS = [
  { slug: 'dedust', tvl: 2785779, chainTvls: { TON: 2785779, staking: 474912 } },
  { slug: 'aave-v3', tvl: 13600000000, chainTvls: {} },
  { slug: 'busy-lender', tvl: 500000, chainTvls: { borrowed: 99500000 } },
  { slug: 'blackrock-buidl', tvl: 0, chainTvls: {} },
  { slug: 'odd-lender', tvl: 180000, chainTvls: {} },
  { slug: 'uniswap-v3', tvl: 2000000000, chainTvls: {} }
];
const names = rows => rows.map(r => r.project);

console.log('rule');
const check = checkTvl(POOLS, PROTOCOLS);
test('an impossible project is blocked, with the numbers behind it', () => {
  assert.deepStrictEqual(names(check.blocked), ['dedust']);
  assert.strictEqual(check.blocked[0].pools, 3);
  assert.strictEqual(check.blocked[0].protocolTvlUsd, 3260691);
});
test('10x to 100x is flagged and kept', () => {
  assert.deepStrictEqual(names(check.flagged), ['odd-lender']);
  assert.ok(dropBlocked(POOLS, check).some(p => p.pool === 'odd'));
});
test('a lending market with most supply borrowed out is not flagged', () => {
  assert.ok(!names(check.blocked.concat(check.flagged)).includes('busy-lender'));
});
test('a $0 or missing protocol total is unknown, never blocked', () => {
  assert.strictEqual(check.unknownProjects, 2);
  const kept = dropBlocked(POOLS, check).map(p => p.pool);
  assert.ok(kept.includes('buidl') && kept.includes('new'));
});
test('boundaries: 100x blocks, just under is flagged, just under 10x is clean', () => {
  const at = tvl => checkTvl([pool('x', 'x', tvl, 1)], [{ slug: 'x', tvl: 1000000 }]);
  assert.strictEqual(at(100000000).blocked.length, 1);
  assert.strictEqual(at(99999999).flagged.length, 1);
  assert.strictEqual(at(9999999).flagged.length, 0);
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tvl-ceiling-'));
const file = n => path.join(dir, n);
const read = n => JSON.parse(fs.readFileSync(file(n), 'utf8'));

async function main() {
  console.log('build');
  fs.writeFileSync(file('pools.json'), JSON.stringify({ data: POOLS }));
  fs.writeFileSync(file('protocols.json'), JSON.stringify(PROTOCOLS));
  execFileSync(process.execPath, [path.join(__dirname, 'generate-pools-snapshot.js'), '--fixture', file('pools.json'),
    '--protocols-fixture', file('protocols.json'), '--out', dir, '--seo-out', file('seo.json')], { stdio: 'pipe' });
  test('blocked pools reach neither the snapshot, its slices nor the SEO transient', () => {
    for (const list of [read('pools-snapshot.json').pools, read('seo.json')]) {
      assert.ok(!list.some(p => p.project === 'dedust'));
      assert.ok(list.some(p => p.project === 'blackrock-buidl'));
    }
    assert.ok(!fs.existsSync(path.join(dir, 'pools', 'chain', 'ton.json')));
  });
  test('the verdict has its own published file, clear of the meta file the scoring step rewrites', () => {
    assert.deepStrictEqual(names(read('tvl-check.json').blocked), ['dedust']);
    assert.ok(!('tvlCheck' in read('pools-snapshot-meta.json')));
    assert.match(fs.readFileSync(path.join(__dirname, 'scripts', 'site-outputs.txt'), 'utf8'), /^data\/tvl-check\.json$/m);
  });

  console.log('MCP');
  const realRead = fs.readFileSync;
  fs.readFileSync = function (p, ...rest) {
    const base = path.basename(String(p));
    return realRead.call(this, /^(pools-snapshot(-meta)?|tvl-check)\.json$/.test(base) ? file(base) : p, ...rest);
  };
  const handler = require('./api/mcp.js');
  const call = (name, args) => new Promise(resolve => {
    const req = Object.assign(new EventEmitter(), { method: 'POST', headers: {} });
    handler(req, { writeHead() {}, end: t => resolve(JSON.parse(JSON.parse(t).result.content[0].text)) });
    req.emit('data', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }));
    req.emit('end');
  });
  const found = await call('find_pools', { limit: 100 });
  const forever = await call('forever_number', { monthly: 100 });
  const explained = await call('explain_rails', {});
  const direct = await call('get_pool', { pool_id: 'fake-big' });
  const odd = await call('get_pool', { pool_id: 'odd' });
  fs.readFileSync = realRead;
  test('find_pools leads with a real pool and marks unconfirmed TVL', () => {
    assert.strictEqual(found.pools[0].pool, 'buidl');
    assert.deepStrictEqual(found.pools.filter(p => p.tvlUnconfirmed).map(p => p.pool), ['odd']);
    assert.strictEqual(odd.tvlUnconfirmed, true);
  });
  test('forever_number ignores the blocked TVL', () => {
    const clean = POOLS.filter(p => p.project !== 'dedust');
    const rate = clean.reduce((s, p) => s + p.apyBase * p.tvlUsd, 0) / clean.reduce((s, p) => s + p.tvlUsd, 0);
    assert.strictEqual(forever.apyPct, Number(rate.toFixed(4)));
  });
  test('explain_rails states the rule and names what it blocked', () => {
    assert.match(explained.rails.rules.tvl_ceiling, /100x/);
    assert.deepStrictEqual(names(explained.tvl_check.blocked), ['dedust']);
  });
  test('a blocked pool looked up directly says why it is missing', () => {
    assert.strictEqual(direct.error, 'not_found');
    assert.match(direct.message, /TVL ceiling/);
  });

  console.log('browser live-feed fallback');
  const verdict = read('tvl-check.json');
  test('the degen plan would pick the fake pool without the rail, and not with it', () => {
    const picks = list => planner.curatePools(list, 'degen', 5).map(p => p.project);
    assert.ok(picks(POOLS).includes('dedust'), 'fixture no longer reproduces the defect');
    const safe = picks(rails.dropBlockedProjects(POOLS, verdict));
    assert.strictEqual(safe[0], 'uniswap-v3');
    assert.ok(!safe.includes('dedust'));
  });
  test('a missing or malformed verdict leaves the list unchanged', () => {
    assert.strictEqual(rails.dropBlockedProjects(POOLS, null), POOLS);
    assert.strictEqual(rails.dropBlockedProjects(POOLS, {}), POOLS);
  });
  test('every browser read of the live /pools feed goes through the rail', () => {
    for (const f of ['app.js', 'planner.js', 'landing.js']) {
      const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
      const count = re => (src.match(re) || []).length;
      assert.strictEqual(count(/TRUST_RAILS\.dropBlockedProjects\(/g), count(/LLAMA_ENDPOINTS\.pools\(\)/g), f);
    }
  });

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
}
main().catch(e => { console.error(e); process.exit(1); });
