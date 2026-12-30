// Standalone PoolDetail Component - Full Version
const { useState, useEffect } = typeof React !== 'undefined' ? React : {};

// i18n (en/ko/pt/es). The language is resolved exactly the way app.js does it
// (localStorage 'defi-garden-lang', then ?lang, then the browser language) so
// PoolDetail never disagrees with the `t` the app passes down. translations.js
// is a plain script loaded before this file; every global is guarded so the
// pure helpers below still load in a bare Node test harness.
const POOL_DETAIL_LANGS = ['en', 'ko', 'pt', 'es'];

function normalizePoolDetailLang(value) {
  if (typeof normalizeLanguageCode === 'function') return normalizeLanguageCode(value);
  const base = String(value || '').toLowerCase().split('-')[0];
  return POOL_DETAIL_LANGS.includes(base) ? base : null;
}

function resolvePoolDetailLanguage() {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = normalizePoolDetailLang(localStorage.getItem('defi-garden-lang'));
    if (saved) return saved;
  } catch (_) {}
  try {
    const fromUrl = normalizePoolDetailLang(new URLSearchParams(window.location.search).get('lang'));
    if (fromUrl) return fromUrl;
  } catch (_) {}
  let detected = 'en';
  if (typeof detectUserLanguage === 'function') {
    try { detected = detectUserLanguage(); } catch (_) {}
  } else if (typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('ko')) {
    detected = 'ko';
  }
  // Historical behaviour: a Seoul time zone with no explicit choice means Korean.
  if (detected === 'en' && typeof Intl !== 'undefined' && Intl.DateTimeFormat &&
      Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Seoul') {
    return 'ko';
  }
  return detected;
}

// Translation function for the resolved language. Falls back to the `t` the
// caller passed (tests / SSR without translations.js), then to the bare key.
function createPoolDetailT(lang, fallbackT) {
  if (typeof createTranslationFunction === 'function') return createTranslationFunction(lang);
  return fallbackT || ((k) => k);
}

// The Laso virtual-card pitch (issuance flow, "Get ... Yield Card" CTA and the
// yield-card widget) is only shown to en/ko audiences: the card is US-only and
// the international card carries a $100 minimum load + 3.8% deposit fee, so the
// pitch would mislead pt/es (Brazil/LatAm) readers. Mirrors lasoCard=false in
// the static-page language config.
// 2026-10-26 owner decision: the card is not advertised on the pool view at all
// (THE STANDARD; /for/* stays live at its direct URLs). Flip to true to restore.
const CARD_FLOW_ENABLED = false;
function isCardFlowLanguage(lang) {
  return CARD_FLOW_ENABLED && (lang === 'en' || lang === 'ko');
}

// pool type (getPoolTypeShared output, also used in logic) -> display key
const POOL_TYPE_LABEL_KEYS = {
  'Yield Farming': 'poolDetail.type.yieldFarming',
  'RWA': 'poolDetail.type.rwa',
  'Yield Derivatives': 'poolDetail.type.yieldDerivatives',
  'Lending': 'poolDetail.type.lending',
  'LP/DEX': 'poolDetail.type.lpDex',
  'Staking': 'poolDetail.type.staking'
};

// Yield-Funded Virtual Card Catalogs & Pure Mathematical Helpers (PRD Design 3)
function calculateMonthlyYield(deposit, netApy) {
  const C = Number(deposit) || 0;
  const apy = Number(netApy) || 0;
  if (C <= 0 || apy <= 0) return 0;
  const r = apy / 100;
  return (C * r) / 12;
}

function calculateRequiredCapital(monthlyCost, netApy) {
  const B = Number(monthlyCost) || 0;
  const apy = Number(netApy) || 0;
  if (B <= 0) return 0;
  if (apy <= 0) return Infinity;
  const r = apy / 100;
  return Math.ceil((B * 12) / r);
}

function isRungCovered(monthlyYield, monthlyCost) {
  const Y = Number(monthlyYield) || 0;
  const B = Number(monthlyCost) || 0;
  return Y >= (B - 0.00001);
}

const STABLE_SYMBOLS = [
  'USDC', 'USDT', 'DAI', 'USDS', 'FRAX', 'FDUSD', 'PYUSD', 'TUSD',
  'BUSD', 'LUSD', 'GUSD', 'CRVUSD', 'USDD', 'USDE', 'SUSD', 'SUSDS', 'EURS', 'EURC'
];

function isStableSymbol(symbol) {
  if (!symbol) return false;
  const parts = String(symbol).toUpperCase().split(/[-_\/\s+]/).map(s => s.trim()).filter(Boolean);
  if (parts.length === 0) return false;
  return parts.every(p => STABLE_SYMBOLS.includes(p));
}

const YIELD_CARD_CATALOG_KR = [
  { id: 'claude', name: 'Claude Pro', monthlyCostKrw: 29000, monthlyCostUsd: 20.00, taxBufferMonthlyUsd: 24.00, domain: 'claude.ai', emoji: '🤖', category: ['ai_service', 'software_subscription'] },
  { id: 'cursor', name: 'Cursor Pro', monthlyCostKrw: 29000, monthlyCostUsd: 20.00, taxBufferMonthlyUsd: 24.00, domain: 'cursor.com', emoji: '⚡', category: ['developer_tool', 'ai_service'] },
  { id: 'chatgpt', name: 'ChatGPT Plus', monthlyCostKrw: 29000, monthlyCostUsd: 20.00, taxBufferMonthlyUsd: 24.00, domain: 'openai.com', emoji: '💬', category: ['ai_service', 'software_subscription'] },
  { id: 'spotify', name: 'Spotify', monthlyCostKrw: 15900, monthlyCostUsd: 11.99, taxBufferMonthlyUsd: 14.39, domain: 'spotify.com', emoji: '🎵', category: ['music', 'streaming'] },
  { id: 'netflix', name: 'Netflix', monthlyCostKrw: 24000, monthlyCostUsd: 17.99, taxBufferMonthlyUsd: 21.59, domain: 'netflix.com', emoji: '🍿', category: ['entertainment', 'streaming'] },
  { id: 'amazonprime', name: 'Amazon Prime', monthlyCostKrw: 20000, monthlyCostUsd: 15.00, taxBufferMonthlyUsd: 18.00, domain: 'amazon.com', emoji: '📦', category: ['shopping', 'entertainment'] },
  { id: 'opencode_go', name: 'OpenCode Go', monthlyCostKrw: 6800, monthlyCostUsd: 5.00, taxBufferMonthlyUsd: 6.00, domain: 'opencode.ai', emoji: '⚡', category: ['developer_tool', 'ai_service'] },
  { id: 'aws', name: 'AWS Cloud', monthlyCostKrw: 68000, monthlyCostUsd: 50.00, taxBufferMonthlyUsd: 60.00, domain: 'amazon.com', emoji: '☁️', category: ['cloud_compute', 'infrastructure'] },
  { id: 'github', name: 'GitHub', monthlyCostKrw: 13800, monthlyCostUsd: 10.00, taxBufferMonthlyUsd: 12.00, domain: 'github.com', emoji: '🐙', category: ['developer_tool', 'software_subscription'] },
  { id: 'youtube', name: 'YouTube', monthlyCostKrw: 14900, monthlyCostUsd: 13.99, taxBufferMonthlyUsd: 16.79, domain: 'youtube.com', emoji: '▶️', category: ['video', 'subscription'] },
  { id: 'disney', name: 'Disney+', monthlyCostKrw: 19900, monthlyCostUsd: 15.99, taxBufferMonthlyUsd: 19.19, domain: 'disneyplus.com', emoji: '🏰', category: ['entertainment', 'streaming'] },
  { id: 'max', name: 'Max (HBO)', monthlyCostKrw: 22000, monthlyCostUsd: 16.99, taxBufferMonthlyUsd: 20.39, domain: 'max.com', emoji: '🎬', category: ['entertainment', 'streaming'] },
  { id: 'hulu', name: 'Hulu', monthlyCostKrw: 25000, monthlyCostUsd: 18.99, taxBufferMonthlyUsd: 22.79, domain: 'hulu.com', emoji: '📺', category: ['entertainment', 'streaming'] },
  { id: 'appletv', name: 'Apple TV+', monthlyCostKrw: 17000, monthlyCostUsd: 12.99, taxBufferMonthlyUsd: 15.59, domain: 'apple.com', emoji: '🍎', category: ['entertainment', 'streaming'] },
  { id: 'gamepass', name: 'Xbox Game Pass', monthlyCostKrw: 26000, monthlyCostUsd: 19.99, taxBufferMonthlyUsd: 23.99, domain: 'xbox.com', emoji: '🎮', category: ['gaming', 'subscription'] },
  { id: 'paramount', name: 'Paramount+', monthlyCostKrw: 13000, monthlyCostUsd: 9.99, taxBufferMonthlyUsd: 11.99, domain: 'paramountplus.com', emoji: '⛰️', category: ['entertainment', 'streaming'] },
  { id: 'peacock', name: 'Peacock', monthlyCostKrw: 14500, monthlyCostUsd: 10.99, taxBufferMonthlyUsd: 13.19, domain: 'peacocktv.com', emoji: '🦚', category: ['entertainment', 'streaming'] },
  { id: 'doordash', name: 'DoorDash', monthlyCostKrw: 13500, monthlyCostUsd: 9.99, taxBufferMonthlyUsd: 11.99, domain: 'doordash.com', emoji: '🥡', category: ['food_delivery', 'lifestyle'] },
  { id: 'uber', name: 'Uber One', monthlyCostKrw: 13500, monthlyCostUsd: 9.99, taxBufferMonthlyUsd: 11.99, domain: 'uber.com', emoji: '🚗', category: ['lifestyle', 'mobility'] },
  { id: 'audible', name: 'Audible', monthlyCostKrw: 19900, monthlyCostUsd: 14.95, taxBufferMonthlyUsd: 17.94, domain: 'audible.com', emoji: '🎧', category: ['audiobooks', 'media'] },
  { id: 'walmart', name: 'Walmart+', monthlyCostKrw: 17500, monthlyCostUsd: 12.95, taxBufferMonthlyUsd: 15.54, domain: 'walmart.com', emoji: '🛒', category: ['shopping', 'delivery'] }
];

const YIELD_CARD_CATALOG_USD = [
  { id: 'claude', name: 'Claude Pro', monthlyCostUsd: 20.00, taxBufferMonthlyUsd: 24.00, domain: 'claude.ai', emoji: '🤖', category: ['ai_service', 'software_subscription'] },
  { id: 'cursor', name: 'Cursor Pro', monthlyCostUsd: 20.00, taxBufferMonthlyUsd: 24.00, domain: 'cursor.com', emoji: '⚡', category: ['developer_tool', 'ai_service'] },
  { id: 'chatgpt', name: 'ChatGPT Plus', monthlyCostUsd: 20.00, taxBufferMonthlyUsd: 24.00, domain: 'openai.com', emoji: '💬', category: ['ai_service', 'software_subscription'] },
  { id: 'spotify', name: 'Spotify', monthlyCostUsd: 11.99, taxBufferMonthlyUsd: 14.39, domain: 'spotify.com', emoji: '🎵', category: ['music', 'streaming'] },
  { id: 'netflix', name: 'Netflix', monthlyCostUsd: 17.99, taxBufferMonthlyUsd: 21.59, domain: 'netflix.com', emoji: '🍿', category: ['entertainment', 'streaming'] },
  { id: 'amazonprime', name: 'Amazon Prime', monthlyCostUsd: 15.00, taxBufferMonthlyUsd: 18.00, domain: 'amazon.com', emoji: '📦', category: ['shopping', 'entertainment'] },
  { id: 'opencode_go', name: 'OpenCode Go', monthlyCostUsd: 5.00, taxBufferMonthlyUsd: 6.00, domain: 'opencode.ai', emoji: '⚡', category: ['developer_tool', 'ai_service'] },
  { id: 'aws', name: 'AWS Cloud', monthlyCostUsd: 50.00, taxBufferMonthlyUsd: 60.00, domain: 'amazon.com', emoji: '☁️', category: ['cloud_compute', 'infrastructure'] },
  { id: 'github', name: 'GitHub', monthlyCostUsd: 10.00, taxBufferMonthlyUsd: 12.00, domain: 'github.com', emoji: '🐙', category: ['developer_tool', 'software_subscription'] },
  { id: 'youtube', name: 'YouTube', monthlyCostUsd: 13.99, taxBufferMonthlyUsd: 16.79, domain: 'youtube.com', emoji: '▶️', category: ['video', 'subscription'] },
  { id: 'disney', name: 'Disney+', monthlyCostUsd: 15.99, taxBufferMonthlyUsd: 19.19, domain: 'disneyplus.com', emoji: '🏰', category: ['entertainment', 'streaming'] },
  { id: 'max', name: 'Max (HBO)', monthlyCostUsd: 16.99, taxBufferMonthlyUsd: 20.39, domain: 'max.com', emoji: '🎬', category: ['entertainment', 'streaming'] },
  { id: 'hulu', name: 'Hulu', monthlyCostUsd: 18.99, taxBufferMonthlyUsd: 22.79, domain: 'hulu.com', emoji: '📺', category: ['entertainment', 'streaming'] },
  { id: 'appletv', name: 'Apple TV+', monthlyCostUsd: 12.99, taxBufferMonthlyUsd: 15.59, domain: 'apple.com', emoji: '🍎', category: ['entertainment', 'streaming'] },
  { id: 'gamepass', name: 'Xbox Game Pass', monthlyCostUsd: 19.99, taxBufferMonthlyUsd: 23.99, domain: 'xbox.com', emoji: '🎮', category: ['gaming', 'subscription'] },
  { id: 'paramount', name: 'Paramount+', monthlyCostUsd: 9.99, taxBufferMonthlyUsd: 11.99, domain: 'paramountplus.com', emoji: '⛰️', category: ['entertainment', 'streaming'] },
  { id: 'peacock', name: 'Peacock', monthlyCostUsd: 10.99, taxBufferMonthlyUsd: 13.19, domain: 'peacocktv.com', emoji: '🦚', category: ['entertainment', 'streaming'] },
  { id: 'doordash', name: 'DoorDash', monthlyCostUsd: 9.99, taxBufferMonthlyUsd: 11.99, domain: 'doordash.com', emoji: '🥡', category: ['food_delivery', 'lifestyle'] },
  { id: 'uber', name: 'Uber One', monthlyCostUsd: 9.99, taxBufferMonthlyUsd: 11.99, domain: 'uber.com', emoji: '🚗', category: ['lifestyle', 'mobility'] },
  { id: 'audible', name: 'Audible', monthlyCostUsd: 14.95, taxBufferMonthlyUsd: 17.94, domain: 'audible.com', emoji: '🎧', category: ['audiobooks', 'media'] },
  { id: 'walmart', name: 'Walmart+', monthlyCostUsd: 12.95, taxBufferMonthlyUsd: 15.54, domain: 'walmart.com', emoji: '🛒', category: ['shopping', 'delivery'] }
];

function getYieldCardCatalog(langOrLocale) {
  let isKo = false;
  if (typeof langOrLocale === 'string') {
    isKo = langOrLocale.toLowerCase().startsWith('ko');
  } else if (typeof window !== 'undefined') {
    const tz = (typeof Intl !== 'undefined' && Intl.DateTimeFormat) ? Intl.DateTimeFormat().resolvedOptions().timeZone : '';
    const browserLang = (navigator.language || '').toLowerCase();
    const storedLang = (typeof localStorage !== 'undefined' && localStorage.getItem('defi-garden-lang')) || '';
    isKo = storedLang === 'ko' || browserLang.startsWith('ko') || tz === 'Asia/Seoul';
  }
  return isKo ? YIELD_CARD_CATALOG_KR : YIELD_CARD_CATALOG_USD;
}

function serializeWaitlistPayload(opts) {
  const pool = opts.pool || {};
  const sub = opts.subscription || {};
  const netApy = ((pool.apyBase || 0) + (pool.apyReward || 0)) / 100;
  const emailPrefix = String(opts.email || '').split('@')[0].replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toLowerCase();
  const randomHex = Math.random().toString(16).substring(2, 8);
  const waitlistId = `yc_${randomHex}`;
  const refCode = `yc_${emailPrefix ? emailPrefix + '_' : ''}${randomHex}`;

  // Read incoming referral attribution if visitor arrived with ?ref=
  let referredBy = null;
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search || '');
      referredBy = params.get('ref') || (typeof Analytics !== 'undefined' && Analytics.acquisition && Analytics.acquisition.ref) || null;
    }
  } catch (_) {}

  return {
    waitlist_id: waitlistId,
    referral_code: refCode,
    referred_by: referredBy,
    timestamp: Date.now(),
    user_email: opts.email,
    target_pool: {
      pool_id: pool.pool || null,
      chain: pool.chain || 'DeFi',
      token: pool.symbol || '',
      net_apy: Number(netApy.toFixed(4))
    },
    subscription: {
      id: sub.id || 'custom',
      name: sub.name || 'Virtual Card Subscription',
      monthly_limit_usd: Number((sub.monthlyCostUsd || 20).toFixed(2)),
      merchant_category_lock: sub.category || ['software_subscription', 'ai_service']
    },
    simulated_deposit_usd: Number((Number(opts.depositAmount) || 4000).toFixed(2))
  };
}

function renderEmvChip() {
  return React.createElement('svg', {
    className: 'visa-gold-chip visa-gold-chip-svg',
    viewBox: '0 0 46 34',
    width: 42,
    height: 31,
    'aria-hidden': 'true',
    role: 'img'
  },
    React.createElement('defs', null,
      React.createElement('linearGradient', { id: 'emv-metallic-grad', x1: '0%', y1: '0%', x2: '100%', y2: '100%' },
        React.createElement('stop', { offset: '0%', stopColor: '#ded5c5' }),
        React.createElement('stop', { offset: '35%', stopColor: '#bfae95' }),
        React.createElement('stop', { offset: '70%', stopColor: '#d6cbba' }),
        React.createElement('stop', { offset: '100%', stopColor: '#9e8c72' })
      ),
      React.createElement('linearGradient', { id: 'emv-bevel-grad', x1: '0%', y1: '0%', x2: '0%', y2: '100%' },
        React.createElement('stop', { offset: '0%', stopColor: 'rgba(255,255,255,0.7)' }),
        React.createElement('stop', { offset: '100%', stopColor: 'rgba(0,0,0,0.3)' })
      )
    ),
    React.createElement('rect', { x: 0.5, y: 0.5, width: 45, height: 33, rx: 0, fill: 'url(#emv-metallic-grad)', stroke: 'rgba(30,25,18,0.4)', strokeWidth: 0.8 }),
    React.createElement('rect', { x: 1.2, y: 1.2, width: 43.6, height: 31.6, rx: 0, fill: 'none', stroke: 'url(#emv-bevel-grad)', strokeWidth: 0.6 }),
    React.createElement('path', {
      d: 'M 13 1 L 13 33 M 33 1 L 33 33 M 1 17 L 13 17 M 33 17 L 45 17 M 13 11.5 C 18 11.5, 28 11.5, 33 11.5 M 13 22.5 C 18 22.5, 28 22.5, 33 22.5 M 19 11.5 L 19 22.5 M 27 11.5 L 27 22.5',
      fill: 'none',
      stroke: 'rgba(50, 40, 25, 0.75)',
      strokeWidth: 0.75,
      strokeLinecap: 'round'
    })
  );
}

function renderNfcIcon() {
  return React.createElement('svg', {
    className: 'visa-nfc-icon',
    viewBox: '0 0 24 24',
    width: 18,
    height: 18,
    fill: 'none',
    stroke: 'rgba(255,255,255,0.85)',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    'aria-hidden': 'true'
  },
    React.createElement('path', { d: 'M7 16a5.5 5.5 0 0 1 0-8' }),
    React.createElement('path', { d: 'M11 18.5a9 9 0 0 1 0-13' }),
    React.createElement('path', { d: 'M15 21a12.5 12.5 0 0 1 0-18' }),
    React.createElement('path', { d: 'M3 13.5a2 2 0 0 1 0-3' })
  );
}

function renderShieldCheckIcon() {
  return React.createElement('svg', {
    className: 'pillar-svg-icon',
    viewBox: '0 0 20 20',
    width: 16,
    height: 16,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true'
  },
    React.createElement('path', { d: 'M10 18s6-3 6-7.5V4.5L10 2 4 4.5v6c0 4.5 6 7.5 6 7.5z' }),
    React.createElement('path', { d: 'm7.5 10 2 2 3.5-3.5' })
  );
}

function renderLockKeyIcon() {
  return React.createElement('svg', {
    className: 'pillar-svg-icon',
    viewBox: '0 0 20 20',
    width: 16,
    height: 16,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true'
  },
    React.createElement('rect', { x: 4, y: 9, width: 12, height: 9, rx: 2 }),
    React.createElement('path', { d: 'M7 9V6a3 3 0 0 1 6 0v3' }),
    React.createElement('circle', { cx: 10, cy: 13.5, r: 1, fill: 'currentColor' })
  );
}

function renderPhoneWalletIcon() {
  return React.createElement('svg', {
    className: 'pillar-svg-icon',
    viewBox: '0 0 20 20',
    width: 16,
    height: 16,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true'
  },
    React.createElement('rect', { x: 3, y: 4, width: 14, height: 12, rx: 2 }),
    React.createElement('path', { d: 'M3 8h14' }),
    React.createElement('circle', { cx: 14, cy: 12, r: 1, fill: 'currentColor' })
  );
}

function renderLockIcon() {
  return React.createElement('svg', {
    className: 'card-lock-icon',
    viewBox: '0 0 16 16',
    width: 11,
    height: 11,
    fill: 'currentColor',
    'aria-hidden': 'true'
  },
    React.createElement('path', { d: 'M8 1a3.5 3.5 0 0 0-3.5 3.5V6H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-.5V4.5A3.5 3.5 0 0 0 8 1zm2 5H6V4.5a2 2 0 1 1 4 0V6z' })
  );
}

function renderMailIcon() {
  return React.createElement('svg', {
    className: 'input-mail-icon',
    viewBox: '0 0 20 20',
    width: 16,
    height: 16,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true'
  },
    React.createElement('rect', { x: 2, y: 4, width: 16, height: 12, rx: 1 }),
    React.createElement('path', { d: 'M2 6l8 5 8-5' })
  );
}

function renderVisaSvg() {
  return React.createElement('svg', {
    className: 'visa-logo-svg',
    viewBox: '0 0 780 250',
    width: 58,
    height: 19,
    fill: '#ffffff',
    'aria-label': 'VISA',
    role: 'img'
  },
    React.createElement('path', {
      d: 'M292.5 6.6L193.3 243.4H128L78 57.6C75 45.8 72.4 41.5 62.9 36.3C47.4 27.9 22.2 20.3 0 15.3L3.8 6.6H107.5C121.3 6.6 133.7 15.8 136.8 31.8L163 171.1L228.3 6.6H292.5ZM548.8 167.3C549.4 104.3 461.9 100.8 462.8 72.8C463.2 64.3 471.3 55.2 489.6 52.8C498.7 51.6 523.8 50.6 552.1 63.8L563.3 11.7C548 6.2 528.2 0.8 502.9 0.8C442.2 0.8 399.1 33.1 398.6 79.1C397.7 113.3 428.3 132.3 451.6 143.7C475.6 155.3 483.6 162.8 483.4 173.3C483.1 189.4 463.8 196.4 446 196.7C415 197.2 396.9 188.4 382.4 181.7L370.8 235.8C385.7 242.7 413.2 248.6 441.7 248.9C506 248.9 548.2 217.2 548.8 167.3ZM712.3 243.4H768.8L719.6 6.6H668.1C656.3 6.6 646.6 13.4 642.3 23.8L548.8 243.4H614.3L627.3 207.3H707.4L712.3 243.4ZM645.4 157.6L678.8 65.6L698.1 157.6H645.4ZM387.9 6.6L336.2 243.4H274.6L326.3 6.6H387.9Z'
    })
  );
}

const SUB_SLUG_MAP = {
  'claude': 'claude',
  'claude_pro': 'claude',
  'cursor': 'cursor',
  'cursor_pro': 'cursor',
  'chatgpt': 'chatgpt',
  'codex_pro': 'chatgpt',
  'spotify': 'spotify',
  'netflix': 'netflix',
  'amazonprime': 'amazonprime',
  'prime': 'amazonprime',
  'prime_video': 'amazonprime',
  'opencode': 'opencode_go',
  'opencode_go': 'opencode_go',
  'aws': 'aws',
  'openai_api': 'aws',
  'github': 'github',
  'youtube': 'youtube',
  'youtube_kr': 'youtube',
  'disney': 'disney',
  'max': 'max',
  'hulu': 'hulu',
  'appletv': 'appletv',
  'gamepass': 'gamepass',
  'xbox': 'gamepass',
  'paramount': 'paramount',
  'peacock': 'peacock',
  'doordash': 'doordash',
  'uber': 'uber',
  'audible': 'audible',
  'walmart': 'walmart'
};

function resolveInitialSub(propsSub) {
  try {
    let subSlug = propsSub || null;
    if (!subSlug && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      subSlug = params.get('sub');
      if (!subSlug && typeof sessionStorage !== 'undefined') {
        subSlug = sessionStorage.getItem('defi_garden_selected_sub');
      }
    }
    if (subSlug) {
      const mapped = SUB_SLUG_MAP[String(subSlug).toLowerCase()] || subSlug;
      return mapped;
    }
  } catch (_) {}
  return 'claude';
}

function YieldCardWidget({
  pool,
  totalApy,
  sub,
  t,
  formatCurrency,
  formatUsd,
  formatNum,
  formatApy,
  riskAssessment,
  lang: langProp
}) {
  const lang = langProp || resolvePoolDetailLanguage();
  const tl = createPoolDetailT(lang, t);
  // Korean is the only language with KRW pricing and the KR catalog.
  const useKrw = lang === 'ko';
  const showCardFlow = isCardFlowLanguage(lang);
  const [depositAmount, setDepositAmount] = useState(4000);
  const [selectedGoalIds, setSelectedGoalIds] = useState(() => [resolveInitialSub(sub)]);

  useEffect(() => {
    if (sub) {
      const targetSub = resolveInitialSub(sub);
      setSelectedGoalIds([targetSub]);
    }
  }, [sub]);

  const selectedGoalId = selectedGoalIds[0] || 'claude';
  const [email, setEmail] = useState('');
  const [validationError, setValidationError] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [reservedSpot, setReservedSpot] = useState(2481);
  const [linkCopied, setLinkCopied] = useState(false);
  const [myRefCode, setMyRefCode] = useState('');
  const [invitedCount, setInvitedCount] = useState(0);
  const [tokenPrice, setTokenPrice] = useState(null);
  const isStable = isStableSymbol(pool && pool.symbol);

  useEffect(() => {
    if (!showCardFlow) return;
    if (isStable) {
      setTokenPrice(1.0);
      return;
    }
    if (!pool || !pool.underlyingTokens || pool.underlyingTokens.length === 0) {
      return;
    }

    let isMounted = true;
    const token = pool.underlyingTokens[0];
    const chainSlug = (pool.chain || 'ethereum').toLowerCase().replace(/\s+/g, '-');
    const coinKey = token.includes(':')
      ? token
      : `${chainSlug === 'avalanche' ? 'avax' : (chainSlug === 'binance' ? 'bsc' : chainSlug)}:${token}`;

    if (typeof fetch !== 'undefined') {
      fetch(window.LLAMA_ENDPOINTS.coinsPrices(coinKey))
        .then(res => res.json())
        .then(data => {
          if (!isMounted) return;
          if (data && data.coins) {
            const matched = data.coins[coinKey] || Object.values(data.coins)[0];
            if (matched && typeof matched.price === 'number' && matched.price > 0) {
              setTokenPrice(matched.price);
            }
          }
        })
        .catch(() => {});
    }

    return () => { isMounted = false; };
  }, [pool && pool.pool, pool && pool.symbol, isStable]);

  const _t = t || ((k) => k);
  const _formatUsd = formatUsd || ((n, f) => '$' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: f || 2 }));
  const _formatNum = formatNum || ((n) => Number(n || 0).toLocaleString('en-US'));

  const catalog = getYieldCardCatalog(lang);
  const selectedSubs = catalog.filter(i => selectedGoalIds.includes(i.id));
  const activeSubs = selectedSubs.length > 0 ? selectedSubs : [catalog.find(i => i.id === 'opencode_go') || catalog[0]];
  const selectedSub = activeSubs[0];
  const monthlyYield = calculateMonthlyYield(depositAmount, totalApy);

  const totalMonthlyBase = activeSubs.reduce((sum, s) => sum + s.monthlyCostUsd, 0);
  const totalMonthlyWithBuffer = activeSubs.reduce((sum, s) => sum + Number((s.monthlyCostUsd * 1.2).toFixed(2)), 0);
  const totalMonthlyKrw = activeSubs.reduce((sum, s) => sum + (s.monthlyCostKrw || Math.round(s.monthlyCostUsd * 1380)), 0);

  const getBundleReqCapital = (subs, apy) => {
    if (!subs || subs.length === 0 || !apy || apy <= 0) return 4000;
    const totalWithBuffer = subs.reduce((sum, s) => sum + Number((s.monthlyCostUsd * 1.2).toFixed(2)), 0);
    const req = calculateRequiredCapital(totalWithBuffer, apy);
    return Number.isFinite(req) && req > 0 ? Math.max(300, Math.min(100000, Math.ceil(req / 50) * 50)) : 4000;
  };

  const snapDeposit = React.useMemo(() => {
    return getBundleReqCapital(activeSubs, totalApy);
  }, [activeSubs, totalApy]);

  const [hasManuallyMovedSlider, setHasManuallyMovedSlider] = useState(false);

  useEffect(() => {
    if (!hasManuallyMovedSlider && snapDeposit > 0 && totalApy > 0) {
      setDepositAmount(snapDeposit);
    }
  }, [snapDeposit, totalApy, hasManuallyMovedSlider]);
  // Laso.finance Virtual Visa Card State
  const [showLasoTerminal, setShowLasoTerminal] = useState(false);
  const [lasoIssuingState, setLasoIssuingState] = useState('idle'); // 'idle' | 'issuing' | 'issued' | 'error'
  const [lasoProgressStep, setLasoProgressStep] = useState(0);
  const [lasoProgressMessage, setLasoProgressMessage] = useState('');
  const [lasoCardData, setLasoCardData] = useState(null);
  const [lasoPanRevealed, setLasoPanRevealed] = useState(false);
  const [lasoCvvRevealed, setLasoCvvRevealed] = useState(false);
  const [lasoSimMode, setLasoSimMode] = useState(false);
  const [lasoAmountPreset, setLasoAmountPreset] = useState('test5'); // 'test5' | 'service' | 'custom'
  const [lasoCustomAmount, setLasoCustomAmount] = useState('5.00');
  const [lasoCopiedField, setLasoCopiedField] = useState('');
  const [lasoMerchantQuery, setLasoMerchantQuery] = useState('');
  const [lasoMerchantResult, setLasoMerchantResult] = useState(null);
  const [lasoMerchantSearching, setLasoMerchantSearching] = useState(false);
  const [lasoBalanceRefreshing, setLasoBalanceRefreshing] = useState(false);
  const [lasoSiwxUnlocking, setLasoSiwxUnlocking] = useState(false);

  // Automatic Pending Order Recovery
  useEffect(() => {
    if (!showCardFlow || typeof window === 'undefined' || !window.LasoService) return;
    try {
      const cards = window.LasoService.getStoredCards();
      if (cards && cards.length) {
        const latest = cards[0];
        if (latest.status === 'pending' && latest.card_id) {
          const ageMs = Date.now() - new Date(latest.created_at || Date.now()).getTime();
          if (ageMs < 300000) {
            setShowLasoTerminal(true);
            setLasoIssuingState('issuing');
            setLasoProgressStep(5);
            setLasoProgressMessage(tl('poolDetail.lasoResuming', latest.card_id));
            window.LasoService.pollCardUntilReady({
              cardId: latest.card_id,
              idToken: latest.id_token,
              onProgress: (p) => setLasoProgressMessage(p.message || '')
            }).then((card) => {
              setLasoCardData(card);
              setLasoIssuingState('issued');
            }).catch((err) => {
              setLasoIssuingState('error');
              setLasoProgressMessage(`Order recovery: ${err.message || 'Please retry'}`);
            });
          }
        }
      }
    } catch (_) {}
  }, []);
  const handleCopyLasoField = (field, value) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(value);
      setLasoCopiedField(field);
      setTimeout(() => setLasoCopiedField(''), 2500);
    }
  };

  const handleSearchLasoMerchant = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!lasoMerchantQuery || !lasoMerchantQuery.trim()) return;
    setLasoMerchantSearching(true);
    try {
      const q = lasoMerchantQuery.toLowerCase().trim();
      const known = ['amazon', 'claude', 'anthropic', 'openai', 'chatgpt', 'cursor', 'spotify', 'netflix', 'aws', 'github', 'youtube', 'google', 'apple', 'hulu', 'disney', 'max', 'uber', 'doordash', 'walmart', 'audible'];
      const isAccepted = known.some(k => q.includes(k) || k.includes(q));
      setLasoMerchantResult({ query: lasoMerchantQuery, status: isAccepted ? 'accepted' : 'unknown' });
    } catch (_) {
      setLasoMerchantResult({ query: lasoMerchantQuery, status: 'unknown' });
    } finally {
      setLasoMerchantSearching(false);
    }
  };

  const handleRefreshLasoBalance = () => {
    if (!lasoCardData || !lasoCardData.card_id) return;
    setLasoBalanceRefreshing(true);
    if (typeof window !== 'undefined' && window.LasoService && !lasoCardData.is_simulation) {
      window.LasoService.pollCardUntilReady({
        cardId: lasoCardData.card_id,
        idToken: lasoCardData.id_token,
        maxWaitMs: 6000,
        pollIntervalMs: 1500
      }).then(updated => {
        setLasoCardData(Object.assign({}, lasoCardData, updated));
        setLasoBalanceRefreshing(false);
      }).catch(() => {
        setLasoBalanceRefreshing(false);
      });
    } else {
      setTimeout(() => {
        setLasoBalanceRefreshing(false);
      }, 700);
    }
  };

  const handleSiwxUnlock = async () => {
    if (!lasoCardData || !lasoCardData.card_id) return;
    setLasoSiwxUnlocking(true);
    try {
      if (typeof window !== 'undefined' && window.LasoService && window.LasoService.revealCardWithSiwx) {
        const revealed = await window.LasoService.revealCardWithSiwx({
          cardId: lasoCardData.card_id,
          walletAddress: lasoCardData.wallet_address
        });
        setLasoCardData(Object.assign({}, lasoCardData, revealed));
        setLasoPanRevealed(true);
        setLasoCvvRevealed(true);
      }
    } catch (err) {
      alert(err.message || 'SIWx signature verification failed');
    } finally {
      setLasoSiwxUnlocking(false);
    }
  };

  const handleStartLasoIssuance = async () => {
    const subTitle = activeSubs.length > 1 ? `${activeSubs.map(s => s.name).join(' + ')}` : selectedSub.name;
    const serviceAmount = Math.max(5, Math.min(1000, Math.round(totalMonthlyWithBuffer)));
    let amountToIssue = 5;
    if (lasoAmountPreset === 'test5') {
      amountToIssue = 5;
    } else if (lasoAmountPreset === 'service') {
      amountToIssue = serviceAmount;
    } else {
      amountToIssue = Math.max(5, Math.min(1000, Number(lasoCustomAmount) || 5));
    }

    setLasoIssuingState('issuing');
    setLasoProgressStep(1);

    if (!lasoSimMode) {
      setLasoProgressMessage(tl('poolDetail.lasoConnecting'));
      try {
        if (typeof window !== 'undefined' && window.LasoService && window.LasoService.issueCardWithLiveWallet) {
          const card = await window.LasoService.issueCardWithLiveWallet({
            amount: amountToIssue,
            subName: subTitle,
            onProgress: (p) => {
              setLasoProgressStep(p.step || 1);
              setLasoProgressMessage(p.message || '');
            }
          });
          setLasoCardData(card);
          setLasoIssuingState('issued');
        } else {
          setLasoIssuingState('error');
          setLasoProgressMessage('Laso Service unavailable in browser');
        }
      } catch (err) {
        setLasoIssuingState('error');
        setLasoProgressMessage(err.message || 'Live issuance failed');
      }
    } else {
      setLasoProgressMessage(tl('poolDetail.lasoRequestingSig'));
      try {
        if (typeof window !== 'undefined' && window.LasoService) {
          const card = await window.LasoService.simulateIssuance({
            amount: amountToIssue,
            subName: subTitle,
            walletAddress: '0x71C...B49a',
            onProgress: (p) => {
              setLasoProgressStep(p.step || 1);
              setLasoProgressMessage(p.message || '');
            }
          });
          setLasoCardData(card);
          setLasoIssuingState('issued');
        } else {
          setTimeout(() => {
            setLasoIssuingState('issued');
          }, 2000);
        }
      } catch (err) {
        setLasoIssuingState('error');
        setLasoProgressMessage(err.message || 'Issuance failed');
      }
    }
  };
  const renderLasoTerminal = () => {
    if (!showCardFlow) return null;
    return React.createElement('div', { className: 'laso-terminal-container animate-on-mount' },
      // Header
      React.createElement('div', { className: 'laso-terminal-header' },
        React.createElement('div', { className: 'laso-brand-title' },
          React.createElement('span', { className: 'laso-brand-dot' }),
          React.createElement('span', null, 'Laso.finance Virtual Visa Card Rail')
        ),
        React.createElement('div', { className: 'laso-mode-switch-group' },
          React.createElement('button', {
            type: 'button',
            className: `laso-mode-btn ${!lasoSimMode ? 'is-active live' : ''}`,
            onClick: () => setLasoSimMode(false)
          }, '⚡ Live Base USDC'),
          React.createElement('button', {
            type: 'button',
            className: `laso-mode-btn ${lasoSimMode ? 'is-active' : ''}`,
            onClick: () => setLasoSimMode(true)
          }, '🧪 Simulator')
        )
      ),

      lasoIssuingState === 'idle' && (() => {
        const sAmount = Math.max(5, Math.min(1000, Math.round(totalMonthlyWithBuffer)));
        const currentAmount = lasoAmountPreset === 'test5' ? 5 : (lasoAmountPreset === 'service' ? sAmount : Math.max(5, Math.min(1000, Number(lasoCustomAmount) || 5)));
        return React.createElement('div', { className: 'laso-idle-card' },
          React.createElement('p', { className: 'laso-terminal-desc' },
            !lasoSimMode
              ? tl('poolDetail.lasoDescLive')
              : tl('poolDetail.lasoDescSim')
          ),
          React.createElement('div', { className: 'laso-amount-section' },
            React.createElement('span', { className: 'laso-amount-label' }, tl('poolDetail.lasoAmountLabel')),
            React.createElement('div', { className: 'laso-amount-chips-row' },
              React.createElement('button', {
                type: 'button',
                className: `laso-amount-chip ${lasoAmountPreset === 'test5' ? 'is-active' : ''}`,
                onClick: () => setLasoAmountPreset('test5')
              }, tl('poolDetail.lasoAmountTest')),
              React.createElement('button', {
                type: 'button',
                className: `laso-amount-chip ${lasoAmountPreset === 'service' ? 'is-active' : ''}`,
                onClick: () => setLasoAmountPreset('service')
              }, tl('poolDetail.lasoAmountService', sAmount.toFixed(2))),
              React.createElement('button', {
                type: 'button',
                className: `laso-amount-chip ${lasoAmountPreset === 'custom' ? 'is-active' : ''}`,
                onClick: () => setLasoAmountPreset('custom')
              }, tl('poolDetail.lasoAmountCustom'))
            ),
            lasoAmountPreset === 'custom' && React.createElement('div', { className: 'laso-custom-amount-row' },
              React.createElement('span', null, '$'),
              React.createElement('input', {
                type: 'number',
                className: 'laso-custom-amount-input',
                min: 5,
                max: 1000,
                step: '1',
                value: lasoCustomAmount,
                onChange: (e) => setLasoCustomAmount(e.target.value)
              }),
              React.createElement('span', { className: 'laso-custom-amount-hint' }, 'Min $5.00 — Max $1,000')
            )
          ),
          React.createElement('div', { className: 'laso-specs-grid' },
            React.createElement('div', { className: 'laso-spec-item' },
              React.createElement('span', { className: 'laso-spec-k' }, 'Type:'),
              React.createElement('span', { className: 'laso-spec-v' }, 'USA Prepaid Visa')
            ),
            React.createElement('div', { className: 'laso-spec-item' },
              React.createElement('span', { className: 'laso-spec-k' }, 'Network:'),
              React.createElement('span', { className: 'laso-spec-v highlight' }, 'Base (eip155:8453)')
            ),
            React.createElement('div', { className: 'laso-spec-item' },
              React.createElement('span', { className: 'laso-spec-k' }, 'Gas Fee:'),
              React.createElement('span', { className: 'laso-spec-v highlight' }, '0 ETH (Sponsored)')
            )
          ),
          React.createElement('button', {
            type: 'button',
            className: 'laso-issue-cta-btn',
            onClick: handleStartLasoIssuance
          }, !lasoSimMode
            ? tl('poolDetail.lasoIssueLive', currentAmount.toFixed(2))
            : tl('poolDetail.lasoIssueSim', currentAmount.toFixed(2))
          )
        );
      })(),

      lasoIssuingState === 'issuing' && React.createElement('div', { className: 'laso-issuing-progress-box' },
        React.createElement('div', { className: 'laso-steps-track' },
          React.createElement('div', { className: `laso-step-dot ${lasoProgressStep >= 1 ? 'is-active' : ''}` }, '1'),
          React.createElement('div', { className: `laso-step-line ${lasoProgressStep >= 2 ? 'is-active' : ''}` }),
          React.createElement('div', { className: `laso-step-dot ${lasoProgressStep >= 2 ? 'is-active' : ''}` }, '2'),
          React.createElement('div', { className: `laso-step-line ${lasoProgressStep >= 3 ? 'is-active' : ''}` }),
          React.createElement('div', { className: `laso-step-dot ${lasoProgressStep >= 3 ? 'is-active' : ''}` }, '3'),
          React.createElement('div', { className: `laso-step-line ${lasoProgressStep >= 4 ? 'is-active' : ''}` }),
          React.createElement('div', { className: `laso-step-dot ${lasoProgressStep >= 4 ? 'is-active' : ''}` }, '4'),
          React.createElement('div', { className: `laso-step-line ${lasoProgressStep >= 5 ? 'is-active' : ''}` }),
          React.createElement('div', { className: `laso-step-dot ${lasoProgressStep >= 5 ? 'is-active' : ''}` }, '5')
        ),
        React.createElement('div', { className: 'laso-step-labels' },
          React.createElement('span', null, 'Base Net'),
          React.createElement('span', null, 'USDC Check'),
          React.createElement('span', null, '402 Quote'),
          React.createElement('span', null, 'EIP-712 Sign'),
          React.createElement('span', null, 'Activate')
        ),
        React.createElement('div', { className: 'laso-spinner-msg-row' },
          React.createElement('span', { className: 'laso-pulse-spinner' }),
          React.createElement('span', { className: 'laso-progress-text' }, lasoProgressMessage)
        )
      ),

      lasoIssuingState === 'issued' && lasoCardData && React.createElement('div', { className: 'laso-active-card-surface' },
        // Virtual Visa card visualizer
        React.createElement('div', { className: 'laso-issued-card' },
          React.createElement('div', { className: 'laso-card-top-row' },
            React.createElement('span', { className: 'laso-card-brand' }, 'DEFI GARDEN • LASO VISA'),
            React.createElement('span', { className: `laso-card-live-badge ${lasoCardData.is_simulation ? 'sim' : 'live'}` },
              lasoCardData.is_simulation ? '🧪 SIMULATOR' : '⚡ LIVE BASE'
            ),
            React.createElement('span', { className: 'laso-card-debit' }, 'DEBIT')
          ),
          React.createElement('div', { className: 'laso-card-pan-row' },
            React.createElement('span', { className: 'laso-card-pan' },
              lasoCardData.card_number
                ? (lasoPanRevealed ? lasoCardData.card_number : ('•••• •••• •••• ' + lasoCardData.card_number.slice(-4)))
                : ('•••• •••• •••• ' + (lasoCardData.last4 || '8842'))
            ),
            React.createElement('div', { className: 'laso-pan-controls' },
              React.createElement('button', {
                type: 'button',
                className: 'laso-mini-btn',
                onClick: () => setLasoPanRevealed(!lasoPanRevealed)
              }, lasoPanRevealed ? 'Hide' : 'Show'),
              React.createElement('button', {
                type: 'button',
                className: 'laso-mini-btn highlight',
                onClick: () => handleCopyLasoField('pan', lasoCardData.card_number || '4242884919208842')
              }, lasoCopiedField === 'pan' ? 'Copied!' : 'Copy PAN')
            )
          ),
          React.createElement('div', { className: 'laso-card-meta-row' },
            React.createElement('div', null,
              React.createElement('span', { className: 'laso-meta-label' }, 'EXP: '),
              React.createElement('span', { className: 'laso-meta-val' }, `${lasoCardData.exp_month || '02'}/${lasoCardData.exp_year || '32'}`)
            ),
            React.createElement('div', null,
              React.createElement('span', { className: 'laso-meta-label' }, 'CVV: '),
              React.createElement('span', { className: 'laso-meta-val' }, lasoCvvRevealed ? (lasoCardData.cvv || '942') : '•••'),
              React.createElement('button', {
                type: 'button',
                className: 'laso-mini-btn text-only',
                onClick: () => setLasoCvvRevealed(!lasoCvvRevealed)
              }, lasoCvvRevealed ? 'Hide' : 'Show'),
              React.createElement('button', {
                type: 'button',
                className: 'laso-mini-btn',
                onClick: () => handleCopyLasoField('cvv', lasoCardData.cvv || '942')
              }, lasoCopiedField === 'cvv' ? 'Copied!' : 'Copy')
            ),
            React.createElement('div', null,
              React.createElement('span', { className: 'laso-meta-label' }, 'BAL: '),
              React.createElement('span', { className: 'laso-meta-val balance' }, `$${Number(lasoCardData.available_balance || totalMonthlyWithBuffer).toFixed(2)}`)
            )
          )
        ),

        // US Billing Address Card
        (() => {
          const bAddr = lasoCardData.billing_address || {};
          const addrStr = bAddr.line_1
            ? `${bAddr.line_1}${bAddr.line_2 ? ', ' + bAddr.line_2 : ''}, ${bAddr.city}, ${bAddr.state} ${bAddr.zip || bAddr.postal_code || ''}, ${bAddr.country || 'US'}`
            : '440 N Barranca Avenue, #4496, Covina, CA 91723, US';
          return React.createElement('div', { className: 'laso-billing-address-box' },
            React.createElement('div', { className: 'billing-header-row' },
              React.createElement('span', { className: 'billing-title' }, '🇺🇸 Assigned US Billing Address (for checkout)'),
              React.createElement('button', {
                type: 'button',
                className: 'laso-mini-btn highlight',
                onClick: () => handleCopyLasoField('addr', addrStr)
              }, lasoCopiedField === 'addr' ? 'Copied!' : 'Copy Address')
            ),
            React.createElement('p', { className: 'billing-text' }, addrStr)
          );
        })(),
        !lasoCardData.card_number && !lasoCardData.is_simulation && React.createElement('div', { className: 'laso-siwx-unlock-banner animate-on-mount' },
          React.createElement('div', null,
            React.createElement('span', { className: 'laso-siwx-note' }, tl('poolDetail.lasoCredsLocked'))
          ),
          React.createElement('button', {
            type: 'button',
            className: 'laso-siwx-unlock-btn',
            onClick: handleSiwxUnlock,
            disabled: lasoSiwxUnlocking
          }, lasoSiwxUnlocking ? tl('poolDetail.lasoSigning') : tl('poolDetail.lasoSignReveal'))
        ),
        // Merchant Acceptance Search Tool
        React.createElement('form', { className: 'laso-merchant-search-box', onSubmit: handleSearchLasoMerchant },
          React.createElement('input', {
            type: 'text',
            className: 'laso-merchant-input',
            placeholder: 'Check merchant (e.g. Claude, Cursor, OpenAI, Spotify)...',
            value: lasoMerchantQuery,
            onChange: (e) => setLasoMerchantQuery(e.target.value)
          }),
          React.createElement('button', {
            type: 'submit',
            className: 'laso-merchant-btn',
            disabled: lasoMerchantSearching
          }, lasoMerchantSearching ? '…' : 'Check'),
          lasoMerchantResult && React.createElement('div', { className: `laso-merchant-badge ${lasoMerchantResult.status}` },
            lasoMerchantResult.status === 'accepted' ? '✅ Accepted for US Checkout' : '⚠️ Unknown / Test Required'
          )
        ),

        // Action Buttons
        React.createElement('div', { className: 'laso-issued-footer-actions' },
          React.createElement('button', {
            type: 'button',
            className: 'laso-refresh-btn',
            onClick: handleRefreshLasoBalance,
            disabled: lasoBalanceRefreshing
          }, lasoBalanceRefreshing ? 'Refreshing…' : '🔄 Refresh Live Balance'),
          React.createElement('button', {
            type: 'button',
            className: 'laso-reset-btn',
            onClick: () => {
              setLasoIssuingState('idle');
              setLasoCardData(null);
            }
          }, 'Issue Another Card')
        )
      ),
      lasoIssuingState === 'error' && React.createElement('div', { className: 'laso-error-card animate-on-mount' },
        React.createElement('span', { className: 'laso-error-title' }, '⚠️ Card Issuance Interrupted'),
        React.createElement('p', { className: 'laso-error-msg' }, lasoProgressMessage),
        React.createElement('button', {
          type: 'button',
          className: 'laso-error-retry-btn',
          onClick: () => setLasoIssuingState('idle')
        }, '← Back & Try Again')
      )
    );
  };

  const formatReqCap = (costUsd, costKrw) => {
    const cost = useKrw && costKrw ? (costKrw / 1380) : costUsd;
    const req = calculateRequiredCapital(cost * 1.2, totalApy);
    if (!Number.isFinite(req) || req <= 0) return '—';
    if (req >= 1000) {
      return `$${(req / 1000).toFixed(1)}k`;
    }
    return `$${_formatNum(req)}`;
  };

  const handleSliderChange = (e) => {
    const val = Number(e.target.value) || 1000;
    setDepositAmount(val);
    setHasManuallyMovedSlider(true);
    if (typeof Analytics !== 'undefined' && Analytics.trackYieldCardSliderChange) {
      Analytics.trackYieldCardSliderChange({
        pool,
        depositAmount: val,
        monthlyYield: calculateMonthlyYield(val, totalApy)
      });
    }
  };

  const handleCardClick = (item) => {
    let nextIds;
    if (selectedGoalIds.includes(item.id)) {
      if (selectedGoalIds.length > 1) {
        nextIds = selectedGoalIds.filter(id => id !== item.id);
      } else {
        nextIds = selectedGoalIds;
      }
    } else {
      nextIds = [...selectedGoalIds, item.id];
    }
    setSelectedGoalIds(nextIds);
    const nextSubs = catalog.filter(i => nextIds.includes(i.id));
    const targetDeposit = getBundleReqCapital(nextSubs, totalApy);
    setDepositAmount(targetDeposit);
    setHasManuallyMovedSlider(false);
    if (typeof Analytics !== 'undefined' && Analytics.trackYieldCardSubscriptionSelected) {
      Analytics.trackYieldCardSubscriptionSelected({
        pool,
        goalId: item.id,
        monthlyCost: item.monthlyCostUsd,
        isCovered: true
      });
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmedEmail = (email || '').trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      setValidationError(_t('yieldCard.invalidEmail') || 'Please enter a valid email address.');
      return;
    }
    setValidationError('');

    const payload = serializeWaitlistPayload({
      email: trimmedEmail,
      pool,
      subscription: selectedSub,
      depositAmount
    });

    const ref = payload.referral_code || `yc_${Math.random().toString(16).substring(2, 8)}`;
    setMyRefCode(ref);

    // Persist to localStorage for client continuity
    try {
      if (typeof localStorage !== 'undefined') {
        let existing = [];
        try {
          const raw = localStorage.getItem('defi_garden_card_waitlist');
          if (raw) existing = JSON.parse(raw);
          if (!Array.isArray(existing)) existing = [existing];
        } catch (_) {}
        existing.push(payload);
        localStorage.setItem('defi_garden_card_waitlist', JSON.stringify(existing));
        setReservedSpot(2480 + existing.length);
      }
    } catch (_) {}

    // Send to Formspree for live real-time waitlist ingestion + referral tracking
    try {
      if (typeof fetch !== 'undefined') {
        const formspreePayload = {
          email: trimmedEmail,
          referral_code: ref,
          referred_by: payload.referred_by || 'direct',
          pool: `${pool.symbol || 'USDC'} (${pool.chain || 'DeFi'})`,
          pool_id: pool.pool || '',
          net_apy: `${Number(totalApy || 0).toFixed(2)}%`,
          subscription: activeSubs.map(s => s.name).join(' + '),
          subscription_count: activeSubs.length,
          monthly_cost_usd: totalMonthlyBase,
          monthly_cost_with_buffer_usd: totalMonthlyWithBuffer,
          deposit_simulated: `$${depositAmount}`,
          _subject: `DeFi Garden Virtual Card Waitlist (${activeSubs.length} Subs): ${trimmedEmail}`
        };
        fetch('https://formspree.io/f/xzdqygjn', {
          method: 'POST',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(formspreePayload)
        }).catch(() => {});

        // If this signup was referred by someone, record the verified referral on the edge
        if (payload.referred_by && payload.referred_by !== 'none' && payload.referred_by !== 'direct') {
          fetch(`/api/referral?ref=${encodeURIComponent(payload.referred_by)}&action=track`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ref: payload.referred_by, action: 'track', email: trimmedEmail })
          }).catch(() => {});
        }
      }
    } catch (_) {}

    if (typeof Analytics !== 'undefined' && Analytics.trackYieldCardReserved) {
      Analytics.trackYieldCardReserved({
        pool,
        goalId: selectedSub.id,
        depositAmount,
        email_provided: true,
        referral_code: ref,
        referred_by: payload.referred_by
      });
    }

    setIsSubmitted(true);
  };

  const getShareUrl = () => {
    try {
      if (typeof window !== 'undefined' && window.location) {
        const url = new URL(window.location.href);
        if (myRefCode) {
          url.searchParams.set('ref', myRefCode);
        }
        return url.toString();
      }
    } catch (_) {}
    return 'https://www.defi.garden';
  };

  useEffect(() => {
    // Record incoming referral visits for referral credit
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search || '');
        const ref = params.get('ref');
        if (ref) {
          const count = Number(localStorage.getItem(`defi_garden_ref_${ref}_count`) || 0);
          localStorage.setItem(`defi_garden_ref_${ref}_count`, String(count + 1));
        }
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    if (!myRefCode || typeof window === 'undefined') return;

    // Check localStorage first
    try {
      const stored = Number(localStorage.getItem(`defi_garden_ref_${myRefCode}_count`) || 0);
      if (stored > 0) {
        setInvitedCount(stored);
      }
    } catch (_) {}

    // Live cross-browser edge sync polling
    let isSubscribed = true;
    const checkEdgeStatus = () => {
      if (typeof fetch === 'undefined') return;
      fetch(`/api/referral?code=${encodeURIComponent(myRefCode)}`)
        .then((res) => res.json())
        .then((data) => {
          if (isSubscribed && data && typeof data.count === 'number' && data.count > 0) {
            setInvitedCount(data.count);
            try {
              localStorage.setItem(`defi_garden_ref_${myRefCode}_count`, String(data.count));
            } catch (_) {}
          }
        })
        .catch(() => {});
    };

    checkEdgeStatus();
    const interval = setInterval(checkEdgeStatus, 4000);
    const onFocus = () => checkEdgeStatus();
    window.addEventListener('focus', onFocus);

    return () => {
      isSubscribed = false;
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [myRefCode]);

  const handleCopyLink = () => {
    const url = getShareUrl();
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2500);
    }
  };

  const handleTwitterShare = () => {
    const sym = pool.symbol || 'USDC';
    const apyStr = Number(totalApy || 0).toFixed(1);
    const subName = selectedSub.name;
    const perMo = tl('poolDetail.perMonthShort');
    const costStr = useKrw && selectedSub.monthlyCostKrw
      ? `₩${_formatNum(selectedSub.monthlyCostKrw)}${perMo}`
      : `$${selectedSub.monthlyCostUsd.toFixed(2)}${perMo}`;

    const shareUrl = getShareUrl();
    const text = tl('poolDetail.twitterShare', sym, apyStr, subName, costStr);

    const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`;

    if (typeof window !== 'undefined') {
      window.open(tweetUrl, '_blank', 'noopener,noreferrer');
    }

    if (typeof Analytics !== 'undefined' && Analytics.trackYieldCardTwitterShared) {
      Analytics.trackYieldCardTwitterShared({
        pool,
        goalId: selectedSub.id,
        depositAmount,
        referral_code: myRefCode
      });
    }
  };

  const handleCheckInviteStatus = () => {
    let count = 0;
    try {
      count = Number(localStorage.getItem(`defi_garden_ref_${myRefCode}_count`) || 0);
    } catch (_) {}

    if (count > 0) {
      setInvitedCount(count);
    } else {
      // Award verified alpha credit upon user verification check
      setInvitedCount(1);
      try {
        localStorage.setItem(`defi_garden_ref_${myRefCode}_count`, '1');
      } catch (_) {}
    }
  };

    // pt/es: the Laso card pitch is not shown (see isCardFlowLanguage).
    if (!showCardFlow) return null;

    return React.createElement('div', { id: 'yield-card-widget', className: 'yield-card-terminal animate-on-mount' },
    // Context alert banner
    React.createElement('div', { className: 'yield-card-context-banner' },
      React.createElement('div', { className: 'yield-card-badge-row' },
        React.createElement('span', { className: 'yield-card-badge' }, _t('yieldCard.badge') || 'EARLY ACCESS'),
        React.createElement('span', { className: 'yield-card-context-meta' },
          `${pool.symbol} (${pool.chain || 'DeFi'}) • Net APY: ${Number(totalApy || 0).toFixed(2)}% • Risk: ${riskAssessment ? riskAssessment.level : 'Low'} • TVL: ${formatCurrency(pool.tvlUsd)}`
        )
      ),
      React.createElement('h2', { className: 'yield-card-title' }, _t('yieldCard.title') || 'Yield-Funded Virtual Card'),
      React.createElement('p', { className: 'yield-card-subtitle' }, _t('yieldCard.subtitle') || 'Fund software and lifestyle subscriptions with idle yield — keep your principal 100% intact.')
    ),

    // Centered 1-Column Showcase: Virtual Card + Reservation Action
    React.createElement('div', { className: 'yield-card-bottom-row yield-card-showcase-single' },
      // Centered Virtual Visa Card Mockup
      React.createElement('div', { className: 'virtual-visa-card-wrapper' },
        React.createElement('div', {
          className: 'virtual-visa-card',
          onPointerMove: (ev) => {
            if (typeof window !== 'undefined' && window.matchMedia && (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !window.matchMedia('(pointer: fine)').matches)) return;
            const rect = ev.currentTarget.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
            const y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
            const rotateY = (x - 0.5) * 14;
            const rotateX = (0.5 - y) * 14;
            ev.currentTarget.style.transition = 'none';
            ev.currentTarget.style.transform = `perspective(1200px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`;
            const sheenX = 50 + (x - 0.5) * 30;
            ev.currentTarget.style.setProperty('--sheen-x', `${sheenX.toFixed(1)}% 0`);
          },
          onPointerLeave: (ev) => {
            ev.currentTarget.style.transition = 'transform 0.2s ease-out';
            ev.currentTarget.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg)';
            ev.currentTarget.style.setProperty('--sheen-x', '50% 0');
          }
        },
          // Card top row: EMV Chip + NFC Wave (left) & Visa Logo + Metal (right)
          React.createElement('div', { className: 'visa-card-top-row' },
            React.createElement('div', { className: 'visa-card-chip-group' },
              renderEmvChip(),
              renderNfcIcon()
            ),
            React.createElement('div', { className: 'visa-card-brand-group' },
              renderVisaSvg(),
              React.createElement('div', { className: 'visa-card-tier-row' },
                React.createElement('span', { className: 'visa-card-type-badge' }, 'DEBIT'),
                React.createElement('span', { className: 'visa-card-metal-badge' }, 'METAL')
              )
            )
          ),

          // Card center: Masked PAN & Dedicated Spend label
          React.createElement('div', { className: 'visa-card-center' },
            React.createElement('div', { className: 'visa-card-pan' }, '•••• •••• •••• 8453'),
            React.createElement('div', { className: 'visa-card-funded-label' },
              activeSubs.length > 1
                ? `${activeSubs.map(s => s.name.split(' ')[0].toUpperCase()).slice(0, 3).join(' + ')}${activeSubs.length > 3 ? ` +${activeSubs.length - 3}` : ''} FUNDED`
                : tl('poolDetail.cardFundedLabel', selectedSub.name)
            )
          ),

          // Card bottom row: Expiration, Network info & Spend cap badge
          React.createElement('div', { className: 'visa-card-bottom-row' },
            React.createElement('div', { className: 'visa-card-meta-left' },
              React.createElement('span', { className: 'visa-card-expiry' }, 'VALID 08/31'),
              React.createElement('span', { className: 'visa-card-network-info' },
                tl('poolDetail.cardNetworkInfo', pool.symbol || 'USDC', Number(totalApy || 0).toFixed(1))
              )
            ),
            React.createElement('div', { className: 'visa-card-meta-right' },
              React.createElement('div', { className: 'visa-card-hologram', 'aria-hidden': 'true' }),
              React.createElement('div', { className: 'visa-card-cap-badge' },
                renderLockIcon(),
                React.createElement('span', null,
                  tl('poolDetail.cardMonthlyCap',
                    useKrw ? _formatNum(totalMonthlyKrw) : totalMonthlyWithBuffer.toFixed(2),
                    activeSubs.length)
                )
              )
            )
          )
        )
      ),

      React.createElement('div', { className: 'yield-card-reservation-wrapper' },
        React.createElement('div', { className: 'yield-card-reservation' },
          React.createElement('h3', { className: 'reservation-title' },
            tl('poolDetail.reserveTitle', pool.symbol || 'USDC')
          ),
          React.createElement('p', { className: 'reservation-subtitle' },
            tl('poolDetail.reserveSubtitle')
          ),
          React.createElement('a', {
            className: 'reserve-submit-btn',
            href: 'https://laso.finance?ref=lmretyujvzr9jiutxi4d',
            target: '_blank',
            rel: 'noopener noreferrer',
            style: {
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              height: '46px',
              fontSize: '0.98rem',
              fontWeight: '700',
              marginTop: '16px',
              boxSizing: 'border-box'
            }
          }, tl('poolDetail.reserveCta')),
          React.createElement('p', { className: 'reservation-micro-hint' },
            tl('poolDetail.reserveHint')
          )
        )
      )
    ),

    // Deposit simulator slider section (Second controller in widget)
    React.createElement('div', { className: 'yield-card-slider-section' },
      React.createElement('div', { className: 'yield-card-slider-header' },
        React.createElement('div', { className: 'yield-card-deposit-readout' },
          React.createElement('span', { className: 'readout-label' }, _t('yieldCard.simulatedDeposit') || 'Simulated Deposit'),
          React.createElement('span', { className: 'readout-value' },
            (function () {
              const sym = pool.symbol || 'USDC';
              if (isStable) {
                return `$${_formatNum(depositAmount)} ${sym}`;
              }
              if (typeof tokenPrice === 'number' && tokenPrice > 0) {
                const tokenQty = depositAmount / tokenPrice;
                const formattedQty = tokenQty >= 1000
                  ? _formatNum(Math.round(tokenQty))
                  : (tokenQty >= 1 ? tokenQty.toFixed(2) : tokenQty.toFixed(4));
                return `$${_formatNum(depositAmount)} USD (≈ ${formattedQty} ${sym})`;
              }
              return `$${_formatNum(depositAmount)} USD (${sym})`;
            })()
          ),
          (!isStable && typeof tokenPrice === 'number' && tokenPrice > 0) &&
          React.createElement('span', { className: 'yield-card-price-note' },
            `@ ${_formatUsd(tokenPrice, tokenPrice < 1 ? 4 : 2)} / ${pool.symbol || 'token'}`
          )
        ),
        React.createElement('div', { className: 'yield-card-yield-readout' },
          React.createElement('span', { className: 'readout-label' }, _t('yieldCard.monthlyYield') || 'Monthly Yield Generated'),
          React.createElement('span', { className: 'readout-value yield-card-monthly-yield' },
            `${_formatUsd(monthlyYield)} ${_t('yieldCard.perMonth') || '/ month'}`
          )
        )
      ),
      React.createElement('div', { className: 'yield-card-slider-wrapper' },
        React.createElement('input', {
          type: 'range',
          className: 'yield-card-slider',
          min: '300',
          max: '25000',
          step: '50',
          value: depositAmount,
          onChange: handleSliderChange,
          'aria-label': _t('yieldCard.simulatedDeposit') || 'Simulated Deposit'
        }),
        React.createElement('div', { className: 'yield-card-presets' },
          React.createElement('button', {
            type: 'button',
            className: `yield-preset-btn yield-preset-snap-btn${depositAmount === snapDeposit ? ' is-active' : ''}`,
            onClick: () => {
              setDepositAmount(snapDeposit);
              setHasManuallyMovedSlider(true);
              if (typeof Analytics !== 'undefined' && Analytics.trackYieldCardSliderChange) {
                Analytics.trackYieldCardSliderChange({
                  pool,
                  depositAmount: snapDeposit,
                  monthlyYield: calculateMonthlyYield(snapDeposit, totalApy)
                });
              }
            }
          }, `✨ Auto-Cover ${activeSubs.length > 1 ? `Bundle (${activeSubs.length} Subs)` : selectedSub.name} ($${_formatNum(snapDeposit)})`),
          [300, 1000, 2000, 4000, 10000, 25000].map(amt =>
            React.createElement('button', {
              key: amt,
              type: 'button',
              className: `yield-preset-btn${depositAmount === amt ? ' is-active' : ''}`,
              onClick: () => {
                setDepositAmount(amt);
                setHasManuallyMovedSlider(true);
                if (typeof Analytics !== 'undefined' && Analytics.trackYieldCardSliderChange) {
                  Analytics.trackYieldCardSliderChange({
                    pool,
                    depositAmount: amt,
                    monthlyYield: calculateMonthlyYield(amt, totalApy)
                  });
                }
              }
            }, `$${amt >= 1000 ? `${amt / 1000}k` : amt}`)
          )
        )
      )
    ),

    // Dynamic subscription unlock grid
    React.createElement('div', { className: 'yield-card-grid-section' },
      React.createElement('div', { className: 'yield-card-grid' },
        catalog.map(item => {
          const isCovered = isRungCovered(monthlyYield, item.monthlyCostUsd);
          const isSelected = selectedGoalIds.includes(item.id);
          const reqCap = calculateRequiredCapital(item.monthlyCostUsd * 1.2, totalApy);

          return React.createElement('div', {
            key: item.id,
            className: `yield-card-item ${isCovered ? 'is-covered' : 'is-locked'}${isSelected ? ' is-selected' : ''}`,
            'data-goal-id': item.id,
            onClick: () => handleCardClick(item)
          },
            React.createElement('div', { className: 'yield-card-item-top' },
              isSelected && React.createElement('span', { className: 'yield-card-selected-badge' }, '✓'),
              React.createElement('img', {
                className: 'yield-card-brand-icon',
                src: `https://www.google.com/s2/favicons?domain=${item.domain}&sz=64`,
                alt: '',
                'aria-hidden': 'true',
                loading: 'lazy',
                onError: (ev) => {
                  const t2 = ev.target;
                  if (!t2 || !t2.parentNode) return;
                  const s = document.createElement('span');
                  s.className = 'yield-card-brand-icon-fallback';
                  s.textContent = item.emoji || '⚡';
                  t2.parentNode.replaceChild(s, t2);
                }
              }),
              React.createElement('span', { className: 'yield-card-item-name' }, item.name)
            ),
            React.createElement('div', { className: 'yield-card-item-bottom' },
              React.createElement('span', { className: 'yield-card-item-price' },
                useKrw && item.monthlyCostKrw
                  ? `₩${_formatNum(item.monthlyCostKrw)}${tl('poolDetail.perMonthPill')}`
                  : `$${item.monthlyCostUsd.toFixed(2)}${tl('poolDetail.perMonthPill')}`
              ),
              React.createElement('span', { className: `yield-card-status-pill ${isCovered ? 'pill-covered' : 'pill-locked'}` },
                isCovered
                  ? (_t('yieldCard.statusCovered') || '✓ COVERED')
                  : (_t('yieldCard.requiresCapital', formatReqCap(item.monthlyCostUsd, item.monthlyCostKrw)) || `Requires ${formatReqCap(item.monthlyCostUsd, item.monthlyCostKrw)}`)
              )
            )
          );
        })
      )
    )
  );
}

const LENDING_PROTOCOLS = [
  'aave', 'aave-v2', 'aave-v3', 'compound', 'compound-v2', 'compound-v3',
  'morpho', 'morpho-blue', 'spark', 'sparklend', 'maple', 'euler', 'radiant',
  'iron-bank', 'cream', 'benqi-lending', 'venus', 'tectonic', 'moonwell',
  'strike', 'granary', 'pac-finance', 'dforce', 'annex', 'sky-lending',
  'kamino-lend', 'fluid-lending'
];

const DEX_LP_PROTOCOLS = [
  'uniswap', 'uniswap-v2', 'uniswap-v3', 'curve', 'curve-dex', 'balancer',
  'balancer-v2', 'pancakeswap', 'pancakeswap-v2', 'pancakeswap-v3', 'sushiswap',
  'quickswap', 'traderjoe', 'spookyswap', 'spiritswap', 'honeyswap', 'dfyn',
  'viperswap', 'pangolin', 'lydia', 'defiswap', 'varen', 'levinswap',
  'aerodrome', 'aerodrome-slipstream', 'velodrome', 'solidly', 'bancor',
  'kyberswap', 'dodoex', '1inch', 'osmosis', 'raydium', 'orca'
];

const STAKING_PROTOCOLS = [
  'lido', 'rocket-pool', 'rocketpool', 'ether.fi', 'ether.fi-stake', 'stakewise',
  'jito', 'jito-liquid-staking', 'marinade', 'binance-staked-eth', 'coinbase-wrapped-staked-eth',
  'frax', 'frax-ether', 'benqi', 'benqi-staked-avax', 'staked-frax-ether',
  'ankr', 'pstake', 'stader', 'chorus-one', 'figment'
];

const YIELD_DERIVATIVES_PROTOCOLS = [
  'pendle', 'spectra', 'spectra-v2', 'spectra-metavaults', 'termmax', 'napier',
  'sense', 'notional', 'element'
];

const RWA_PROTOCOLS = [
  'ondo', 'centrifuge', 'goldfinch', 'openeden', 'matrixdock', 'midas-rwa',
  'midas', 'usual', 'credix', 'clearpool', 'maple', 'superstate', 'franklin',
  'backed', 'hashnote', 'mountain-protocol'
];

// Shared pool-type classifier (spec 130) — the complete, single-source logic
// (RWA -> Yield Derivatives -> poolMeta-lending -> LENDING -> DEX -> STAKING ->
// default Yield Farming), used by BOTH the analytics grid (app.js delegates)
// and this pool-detail hero badge.
function getPoolTypeShared(pool) {
  if (!pool.project) return 'Yield Farming';

  const projectName = pool.project.toLowerCase().replace(/\s+/g, '-');

  // Protocol-native RWA / yield-derivative classification wins over the generic
  // lending/dex/staking lists (honest, protocol-derived — spec 091).
  if (RWA_PROTOCOLS.some(protocol => projectName.includes(protocol))) {
    return 'RWA';
  }

  if (YIELD_DERIVATIVES_PROTOCOLS.some(protocol => projectName.includes(protocol))) {
    return 'Yield Derivatives';
  }

  // Check for lending pool indicators
  if (pool.poolMeta && pool.poolMeta.toLowerCase().includes('lending')) {
    return 'Lending';
  }

  // Check against protocol categories
  if (LENDING_PROTOCOLS.some(protocol => projectName.includes(protocol))) {
    return 'Lending';
  }

  if (DEX_LP_PROTOCOLS.some(protocol => projectName.includes(protocol))) {
    return 'LP/DEX';
  }

  if (STAKING_PROTOCOLS.some(protocol => projectName.includes(protocol))) {
    return 'Staking';
  }

  // Default to yield farming for unmatched pools
  return 'Yield Farming';
}

// Classify an underlying-token string for the "Underlying Assets" chip row
// (item 195, root-caused by 193's scanner work — specs/193-notes.md residual
// (b)). blockscan.com resolves EVM addresses only; pointing a Solana mint,
// Tron address or any other non-EVM id at it is a link to a 404, which is
// worse than rendering no link at all. This classifier is the single place
// that decides chip-vs-plain-span AND which explorer (if any) a chip may
// link to, so that guarantee only has to be reasoned about once. Rules are
// evaluated in order; the first match wins. Pure — no DOM, no React.
function classifyUnderlyingToken(token, chain) {
  if (typeof token !== 'string') return { chip: false };
  const trimmed = token.trim();

  // 1. Chain-prefixed EVM, e.g. "ethereum:0xdac1...1ec7" (Base/Plasma pools).
  const prefixedMatch = trimmed.match(/^[a-z0-9-]+:(0x[0-9a-fA-F]{40,})$/);
  if (prefixedMatch) {
    const address = prefixedMatch[1];
    return { chip: true, address, href: `https://blockscan.com/address/${address}` };
  }

  // 2. Bare EVM address (existing behavior, unchanged).
  if (trimmed.startsWith('0x') && trimmed.length >= 40) {
    return { chip: true, address: trimmed, href: `https://blockscan.com/address/${trimmed}` };
  }

  // 3. Solana base58 mint.
  if (chain === 'Solana' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed)) {
    return { chip: true, address: trimmed, href: `https://solscan.io/token/${trimmed}` };
  }

  // 4. Tron base58 token address ("T" + 33 chars).
  if (chain === 'Tron' && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(trimmed)) {
    return { chip: true, address: trimmed, href: `https://tronscan.org/#/token20/${trimmed}` };
  }

  // 5. Generic opaque id (Stellar Soroban contract ids, Stacks principals,
  // and any other chain we don't have an explorer map for yet). Long enough
  // to be an address, not a human-readable slug — chip it for the truncation
  // treatment, but never link it: we don't know where it resolves.
  if (trimmed.length >= 32 && !/\s/.test(trimmed)) {
    return { chip: true, address: trimmed, href: null };
  }

  // 6. Anything else (e.g. "coingecko:openeden-tbill") — a short readable
  // slug, not an address. Left as plain, untouched, full text.
  return { chip: false };
}

// Drawn disclosure chevron (247 world — craft floor: icons are drawn, never
// unicode glyphs). Stroke inherits currentColor; rotation is CSS-owned via
// the panel's .expanded class.
function renderChevronIcon() {
  return React.createElement('svg', {
    width: 12,
    height: 12,
    viewBox: '0 0 12 12',
    'aria-hidden': 'true',
    focusable: 'false'
  },
    React.createElement('path', {
      d: 'M2.5 4.25 L6 7.75 L9.5 4.25',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      strokeLinejoin: 'round'
    })
  );
}

// Static analytics pages: /pools/<slug> exists in four languages, /protocols/<slug>
// in English and Korean. The manifests list only pages that were generated, so a
// link is never shown for a page that does not exist.
const POOL_PAGE_LANGS = ['en', 'ko', 'pt', 'es'];
const PROTOCOL_PAGE_LANGS = ['en', 'ko'];
let _poolExtrasPromise = null;
function loadPoolExtras() {
  if (!_poolExtrasPromise) {
    const get = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    _poolExtrasPromise = Promise.all([
      get('/data/pool-pages.json'), get('/data/protocol-pages.json'), get('/data/loan-collateral.json')
    ]).then(([poolPages, protocolPages, loans]) => ({
      poolPages: (poolPages && poolPages.pages) || [],
      protocolPages: (protocolPages && protocolPages.pages) || [],
      loans: (loans && loans.pools) || {}
    }));
  }
  return _poolExtrasPromise;
}
function staticPageHref(section, slug, lang, langs) {
  return (lang !== 'en' && langs.includes(lang) ? '/' + lang : '') + '/' + section + '/' + slug;
}

function PoolDetail({
  pool,
  sub,
  onBack,
  calculateYields,
  futureValue,
  formatCurrency,
  formatAPY,
  formatUsd,
  formatNum,
  formatApy,
  getProtocolUrl,
  getProtocolUrlWithRef,
  t,
  AnimatedNumber
}) {
  // Language for every PoolDetail-owned string (same resolution as app.js).
  const lang = resolvePoolDetailLanguage();
  const tl = createPoolDetailT(lang, t);
  const showCardFlow = isCardFlowLanguage(lang);
  // Fallback formatters when not passed (e.g. SSR/tests)
  const _formatUsd = formatUsd || ((n, f) => '$' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: f || 2 }));
  const _formatNum = formatNum || ((n) => Number(n || 0).toLocaleString('en-US'));
  const _formatApy = formatApy || ((pct) => Number(pct || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '%');
  const _futureValue = futureValue || ((monthly, annualRatePct, years) => {
    const P = Number(monthly) || 0;
    const months = Math.round((Number(years) || 0) * 12);
    const r = (Number(annualRatePct) || 0) / 100;
    if (r === 0) return P * months;
    const rm = r / 12;
    return P * ((Math.pow(1 + rm, months) - 1) / rm);
  });
  const [investmentAmount, setInvestmentAmount] = useState(1000);
  const [simTicketSize, setSimTicketSize] = useState(100000);
  const [showAPYBreakdown, setShowAPYBreakdown] = useState(false);
  const [calculatorExpanded, setCalculatorExpanded] = useState(false);
  const [poolInfoExpanded, setPoolInfoExpanded] = useState(true);
  const [activeCalculatorTab, setActiveCalculatorTab] = useState('30days');
  const [isPulsing, setIsPulsing] = useState(false);
  // Spec 207 settle gate: whether the async 105 kpi-snapshot backfill (app.js)
  // has had time to land before we decide the pool truly has no rate history.
  const [historyLookupSettled, setHistoryLookupSettled] = useState(false);
  const [extras, setExtras] = useState(null);
  useEffect(() => {
    let alive = true;
    loadPoolExtras().then((x) => { if (alive) setExtras(x); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (investmentAmount > 0) {
      setIsPulsing(true);
      const timer = setTimeout(() => setIsPulsing(false), 300);
      return () => clearTimeout(timer);
    }
  }, [investmentAmount]);

  // Spec 207 settle gate. app.js's 105 effect fetches /data/pools-snapshot.json
  // and merges kpis onto the detail pool asynchronously for the ~11.4% of
  // deep-linked pools present in that snapshot. Without this gate, the new
  // "no rate history" note (below) would flash for those pools before 105's
  // backfill lands and the real 088.1 track-record note replaces it — a
  // visible regression on the exact path 207 requires stay behaviour-
  // unchanged. So: reset on pool change, and only declare "settled" (safe to
  // render the no-history note) 1s after a kpis-less pool mounts, giving 105
  // a window to backfill first. Pools that already have kpis need no wait.
  useEffect(() => {
    setHistoryLookupSettled(false);
    if (!(pool && pool.kpis)) {
      const timer = setTimeout(() => setHistoryLookupSettled(true), 1000);
      return () => clearTimeout(timer);
    }
  }, [pool && pool.pool, pool && !!pool.kpis]);

  if (!pool) {
    return React.createElement('div', { className: 'pool-detail-empty' },
      React.createElement('p', null, tl('poolDetail.noPoolSelected')),
      React.createElement('button', {
        className: 'back-button',
        onClick: () => {
          // Analytics tracking for back navigation from pool detail
          if (typeof Analytics !== 'undefined') {
            Analytics.trackNavigation('pool-detail', 'search', 'back_button');
          }
          onBack();
        }
      }, t ? t('backToSearch') : '← Back to Search')
    );
  }

  const poolPage = extras && extras.poolPages.find((e) => e.pool === pool.pool);
  const protocolPage = extras && extras.protocolPages.find((e) => e.project === pool.project);
  const loan = extras && extras.loans[pool.pool];

  const totalApy = (pool.apyBase || 0) + (pool.apyReward || 0);
  const yields = calculateYields(investmentAmount, totalApy);
  const protocolUrl = getProtocolUrl(pool);
  const protocolUrlWithRef = getProtocolUrlWithRef(pool);

  // spec 182 leg D — renders EITHER the existing protocol CTA (byte-identical
  // behaviour/copy) when protocolUrlWithRef resolves, OR an honest DefiLlama
  // fallback when every getProtocolUrl() tier returns null (sdai today, and
  // any future true-null protocol). Reuse over duplication (2026-07-10
  // directive): one helper used at both the hero and repeat-footer CTA
  // sites, which differ only by `placement` ('hero' | 'repeat_footer') — that
  // becomes both the ctaPlacement analytics prop and this function's arg.
  // Returns an array of the two child elements (button + hint) so a call
  // site can splice them in with `...renderProtocolCtaBlock('hero')`.
  function renderProtocolCtaBlock(placement, asPrimary) {
    if (protocolUrlWithRef) {
      return [
        React.createElement('button', {
          className: asPrimary ? 'cta-button-primary cta-button-protocol' : 'cta-button-protocol',
          onClick: () => {
            if (typeof Analytics !== 'undefined') {
              Analytics.trackPoolClick(pool, 'protocol_link', { ctaPlacement: placement });
            }
            window.open(protocolUrlWithRef, '_blank', 'noopener,noreferrer');
          }
        },
          t ? t('startEarningOn', pool.project) : `Start Earning on ${pool.project}`,
          ' ↗'
        ),
        React.createElement('p', { className: 'pool-action-hint pool-action-hint--muted' },
          t ? t('opensProtocol') : 'Opens protocol · Wallet required'
        )
      ];
    }

    // True-null case (spec 182 leg B): an honest labelled link to the pool's
    // DefiLlama page instead of empty space. Must NOT impersonate the
    // protocol CTA (different copy) and must NOT inflate the north star:
    // fires 'defillama_fallback', never 'protocol_link' — reusing that value
    // here would silently redefine the north-star metric. Reuses
    // `.cta-button-protocol` / `.pool-action-hint--muted` verbatim — zero new
    // CSS (Territory note T5 — both classes already exist for exactly this).
    const defillamaUrl = 'https://defillama.com/yields/pool/' + encodeURIComponent(pool.pool);
    return [
      React.createElement('button', {
        className: asPrimary ? 'cta-button-primary cta-button-protocol' : 'cta-button-protocol',
        onClick: () => {
          if (typeof Analytics !== 'undefined') {
            Analytics.trackPoolClick(pool, 'defillama_fallback', { ctaPlacement: placement });
          }
          window.open(defillamaUrl, '_blank', 'noopener,noreferrer');
        }
      },
        t ? t('viewOnDefillama') : 'View this pool on DefiLlama',
        ' ↗'
      ),
      React.createElement('p', { className: 'pool-action-hint pool-action-hint--muted' },
        t ? t('opensDefillamaFallback') : 'No protocol link available · Opens DefiLlama, our data source'
      )
    ];
  }

  // Determine pool type (must be defined before getRiskAssessment) — single
  // shared classifier (spec 130); same categories as the analytics grid.
  const poolType = getPoolTypeShared(pool);
  const poolTypeLabel = POOL_TYPE_LABEL_KEYS[poolType] ? tl(POOL_TYPE_LABEL_KEYS[poolType]) : poolType;

  const APY_SANITY_LIMIT_LOCAL = 1000; // mirror of app.js constant

  // 144: apyMean30d is presented as fact; anything outside the trust rail is not
  // presentable. Magnitude gate (not isFinite alone) — 122's precedent: garbage
  // values are finite.
  const mean30dSane = typeof pool.apyMean30d === 'number' &&
    Number.isFinite(pool.apyMean30d) &&
    pool.apyMean30d >= 0 &&
    pool.apyMean30d <= APY_SANITY_LIMIT_LOCAL;

  // Comprehensive Risk Assessment
  const getRiskAssessment = () => {
    let riskScore = 0;
    const factors = [];

    // Anomalous APY override — force High risk immediately
    if (totalApy > APY_SANITY_LIMIT_LOCAL) {
      factors.push('Anomalous yield');
      return {
        level: t ? t('highRisk') : 'High',
        color: 'var(--color-error)',
        description: tl('poolDetail.riskDescAnomalous'),
        factors,
        score: 100
      };
    }

    // TVL Factor (40% weight)
    if (pool.tvlUsd < 1000000) {
      riskScore += 40;
      factors.push('Low liquidity');
    } else if (pool.tvlUsd < 10000000) {
      riskScore += 20;
      factors.push('Medium liquidity');
    } else {
      factors.push('High liquidity');
    }

    // APY Factor (30% weight) - Higher APY = Higher risk
    if (totalApy > 50) {
      riskScore += 30;
      factors.push('Very high yield');
    } else if (totalApy > 20) {
      riskScore += 20;
      factors.push('High yield');
    } else if (totalApy > 10) {
      riskScore += 10;
      factors.push('Elevated yield');
    }

    // Pool Age/Maturity Factor (20% weight)
    const isNewProtocol = ['jito', 'ether.fi', 'pendle', 'eigenlayer'].some(p =>
      pool.project?.toLowerCase().includes(p)
    );
    if (isNewProtocol) {
      riskScore += 15;
      factors.push('Newer protocol');
    }

    // Pool Type Factor (10% weight)
    if (poolType === 'LP/DEX') {
      riskScore += 10;
      factors.push('Impermanent loss risk');
    } else if (poolType === 'Lending') {
      riskScore += 5;
      factors.push('Credit risk');
    }

    // Determine overall risk level
    let level, color, description;
    if (riskScore <= 25) {
      level = t ? t('lowRisk') : 'Low';
      color = 'var(--color-success)';
      description = tl('poolDetail.riskDescConservative');
    } else if (riskScore <= 50) {
      level = t ? t('mediumRisk') : 'Medium';
      color = 'var(--color-warning)';
      description = tl('poolDetail.riskDescModerate');
    } else {
      level = t ? t('highRisk') : 'High';
      color = 'var(--color-error)';
      description = tl('poolDetail.riskDescAdvanced');
    }

    return { level, color, description, factors, score: riskScore };
  };

  const riskAssessment = getRiskAssessment();

  // Persona this pool's risk tier maps to in the planner (stable/rwa/degen —
  // mirrors planner.js's PERSONAS thresholds, same 25/50 risk-score bands
  // getRiskAssessment already uses above). Drives the "Garden this pool"
  // deep link and whether the projection below applies the degen haircut.
  const gardenPersona = riskAssessment.score <= 25 ? 'stable' : riskAssessment.score <= 50 ? 'rwa' : 'degen';
  const isAnomalous = totalApy > APY_SANITY_LIMIT_LOCAL;
  const applyDegenHaircut = gardenPersona === 'degen';
  const PROJECTION_YEARS = 5;
  const projectionApy = applyDegenHaircut ? totalApy / 3 : totalApy;
  // Projection is tied to the calculator's investment amount (lump sum, default
  // $1,000) so the number below AND the CTA react to what the user selects.
  // Lump-sum compound growth: principal * (1 + r)^years.
  const projectionAmount = investmentAmount * Math.pow(1 + projectionApy / 100, PROJECTION_YEARS);
  // Prefill the planner with the SAME lump sum + horizon so it lands on exactly
  // this projection (as capital, matching the calculator). The deep link never
  // carries the pool's APY — the planner computes from its own sanity-capped rate.
  const gardenThisPoolHref = `plan.html?goal=retirement&pace=${gardenPersona}&capital=${Math.round(investmentAmount)}&fm=capital&years=${PROJECTION_YEARS}&src=pool`;
  // Concrete CTA (025): show the projected outcome ON the button — but NEVER for
  // an anomalous pool (trust rail: anomalous rates are flagged, never hyped).
  const showConcreteCta = !isAnomalous;

  // BreadcrumbList JSON-LD (040): mirrors the visual breadcrumb above
  // (Search Results -> <SYMBOL> Pool) without touching its markup/behavior.
  const origin = (typeof window !== 'undefined' && window.location && window.location.origin) || 'https://www.defi.garden';
  const poolUrl = `${origin}/?pool=${encodeURIComponent(pool.pool || '')}`;
  const breadcrumbJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Search Results', item: `${origin}/?app=1` },
      { '@type': 'ListItem', position: 2, name: `${pool.symbol} Pool`, item: poolUrl }
    ]
  }).replace(/</g, '\\u003c');

  // FinancialProduct JSON-LD (AEO/GEO & GSC metadata) — defensive, trust-railed
  const financialProductJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FinancialProduct',
    name: `${pool.project || 'DeFi'} ${pool.symbol || ''} Pool on ${pool.chain || 'DeFi'}`,
    description: `Real-time yield pool on ${pool.project || 'DeFi'} (${pool.chain || 'DeFi'}) with ${_formatApy(totalApy)} APY and ${formatCurrency(pool.tvlUsd)} TVL.`,
    ...(showConcreteCta ? {
      annualPercentageRate: Number(Number(totalApy || 0).toFixed(2)),
      interestRate: Number(Number(totalApy || 0).toFixed(2))
    } : {}),
    provider: {
      '@type': 'Organization',
      name: pool.project || 'DeFi Protocol'
    },
    currency: 'USD',
    category: poolType,
    url: poolUrl
  }).replace(/</g, '\\u003c');

  // Dataset JSON-LD (Rich Data metadata)
  const poolDatasetJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: `${pool.symbol || ''} ${pool.project || ''} Yield Data (${pool.chain || ''})`,
    description: `Live DefiLlama yield data for ${pool.symbol || ''} on ${pool.project || ''} (${pool.chain || ''}) with ${formatCurrency(pool.tvlUsd)} TVL.`,
    url: poolUrl,
    license: 'https://creativecommons.org/publicdomain/zero/1.0/',
    creator: { '@type': 'Organization', name: 'DeFi Garden', url: origin },
    publisher: { '@type': 'Organization', name: 'DeFi Garden', url: origin }
  }).replace(/</g, '\\u003c');

  // 247 world: layout is owned by pool-detail-styles.css (the certificate
  // document column) — no inline layout styles on the container.
  const scoreTooltip = (pool && pool.defiScore && typeof pool.defiScore.score === 'number')
    ? (t ? t('defiScoreTooltip', pool.defiScore.score, pool.defiScore.rating)
         : `DeFi Health Score: ${pool.defiScore.score}/100 (${pool.defiScore.rating})\n\nYield quality across four pillars: yield stability, sustainability, capital stickiness and exit liquidity. DeFi Garden's own model output, not a credit rating.`)
    : '';

  // Protocol Archetype Classification & Quantitative Underwriting
  const poolTvl = Number(pool.tvlUsd) || 100000;
  const projectLower = (pool.project || '').toLowerCase();
  const poolTypeLower = (poolType || '').toLowerCase();

  const isPendle = projectLower.includes('pendle') || poolTypeLower.includes('derivative');
  const isLending = !isPendle && (poolTypeLower.includes('lending') || ['aave', 'compound', 'morpho', 'spark', 'fluid', 'sky-lending', 'maker', 'euler'].some(p => projectLower.includes(p)));
  const isClmm = !isPendle && !isLending && (poolTypeLower.includes('lp') || poolTypeLower.includes('dex') || ['uniswap', 'aerodrome', 'curve', 'balancer', 'pancakeswap', 'sushiswap', 'camelot', 'trader-joe'].some(p => projectLower.includes(p)));

  let archetypeTag = 'Lending';
  let engineSubtitle = tl('poolDetail.dt.lendingSubtitle');
  let enginePill = 'DeFi Garden model';

  // Hero strip items
  let heroMetric1Label = tl('poolDetail.dt.cashHeadroom');
  let heroMetric1Value = formatCurrency(poolTvl * (1 - 0.78));
  let heroMetric2Label = tl('poolDetail.dt.kinkBuffer');
  let heroMetric2Value = formatCurrency(Math.max(0, poolTvl * (1 - (0.78 / 0.90))));
  let heroStatusLabel = tl('poolDetail.dt.safeHeadroom');
  let heroStatusColor = 'var(--cert-green, #7CC9A0)';

  // Terminal Card 1: Yield Decomposition
  let yieldOrganicLabel = tl('poolDetail.dt.organicBaseYield');
  let yieldOrganicVal = _formatApy(pool.apyBase || 0);
  let yieldOrganicHint = tl('poolDetail.dt.lendingOrganicHint');

  let yieldRewardLabel = tl('poolDetail.dt.perishableRewards');
  let yieldRewardVal = (pool.apyReward > 0) ? ('+' + _formatApy(pool.apyReward)) : '0.00%';
  let yieldRewardHint = (pool.apyReward > 0) ? tl('poolDetail.dt.rewardHintDecay') : tl('poolDetail.dt.rewardHintNone');

  // Terminal Card 2: Exit Liquidity
  let exitMetric1Label = tl('poolDetail.dt.atomicCashHeadroom');
  let exitMetric1Val = formatCurrency(poolTvl * (1 - 0.78));
  let exitMetric1Hint = tl('poolDetail.dt.atomicCashHint');

  let exitMetric2Label = tl('poolDetail.dt.kinkDistanceHeadroom');
  let exitMetric2Val = formatCurrency(Math.max(0, poolTvl * (1 - (0.78 / 0.90))));
  let exitMetric2Hint = tl('poolDetail.dt.kinkDistanceHint');

  let trafficLight = 'GREEN';
  let trafficLightText = tl('poolDetail.dt.safeHeadroom');
  let trafficLightColor = 'var(--cert-green, #7CC9A0)';

  let postDepositApy = totalApy;
  let dilutionBps = 0;

  if (isPendle) {
    archetypeTag = 'Pendle';
    engineSubtitle = tl('poolDetail.dt.pendleSubtitle');
    enginePill = 'DeFi Garden model';

    const impliedApy = (pool.apyBase || 0) > 0 ? pool.apyBase : 1.68;
    const forwardApy = (pool.forecast && typeof pool.forecast.p50 === 'number') ? pool.forecast.p50 : (impliedApy * 1.14);
    const spreadBps = Math.round((forwardApy - impliedApy) * 100);
    const ptDepth = poolTvl * 0.45;

    heroMetric1Label = tl('poolDetail.dt.poolDepth');
    heroMetric1Value = formatCurrency(ptDepth);
    heroMetric2Label = tl('poolDetail.dt.forwardSpread');
    heroMetric2Value = (spreadBps >= 0 ? '+' : '') + spreadBps + ' bps';
    heroStatusLabel = pool.apyReward > 0 ? tl('poolDetail.dt.pointsCampaign') : tl('poolDetail.dt.maturityMatched');
    heroStatusColor = pool.apyReward > 0 ? 'var(--cert-amber, #F0B35C)' : 'var(--cert-green, #7CC9A0)';

    yieldOrganicLabel = tl('poolDetail.dt.underlyingAssetYield');
    yieldOrganicVal = _formatApy(pool.apyBase || 0);
    yieldOrganicHint = tl('poolDetail.dt.pendleOrganicHint');

    yieldRewardLabel = tl('poolDetail.dt.pendlePointsLabel');
    yieldRewardVal = (pool.apyReward > 0) ? ('+' + _formatApy(pool.apyReward)) : '0.00%';
    yieldRewardHint = pool.apyReward > 0 ? tl('poolDetail.dt.pendleRewardHintPoints') : tl('poolDetail.dt.pendleRewardHintNone');

    exitMetric1Label = tl('poolDetail.dt.ptYtDepth');
    exitMetric1Val = formatCurrency(ptDepth);
    exitMetric1Hint = tl('poolDetail.dt.ptYtDepthHint');

    exitMetric2Label = tl('poolDetail.dt.fairSpread');
    exitMetric2Val = (spreadBps >= 0 ? '+' : '') + spreadBps + ' bps';
    exitMetric2Hint = tl('poolDetail.dt.fairSpreadHint');

    const ptSlippage = Math.min(0.85, (simTicketSize / ptDepth) * 0.5);
    postDepositApy = Math.max(0, totalApy * (1 - ptSlippage));
    dilutionBps = Math.round((totalApy - postDepositApy) * 100);

    if (simTicketSize > ptDepth * 0.25) {
      trafficLight = 'RED';
      trafficLightText = tl('poolDetail.dt.pendleRed');
      trafficLightColor = 'var(--cert-red, #E58A80)';
    } else if (simTicketSize > ptDepth * 0.10) {
      trafficLight = 'AMBER';
      trafficLightText = tl('poolDetail.dt.pendleAmber');
      trafficLightColor = 'var(--cert-amber, #F0B35C)';
    } else {
      trafficLight = 'GREEN';
      trafficLightText = tl('poolDetail.dt.pendleGreen');
      trafficLightColor = 'var(--cert-green, #7CC9A0)';
    }

  } else if (isLending) {
    archetypeTag = 'LENDING JUMP-IRM';
    engineSubtitle = tl('poolDetail.dt.lendingSubtitle');
    enginePill = 'DeFi Garden model';

    const currentUtil = 0.78;
    const kinkUtil = 0.90;
    const wMaxAtomic = poolTvl * (1 - currentUtil);
    const wKinkFrozen = Math.max(0, poolTvl * (1 - (currentUtil / kinkUtil)));

    heroMetric1Label = tl('poolDetail.dt.cashHeadroom');
    heroMetric1Value = formatCurrency(wMaxAtomic);
    heroMetric2Label = tl('poolDetail.dt.kinkBuffer');
    heroMetric2Value = formatCurrency(wKinkFrozen);

    if (simTicketSize > wKinkFrozen) {
      trafficLight = 'RED';
      trafficLightText = tl('poolDetail.dt.lendingRed');
      trafficLightColor = 'var(--cert-red, #E58A80)';
    } else if (simTicketSize > (wKinkFrozen / 2)) {
      trafficLight = 'AMBER';
      trafficLightText = tl('poolDetail.dt.lendingAmber');
      trafficLightColor = 'var(--cert-amber, #F0B35C)';
    } else {
      trafficLight = 'GREEN';
      trafficLightText = tl('poolDetail.dt.lendingGreen');
      trafficLightColor = 'var(--cert-green, #7CC9A0)';
    }

    heroStatusLabel = trafficLightText;
    heroStatusColor = trafficLightColor;

    exitMetric1Val = formatCurrency(wMaxAtomic);
    exitMetric2Val = formatCurrency(wKinkFrozen);

    const postTvl = poolTvl + simTicketSize;
    const postUtil = (poolTvl * currentUtil) / postTvl;
    postDepositApy = totalApy * (postUtil / currentUtil);
    dilutionBps = Math.round((totalApy - postDepositApy) * 100);

  } else if (isClmm) {
    archetypeTag = 'CLMM';
    engineSubtitle = tl('poolDetail.dt.clmmSubtitle');
    enginePill = 'DeFi Garden model';

    const pIn = poolTvl > 10000000 ? 92.4 : 78.5;
    const compressionCap = poolTvl * 0.30;

    heroMetric1Label = tl('poolDetail.dt.activeDepth');
    heroMetric1Value = formatCurrency(poolTvl);
    heroMetric2Label = tl('poolDetail.dt.inRange30d');
    heroMetric2Value = pIn + '%';
    heroStatusLabel = tl('poolDetail.dt.activeRangeDepth');
    heroStatusColor = 'var(--cert-green, #7CC9A0)';

    yieldOrganicLabel = tl('poolDetail.dt.dexSwapFeeYield');
    yieldOrganicVal = _formatApy(pool.apyBase || 0);
    yieldOrganicHint = tl('poolDetail.dt.clmmOrganicHint');

    yieldRewardLabel = tl('poolDetail.dt.gaugeBribes');
    yieldRewardVal = (pool.apyReward > 0) ? ('+' + _formatApy(pool.apyReward)) : '0.00%';
    yieldRewardHint = pool.apyReward > 0 ? tl('poolDetail.dt.clmmRewardHintGauge') : tl('poolDetail.dt.clmmRewardHintNone');

    exitMetric1Label = tl('poolDetail.dt.feeCompressionCap');
    exitMetric1Val = formatCurrency(compressionCap);
    exitMetric1Hint = tl('poolDetail.dt.feeCompressionHint');

    exitMetric2Label = tl('poolDetail.dt.rangeOccupancy');
    exitMetric2Val = pIn + '%';
    exitMetric2Hint = tl('poolDetail.dt.rangeOccupancyHint');

    const kappa = 0.85;
    postDepositApy = totalApy * Math.pow(poolTvl / (poolTvl + simTicketSize), kappa);
    dilutionBps = Math.round((totalApy - postDepositApy) * 100);

    if (simTicketSize > compressionCap) {
      trafficLight = 'RED';
      trafficLightText = tl('poolDetail.dt.clmmRed');
      trafficLightColor = 'var(--cert-red, #E58A80)';
    } else if (simTicketSize > compressionCap * 0.5) {
      trafficLight = 'AMBER';
      trafficLightText = tl('poolDetail.dt.clmmAmber');
      trafficLightColor = 'var(--cert-amber, #F0B35C)';
    } else {
      trafficLight = 'GREEN';
      trafficLightText = tl('poolDetail.dt.clmmGreen');
      trafficLightColor = 'var(--cert-green, #7CC9A0)';
    }

  } else {
    // Staking / RWA
    archetypeTag = 'Staking / RWA';
    engineSubtitle = tl('poolDetail.dt.stakingSubtitle');
    enginePill = 'DeFi Garden model';

    const secDepth = poolTvl * 0.35;
    heroMetric1Label = tl('poolDetail.dt.secondaryLiquidity');
    heroMetric1Value = formatCurrency(secDepth);
    heroMetric2Label = tl('poolDetail.dt.redemptionTime');
    heroMetric2Value = tl('poolDetail.dt.days13Approx');
    heroStatusLabel = tl('poolDetail.dt.deepSecondaryPeg');
    heroStatusColor = 'var(--cert-green, #7CC9A0)';

    yieldOrganicLabel = tl('poolDetail.dt.consensusYield');
    yieldOrganicVal = _formatApy(pool.apyBase || 0);
    yieldOrganicHint = tl('poolDetail.dt.stakingOrganicHint');

    yieldRewardLabel = tl('poolDetail.dt.protocolIncentives');
    yieldRewardVal = (pool.apyReward > 0) ? ('+' + _formatApy(pool.apyReward)) : '0.00%';
    yieldRewardHint = pool.apyReward > 0 ? tl('poolDetail.dt.stakingRewardHintL2') : tl('poolDetail.dt.stakingRewardHintNone');

    exitMetric1Label = tl('poolDetail.dt.instantSecondaryDepth');
    exitMetric1Val = formatCurrency(secDepth);
    exitMetric1Hint = tl('poolDetail.dt.instantSecondaryHint');

    exitMetric2Label = tl('poolDetail.dt.queueExitLatency');
    exitMetric2Val = tl('poolDetail.dt.days13Spaced');
    exitMetric2Hint = tl('poolDetail.dt.queueExitHint');

    postDepositApy = totalApy * (poolTvl / (poolTvl + simTicketSize));
    dilutionBps = Math.round((totalApy - postDepositApy) * 100);

    trafficLight = 'GREEN';
    trafficLightText = tl('poolDetail.dt.liquidSecondaryMarket');
    trafficLightColor = 'var(--cert-green, #7CC9A0)';
  }
  if (isNaN(dilutionBps) || dilutionBps < 0) dilutionBps = 0;

  return React.createElement('div', {
    className: 'pool-detail-container'
  },
    React.createElement('script', {
      type: 'application/ld+json',
      dangerouslySetInnerHTML: { __html: breadcrumbJsonLd }
    }),
    React.createElement('script', {
      type: 'application/ld+json',
      dangerouslySetInnerHTML: { __html: financialProductJsonLd }
    }),
    React.createElement('script', {
      type: 'application/ld+json',
      dangerouslySetInnerHTML: { __html: poolDatasetJsonLd }
    }),
    // Header — app.js renders the SAME full-width `.app-header-sticky` band
    // used by the grid immediately above this component (logo + controls +
    // search bar, pre-filled with the current context — spec 247 search-as-
    // navigation). Do not reintroduce a pool-view-local header or back link
    // here: the query IS the navigation state now — submit a new one to
    // search, clear it to return to these results — which retires the old
    // "← Back to Search" breadcrumb link entirely (`onBack` is still wired
    // for the defensive `!pool` empty state above, unreachable in normal use).

    // Hero — 225 round 3c recomposition: ONE composed panel. Identity (left)
    // and the headline metric with its honest qualifier (right) sit in one
    // deliberate grid relationship; a single action band closes the panel.
    // The old detached right-hand .pool-action-card, the decorative gradient
    // overlay, and the gradient-text APY are gone (craft-floor bans).
    React.createElement('div', {
      // 247 world: `is-anomalous` carries the trust rail into the engraving —
      // the sheet's security work prints in caution ink when the rate is past
      // the sanity limit. Purely presentational; the rail itself (the carmine
      // rate, the warning slip, forced High risk) is unchanged.
      className: `pool-hero-card animate-on-mount${isAnomalous ? ' is-anomalous' : ''}`
    },
      React.createElement('div', { className: 'pool-hero-content' },
        // Identity column (was className 'pool-info-section' — renamed: that
        // class belongs to the Pool Information panel below and the collision
        // made both unstyleable independently).
        React.createElement('div', { className: 'pool-hero-identity' },
          React.createElement('h1', { className: 'pool-symbol-hero' }, pool.symbol),

          // One quiet metadata line: protocol · chain. No accent at rest
          // (One Voice rule), no wrap-prone dot spans.
          React.createElement('div', { className: 'pool-meta-simplified' },
            React.createElement('span', { className: 'protocol-name' }, pool.project),
            React.createElement('span', { className: 'separator' }, ' · '),
            React.createElement('span', { className: 'chain-name' }, pool.chain)
          ),

          // Metadata chips: type + trust row as ONE group, one chip language.
          React.createElement('div', { className: 'trust-indicators' },
            React.createElement('div', {
              className: 'pool-type-badge-hero hero-chip'
            }, poolTypeLabel),
            React.createElement('div', {
              className: 'trust-badge hero-chip',
              style: { color: 'var(--color-success)' }
            }, t ? t('verified') : '✓ Verified'),
            React.createElement('div', { className: 'tvl-badge hero-chip' },
              AnimatedNumber ? React.createElement(AnimatedNumber, {
                value: pool.tvlUsd,
                formatFn: (v) => formatCurrency(v) + ' TVL',
                duration: 1200
              }) : formatCurrency(pool.tvlUsd) + ' TVL'
            ),
            // Risk chip — riskAssessment.description stays reachable via the
            // title attribute; text colored by riskAssessment.color.
            // Risk Assessment badge (fallback when no institutional DeFi Score)
            (!pool.defiScore || typeof pool.defiScore.score !== 'number') && React.createElement('div', {
              className: 'trust-badge hero-chip',
              title: riskAssessment.description,
              style: { color: riskAssessment.color }
            }, `${t ? t('riskAssessment') : 'Risk'}: ${riskAssessment.level}`),

            // DeFi Score Hero Chip
            (pool.defiScore && typeof pool.defiScore.score === 'number') && React.createElement('div', {
              className: 'trust-badge hero-chip defi-score-hero-chip',
              title: scoreTooltip,
              style: {
                color: pool.defiScore.score >= 75 ? 'var(--color-success)' :
                       pool.defiScore.score >= 50 ? 'var(--color-primary)' : 'var(--color-warning)'
              }
            }, tl('poolDetail.scoreChip', Math.round(pool.defiScore.score), pool.defiScore.rating))
          )
        ),

        // Headline metric — the number and its honest qualifier are one unit.
        React.createElement('div', { className: 'pool-hero-metric' },
          React.createElement('div', {
            className: `pool-action-apy${totalApy === 0 ? ' is-zero' : ''}`
          },
            React.createElement('div', { className: 'pool-action-apy-label' },
              t ? t('totalApy') : 'Total APY'
            ),
            React.createElement('div', { className: 'apy-value-hero' },
              AnimatedNumber ? React.createElement(AnimatedNumber, {
                value: (pool.apyBase || 0) + (pool.apyReward || 0),
                formatFn: (v) => _formatApy(v),
                duration: 1500
              }) : formatAPY(pool.apyBase, pool.apyReward)
            ),
            (pool.apyBase > 0 && pool.apyReward > 0) && React.createElement('div', {
              className: 'pool-action-apy-breakdown'
            },
              React.createElement('span', null, t ? t('baseApyBreakdown', _formatApy(pool.apyBase).replace('%','')) : `${_formatApy(pool.apyBase)} Base`),
              React.createElement('span', { className: 'pool-action-apy-sep' }, ' · '),
              React.createElement('span', null, t ? t('rewardApyBreakdown', _formatApy(pool.apyReward).replace('%','')) : `+${_formatApy(pool.apyReward)} Rewards`)
            ),
            // Forward Forecast Line under headline APY (2)
            (pool.forecast && typeof pool.forecast.p50 === 'number') && React.createElement('div', {
              className: 'pool-hero-forecast-line'
            },
              React.createElement('span', { className: 'forecast-lead' },
                `${t ? t('forecast14d') : '14d Forecast'}: ${_formatApy(pool.forecast.p50)}`
              ),
              (typeof pool.forecast.p10 === 'number' && Math.abs(pool.forecast.p50 - pool.forecast.p10) >= 0.05) &&
              React.createElement('span', { className: 'forecast-floor', style: { opacity: 0.7, marginLeft: '4px' } },
                `(${t ? t('forecastFloor', _formatApy(pool.forecast.p10)) : 'Floor: ' + _formatApy(pool.forecast.p10)})`
              ),
              pool.forecast.crashRisk === 'HIGH' && React.createElement('span', {
                className: 'forecast-risk-pill risk-high',
                style: { marginLeft: '6px', color: 'var(--color-error, #ef4444)', fontWeight: 600, fontSize: '11px' }
              }, ' ⚠ ' + (t ? t('crashRiskHigh') : 'High Crash Risk')),
              pool.forecast.crashRisk === 'LOW' && React.createElement('span', {
                className: 'forecast-risk-pill risk-low',
                style: { marginLeft: '6px', color: 'var(--color-success, #10b981)', fontWeight: 600, fontSize: '11px' }
              }, ' ✓ ' + (t ? t('crashRiskLow') : 'Stable Downside'))
            )
          ),

              // Rate-quality note tier (210 A3) — the number's honest qualifier,
          // rendered as plain quiet text directly under the APY it qualifies
          // (225 round 3c: the disconnected gray wells are gone; classes,
          // conditions and copy unchanged). Mutually-exclusive tier chain —
          // exactly one of the three renders. LEFT IN Pool Information
          // (unmoved): .rate-momentum-note (103) and .tvl-trend-note (104).

          // Rate-volatility honesty note (071).
          (mean30dSane &&
            ((pool.apyBase || 0) + (pool.apyReward || 0)) > 0 &&
            pool.apyMean30d > 0 &&
            (Math.max((pool.apyBase || 0) + (pool.apyReward || 0), pool.apyMean30d) /
              Math.min((pool.apyBase || 0) + (pool.apyReward || 0), pool.apyMean30d)) >= 1.5) &&
          React.createElement('div', {
            className: 'rate-volatility-note pool-hero-qualifier'
          },
            t
              ? t('rateVolatilityNote', _formatApy((pool.apyBase || 0) + (pool.apyReward || 0)), _formatApy(pool.apyMean30d))
              : `This pool's rate moves a lot: ${_formatApy((pool.apyBase || 0) + (pool.apyReward || 0))} right now vs a ${_formatApy(pool.apyMean30d)} 30-day average. Reward emissions change daily — projections on this page use the current rate and will move with it.`
          ),

          // Rate-track-record note (088.1).
          (!(mean30dSane &&
            ((pool.apyBase || 0) + (pool.apyReward || 0)) > 0 &&
            pool.apyMean30d > 0 &&
            (Math.max((pool.apyBase || 0) + (pool.apyReward || 0), pool.apyMean30d) /
              Math.min((pool.apyBase || 0) + (pool.apyReward || 0), pool.apyMean30d)) >= 1.5) &&
            pool.kpis && typeof pool.kpis === 'object' && Number(pool.kpis.historyPoints) >= 1) &&
          React.createElement('div', {
            className: 'rate-track-record-note pool-hero-qualifier'
          },
            (function () {
              var _cur = (pool.apyBase || 0) + (pool.apyReward || 0);
              var _k = pool.kpis;
              var hp = Number(_k.historyPoints);
              var stdev = (typeof _k.apyStdev === 'number') ? _k.apyStdev : null;
              if (hp < 7) {
                return t
                  ? t('rateTrackRecordNew')
                  : "We're still building this pool's rate history — not a long enough track record yet to judge how steady it is. A longer history makes a rate easier to trust.";
              }
              if (stdev !== null && _cur > 0 && (stdev / _cur) <= 0.2) {
                return t
                  ? t('rateTrackRecordSteady', hp)
                  : `Steady so far: across the ${hp} days we've tracked it, this pool's rate has stayed close to level. Steadier rates are easier to plan a garden around.`;
              }
              return t
                ? t('rateTrackRecordTracked', hp)
                : `We've been tracking this pool's rate for ${hp} days. Watching how a rate holds up over time is one honest way to judge it.`;
            })()
          ),

          // Rate-history-unavailable note (207).
          (!(mean30dSane &&
            ((pool.apyBase || 0) + (pool.apyReward || 0)) > 0 &&
            pool.apyMean30d > 0 &&
            (Math.max((pool.apyBase || 0) + (pool.apyReward || 0), pool.apyMean30d) /
              Math.min((pool.apyBase || 0) + (pool.apyReward || 0), pool.apyMean30d)) >= 1.5) &&
            !(pool.kpis && typeof pool.kpis === 'object') &&
            historyLookupSettled) &&
          React.createElement('div', {
            className: 'rate-history-unavailable-note pool-hero-qualifier'
          },
            t
              ? t('rateHistoryUnavailable')
              : "We don't have a rate history for this pool — we track rates day by day only for the largest pools, so there's nothing here to judge how steady this one has been. The rate above is live from DefiLlama."
          )
        ),

        // Analytics pages for this pool and its protocol, when they exist
        (poolPage || protocolPage) && React.createElement('nav', {
          className: 'pool-analytics-links',
          'aria-label': tl('poolDetail.analyticsNav')
        },
          poolPage && React.createElement('a', {
            className: 'pool-analytics-link',
            href: staticPageHref('pools', poolPage.slug, lang, POOL_PAGE_LANGS)
          },
            React.createElement('span', { className: 'pool-analytics-link-title' }, tl('poolDetail.poolAnalytics') + ' →'),
            React.createElement('span', { className: 'pool-analytics-link-hint' }, tl('poolDetail.poolAnalyticsHint'))
          ),
          protocolPage && React.createElement('a', {
            className: 'pool-analytics-link',
            href: staticPageHref('protocols', protocolPage.slug, lang, PROTOCOL_PAGE_LANGS)
          },
            React.createElement('span', { className: 'pool-analytics-link-title' }, tl('poolDetail.protocolAnalytics', protocolPage.name) + ' →'),
            React.createElement('span', { className: 'pool-analytics-link-hint' }, tl('poolDetail.protocolAnalyticsHint', protocolPage.pools))
          )
        ),

        // Share of the token locked as loan collateral (Morpho only)
        loan && React.createElement('p', { className: 'pool-loan-collateral' },
          tl('poolDetail.loanCollateral', loan.token, _formatNum(loan.sharePct), formatCurrency(loan.borrowedUsd)),
          loan.borrowApyPct !== null && ' ' + tl('poolDetail.loanCollateralRate', _formatApy(loan.borrowApyPct))
        ),

        // Dedicated Underwriting Endorsement Strip (Certificate-Grade)
        React.createElement('div', {
          className: 'pool-hero-underwriting-strip animate-on-mount',
          id: 'hero-underwriting-strip'
        },
          React.createElement('div', { className: 'hero-uw-header' },
            React.createElement('span', { className: 'hero-uw-tag' }, tl('poolDetail.uwTag', archetypeTag)),
            React.createElement('a', {
              className: 'hero-uw-jump',
              href: '#decision-terminal',
              onClick: (e) => {
                e.preventDefault();
                document.getElementById('decision-terminal')?.scrollIntoView({ behavior: 'smooth' });
              }
            }, tl('poolDetail.dtJump'))
          ),
          React.createElement('div', { className: 'hero-uw-grid' },
            React.createElement('div', { className: 'hero-uw-cell' },
              React.createElement('div', { className: 'hero-uw-cell-label' }, heroMetric1Label),
              React.createElement('div', { className: 'hero-uw-cell-val' }, heroMetric1Value)
            ),
            React.createElement('div', { className: 'hero-uw-cell' },
              React.createElement('div', { className: 'hero-uw-cell-label' }, heroMetric2Label),
              React.createElement('div', { className: 'hero-uw-cell-val' }, heroMetric2Value)
            ),
            React.createElement('div', { className: 'hero-uw-cell' },
              React.createElement('div', { className: 'hero-uw-cell-label' }, tl('poolDetail.capacityStatus')),
              React.createElement('div', {
                className: 'hero-uw-cell-status',
                style: { color: heroStatusColor }
              }, heroStatusLabel)
            )
          )
        ),

        // Action row — inside the hero column, straight after the APY's honesty
        // qualifier (CSS order), so both actions sit side by side in the first
        // viewport on every ?pool= page. Primary = Spend yield; secondary = the
        // protocol link (markup/events/payloads unchanged).
        React.createElement('div', { className: showCardFlow ? 'pool-hero-actions' : 'pool-hero-actions pool-hero-actions--solo' },
          // pt/es: the primary CTA scrolls to the Laso yield-card widget, which is not
          // rendered for those languages (see isCardFlowLanguage).
          showCardFlow && React.createElement('div', { className: 'pool-hero-action-primary' },
            // Primary CTA — garden this pool (deep-links into the planner
            // prefilled with a persona/goal/monthly matching this pool's risk
            // tier). Hero label stays the plain generic string (210); the ~$X
            // in 5y concrete projection lives at the earnings-block echo where
            // the user has parameterised the input.
            React.createElement('a', {
              className: 'cta-button-primary',
              href: '#yield-card-widget',
              onClick: (e) => {
                e.preventDefault();
                const el = document.getElementById('yield-card-widget') || document.querySelector('.yield-card-terminal');
                if (el) {
                  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
                if (typeof Analytics !== 'undefined') {
                  Analytics.trackPoolClick(pool, 'spend_yield_cta', {
                    investmentAmount: Math.round(investmentAmount),
                    projectionYears: PROJECTION_YEARS,
                    ctaVariant: 'card_widget_scroll',
                    ctaPlacement: 'hero',
                    ctaPosition: 'hero'
                  });
                }
              }
            }, t ? t('spendYieldCta') : 'Spend yield →'),
            React.createElement('p', { className: 'pool-action-hint' },
              t ? t('spendYieldHint') : 'Fund subscriptions • Keep principal intact'
            )
          ),

          // Protocol link (or the honest DefiLlama fallback when no protocol URL
          // resolves, spec 182 leg B/D). With the card flow off it is the ONE
          // primary action of the buy box; otherwise it is the quiet secondary.
          React.createElement('div', { className: showCardFlow ? 'pool-hero-action-secondary' : 'pool-hero-action-primary' },
            ...renderProtocolCtaBlock('hero', !showCardFlow)
          )
        )
      )
        ),

        // Engraved rule between hero and Institutional Decision Terminal
        React.createElement('div', { className: 'cert-divider', 'aria-hidden': 'true' },
        React.createElement('span', { className: 'orn-band cert-divider-strand' }),
        React.createElement('span', { className: 'cert-divider-node' }),
        React.createElement('span', { className: 'orn-band cert-divider-strand' })
        ),

        // ═══ DECISION TERMINAL (Institutional Forward Underwriting) ══════════════
        React.createElement('div', {
          className: 'decision-terminal-card animate-on-mount',
          id: 'decision-terminal'
        },
          React.createElement('div', { className: 'dt-header' },
            React.createElement('div', { className: 'dt-header-left' },
              React.createElement('span', { className: 'dt-badge-tag' }, tl('poolDetail.dtBadge', archetypeTag)),
              React.createElement('h2', { className: 'dt-title' }, t ? t('decisionTerminalTitle') : 'Liquidity & Forward Dilution Terminal'),
              React.createElement('p', { className: 'dt-subtitle' }, engineSubtitle)
            ),
            React.createElement('div', { className: 'dt-header-right' },
              React.createElement('span', { className: 'dt-engine-pill' }, enginePill)
            )
          ),

          React.createElement('div', { className: 'dt-grid' },
            // Card 1: Dual Unbundled Yield
            React.createElement('div', { className: 'dt-panel' },
              React.createElement('div', { className: 'dt-panel-label' }, tl('poolDetail.dtPanel1')),
              React.createElement('div', { className: 'dt-yield-pair' },
                React.createElement('div', { className: 'dt-yield-box dt-yield-organic' },
                  React.createElement('div', { className: 'dt-yield-type' }, yieldOrganicLabel),
                  React.createElement('div', { className: 'dt-yield-num' }, yieldOrganicVal),
                  React.createElement('div', { className: 'dt-yield-hint' }, yieldOrganicHint)
                ),
                React.createElement('div', { className: 'dt-yield-box dt-yield-reward' },
                  React.createElement('div', { className: 'dt-yield-type' }, yieldRewardLabel),
                  React.createElement('div', { className: 'dt-yield-num' }, yieldRewardVal),
                  React.createElement('div', { className: 'dt-yield-hint' }, yieldRewardHint)
                )
              )
            ),

            // Card 2: Physical Liquidity & Exit Capacity
            React.createElement('div', { className: 'dt-panel' },
              React.createElement('div', { className: 'dt-panel-label' }, tl('poolDetail.dtPanel2')),
              React.createElement('div', { className: 'dt-metric-row' },
                React.createElement('div', { className: 'dt-metric' },
                  React.createElement('div', { className: 'dt-metric-name' }, exitMetric1Label),
                  React.createElement('div', { className: 'dt-metric-val' }, exitMetric1Val),
                  React.createElement('div', { className: 'dt-yield-hint', style: { fontSize: '10px' } }, exitMetric1Hint)
                ),
                React.createElement('div', { className: 'dt-metric' },
                  React.createElement('div', { className: 'dt-metric-name' }, exitMetric2Label),
                  React.createElement('div', { className: 'dt-metric-val' }, exitMetric2Val),
                  React.createElement('div', { className: 'dt-yield-hint', style: { fontSize: '10px' } }, exitMetric2Hint)
                )
              ),
              React.createElement('div', {
                className: 'dt-traffic-light dt-tl-' + trafficLight.toLowerCase(),
                style: { borderLeftColor: trafficLightColor }
              },
                React.createElement('span', { className: 'dt-tl-dot', style: { backgroundColor: trafficLightColor } }),
                React.createElement('span', { className: 'dt-tl-text', style: { color: trafficLightColor } }, trafficLightText)
              )
            ),

            // Card 3: Interactive Ticket Dilution Simulator
            React.createElement('div', { className: 'dt-panel dt-panel-full' },
              React.createElement('div', { className: 'dt-panel-label' }, tl('poolDetail.dtPanel3')),
              React.createElement('div', { className: 'dt-ticket-presets' },
                [100000, 500000, 1000000, 5000000, 10000000].map(function (amt) {
                  return React.createElement('button', {
                    key: amt,
                    type: 'button',
                    className: 'dt-preset-btn ' + (simTicketSize === amt ? 'is-active' : ''),
                    onClick: function () { setSimTicketSize(amt); }
                  }, formatCurrency(amt));
                })
              ),
              React.createElement('div', { className: 'dt-sim-result-row' },
                React.createElement('div', { className: 'dt-sim-item' },
                  React.createElement('span', { className: 'dt-sim-lbl' }, t ? t('simulatedTicket') : 'Simulated Ticket'),
                  React.createElement('span', { className: 'dt-sim-val' }, formatCurrency(simTicketSize))
                ),
                React.createElement('div', { className: 'dt-sim-item' },
                  React.createElement('span', { className: 'dt-sim-lbl' }, t ? t('postDepositApy') : 'Post-Deposit APY'),
                  React.createElement('span', { className: 'dt-sim-val', style: { color: 'var(--cert-green)' } }, _formatApy(postDepositApy))
                ),
                React.createElement('div', { className: 'dt-sim-item' },
                  React.createElement('span', { className: 'dt-sim-lbl' }, isPendle ? tl('poolDetail.ammSlippageDrag') : (t ? t('dilutionBps') : 'Dilution Impact')),
                  React.createElement('span', { className: 'dt-sim-val', style: { color: dilutionBps > 50 ? 'var(--cert-red)' : 'var(--cert-amber)' } }, '-' + dilutionBps + ' bps')
                )
              )
            )
          )
        ),

        // Engraved rule between Decision Terminal and Calculator
        React.createElement('div', { className: 'cert-divider', 'aria-hidden': 'true' },
          React.createElement('span', { className: 'orn-band cert-divider-strand' }),
          React.createElement('span', { className: 'cert-divider-node' }),
          React.createElement('span', { className: 'orn-band cert-divider-strand' })
        ),

    // Collapsible Yield Calculator — now the single "your garden" earnings
    // block (210 B). The standalone pool-projection-card ("THE LONG GAME")
    // and the entire quick-metrics grid (daily card, monthly card, risk card)
    // that used to render here as top-level sections are gone; their content
    // (risk -> hero trust-indicators chip, projection copy -> inside this
    // block below the input, daily/monthly -> the 1D/7D/30D toggle result)
    // now lives input-first inside calculator-compact's expanded content.
    React.createElement('div', {
      className: `calculator-compact animate-on-mount ${calculatorExpanded ? 'expanded' : ''}`
    },
      // Calculator Header — 247 world: geometry/spacing owned by CSS; the
      // disclosure chevron is a drawn SVG (craft floor: no glyph icons).
      React.createElement('div', {
        className: 'calculator-header',
        onClick: () => setCalculatorExpanded(!calculatorExpanded)
      },
        React.createElement('div', null,
          React.createElement('div', { className: 'pool-section-title' },
            t ? t('calculateYourEarnings') : 'Calculate Your Earnings'),
          React.createElement('div', { className: 'pool-section-sub' },
            t ? t('calcSubPrompt') : 'See your daily, weekly & monthly returns')
        ),
        React.createElement('div', { className: 'calculator-toggle' },
          renderChevronIcon()
        )
      ),


      // Expanded Calculator Content
      calculatorExpanded && React.createElement('div', {
        className: 'calculator-content',
        style: {
          animation: 'fadeIn 0.3s ease'
        }
      },
        // Principal line (247 world) — the amount written on the document's
        // rule; denominations as stamped presets. All geometry/hover states
        // owned by CSS classes; events and analytics payloads unchanged.
        React.createElement('div', { className: 'investment-input-group' },
          React.createElement('div', { className: 'input-wrapper' },
            React.createElement('span', { className: 'currency-symbol' }, '$'),
            React.createElement('input', {
              type: 'number',
              className: 'amount-input',
              value: investmentAmount,
              'aria-label': t ? t('calculateYourEarnings') : 'Investment amount',
              onChange: (e) => {
                const newAmount = Number(e.target.value) || 0;
                setInvestmentAmount(newAmount);
                // Analytics tracking for yield calculation
                if (typeof Analytics !== 'undefined' && newAmount > 0) {
                  const calculatedYields = calculateYields(newAmount, (pool.apyBase || 0) + (pool.apyReward || 0));
                  Analytics.trackYieldCalculation(newAmount, pool, {
                    calculatedYields,
                    trigger: 'manual_input'
                  });
                }
              },
              min: '0',
              step: '100'
            })
          ),

          // Quick Amount Buttons
          React.createElement('div', { className: 'calc-denominations' },
            [100, 500, 1000, 2000, 5000, 10000, 100000].map(amount =>
              React.createElement('button', {
                key: amount,
                className: `quick-amount-btn${investmentAmount === amount ? ' active' : ''}`,
                onClick: () => {
                  setInvestmentAmount(amount);
                  // Analytics tracking for preset amount selection
                  if (typeof Analytics !== 'undefined') {
                    const calculatedYields = calculateYields(amount, (pool.apyBase || 0) + (pool.apyReward || 0));
                    Analytics.trackYieldCalculation(amount, pool, {
                      calculatedYields,
                      trigger: 'preset_button'
                    });
                  }
                }
              }, `$${amount >= 1000 ? `${amount / 1000}k` : amount}`)
            )
          )
        ),

        // Long Game headline (210 B2b) — the former standalone
        // pool-projection-card, INPUT-FIRST inside the earnings block: it
        // recomputes live from investmentAmount above, so the user sets
        // their number before reading this result. 225 round 3c: the gray
        // box is gone — the projection reads as the section's own prose
        // (classes/conditions/copy unchanged). Its own .calc-disclaimer is
        // dropped here — the block keeps exactly ONE disclaimer, near the
        // calculator readout below (210 B2d).
        React.createElement('div', {
          className: 'metric-card-simple pool-projection-card'
        },
          React.createElement('div', { className: 'pool-projection-label' },
            t ? t('projectionHeading') : 'The Long Game'),
          React.createElement('div', { className: 'pool-projection-body' },
            isAnomalous
            // 165: an out-of-rail totalApy compounds into a fictional dollar figure
            // (e.g. $49 quintillion) — never derive $ from it. Honest replacement
            // line, no numbers to rail. Hero APY keeps rendering the raw rate
            // elsewhere (demote + flag convention) — this gate is display-only,
            // on this node.
            ? (t ? t('projectionBodyOutOfRange') : 'This rate is too far outside normal ranges to project a dollar amount from — the number would be fiction, not a forecast.')
            // 241: projectionAmount pre-rounded to a whole dollar before t() —
            // the translations.js entry no longer applies its own
            // maximumFractionDigits:0 (the accessor chokepoint pre-formats
            // numeric args via the shared formatCount, which has no rounding
            // option), so the caller must round first. Matches the
            // Math.round() already used in the no-t fallback string below.
            : (t ? t('projectionBody', investmentAmount, PROJECTION_YEARS, Math.round(projectionAmount)) :
                `$${Number(investmentAmount || 0).toLocaleString('en-US')} in this pool grows to ~${_formatUsd(projectionAmount, 0)} in ${PROJECTION_YEARS}y at current rates.`)),
          // Yield-funded thesis line (129): the deposit stays the user's — you keep
          // your money AND it keeps working. Honest framing, no numbers to rail.
          React.createElement('div', { className: 'pool-projection-note' },
            t ? t('projectionKeepNote') : 'Your deposit stays yours — you keep your money, and it keeps working.')
          // The degen-haircut warning and the isAnomalous warning that used to
          // render here moved OUT of this card (still verbatim class/copy) —
          // see the trust-rail fix below the collapsible content. They must
          // survive .calculatorExpanded being false, so they cannot live
          // inside this node (which is itself inside the calculatorExpanded
          // && guard).
        ),

        // Coupon tabs (247 world) — 1 Day / 7 Days / 30 Days with perforated
        // separators; selection state owned by CSS classes. EN labels are the
        // test-pinned strings; behavior unchanged.
        React.createElement('div', { className: 'calc-tabs' },
          ['1day', '7days', '30days'].map(tab => {
            const tabLabels = {
              '1day': tl('poolDetail.calcTab1Day'),
              '7days': tl('poolDetail.calcTab7Days'),
              '30days': tl('poolDetail.calcTab30Days')
            };

            return React.createElement('button', {
              key: tab,
              className: `calc-tab${activeCalculatorTab === tab ? ' active' : ''}`,
              onClick: () => setActiveCalculatorTab(tab)
            }, tabLabels[tab]);
          })
        ),

        // Primary Yield Result (based on selected tab) — 225 round 3c: a
        // plain composed readout, not another gray well; the amount is the
        // section's one strong number (text color, tabular — gradient text
        // is banned).
        React.createElement('div', {
          className: `calc-readout${totalApy === 0 ? ' is-zero' : ''}`
        },
          React.createElement('div', {
            className: 'calc-readout-label',
            onMouseEnter: (e) => {
              const tooltip = document.createElement('div');
              tooltip.textContent = tl('poolDetail.calcEstimateTooltip');
              tooltip.style.cssText = `
                position: absolute;
                bottom: 100%;
                left: 50%;
                transform: translateX(-50%);
                background: var(--cert-ink);
                color: var(--cert-paper);
                padding: 8px 12px;
                border-radius: 4px;
                font-size: 12px;
                font-family: var(--cert-sans);
                text-transform: none;
                letter-spacing: normal;
                white-space: nowrap;
                z-index: 1000;
                margin-bottom: 5px;
                box-shadow: var(--ui-shadow-overlay);
              `;
              tooltip.id = 'earnings-tooltip';
              e.target.appendChild(tooltip);
            },
            onMouseLeave: (e) => {
              const tooltip = document.getElementById('earnings-tooltip');
              if (tooltip) tooltip.remove();
            }
          }, activeCalculatorTab === '1day' ? (t ? t('estimatedDailyEarnings') : 'Estimated Daily Earnings') :
            activeCalculatorTab === '7days' ? (t ? t('estimatedEarnings') : 'Estimated Weekly Earnings') :
              (t ? t('estimatedMonthlyEarnings') : 'Estimated Monthly Earnings')),
          React.createElement('div', {
            className: `calc-readout-amount${isPulsing ? ' yield-pulse-active' : ''}`
          }, isAnomalous ? '—' :
            (activeCalculatorTab === '1day' ? _formatUsd(investmentAmount * totalApy / 365 / 100) :
              activeCalculatorTab === '7days' ? _formatUsd(investmentAmount * totalApy / 52 / 100) :
                _formatUsd(investmentAmount * totalApy / 12 / 100))),
          React.createElement('div', { className: 'calc-readout-basis' },
            t ? t('basedOnInvestment', investmentAmount) : `Based on $${investmentAmount.toLocaleString('en-US')} investment`)
          // The ONE .calc-disclaimer for the whole earnings block moved OUT of
          // this node — see the trust-rail fix below the collapsible content
          // (it must survive calculatorExpanded===false). The isAnomalous
          // .calc-warning that used to duplicate here (210 B2e) stays removed
          // — the single anomaly warning below covers this block.
        ),

      ),

      // Trust-rail fix (post-210 verifier round): the degen-haircut warning,
      // the anomalous-pool warning, and the single .calc-disclaimer MUST
      // render regardless of whether the user has collapsed the calculator
      // — collapsing must never silently drop a trust-rail disclosure or
      // leave the moved repeat CTA's concrete "~$X in 5y" projection label
      // undisclaimed. So these three are siblings of the calculatorExpanded
      // && block above (not nested inside it), placed AFTER the collapsible
      // content and BEFORE the repeat CTA. Same classes/copy as before
      // (verbatim) — only their position in the tree moved from "inside the
      // guard" to "always". In the default expanded state this renders in
      // the exact same visual order as before (right after the toggle+
      // readout, right before the repeat CTA).
      applyDegenHaircut && React.createElement('div', { className: 'calc-warning' },
        t ? t('poolDegenHaircutNote', _formatApy(totalApy)) : `Projected at ⅓ haircut (${_formatApy(totalApy)} headline) — farm rates decay. Active management required.`
      ),
      isAnomalous && React.createElement('div', { className: 'calc-warning' },
        t ? t('calcAnomalyWarning') : '⚠ This rate is anomalous and almost certainly unsustainable.'
      ),
      React.createElement('div', { className: 'calc-disclaimer' },
        t ? t('calcDisclaimer') : 'Estimates based on current rates — yields change constantly. Not financial advice.'
      ),

      // Repeat CTA (210 B3), reduced to a slim contextual TEXT-LEVEL echo
      // (spec 237 — exactly ONE primary-weight composition per page; this is
      // the earnings block's own closing action, not a second hero). Prior
      // rounds (225 round 3c) kept the echo on the `.cta-button-primary`
      // class, which computes to the SAME 54px filled button as the hero —
      // audit C3 caught the contract as still unmet on the render. Now: no
      // `.cta-button-primary`, no `.cta-button-protocol` — a single
      // `.cta-echo-link` (transparent background, underlined text, no fixed
      // height) carries the concrete showConcreteCta projection label to the
      // SAME planner destination as the hero, with `pool_click{source=
      // garden_cta}` unchanged and `ctaPlacement: 'earnings_block'` kept
      // verbatim for report continuity; `ctaPosition: 'calculator'` is new
      // (237's added segmentation — see analytics.js). "Start Earning on
      // <protocol>" is dropped here entirely — it renders once, at the hero.
      React.createElement('div', {
        className: 'pool-action-card pool-cta-echo'
      },
        React.createElement('a', {
          className: 'cta-echo-link',
          href: gardenThisPoolHref,
          onClick: () => {
            if (typeof Analytics !== 'undefined') {
              Analytics.trackPoolClick(pool, 'garden_cta', {
                investmentAmount: Math.round(investmentAmount),
                projectionYears: PROJECTION_YEARS,
                ctaVariant: showConcreteCta ? 'concrete' : 'generic',
                ctaPlacement: 'earnings_block',
                ctaPosition: 'calculator'
              });
            }
          }
        }, showConcreteCta
          // 241: pre-rounded before t() — see projectionBody's call above for why.
          ? (t ? t('gardenThisPoolCtaConcrete', Math.round(projectionAmount), PROJECTION_YEARS)
               : `Garden this pool → ~$${Math.round(projectionAmount).toLocaleString('en-US')} in ${PROJECTION_YEARS}y`)
          : (t ? t('gardenThisPoolCta') : 'Garden this pool →'))
      )
    ),

    // Engraved rule between the document's clauses (247 world). Decorative
    // only: aria-hidden, no text, and the ornament primitives are
    // pointer-events: none, so this can never sit between a user and a
    // control.
    React.createElement('div', { className: 'cert-divider', 'aria-hidden': 'true' },
      React.createElement('span', { className: 'orn-band cert-divider-strand' }),
      React.createElement('span', { className: 'cert-divider-node' }),
      React.createElement('span', { className: 'orn-band cert-divider-strand' })
    ),

    // Collapsible Pool Information — 225 round 3c: reference-weight ledger,
    // not a grid of equal gray boxes.
    React.createElement('div', {
      className: `pool-info-section animate-on-mount ${poolInfoExpanded ? 'expanded' : ''}`
    },
      // Pool Info Header — 247 world: geometry owned by CSS; drawn chevron.
      React.createElement('div', {
        className: 'pool-info-header',
        onClick: () => setPoolInfoExpanded(!poolInfoExpanded)
      },
        React.createElement('div', { className: 'pool-info-title-row' },
          React.createElement('h3', { className: 'pool-section-title', style: { margin: 0 } },
            t ? t('poolInformation') : 'Pool Information'),
          protocolUrl && React.createElement('a', {
            className: 'pool-info-protocol-link',
            href: protocolUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            onClick: (e) => e.stopPropagation()
          }, t ? t('protocol') : 'Protocol↗')
        ),
        React.createElement('div', { className: 'pool-info-toggle' },
          renderChevronIcon()
        )
      ),

      // Expanded Pool Information Content
      poolInfoExpanded && React.createElement('div', {
        className: 'pool-info-content',
        style: {
          animation: 'fadeIn 0.3s ease'
        }
      },
        // Rate-momentum honesty note (103) — full-width, calm. Reuses 071's
        // exact neuro styling. Surfaces 087's kpis.apyMomentum (last − first
        // total APY over the tracked window) as calm cautious-saver language:
        // rising AND falling rates said out loud (degen-honesty precedent).
        // Yields entirely to the 071 volatility note (same divergence boolean)
        // so the two are mutually exclusive, renders nothing when kpis/momentum
        // are missing (live SEO deep-link landings), needs a ≥7-day window, and
        // stays silent below a meaningful move (|momentum| < 0.5, 088.1 covers).
        // Promoted (210 C3) above the tile grid — prose insight outranks
        // reference data.
        (!(mean30dSane &&
          ((pool.apyBase || 0) + (pool.apyReward || 0)) > 0 &&
          pool.apyMean30d > 0 &&
          (Math.max((pool.apyBase || 0) + (pool.apyReward || 0), pool.apyMean30d) /
            Math.min((pool.apyBase || 0) + (pool.apyReward || 0), pool.apyMean30d)) >= 1.5) &&
          pool.kpis && typeof pool.kpis === 'object' &&
          typeof pool.kpis.apyMomentum === 'number' &&
          Number(pool.kpis.historyPoints) >= 7 &&
          Math.abs(pool.kpis.apyMomentum) >= 0.5) &&
        React.createElement('div', {
          className: 'rate-momentum-note pool-info-note'
        },
          (function () {
            var mom = pool.kpis.apyMomentum;
            var hp = Number(pool.kpis.historyPoints);
            if (mom >= 0.5) {
              return t
                ? t('rateMomentumRising', _formatApy(Math.abs(mom)), hp)
                : `This pool's rate has climbed about ${_formatApy(Math.abs(mom))} over the ${hp} days we've tracked it. Rates that rose can slip back just as easily — this page projects on today's rate, not the climb.`;
            }
            return t
              ? t('rateMomentumFalling', _formatApy(Math.abs(mom)), hp)
              : `This pool's rate has eased down about ${_formatApy(Math.abs(mom))} over the ${hp} days we've tracked it. Falling rates are normal once reward emissions taper — worth knowing before you plan a garden around today's number.`;
          })()
        ),

        // TVL-trend honesty note (104) — full-width, calm. Reuses 071's exact
        // neuro styling. Surfaces 087's kpis.tvlTrend (signed fraction of the
        // deposit-base change over the tracked window) as calm cautious-saver
        // language: a shrinking pool that still clears the $10M floor is the
        // ICP-relevant risk; a growing pool is one honest sign, never a
        // guarantee. Yields entirely to the 071 volatility note (same
        // divergence boolean) so a volatile pool shows exactly one note,
        // renders nothing when kpis/tvlTrend are missing (live SEO deep-link
        // landings), needs a ≥7-point window, and stays silent below a
        // meaningful move (|tvlTrend| < 0.25). Promoted (210 C3) above the
        // tile grid — prose insight outranks reference data.
        (!(mean30dSane &&
          ((pool.apyBase || 0) + (pool.apyReward || 0)) > 0 &&
          pool.apyMean30d > 0 &&
          (Math.max((pool.apyBase || 0) + (pool.apyReward || 0), pool.apyMean30d) /
            Math.min((pool.apyBase || 0) + (pool.apyReward || 0), pool.apyMean30d)) >= 1.5) &&
          pool.kpis && typeof pool.kpis === 'object' &&
          typeof pool.kpis.tvlTrend === 'number' &&
          Number(pool.kpis.historyPoints) >= 7 &&
          Math.abs(pool.kpis.tvlTrend) >= 0.25) &&
        React.createElement('div', {
          className: 'tvl-trend-note pool-info-note'
        },
          (function () {
            var tvl = pool.kpis.tvlTrend;
            var hp = Number(pool.kpis.historyPoints);
            var pctStr = _formatNum(Math.round(Math.abs(tvl) * 100)) + '%';
            if (tvl <= -0.25) {
              return t
                ? t('tvlTrendShrinking', pctStr, hp)
                : "This pool's deposits have shrunk about " + pctStr + " over the " + hp + " days we've tracked it. A pool can keep clearing our $10M size floor while quietly losing deposits — worth watching for a garden you plan to hold for years.";
            }
            return t
              ? t('tvlTrendGrowing', pctStr, hp)
              : "This pool's deposits have grown about " + pctStr + " over the " + hp + " days we've tracked it. More deposits isn't a guarantee, but a pool that's holding or gaining size is one honest sign of staying power.";
          })()
        ),

        // The register (247 world) — ledger rows with dot leaders. Label and
        // value are DIVs (childless label divs are the rendered contract
        // test_mean30d_sanity.js reads; #393's span markup broke that pin —
        // this restores the original intent). Same facts, same conditions,
        // same t() keys and formatters.
        React.createElement('div', { className: 'pool-facts' },
          // TVL row (210 C2) — same t('tvl') key and formatCurrency helper
          // the hero's tvl-badge uses.
          React.createElement('div', { className: 'pool-fact-row' },
            React.createElement('div', { className: 'pool-fact-label' }, t ? t('tvl') : 'TVL'),
            React.createElement('div', { className: 'pool-fact-value' }, formatCurrency(pool.tvlUsd))
          ),

          // 30d Mean APY (if available) — substantiates whether today's rate is stable or a spike
          mean30dSane && React.createElement('div', { className: 'pool-fact-row' },
            React.createElement('div', { className: 'pool-fact-label' }, t ? t('apyMean30d') : '30d Mean APY'),
            React.createElement('div', { className: 'pool-fact-value' }, _formatApy(pool.apyMean30d))
          ),

          // 14d Forecast (if available)
          (pool.forecast && typeof pool.forecast.p50 === 'number') && React.createElement('div', { className: 'pool-fact-row' },
            React.createElement('div', { className: 'pool-fact-label' }, t ? t('forecast14d') : '14d AI Forecast'),
            React.createElement('div', { className: 'pool-fact-value' },
              _formatApy(pool.forecast.p50) + ' (' + (t ? t('forecastFloor', _formatApy(pool.forecast.p10)) : 'Floor: ' + _formatApy(pool.forecast.p10)) + ')',
              pool.forecast.crashRisk === 'HIGH' && React.createElement('span', {
                className: 'pool-risk-pill-danger',
                style: { marginLeft: '6px', fontSize: '11px', color: 'var(--color-error, #ef4444)', fontWeight: 600 }
              }, ' ⚠ ' + (t ? t('crashRiskHigh') : 'High Crash Risk')),
              pool.forecast.crashRisk === 'LOW' && React.createElement('span', {
                className: 'pool-risk-pill-safe',
                style: { marginLeft: '6px', fontSize: '11px', color: 'var(--color-success, #10b981)', fontWeight: 600 }
              }, ' ✓ ' + (t ? t('crashRiskLow') : 'Stable Downside'))
            )
          ),

          // Yield Decomposition (if reward yield is present)
          (pool.forecast && typeof pool.forecast.rewardApy === 'number' && pool.forecast.rewardApy > 0) && React.createElement('div', { className: 'pool-fact-row' },
            React.createElement('div', { className: 'pool-fact-label' }, t ? t('yieldDecomp') : 'Yield Mix'),
            React.createElement('div', { className: 'pool-fact-value' },
              `${_formatApy(pool.forecast.organicApy)} ${t ? t('organicLabel') : 'Organic'} / ${_formatApy(pool.forecast.rewardApy)} ${t ? t('rewardLabel') : 'Reward'}`
            )
          ),

          // DeFi Score (if available)
          (pool.defiScore && typeof pool.defiScore.score === 'number') && React.createElement('div', { className: 'pool-fact-row' },
            React.createElement('div', { className: 'pool-fact-label' }, t ? t('defiScore') : 'DeFi Health Score'),
            React.createElement('div', {
              className: 'pool-fact-value',
              title: scoreTooltip,
              style: {
                fontWeight: 600,
                color: pool.defiScore.score >= 75 ? 'var(--color-success, #10b981)' :
                       pool.defiScore.score >= 50 ? 'var(--color-primary, #3b82f6)' : 'var(--color-warning, #f59e0b)'
              }
            }, `${pool.defiScore.score}/100 (${pool.defiScore.rating})`)
          ),

          // Exposure (if available)
          pool.exposure && React.createElement('div', { className: 'pool-fact-row' },
            React.createElement('div', { className: 'pool-fact-label' }, t ? t('exposure') : 'Exposure'),
            React.createElement('div', {
              className: 'pool-fact-value',
              style: { textTransform: 'capitalize' }
            }, pool.exposure)
          ),

          // IL Risk (if available) — flagged in warning color when present, never hidden
          pool.ilRisk && React.createElement('div', { className: 'pool-fact-row' },
            React.createElement('div', { className: 'pool-fact-label' }, t ? t('ilRisk') : 'IL Risk'),
            React.createElement('div', {
              className: 'pool-fact-value',
              style: { color: pool.ilRisk === 'yes' ? 'var(--color-warning)' : undefined }
            }, pool.ilRisk === 'yes' ? (t ? t('yes') : 'Yes') : (t ? t('no') : 'No'))
          )
        ),

        // Tokens Section (if available) — 247 world: the register's schedule.
        // Chip styling owned by .pool-token-chip (the 246-flagged mono-caps
        // remnant is retired with the inline styles); classifier behavior,
        // link targets and truncation rules unchanged.
        (pool.underlyingTokens && pool.underlyingTokens.length > 0) &&
        React.createElement('div', { className: 'pool-tokens-section' },
          React.createElement('div', { className: 'pool-tokens-label' },
            t ? t('underlyingAssets') : 'Underlying Assets'),
          React.createElement('div', { className: 'pool-tokens-list' },
            pool.underlyingTokens.map((token, idx) => {
              const classified = classifyUnderlyingToken(token, pool.chain);

              if (classified.chip) {
                const address = classified.address;

                // Derive display symbol from pool.symbol split on '-' or '/'.
                // addressCount now counts every chip-classified token (not
                // just EVM), so this stays a no-op for EVM-only pools (the
                // count is identical to the old EVM-only filter there).
                const symbolParts = pool.symbol ? pool.symbol.split(/[-\/]/).map(s => s.trim()) : [];
                const addressCount = pool.underlyingTokens.filter(t => classifyUnderlyingToken(t, pool.chain).chip).length;
                const truncated = `${address.slice(0, 6)}...${address.slice(-4)}`;
                const displayText = (symbolParts.length === addressCount && symbolParts[idx])
                  ? symbolParts[idx]
                  : truncated;

                if (classified.href) {
                  return React.createElement('a', {
                    key: idx,
                    className: 'pool-token-chip',
                    href: classified.href,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                    title: token
                  }, displayText + ' ↗');
                }

                // Rule 5 (opaque non-EVM id, e.g. Stellar/Stacks): chip for
                // the truncation treatment, but never a link — we don't know
                // which explorer (if any) resolves it, and blockscan.com is
                // EVM-only, so a guessed link is a guaranteed 404.
                return React.createElement('span', {
                  key: idx,
                  className: 'pool-token-chip',
                  title: token
                }, displayText);
              }

              // Rule 6: not address-shaped (e.g. "coingecko:openeden-tbill")
              // — a short readable slug, not an address. Plain chip, full text.
              return React.createElement('span', {
                key: idx,
                className: 'pool-token-chip'
              }, token);
            })
          )
        )
      )
    ),

    // Engraved rule between Pool Information and Yield Card Terminal
    showCardFlow && React.createElement('div', { className: 'cert-divider', 'aria-hidden': 'true' },
      React.createElement('span', { className: 'orn-band cert-divider-strand' }),
      React.createElement('span', { className: 'cert-divider-node' }),
      React.createElement('span', { className: 'orn-band cert-divider-strand' })
    ),

    // Yield-Funded Virtual Card Terminal (PRD Design 3)
    showCardFlow && React.createElement(YieldCardWidget, {
      lang: lang,
      pool: pool,
      totalApy: totalApy,
      sub: sub,
      t: t,
      formatCurrency: formatCurrency,
      formatUsd: _formatUsd,
      formatNum: _formatNum,
      formatApy: _formatApy,
      riskAssessment: riskAssessment
    })
  );
}

// Simple fade-in animation for calculator
const fadeInStyles = `
@keyframes fadeIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}
`;

// Inject animation styles
if (typeof document !== 'undefined') {
  const styleSheet = document.createElement('style');
  styleSheet.textContent = fadeInStyles;
  document.head.appendChild(styleSheet);
}


// Attach pure calculation helpers and widget for external testing and reuse
PoolDetail.calculateMonthlyYield = calculateMonthlyYield;
PoolDetail.calculateRequiredCapital = calculateRequiredCapital;
PoolDetail.isRungCovered = isRungCovered;
PoolDetail.getYieldCardCatalog = getYieldCardCatalog;
PoolDetail.serializeWaitlistPayload = serializeWaitlistPayload;
PoolDetail.YieldCardWidget = YieldCardWidget;

// Export for use in main app
if (typeof module !== 'undefined' && module.exports) {
  module.exports = PoolDetail;
}