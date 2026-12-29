/* check-allocation.js — allow/deny for one planned deposit, against DeFi
 * Garden's rails and the caller's own limits. PURE: the snapshot and the clock
 * come in as arguments.
 *
 * It fails closed. A pool we do not have, stale data, TVL we cannot confirm or
 * a position we cannot place all deny, and a misspelled limit is an error, so a
 * limit is never skipped silently. The answer is advice: nothing here can stop
 * a transaction, the wallet has to enforce it. */
'use strict';

const MAX_SNAPSHOT_AGE_HOURS = 48;
const LIMITS = {
  max_per_pool_usd: 'Most USD the caller will hold in this pool, existing position included',
  max_per_protocol_usd: 'Most USD the caller will hold across one protocol, existing positions included',
  min_tvl_usd: "Smallest pool TVL the caller accepts (DeFi Garden's $100K floor always applies)",
  max_share_of_pool_pct: "Largest share of the pool's TVL, after the deposit, the caller will own",
  max_loan_collateral_pct: 'Largest share of the pool\'s token that may be locked as loan collateral on Morpho. Denies pools where we do not measure it'
};
const NOT_CHECKED = [
  'smart-contract, oracle, governance and bridge risk',
  'whether the pool accepts deposits or pays withdrawals right now',
  'changes since as_of (the data is a daily snapshot)'
];

const INPUT_SCHEMA = {
  type: 'object',
  properties: {
    pool_id: { type: 'string', description: 'DefiLlama pool UUID of the planned deposit' },
    amount_usd: { type: 'number', description: 'Planned deposit in USD, greater than 0' },
    limits: {
      type: 'object',
      description: "The caller's own limits. At least one is required; unknown keys are rejected.",
      properties: Object.fromEntries(Object.entries(LIMITS).map(([k, description]) => [k, { type: 'number', description }])),
      additionalProperties: false
    },
    positions: {
      type: 'array',
      description: 'Deposits already held. Omit only if there are none.',
      items: {
        type: 'object',
        properties: { pool_id: { type: 'string' }, amount_usd: { type: 'number' } },
        required: ['pool_id', 'amount_usd']
      }
    },
    allow_restricted: { type: 'boolean', description: 'Set true only if the wallet is cleared for KYC / accredited-only pools (default false)' }
  },
  required: ['pool_id', 'amount_usd', 'limits']
};

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isPositive = v => typeof v === 'number' && Number.isFinite(v) && v > 0;
const idOf = v => (typeof v === 'string' ? v.trim().toLowerCase() : '');

/** First problem with the arguments, or null. */
function findInvalid(args) {
  if (!idOf(args.pool_id)) return '"pool_id" must be a pool UUID string.';
  if (!isPositive(args.amount_usd)) return '"amount_usd" must be a number greater than 0.';
  if (!isObject(args.limits) || Object.keys(args.limits).length === 0) {
    return `"limits" needs at least one of: ${Object.keys(LIMITS).join(', ')}.`;
  }
  for (const [key, value] of Object.entries(args.limits)) {
    if (!Object.prototype.hasOwnProperty.call(LIMITS, key)) return `Unknown limit "${key}". Use: ${Object.keys(LIMITS).join(', ')}.`;
    if (!isPositive(value)) return `Limit "${key}" must be a number greater than 0.`;
  }
  if (args.positions !== undefined) {
    if (!Array.isArray(args.positions)) return '"positions" must be an array.';
    if (!args.positions.every(p => isObject(p) && idOf(p.pool_id) && isPositive(p.amount_usd))) {
      return 'Every position needs a "pool_id" string and an "amount_usd" greater than 0.';
    }
  }
  if (args.allow_restricted !== undefined && typeof args.allow_restricted !== 'boolean') {
    return '"allow_restricted" must be true or false.';
  }
  return null;
}

/** ctx: { pools, asOf, nowMs, rails: {min_tvl_usd, apy_sanity_limit_percent},
 *         totalApyOf(pool), isRestricted(pool), isUnconfirmed(pool),
 *         loanCollateralPct(pool) -> number, or null when not measured } */
function checkAllocation(args, ctx) {
  const invalid = findInvalid(args);
  if (invalid) return { error: 'invalid_argument', message: invalid };

  const checks = [];
  const add = (rule, source, pass, actual, limit, reason) =>
    checks.push(Object.assign({ rule, source, pass, actual, limit }, pass ? {} : { reason }));
  const finish = pool => {
    const reasons = checks.filter(c => !c.pass).map(c => c.reason);
    return {
      decision: reasons.length ? 'deny' : 'allow',
      reasons,
      checks,
      pool,
      amount_usd: args.amount_usd,
      not_checked: NOT_CHECKED,
      enforcement: 'Advisory. DeFi Garden cannot block a transaction; enforce this answer in the wallet or contract.'
    };
  };

  const ageHours = (ctx.nowMs - Date.parse(ctx.asOf)) / 3600000;
  const fresh = ageHours >= 0 && ageHours <= MAX_SNAPSHOT_AGE_HOURS;
  add('data_age_hours', 'rail', fresh, Number.isFinite(ageHours) ? Math.round(ageHours * 10) / 10 : null, MAX_SNAPSHOT_AGE_HOURS,
    `The data snapshot is missing a date or older than ${MAX_SNAPSHOT_AGE_HOURS} hours.`);

  const byId = new Map(ctx.pools.filter(p => p && p.pool).map(p => [idOf(p.pool), p]));
  const id = idOf(args.pool_id);
  const pool = byId.get(id);
  add('pool_known', 'rail', !!pool, !!pool, true,
    'This pool is not in the railed snapshot: below the $100K TVL floor, blocked by the TVL ceiling, or not tracked.');
  if (!pool) return finish(null);

  const { limits } = args;
  const positions = args.positions || [];
  const tvl = Number(pool.tvlUsd) || 0;
  const apy = ctx.totalApyOf(pool);
  const held = rows => rows.reduce((sum, p) => sum + p.amount_usd, 0);
  const inPool = held(positions.filter(p => idOf(p.pool_id) === id)) + args.amount_usd;

  add('min_tvl_usd', 'rail', tvl >= ctx.rails.min_tvl_usd, tvl, ctx.rails.min_tvl_usd, "Pool TVL is below DeFi Garden's floor.");
  add('max_apy_pct', 'rail', apy <= ctx.rails.apy_sanity_limit_percent, apy, ctx.rails.apy_sanity_limit_percent, 'Total APY is above the sanity limit.');
  add('tvl_confirmed', 'rail', !ctx.isUnconfirmed(pool), !ctx.isUnconfirmed(pool), true,
    "The project's pool TVL is 10x or more of the protocol's own total, so it cannot be trusted.");
  const restricted = ctx.isRestricted(pool);
  add('open_access', 'rail', !restricted || args.allow_restricted === true, !restricted, true,
    'This pool is for KYC or accredited users only. Set allow_restricted if the wallet is cleared.');

  if (limits.max_per_pool_usd !== undefined) {
    add('max_per_pool_usd', 'caller', inPool <= limits.max_per_pool_usd, inPool, limits.max_per_pool_usd,
      'The position in this pool would exceed your limit.');
  }
  if (limits.max_per_protocol_usd !== undefined) {
    const placed = positions.map(p => byId.get(idOf(p.pool_id)));
    const complete = placed.every(Boolean);
    const inProtocol = held(positions.filter((p, i) => placed[i] && placed[i].project === pool.project)) + args.amount_usd;
    add('max_per_protocol_usd', 'caller', complete && inProtocol <= limits.max_per_protocol_usd, inProtocol, limits.max_per_protocol_usd,
      complete ? `Your total in ${pool.project} would exceed your limit.`
        : 'At least one existing position is in a pool we do not have, so your protocol total is unknown.');
  }
  if (limits.min_tvl_usd !== undefined) {
    add('min_tvl_usd', 'caller', tvl >= limits.min_tvl_usd, tvl, limits.min_tvl_usd, 'Pool TVL is below your minimum.');
  }
  if (limits.max_share_of_pool_pct !== undefined) {
    // Snapshot TVL is taken to include what the caller already holds.
    const share = inPool / (tvl + args.amount_usd) * 100;
    add('max_share_of_pool_pct', 'caller', share <= limits.max_share_of_pool_pct, Math.round(share * 10000) / 10000, limits.max_share_of_pool_pct,
      'You would own a larger share of the pool than your limit.');
  }
  if (limits.max_loan_collateral_pct !== undefined) {
    const pct = ctx.loanCollateralPct(pool);
    add('max_loan_collateral_pct', 'caller', pct !== null && pct <= limits.max_loan_collateral_pct, pct, limits.max_loan_collateral_pct,
      pct === null ? 'We do not measure loan collateral for this pool.' : 'More of this token is locked as loan collateral than you accept.');
  }
  return finish({ pool_id: pool.pool, project: pool.project, chain: pool.chain, symbol: pool.symbol, tvl_usd: tvl, total_apy: apy });
}

module.exports = { checkAllocation, INPUT_SCHEMA, MAX_SNAPSHOT_AGE_HOURS };
