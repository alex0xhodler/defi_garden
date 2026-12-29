/* tvl-ceiling.js — the TVL ceiling rail: is a project's pool TVL possible?
 *
 * WHY: the $100K floor and the 1000% APY cap both miss a feed that reports far
 * too MUCH TVL. On 2026-12-28 DefiLlama's /pools feed listed DeDust (TON) pools
 * at ~$594B in total while its own /protocols feed put the whole protocol near
 * $3M. Those pools cleared both rails, sorted first in every TVL-ordered list,
 * and tripled the TVL-weighted blended rate behind forever_number.
 *
 * RULE: add up a project's pools and compare the sum with the protocol's own
 * total from /protocols, counting borrowed, staked and pool2 funds (lending
 * pools report supply, while protocol TVL excludes what is borrowed).
 *   ratio >= BLOCK_RATIO -> every pool of the project is dropped
 *   ratio >= FLAG_RATIO  -> kept, and reported as unconfirmed
 * A missing or $0 protocol total means UNKNOWN, never "fake": DefiLlama lists
 * tokenized funds (BlackRock BUIDL, Franklin Templeton, ...) at $0 there.
 *
 * PURE: no network, no fs, no clock. generate-pools-snapshot.js applies it at
 * build time and publishes the verdict in data/pools-snapshot-meta.json.
 */
'use strict';

const BLOCK_RATIO = 100;
const FLAG_RATIO = 10;
const REFERENCE_PARTS = ['borrowed', 'staking', 'pool2'];

function positive(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Everything DefiLlama says the protocol holds, in USD. 0 = unknown. */
function protocolTotalUsd(protocol) {
  if (!protocol) return 0;
  const parts = protocol.chainTvls || {};
  return REFERENCE_PARTS.reduce((sum, key) => sum + positive(parts[key]), positive(protocol.tvl));
}

/** @returns {{blocked: object[], flagged: object[], unknownProjects: number}} */
function checkTvl(pools, protocols) {
  const totals = new Map();
  (protocols || []).forEach(p => { if (p && p.slug) totals.set(p.slug, protocolTotalUsd(p)); });

  const projects = new Map();
  (pools || []).forEach(p => {
    if (!p || !p.project) return;
    const row = projects.get(p.project) || { sum: 0, pools: 0 };
    row.sum += positive(p.tvlUsd);
    row.pools += 1;
    projects.set(p.project, row);
  });

  const out = { blocked: [], flagged: [], unknownProjects: 0 };
  projects.forEach((row, project) => {
    const total = totals.get(project) || 0;
    if (total <= 0) { out.unknownProjects += 1; return; }
    const ratio = row.sum / total;
    if (ratio < FLAG_RATIO) return;
    (ratio >= BLOCK_RATIO ? out.blocked : out.flagged).push({
      project,
      pools: row.pools,
      poolTvlUsd: Math.round(row.sum),
      protocolTvlUsd: Math.round(total),
      ratio: Math.round(ratio * 10) / 10
    });
  });
  const worstFirst = (a, b) => b.ratio - a.ratio || a.project.localeCompare(b.project);
  out.blocked.sort(worstFirst);
  out.flagged.sort(worstFirst);
  return out;
}

function dropBlocked(pools, check) {
  const blocked = new Set(((check && check.blocked) || []).map(b => b.project));
  return blocked.size === 0 ? pools : pools.filter(p => !(p && blocked.has(p.project)));
}

module.exports = { BLOCK_RATIO, FLAG_RATIO, protocolTotalUsd, checkTvl, dropBlocked };
