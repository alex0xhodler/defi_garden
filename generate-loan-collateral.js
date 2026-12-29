#!/usr/bin/env node
/* generate-loan-collateral.js — how much of a yield token is locked as loan
 * collateral on Morpho, written to data/loan-collateral.json.
 *
 * WHY: deposits can be borrowed against and deposited again. On 2026-12-29 about
 * 76% of Maple's syrupUSDG was Morpho collateral with ~$235M borrowed against it.
 * Such positions tend to leave together when borrowing costs more than the yield.
 * We report the share only. How much of the borrowed money went back into the
 * same pool is not knowable from this data.
 *
 * config/loan-collateral-tokens.json lists each token by contract address and the
 * pools that ISSUE it. It is maintained by hand on purpose: unrelated tokens share
 * symbols (two are called USD3), and a lending market that merely accepts a token
 * must not be listed. Share = collateral on all listed markets, all chains /
 * TVL of all the token's pools, so it is the same number for each of them.
 *
 * Covers Morpho's listed markets only. Other lenders are not counted, so the real
 * share can be higher. On any failure the file is removed: no number beats an old
 * one.
 *
 * Usage: node generate-loan-collateral.js [--snapshot f] [--markets f] [--out f] */
'use strict';

const fs = require('fs');
const path = require('path');

const TOKENS = require('./config/loan-collateral-tokens.json');
const API = 'https://api.morpho.org/graphql';
const PAGE = 1000;

const usd = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

function computeShares(tokens, pools, markets) {
  const tvl = new Map(pools.map(p => [p.pool, usd(p.tvlUsd)]));
  const out = {};
  tokens.forEach(({ token, collateral, pools: ids }) => {
    const addresses = new Set(collateral);
    const mine = markets.filter(m => m.collateralAsset && m.state &&
      addresses.has(`${m.chain.id}:${m.collateralAsset.address.toLowerCase()}`));
    const sum = field => mine.reduce((s, m) => s + usd(m.state[field]), 0);
    const collateralUsd = sum('collateralAssetsUsd');
    const borrowedUsd = sum('borrowAssetsUsd');
    const poolTvl = ids.reduce((s, id) => s + (tvl.get(id) || 0), 0);
    const share = poolTvl > 0 ? collateralUsd / poolTvl * 100 : null;
    // Over 100% means the two sources disagree about the token's size: say nothing.
    if (share === null || share > 100) return;
    const interest = mine.reduce((s, m) => s + usd(m.state.borrowAssetsUsd) * usd(m.state.borrowApy), 0);
    ids.filter(id => tvl.has(id)).forEach(id => {
      out[id] = {
        token,
        sharePct: Math.round(share * 10) / 10,
        collateralUsd: Math.round(collateralUsd),
        borrowedUsd: Math.round(borrowedUsd),
        borrowApyPct: borrowedUsd > 0 ? Math.round(interest / borrowedUsd * 10000) / 100 : null
      };
    });
  });
  return out;
}

async function fetchMarkets() {
  const all = [];
  for (let skip = 0; ; skip += PAGE) {
    const query = `{ markets(first:${PAGE}, skip:${skip}, where:{listed:true}) { items {
      chain{id} collateralAsset{address} state{collateralAssetsUsd borrowAssetsUsd borrowApy} } } }`;
    const res = await fetch(API, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query }), signal: AbortSignal.timeout(60000)
    });
    const body = await res.json();
    if (!res.ok || !body.data || body.errors) throw new Error(`Morpho API: HTTP ${res.status}`);
    all.push(...body.data.markets.items);
    if (body.data.markets.items.length < PAGE) return all;
  }
}

async function main(argv) {
  const arg = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
  const out = arg('--out', path.join(__dirname, 'data', 'loan-collateral.json'));
  try {
    const snapshot = JSON.parse(fs.readFileSync(arg('--snapshot', path.join(__dirname, 'data', 'pools-snapshot.json')), 'utf8'));
    const markets = arg('--markets') ? JSON.parse(fs.readFileSync(arg('--markets'), 'utf8')) : await fetchMarkets();
    const pools = computeShares(TOKENS, snapshot.pools, markets);
    if (Object.keys(pools).length === 0) throw new Error('no pool matched');
    fs.writeFileSync(out, JSON.stringify({ schemaVersion: 1, generatedAt: new Date().toISOString(), source: 'Morpho listed markets', pools }));
    console.log(`Loan collateral: ${Object.keys(pools).length} pools`);
  } catch (e) {
    fs.rmSync(out, { force: true });
    throw e;
  }
}

module.exports = { computeShares, TOKENS };
if (require.main === module) main(process.argv.slice(2)).catch(e => { console.error('❌', e.message); process.exit(1); });
