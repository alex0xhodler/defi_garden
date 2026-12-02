/* Canonical natural-language query parser, index builder, and live typeahead
 * model shared by the landing search bar (landing.js) and the analytics app
 * (app.js). Pure UMD — no React, no build step, no network calls.
 *
 * Browser: <script defer src="search-nl.js"> exposes window.SearchNL.
 * Node:    require('./search-nl.js') exports the identical API for tests.
 */
(function (root) {
  'use strict';

  var RAILS = (typeof module !== 'undefined' && module.exports)
    ? require('./trust-rails.js')
    : (root.TRUST_RAILS || { APY_SANITY_LIMIT: 1000, DEFAULT_MIN_TVL: 100000 });

  var APY_SANITY_LIMIT = RAILS.APY_SANITY_LIMIT || 1000;
  var DEFAULT_MIN_TVL = RAILS.DEFAULT_MIN_TVL || 100000;
  var NO_SUPPLY_YIELD_EPSILON = 0.01;

  var POPULAR_CHAINS = [
    'Ethereum', 'Arbitrum', 'Polygon', 'Optimism', 'Base', 'BNB Chain',
    'Avalanche', 'Solana', 'Fantom', 'Linea', 'Gnosis', 'Celo', 'Moonbeam',
    'Cronos', 'zkSync Era'
  ];

  var DEFAULT_TOKENS = [
    'USDC', 'USDT', 'DAI', 'USDS', 'SUSDS', 'USDE', 'SUSDE', 'ETH', 'WETH',
    'STETH', 'WSTETH', 'WEETH', 'BTC', 'WBTC', 'CBBTC', 'SOL', 'JITOSOL',
    'AAVE', 'CRV', 'UNI', 'LINK', 'COMP', 'GHO', 'FRAX', 'PYUSD', 'EURC', 'PT'
  ];

  var DEFAULT_CHAINS = [
    'Ethereum', 'Base', 'Arbitrum', 'Solana', 'Optimism', 'Polygon',
    'Avalanche', 'BNB Chain', 'Plasma', 'Gnosis', 'Celo', 'Linea',
    'Fantom', 'zkSync Era', 'Robinhood Chain'
  ];

  var DEFAULT_PROTOCOLS = [
    { friendlyName: 'Aave', originalNames: ['aave', 'aave-v2', 'aave-v3'] },
    { friendlyName: 'Morpho', originalNames: ['morpho', 'morpho-blue'] },
    { friendlyName: 'Sky lending', originalNames: ['sky-lending'] },
    { friendlyName: 'Lido', originalNames: ['lido'] },
    { friendlyName: 'Pendle', originalNames: ['pendle'] },
    { friendlyName: 'Maple', originalNames: ['maple'] },
    { friendlyName: 'Kamino lend', originalNames: ['kamino-lend'] },
    { friendlyName: 'Compound', originalNames: ['compound', 'compound-v2', 'compound-v3'] },
    { friendlyName: 'Curve', originalNames: ['curve', 'curve-dex'] },
    { friendlyName: 'Uniswap', originalNames: ['uniswap', 'uniswap-v2', 'uniswap-v3'] },
    { friendlyName: 'Aerodrome', originalNames: ['aerodrome', 'aerodrome-slipstream'] },
    { friendlyName: 'Euler', originalNames: ['euler'] },
    { friendlyName: 'Sparklend', originalNames: ['sparklend', 'spark'] },
    { friendlyName: 'Fluid lending', originalNames: ['fluid-lending', 'fluid-dex', 'fluid'] },
    { friendlyName: 'Ethena usde', originalNames: ['ethena-usde', 'ethena'] },
    { friendlyName: 'Ether.fi', originalNames: ['ether.fi', 'ether.fi-stake'] },
    { friendlyName: 'Jito', originalNames: ['jito', 'jito-liquid-staking'] },
    { friendlyName: 'Venus', originalNames: ['venus', 'venus-core-pool'] },
    { friendlyName: 'Convex', originalNames: ['convex', 'convex-finance'] },
    { friendlyName: 'Yearn', originalNames: ['yearn', 'yearn-finance'] },
    { friendlyName: 'Balancer', originalNames: ['balancer', 'balancer-v2'] },
    { friendlyName: 'GMX', originalNames: ['gmx', 'gmx-v2-perps'] },
    { friendlyName: 'Raydium', originalNames: ['raydium'] },
    { friendlyName: 'Orca', originalNames: ['orca'] },
    { friendlyName: 'Marinade', originalNames: ['marinade'] },
    { friendlyName: 'Ondo yield assets', originalNames: ['ondo-yield-assets', 'ondo'] }
  ];

  var CATEGORIES = ['Lending', 'Staking', 'LP/DEX', 'RWA', 'Yield Derivatives', 'Yield Farming'];

  var CATEGORY_ALIASES = {
    'Lending': ['lending', 'lend', 'lender', 'lenders', 'borrow', 'money market'],
    'Staking': ['staking', 'stake', 'lst', 'liquid staking'],
    'LP/DEX': ['lp', 'dex', 'liquidity', 'swap', 'amm', 'pool'],
    'RWA': ['rwa', 'real world assets', 'real-world', 'treasury', 'tbill'],
    'Yield Derivatives': ['yield derivatives', 'pendle', 'pt', 'yt', 'fixed yield'],
    'Yield Farming': ['farming', 'farm']
  };

  var LENDING_PROTOCOLS = [
    'aave', 'aave-v2', 'aave-v3', 'compound', 'compound-v2', 'compound-v3',
    'morpho', 'morpho-blue', 'spark', 'sparklend', 'maple', 'euler', 'radiant',
    'iron-bank', 'cream', 'benqi-lending', 'venus', 'tectonic', 'moonwell',
    'strike', 'granary', 'pac-finance', 'dforce', 'annex', 'sky-lending',
    'kamino-lend', 'fluid-lending'
  ];

  var DEX_LP_PROTOCOLS = [
    'uniswap', 'uniswap-v2', 'uniswap-v3', 'curve', 'curve-dex', 'balancer',
    'balancer-v2', 'pancakeswap', 'pancakeswap-v2', 'pancakeswap-v3', 'sushiswap',
    'quickswap', 'traderjoe', 'spookyswap', 'spiritswap', 'honeyswap', 'dfyn',
    'viperswap', 'pangolin', 'lydia', 'defiswap', 'varen', 'levinswap',
    'aerodrome', 'aerodrome-slipstream', 'velodrome', 'solidly', 'bancor',
    'kyberswap', 'dodoex', '1inch', 'osmosis', 'raydium', 'orca'
  ];

  var STAKING_PROTOCOLS = [
    'lido', 'rocket-pool', 'rocketpool', 'ether.fi', 'ether.fi-stake', 'stakewise',
    'jito', 'jito-liquid-staking', 'marinade', 'binance-staked-eth', 'coinbase-wrapped-staked-eth',
    'frax', 'frax-ether', 'benqi', 'benqi-staked-avax', 'staked-frax-ether',
    'ankr', 'pstake', 'stader', 'chorus-one', 'figment'
  ];

  var YIELD_DERIVATIVES_PROTOCOLS = [
    'pendle', 'spectra', 'spectra-v2', 'spectra-metavaults', 'termmax', 'napier',
    'sense', 'notional', 'element'
  ];

  var RWA_PROTOCOLS = [
    'ondo', 'centrifuge', 'goldfinch', 'openeden', 'matrixdock', 'midas-rwa',
    'midas', 'usual', 'credix', 'clearpool', 'maple', 'superstate', 'franklin',
    'backed', 'hashnote', 'mountain-protocol'
  ];

  function classifyPoolTypeLocal(pool) {
    if (!pool || !pool.project) return 'Yield Farming';
    var projectName = String(pool.project).toLowerCase().replace(/\s+/g, '-');
    if (RWA_PROTOCOLS.some(function (p) { return projectName.indexOf(p) !== -1; })) return 'RWA';
    if (YIELD_DERIVATIVES_PROTOCOLS.some(function (p) { return projectName.indexOf(p) !== -1; })) return 'Yield Derivatives';
    if (pool.poolMeta && String(pool.poolMeta).toLowerCase().indexOf('lending') !== -1) return 'Lending';
    if (LENDING_PROTOCOLS.some(function (p) { return projectName.indexOf(p) !== -1; })) return 'Lending';
    if (DEX_LP_PROTOCOLS.some(function (p) { return projectName.indexOf(p) !== -1; })) return 'LP/DEX';
    if (STAKING_PROTOCOLS.some(function (p) { return projectName.indexOf(p) !== -1; })) return 'Staking';
    return 'Yield Farming';
  }

  function getPoolType(pool) {
    if (typeof root.getPoolTypeShared === 'function') {
      return root.getPoolTypeShared(pool);
    }
    return classifyPoolTypeLocal(pool);
  }

  function getTotalApy(pool) {
    if (!pool) return 0;
    var hasParts = pool.apyBase !== undefined && pool.apyBase !== null ||
      pool.apyReward !== undefined && pool.apyReward !== null;
    if (hasParts) return (Number(pool.apyBase) || 0) + (Number(pool.apyReward) || 0);
    return Number(pool.apy) || 0;
  }

  function isAnomalousApy(pool) {
    return getTotalApy(pool) > APY_SANITY_LIMIT;
  }

  function hasNoSupplyYield(pool) {
    return getTotalApy(pool) < NO_SUPPLY_YIELD_EPSILON;
  }

  function passesTrustRails(pool, minTvl) {
    var floor = minTvl != null ? minTvl : DEFAULT_MIN_TVL;
    return !!pool && (Number(pool.tvlUsd) || 0) >= floor && (Number(pool.tvlUsd) || 0) > 0 && !isAnomalousApy(pool);
  }

// Natural Language Parsing Function — column-0 declaration preserved so
// test_helpers_parser.js can extract and verify this exact live implementation.
const parseNaturalLanguageQuery = (query, allTokens = [], allChains = [], allProtocols = []) => {
  const lowerQuery = String(query || '').trim().toLowerCase();
  let token = '';
  let chain = '';
  let poolTypes = [];

  if (!lowerQuery) {
    return { token: '', chain: '', poolTypes: [], protocols: [] };
  }

  // --- Parse Token ---
  // Context-aware token extraction with position scoring
  if (allTokens && allTokens.length > 0) {
    // PT maturities are variants of one parent asset. The token inventory is
    // split from pool symbols, so reconstruct only a parent whose underlying
    // token actually exists; unknown PT-* input must not widen to every PT pool.
    const ptParentMatch = lowerQuery.match(/^pt-?([a-z0-9]+)$/i);
    const ptUnderlying = ptParentMatch && allTokens.find(
      t => String(t).toLowerCase() === ptParentMatch[1].toLowerCase()
    );
    const exactTokenMatch = allTokens.find(t => t.toLowerCase() === lowerQuery);
    if (ptParentMatch) {
      if (ptUnderlying) token = `PT-${String(ptUnderlying).toUpperCase()}`;
    } else if (exactTokenMatch) {
      token = exactTokenMatch;
    } else {
      // Split query into words for context analysis
      const words = lowerQuery.split(/\s+/);

      // Filter out qualifier words that aren't tokens
      const qualifierWords = ['best', 'highest', 'top', 'good', 'great', 'yields', 'yield', 'farming', 'opportunities', 'rates', 'apy'];
      const filteredWords = words.filter(word => !qualifierWords.includes(word));

      // Find chain context indicators to exclude words after them
      const chainIndicators = ['on', 'chain', 'network', 'blockchain'];
      let tokenCandidateWords = [];
      let wordsAfterChainIndicators = [];

      for (let i = 0; i < filteredWords.length; i++) {
        if (chainIndicators.includes(filteredWords[i])) {
          // Stop including words after chain indicators
          tokenCandidateWords = filteredWords.slice(0, i);
          wordsAfterChainIndicators = filteredWords.slice(i + 1);
          break;
        }
      }

      // If no chain indicators found, use first few filtered words (typically tokens come first)
      if (tokenCandidateWords.length === 0) {
        tokenCandidateWords = filteredWords.slice(0, Math.min(3, filteredWords.length));
      }

      const tokenCandidateText = tokenCandidateWords.join(' ');

      // Common trading tokens (prioritize these)
      const commonTokens = ['USDC', 'USDT', 'DAI', 'ETH', 'WETH', 'BTC', 'WBTC', 'UNI', 'LINK', 'AAVE', 'COMP', 'MKR'];

      // Common English stop-words that collide with 2-letter token symbols (MY, GO, IS, etc.)
      const multiWordStopTokens = new Set(['my', 'on', 'in', 'to', 'of', 'for', 'by', 'at', 'or', 'is', 'it', 'as', 'an', 'me', 'we', 'no', 'so', 'up', 'if', 'do', 'go', 'us', 'be']);

      // Score tokens based on context and priority
      const tokenScores = [];

      for (const t of allTokens) {
        const tokenLower = t.toLowerCase();
        if (words.length > 1 && multiWordStopTokens.has(tokenLower)) {
          continue;
        }
        const escapedToken = tokenLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const wordBoundaryRegex = new RegExp(`\\b${escapedToken}\\b`, 'i');

        // Skip if this token appears after chain indicators (likely it's being used as a chain name)
        if (wordsAfterChainIndicators.some(word => word.toLowerCase() === tokenLower)) {
          continue;
        }

        if (wordBoundaryRegex.test(tokenCandidateText)) {
          let score = 0;

          // Position scoring: earlier words get higher scores
          const tokenPosition = tokenCandidateText.toLowerCase().indexOf(tokenLower);
          score += Math.max(0, 100 - tokenPosition * 10);

          // Common token bonus
          if (commonTokens.includes(t)) {
            score += 50;
          }

          // Length bonus (prefer longer, more specific tokens)
          score += t.length * 2;

          tokenScores.push({ token: t, score });
        }
      }

      // Sort by score and pick the highest
      if (tokenScores.length > 0) {
        tokenScores.sort((a, b) => b.score - a.score);
        token = tokenScores[0].token;
      }

      // Only match plural/suffix forms of tokens >= 5 chars when the candidate
      // word isn't a chain, qualifier, or protocol name — never match short
      // substrings ("min" in "kamino", "comp" in "compare", "bal" in "global")
      // mid-word, which would hijack NL queries and negative regressions alike.
      if (!token && tokenCandidateWords.length > 0) {
        const chainNames = ['eth', 'ethereum', 'polygon', 'matic', 'arb', 'arbitrum', 'op', 'optimism', 'bnb', 'bsc', 'binance', 'avax', 'avalanche', 'sol', 'solana', 'ftm', 'fantom', 'zksync', 'base', 'linea', 'celo', 'gnosis', 'moonbeam', 'cronos'];
        const qualifierWordsCheck = ['best', 'highest', 'top', 'good', 'great', 'yields', 'yield', 'farming', 'opportunities', 'rates', 'apy', 'compare', 'comparison', 'global', 'balance'];
        for (const t of allTokens) {
          const tokenLower = t.toLowerCase();
          if (tokenLower.length < 5 || chainNames.includes(tokenLower) || qualifierWordsCheck.includes(tokenLower)) {
            continue;
          }
          if (wordsAfterChainIndicators.some(word => word.toLowerCase() === tokenLower)) {
            continue;
          }
          if (tokenCandidateWords.some(word => !qualifierWordsCheck.includes(word) && (word === tokenLower + 's'))) {
            token = t;
            break;
          }
        }
      }
    }
  }

  // --- Parse Chain ---
  // Mapping for common chain aliases
  const chainAliases = {
    'eth': 'Ethereum',
    'ethereum': 'Ethereum',
    'polygon': 'Polygon',
    'matic': 'Polygon',
    'arb': 'Arbitrum',
    'arbitrum': 'Arbitrum',
    'op': 'Optimism',
    'optimism': 'Optimism',
    'bnb': 'BNB Chain',
    'bsc': 'BNB Chain',
    'binance': 'BNB Chain',
    'avax': 'Avalanche',
    'avalanche': 'Avalanche',
    'sol': 'Solana',
    'solana': 'Solana',
    'ftm': 'Fantom',
    'fantom': 'Fantom',
    'zksync': 'zkSync Era',
    'base': 'Base',
    'linea': 'Linea',
    'celo': 'Celo',
    'gnosis': 'Gnosis',
    'moonbeam': 'Moonbeam',
    'cronos': 'Cronos'
  };

  if (allChains && allChains.length > 0) {
    const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wordsAfter = lowerQuery.match(/\b(?:on|in|chain|network|blockchain)\s+([a-z0-9.-]+)/i);
    const explicitChainWord = wordsAfter ? wordsAfter[1].toLowerCase() : '';
    const tokenCollisionAliases = new Set(['eth', 'sol', 'arb', 'op', 'bnb', 'avax', 'matic', 'ftm']);

    // 1) Explicit chain context ("on eth", "on base", "in arbitrum") wins first
    if (explicitChainWord) {
      if (chainAliases[explicitChainWord] && allChains.includes(chainAliases[explicitChainWord])) {
        chain = chainAliases[explicitChainWord];
      } else {
        const directExplicit = allChains.find(c => c.toLowerCase() === explicitChainWord);
        if (directExplicit) chain = directExplicit;
      }
    }

    // 2) General chain aliases, skipping short colliding ticker aliases when
    //    that exact ticker was just parsed as the token (so bare "ETH" -> all
    //    ETH pools rather than locking to Ethereum, while "ethereum" still
    //    resolves to Chain: Ethereum and "eth on base" resolves to ETH + Base).
    if (!chain) {
      for (const alias in chainAliases) {
        if (token && token.toLowerCase() === alias && tokenCollisionAliases.has(alias)) {
          continue;
        }
        const aliasRegex = new RegExp(`\\b${escapeRegex(alias)}\\b`, 'i');
        if (aliasRegex.test(lowerQuery)) {
          const matchedChain = chainAliases[alias];
          if (allChains.includes(matchedChain)) {
            chain = matchedChain;
            break;
          }
        }
      }
    }

    if (!chain) {
      for (const c of allChains) {
        const chainRegex = new RegExp(`\\b${escapeRegex(c.toLowerCase())}\\b`, 'i');
        if (chainRegex.test(lowerQuery)) {
          chain = c;
          break;
        }
      }
    }
  }

  // --- Parse Pool Types ---
  if (/\blend(ing|ers?)?\b/.test(lowerQuery)) {
    poolTypes.push('Lending');
  }
  if (lowerQuery.includes('lp') || lowerQuery.includes('dex')) {
    poolTypes.push('LP/DEX');
  }
  if (lowerQuery.includes('staking') || lowerQuery.includes('stake')) {
    poolTypes.push('Staking');
  }
  if (/\brwa\b/.test(lowerQuery) || /real[\s-]world/.test(lowerQuery)) {
    poolTypes.push('RWA');
  }
  if (/\bpendle\b/.test(lowerQuery) || /yield[\s-]derivativ/.test(lowerQuery)) {
    poolTypes.push('Yield Derivatives');
  }
  if (lowerQuery.includes('farm') || lowerQuery.includes('farming')) {
    poolTypes.push('Yield Farming');
  }

  poolTypes = [...new Set(poolTypes)];

  // --- Parse Protocols ---
  let protocols = [];
  const protocolAliases = {};

  if (allProtocols && allProtocols.length > 0) {
    allProtocols.forEach(protocol => {
      const friendlyName = protocol.friendlyName || protocol;
      const lowerFriendly = friendlyName.toLowerCase();
      const aliases = [lowerFriendly];

      if (lowerFriendly.includes('v2')) aliases.push(lowerFriendly.replace('v2', 'v-2'));
      if (lowerFriendly.includes('v3')) aliases.push(lowerFriendly.replace('v3', 'v-3'));
      if (lowerFriendly.includes('-')) aliases.push(lowerFriendly.replace(/-/g, ' '));
      if (lowerFriendly.includes(' ')) aliases.push(lowerFriendly.replace(/\s+/g, '-'));

      if (protocol.originalNames && Array.isArray(protocol.originalNames)) {
        protocol.originalNames.forEach(name => {
          aliases.push(name.toLowerCase());
        });
      }

      protocolAliases[friendlyName] = [...new Set(aliases)];
    });
  } else {
    Object.assign(protocolAliases, {
      'Aave': ['aave', 'aave-v2', 'aave-v3'],
      'Compound': ['compound', 'compound-v2', 'compound-v3', 'comp'],
      'Uniswap': ['uniswap', 'uniswap-v2', 'uniswap-v3', 'uni'],
      'Curve': ['curve', 'curve-dex', 'crv'],
      'Morpho': ['morpho', 'morpho-blue'],
      'Euler': ['euler'],
      'Venus': ['venus'],
      'Aerodrome': ['aerodrome', 'aerodrome-slipstream'],
      'PancakeSwap': ['pancakeswap', 'pancakeswap-v2', 'pancakeswap-v3', 'pcs'],
      'Lido': ['lido'],
      'Rocket Pool': ['rocket-pool', 'rocketpool', 'rpl'],
      'Ether.fi': ['ether.fi', 'ether.fi-stake', 'etherfi'],
      'Jito': ['jito', 'jito-liquid-staking'],
      'Marinade': ['marinade'],
      'Raydium': ['raydium'],
      'Orca': ['orca'],
      'Balancer': ['balancer', 'balancer-v2', 'bal'],
      'Yearn': ['yearn', 'yearn-finance', 'yearn-v2'],
      'Pendle': ['pendle', 'pendle-finance'],
      'Sonic': ['sonic', 'sonic-protocol'],
      'Trader Joe': ['trader-joe', 'traderjoe', 'joe'],
      'SpookySwap': ['spookyswap', 'spooky', 'boo'],
      'SushiSwap': ['sushiswap', 'sushi'],
      'Convex': ['convex', 'cvx'],
      'Frax': ['frax', 'frax-finance'],
      'GMX': ['gmx'],
      'Stargate': ['stargate', 'stg']
    });
  }

  const protocolKeywords = ['on', 'via', 'using', 'through', 'from', 'with', 'in'];
  const words = lowerQuery.split(/\s+/);
  const qualifierWords = ['best', 'highest', 'top', 'good', 'great', 'yields', 'yield', 'farming', 'opportunities', 'rates', 'apy'];
  const filteredWords = words.filter(word => !qualifierWords.includes(word));
  const chainNames = ['base', 'ethereum', 'polygon', 'arbitrum', 'optimism', 'avalanche', 'fantom', 'solana', 'binance', 'bnb'];

  for (let i = 0; i < filteredWords.length - 1; i++) {
    if (protocolKeywords.includes(filteredWords[i])) {
      const protocolCandidate = filteredWords[i + 1];
      if (chainNames.includes(protocolCandidate)) continue;
      for (const [friendlyName, aliases] of Object.entries(protocolAliases)) {
        if (aliases.some(alias => alias === protocolCandidate || protocolCandidate.includes(alias))) {
          protocols.push(friendlyName);
          break;
        }
      }
    }
  }

  const genericProtocolWords = new Set([
    'rwa', 'lend', 'lending', 'lenders', 'stake', 'staking', 'dex', 'lp',
    'yield', 'yields', 'finance', 'protocol', 'assets', 'pool', 'pools',
    'core', 'blue', 'lite', 'v1', 'v2', 'v3', 'amm', 'swap', 'perps',
    'chain', 'network', 'markets', 'market', 'vault', 'vaults',
    'eth', 'weth', 'steth', 'wsteth', 'btc', 'wbtc', 'sol', 'usdc', 'usdt',
    'usde', 'usds', 'dai', 'usd', 'eur', 'staked', 'wrapped', 'liquid',
    'coin', 'token', 'cash', 'money', 'earn', 'savings', 'bank', 'base',
    'arbitrum', 'ethereum', 'optimism', 'polygon', 'solana', 'avalanche', 'bsc', 'bnb'
  ]);

  if (protocols.length === 0) {
    const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const [friendlyName, aliases] of Object.entries(protocolAliases)) {
      const aliasMatch = aliases.find(alias => {
        if (chainNames.includes(alias)) return false;
        const isMultiWord = /\s/.test(alias);
        const forwardRegex = new RegExp(
          isMultiWord ? `\\b${escapeRegex(alias)}` : `\\b${escapeRegex(alias)}\\b`,
          'i'
        );
        if (forwardRegex.test(lowerQuery)) return true;
        if (genericProtocolWords.has(lowerQuery)) return false;
        return alias.split(/\s+/).includes(lowerQuery);
      });
      if (aliasMatch) protocols.push(friendlyName);
    }
  }

  if (protocols.length === 0) {
    const firstFilteredWord = filteredWords[0];
    if (firstFilteredWord) {
      for (const [friendlyName, aliases] of Object.entries(protocolAliases)) {
        if (aliases.includes(firstFilteredWord)) {
          protocols.push(friendlyName);
          break;
        }
      }
    }
  }

  protocols = [...new Set(protocols)];

  if (protocols.length > 0 && !chain) {
    const protocolChainMapping = {
      'aerodrome': 'Base',
      'uniswap': 'Ethereum',
      'curve': 'Ethereum'
    };
    for (const protocol of protocols) {
      if (protocolChainMapping[protocol.toLowerCase()]) {
        chain = protocolChainMapping[protocol.toLowerCase()];
        break;
      }
    }
  }

  if (token && (
    protocols.some(p => p.toLowerCase() === token.toLowerCase()) ||
    (lowerQuery === 'rwa' && poolTypes.includes('RWA')) ||
    (lowerQuery === 'lp' && poolTypes.includes('LP/DEX')) ||
    (lowerQuery === 'dex' && poolTypes.includes('LP/DEX'))
  )) {
    token = '';
  }

  return { token, chain, poolTypes, protocols };
};

  function normalizeProtocolName(protocolName) {
    if (!protocolName) return protocolName;
    return protocolName.charAt(0).toUpperCase() + protocolName.slice(1).toLowerCase();
  }

  var PROTOCOL_NAME_MAP = {
    'aave-v2': 'Aave', 'aave-v3': 'Aave', 'aave': 'Aave',
    'compound-v2': 'Compound', 'compound-v3': 'Compound', 'compound': 'Compound',
    'uniswap-v2': 'Uniswap', 'uniswap-v3': 'Uniswap', 'uniswap': 'Uniswap',
    'curve-dex': 'Curve', 'curve': 'Curve',
    'balancer-v2': 'Balancer', 'balancer': 'Balancer',
    'pancakeswap-v2': 'PancakeSwap', 'pancakeswap-v3': 'PancakeSwap', 'pancakeswap-amm': 'PancakeSwap', 'pancakeswap': 'PancakeSwap',
    'aerodrome-slipstream': 'Aerodrome', 'aerodrome': 'Aerodrome',
    'morpho-blue': 'Morpho', 'morpho': 'Morpho',
    'lido': 'Lido',
    'rocket-pool': 'Rocket Pool', 'rocketpool': 'Rocket Pool',
    'ether.fi-stake': 'Ether.fi', 'ether.fi': 'Ether.fi',
    'jito-liquid-staking': 'Jito', 'jito': 'Jito',
    'yearn-finance': 'Yearn', 'yearn': 'Yearn',
    'convex-finance': 'Convex', 'convex': 'Convex',
    'gmx-v2-perps': 'GMX', 'gmx': 'GMX',
    'camelot-v2': 'Camelot', 'camelot-v3': 'Camelot', 'camelot': 'Camelot',
    'venus-core-pool': 'Venus', 'venus': 'Venus',
    'pendle-v2': 'Pendle', 'pendle': 'Pendle',
    'raydium': 'Raydium',
    'orca': 'Orca',
    'marinade': 'Marinade'
  };

  function getFriendlyProtocolName(protocolName) {
    if (!protocolName) return protocolName;
    var key = String(protocolName).toLowerCase();
    return PROTOCOL_NAME_MAP[key] ||
      (protocolName.charAt(0).toUpperCase() + protocolName.slice(1).replace(/-/g, ' '));
  }

  function symbolMatchesToken(poolSymbol, token) {
    if (!poolSymbol || !token) return false;
    var symbol = String(poolSymbol).toUpperCase();
    var wanted = String(token).toUpperCase();
    if (wanted === 'PT' || wanted.indexOf('PT-') === 0) {
      if (symbol.indexOf(wanted) !== 0) return false;
      var boundary = symbol.charAt(wanted.length);
      return !boundary || '-_/ '.indexOf(boundary) !== -1;
    }
    return symbol.indexOf(wanted) !== -1;
  }

  function rankPoolForTypeahead(a, b) {
    var noA = hasNoSupplyYield(a) ? 1 : 0;
    var noB = hasNoSupplyYield(b) ? 1 : 0;
    if (noA !== noB) return noA - noB;
    var tvlDiff = (Number(b.tvlUsd) || 0) - (Number(a.tvlUsd) || 0);
    if (tvlDiff !== 0) return tvlDiff;
    return getTotalApy(b) - getTotalApy(a);
  }

  function buildSearchIndex(pools) {
    var list = Array.isArray(pools) ? pools : [];
    var tokenSet = new Set();
    var chainSet = new Set();
    var tokenStats = Object.create(null);
    var chainStats = Object.create(null);
    var protocolStats = Object.create(null);
    var categoryStats = Object.create(null);
    var railedPools = [];

    for (var i = 0; i < list.length; i++) {
      var pool = list[i];
      if (!pool || !(pool.tvlUsd > 0)) continue;

      if (pool.symbol) {
        var parts = String(pool.symbol).split(/[-_\/\s]/);
        for (var j = 0; j < parts.length; j++) {
          var sym = parts[j].trim().toUpperCase();
          if (sym && sym.length >= 2 && sym.length < 20) tokenSet.add(sym);
        }
      }
      if (pool.chain) chainSet.add(pool.chain);

      if (pool.project) {
        var friendlyName = getFriendlyProtocolName(pool.project);
        if (!protocolStats[friendlyName]) {
          protocolStats[friendlyName] = {
            friendlyName: friendlyName,
            originalNames: new Set([pool.project]),
            poolCount: 0,
            totalTvl: 0,
            maxApy: 0
          };
        } else {
          protocolStats[friendlyName].originalNames.add(pool.project);
        }
        if (passesTrustRails(pool)) {
          var pApy = getTotalApy(pool);
          protocolStats[friendlyName].poolCount++;
          protocolStats[friendlyName].totalTvl += pool.tvlUsd;
          if (pApy > protocolStats[friendlyName].maxApy) protocolStats[friendlyName].maxApy = pApy;
        }
      }

      if (!passesTrustRails(pool)) continue;
      railedPools.push(pool);

      var apy = getTotalApy(pool);
      if (pool.chain) {
        if (!chainStats[pool.chain]) chainStats[pool.chain] = { name: pool.chain, poolCount: 0, totalTvl: 0, maxApy: 0 };
        chainStats[pool.chain].poolCount++;
        chainStats[pool.chain].totalTvl += pool.tvlUsd;
        if (apy > chainStats[pool.chain].maxApy) chainStats[pool.chain].maxApy = apy;
      }

      var cat = getPoolType(pool);
      if (!categoryStats[cat]) categoryStats[cat] = { key: cat, poolCount: 0, totalTvl: 0, maxApy: 0 };
      categoryStats[cat].poolCount++;
      categoryStats[cat].totalTvl += pool.tvlUsd;
      if (apy > categoryStats[cat].maxApy) categoryStats[cat].maxApy = apy;

      if (pool.symbol) {
        var seenTok = Object.create(null);
        var syms = String(pool.symbol).split(/[-_\/\s]/);
        for (var k = 0; k < syms.length; k++) {
          var tok = syms[k].trim().toUpperCase();
          if (!tok || tok.length < 2 || tok.length >= 20 || seenTok[tok]) continue;
          seenTok[tok] = true;
          if (!tokenStats[tok]) tokenStats[tok] = { symbol: tok, poolCount: 0, totalTvl: 0, maxApy: 0 };
          tokenStats[tok].poolCount++;
          tokenStats[tok].totalTvl += pool.tvlUsd;
          if (apy > tokenStats[tok].maxApy) tokenStats[tok].maxApy = apy;
        }
      }
    }

    railedPools.sort(rankPoolForTypeahead);

    var protocols = Object.keys(protocolStats).map(function (key) {
      var entry = protocolStats[key];
      return {
        friendlyName: entry.friendlyName,
        originalNames: Array.from(entry.originalNames),
        poolCount: entry.poolCount,
        totalTvl: entry.totalTvl,
        maxApy: entry.maxApy
      };
    }).sort(function (a, b) { return b.totalTvl - a.totalTvl; });

    var tokenList = Object.keys(tokenStats).map(function (k) { return tokenStats[k]; })
      .sort(function (a, b) { return b.totalTvl - a.totalTvl; });
    var chainList = Object.keys(chainStats).map(function (k) { return chainStats[k]; })
      .sort(function (a, b) { return b.totalTvl - a.totalTvl; });
    var categoryList = CATEGORIES.map(function (cat) {
      return categoryStats[cat] || { key: cat, poolCount: 0, totalTvl: 0, maxApy: 0 };
    });

    return {
      tokens: Array.from(tokenSet).sort(),
      chains: Array.from(chainSet).sort(),
      protocols: protocols,
      tokenList: tokenList,
      chainList: chainList,
      categoryList: categoryList,
      railedPools: railedPools
    };
  }

  function getDefaultSeedIndex(seedPools) {
    var baseTokens = DEFAULT_TOKENS.slice();
    var baseChains = DEFAULT_CHAINS.slice();
    var baseProtocols = DEFAULT_PROTOCOLS.map(function (p) {
      return { friendlyName: p.friendlyName, originalNames: p.originalNames.slice(), poolCount: 0, totalTvl: 0, maxApy: 0 };
    });
    if (Array.isArray(seedPools) && seedPools.length > 0) {
      var extra = buildSearchIndex(seedPools);
      extra.tokens.forEach(function (t) { if (baseTokens.indexOf(t) === -1) baseTokens.push(t); });
      extra.chains.forEach(function (c) { if (baseChains.indexOf(c) === -1) baseChains.push(c); });
      extra.protocols.forEach(function (ep) {
        if (!baseProtocols.some(function (bp) { return bp.friendlyName.toLowerCase() === ep.friendlyName.toLowerCase(); })) {
          baseProtocols.push(ep);
        }
      });
    }
    return {
      tokens: baseTokens.sort(),
      chains: baseChains.sort(),
      protocols: baseProtocols,
      tokenList: baseTokens.map(function (t) { return { symbol: t, poolCount: 0, totalTvl: 0, maxApy: 0 }; }),
      chainList: baseChains.map(function (c) { return { name: c, poolCount: 0, totalTvl: 0, maxApy: 0 }; }),
      categoryList: CATEGORIES.map(function (c) { return { key: c, poolCount: 0, totalTvl: 0, maxApy: 0 }; }),
      railedPools: Array.isArray(seedPools) ? seedPools.filter(function (p) { return passesTrustRails(p); }) : []
    };
  }

  function matchesProtocolFilter(pool, selectedProtocols, allProtocols) {
    if (!selectedProtocols || selectedProtocols.length === 0) return true;
    return selectedProtocols.some(function (selectedProtocol) {
      var target = String(selectedProtocol || '').toLowerCase();
      if (allProtocols && allProtocols.length > 0) {
        var protocolObj = allProtocols.find(function (p) {
          return p && p.friendlyName && p.friendlyName.toLowerCase() === target;
        });
        if (protocolObj && protocolObj.originalNames && protocolObj.originalNames.indexOf(pool.project) !== -1) {
          return true;
        }
      }
      var projectLower = String(pool.project || '').toLowerCase();
      return projectLower.indexOf(target) !== -1 || projectLower.indexOf(target.replace(/\s+/g, '-')) !== -1;
    });
  }

  function matchesChainFilter(pool, chain) {
    if (!chain || chain === 'All') return true;
    if (chain === 'Popular') return POPULAR_CHAINS.indexOf(pool.chain) !== -1;
    return pool.chain === chain;
  }

  function filterPools(pools, filters, allProtocols) {
    var list = Array.isArray(pools) ? pools : [];
    var f = filters || {};
    var token = f.token || '';
    var chain = f.chain || '';
    var poolTypes = Array.isArray(f.poolTypes) ? f.poolTypes : [];
    var protocols = Array.isArray(f.protocols) ? f.protocols : [];

    var matched = [];
    var totalTvl = 0;
    var maxApy = 0;

    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!passesTrustRails(p)) continue;
      if (token && !symbolMatchesToken(p.symbol, token)) continue;
      if (!matchesChainFilter(p, chain)) continue;
      if (poolTypes.length > 0 && poolTypes.indexOf(getPoolType(p)) === -1) continue;
      if (!matchesProtocolFilter(p, protocols, allProtocols)) continue;
      matched.push(p);
      totalTvl += p.tvlUsd;
      var apy = getTotalApy(p);
      if (apy > maxApy) maxApy = apy;
    }

    matched.sort(rankPoolForTypeahead);
    return {
      matchingPools: matched,
      count: matched.length,
      totalTvl: totalTvl,
      maxApy: maxApy,
      topPools: matched.slice(0, 3)
    };
  }

  function buildAnalyticsHref(filters, lang) {
    var f = filters || {};
    var params = new URLSearchParams();
    var token = f.token || '';
    var chain = f.chain || '';
    var poolTypes = Array.isArray(f.poolTypes) ? f.poolTypes.filter(Boolean) : [];
    var protocols = Array.isArray(f.protocols) ? f.protocols.filter(Boolean) : [];

    if (!chain && !token && (protocols.length > 0 || poolTypes.length > 0)) {
      chain = 'All';
    }

    if (token) params.set('token', token);
    if (chain) params.set('chain', chain);
    if (poolTypes.length > 0) params.set('poolTypes', poolTypes.join(','));
    if (protocols.length > 0) params.set('protocols', protocols.map(normalizeProtocolName).join(','));
    if (lang && lang !== 'en') params.set('lang', lang);

    var qs = params.toString();
    return qs ? '/?' + qs : '/?chain=All';
  }

  function resolveSearchTarget(query, index) {
    var clean = String(query || '').trim();
    if (!clean) {
      return {
        query: '',
        token: '',
        chain: '',
        effectiveChain: '',
        poolTypes: [],
        protocols: [],
        chainMode: false,
        hasIntent: false
      };
    }
    var idx = index || getDefaultSeedIndex();
    var parsed = parseNaturalLanguageQuery(clean, idx.tokens, idx.chains, idx.protocols);
    var effectiveChain = parsed.chain || ((!parsed.token && (parsed.protocols.length > 0 || parsed.poolTypes.length > 0)) ? 'All' : '');
    var hasIntent = !!(parsed.token || effectiveChain || parsed.protocols.length > 0 || parsed.poolTypes.length > 0);
    return {
      query: clean,
      token: parsed.token,
      chain: parsed.chain,
      effectiveChain: effectiveChain,
      poolTypes: parsed.poolTypes,
      protocols: parsed.protocols.map(normalizeProtocolName),
      chainMode: !!(effectiveChain && !parsed.token),
      hasIntent: hasIntent
    };
  }

  function sameFilterSet(a, b) {
    if (!a || !b) return false;
    return (a.token || '') === (b.token || '') &&
      (a.chain || '') === (b.chain || '') &&
      JSON.stringify(a.poolTypes || []) === JSON.stringify(b.poolTypes || []) &&
      JSON.stringify((a.protocols || []).map(function (p) { return p.toLowerCase(); })) ===
      JSON.stringify((b.protocols || []).map(function (p) { return p.toLowerCase(); }));
  }

  function matchScore(candidate, lowerQuery) {
    var lower = String(candidate || '').toLowerCase();
    if (!lower) return 0;
    if (lower === lowerQuery) return 100;
    if (lower.indexOf(lowerQuery) === 0) return 80;
    var words = lower.split(/[\s\-_/]+/);
    if (words.some(function (w) { return w.indexOf(lowerQuery) === 0; })) return 60;
    if (lower.indexOf(lowerQuery) !== -1) return 40;
    return 0;
  }

  function buildTypeaheadModel(query, pools, index, options) {
    var opts = options || {};
    var lang = opts.lang || 'en';
    var hasPoolData = !!opts.hasPoolData;
    var clean = String(query || '').trim();
    if (!clean) {
      return { isOpen: false, parsed: null, summary: null, facets: [], pools: [], items: [] };
    }

    var idx = index || getDefaultSeedIndex(pools);
    var resolved = resolveSearchTarget(clean, idx);
    var parsedFilters = {
      token: resolved.token,
      chain: resolved.effectiveChain,
      poolTypes: resolved.poolTypes,
      protocols: resolved.protocols,
      chainMode: resolved.chainMode
    };

    var allPools = Array.isArray(pools) ? pools : (idx.railedPools || []);
    var intentStats = resolved.hasIntent
      ? filterPools(allPools, parsedFilters, idx.protocols)
      : null;

    var summary = null;
    if (resolved.hasIntent) {
      var chips = [];
      if (parsedFilters.token) chips.push({ role: 'token', value: parsedFilters.token });
      if (parsedFilters.protocols.length > 0) chips.push({ role: 'protocol', value: parsedFilters.protocols.join(', ') });
      if (parsedFilters.chain && parsedFilters.chain !== 'All') chips.push({ role: 'chain', value: parsedFilters.chain });
      if (parsedFilters.poolTypes.length > 0) chips.push({ role: 'category', value: parsedFilters.poolTypes.join(', ') });
      if (chips.length === 0 && parsedFilters.chain === 'All') chips.push({ role: 'chain', value: 'All Chains' });

      summary = {
        kind: 'intent',
        key: 'intent',
        chips: chips,
        filters: parsedFilters,
        href: buildAnalyticsHref(parsedFilters, lang),
        count: hasPoolData ? intentStats.count : null,
        maxApy: hasPoolData ? intentStats.maxApy : null,
        totalTvl: hasPoolData ? intentStats.totalTvl : null,
        hasStats: hasPoolData
      };
    }

    // Matching facets across tokens, protocols, chains, categories
    var lower = clean.toLowerCase();
    var rawFacets = [];

    (idx.tokenList || []).forEach(function (t) {
      var ms = matchScore(t.symbol, lower);
      if (ms <= 0) return;
      var filters = { token: t.symbol, chain: '', poolTypes: [], protocols: [], chainMode: false };
      if (summary && sameFilterSet(filters, summary.filters)) return;
      rawFacets.push({
        kind: 'token',
        key: 'token:' + t.symbol,
        label: t.symbol,
        filters: filters,
        href: buildAnalyticsHref(filters, lang),
        count: hasPoolData ? t.poolCount : null,
        maxApy: hasPoolData ? t.maxApy : null,
        totalTvl: hasPoolData ? t.totalTvl : null,
        score: ms * 1000 + Math.min(999, Math.log10((t.totalTvl || 1) + 1) * 50)
      });
    });

    (idx.protocols || []).forEach(function (p) {
      var best = matchScore(p.friendlyName, lower);
      if (p.originalNames) {
        p.originalNames.forEach(function (orig) {
          var s = matchScore(orig, lower);
          if (s > best) best = s;
        });
      }
      if (best <= 0) return;
      var normName = normalizeProtocolName(p.friendlyName);
      var filters = { token: '', chain: 'All', poolTypes: [], protocols: [normName], chainMode: true };
      if (summary && sameFilterSet(filters, summary.filters)) return;
      rawFacets.push({
        kind: 'protocol',
        key: 'protocol:' + normName,
        label: p.friendlyName,
        filters: filters,
        href: buildAnalyticsHref(filters, lang),
        count: hasPoolData ? p.poolCount : null,
        maxApy: hasPoolData ? p.maxApy : null,
        totalTvl: hasPoolData ? p.totalTvl : null,
        score: best * 1000 + Math.min(999, Math.log10((p.totalTvl || 1) + 1) * 50)
      });
    });

    (idx.chainList || []).forEach(function (c) {
      var ms = matchScore(c.name, lower);
      if (ms <= 0) return;
      var filters = { token: '', chain: c.name, poolTypes: [], protocols: [], chainMode: true };
      if (summary && sameFilterSet(filters, summary.filters)) return;
      rawFacets.push({
        kind: 'chain',
        key: 'chain:' + c.name,
        label: c.name,
        filters: filters,
        href: buildAnalyticsHref(filters, lang),
        count: hasPoolData ? c.poolCount : null,
        maxApy: hasPoolData ? c.maxApy : null,
        totalTvl: hasPoolData ? c.totalTvl : null,
        score: ms * 1000 + Math.min(999, Math.log10((c.totalTvl || 1) + 1) * 50)
      });
    });

    (idx.categoryList || []).forEach(function (cat) {
      var best = matchScore(cat.key, lower);
      var aliases = CATEGORY_ALIASES[cat.key] || [];
      aliases.forEach(function (alias) {
        var s = matchScore(alias, lower);
        if (s > best) best = s;
      });
      if (best <= 0) return;
      var filters = { token: '', chain: 'All', poolTypes: [cat.key], protocols: [], chainMode: true };
      if (summary && sameFilterSet(filters, summary.filters)) return;
      rawFacets.push({
        kind: 'category',
        key: 'category:' + cat.key,
        label: cat.key,
        filters: filters,
        href: buildAnalyticsHref(filters, lang),
        count: hasPoolData ? cat.poolCount : null,
        maxApy: hasPoolData ? cat.maxApy : null,
        totalTvl: hasPoolData ? cat.totalTvl : null,
        score: best * 1000 + Math.min(999, Math.log10((cat.totalTvl || 1) + 1) * 50)
      });
    });

    rawFacets.sort(function (a, b) { return b.score - a.score; });
    var facets = rawFacets.slice(0, summary ? 2 : 4);

    // Matching live pools
    var poolItems = [];
    if (hasPoolData && allPools.length > 0) {
      var candidatePools = [];
      if (resolved.hasIntent && intentStats.topPools.length > 0) {
        candidatePools = intentStats.topPools.slice(0, 3);
      } else {
        var terms = lower.split(/\s+/).filter(Boolean);
        var scoredPools = [];
        for (var i = 0; i < allPools.length; i++) {
          var pool = allPools[i];
          if (!passesTrustRails(pool)) continue;
          var sym = String(pool.symbol || '').toLowerCase();
          var proj = String(pool.project || '').toLowerCase();
          var friendly = getFriendlyProtocolName(pool.project).toLowerCase();
          var ch = String(pool.chain || '').toLowerCase();
          var hay = sym + ' ' + proj + ' ' + friendly + ' ' + ch;
          var allTermsMatch = terms.every(function (term) { return hay.indexOf(term) !== -1; });
          if (!allTermsMatch) continue;
          var rel = Math.max(matchScore(sym, lower), matchScore(friendly, lower), matchScore(proj, lower), matchScore(ch, lower));
          scoredPools.push({
            pool: pool,
            rel: rel,
            noYield: hasNoSupplyYield(pool) ? 1 : 0,
            tvl: Number(pool.tvlUsd) || 0
          });
        }
        scoredPools.sort(function (a, b) {
          if (a.noYield !== b.noYield) return a.noYield - b.noYield;
          if (a.rel !== b.rel) return b.rel - a.rel;
          return b.tvl - a.tvl;
        });
        candidatePools = scoredPools.slice(0, 3).map(function (entry) { return entry.pool; });
      }

      poolItems = candidatePools.map(function (p) {
        return {
          kind: 'pool',
          key: 'pool:' + p.pool,
          poolId: p.pool,
          pool: p,
          symbol: p.symbol,
          project: p.project,
          friendlyProject: getFriendlyProtocolName(p.project),
          chain: p.chain,
          apy: getTotalApy(p),
          tvlUsd: p.tvlUsd,
          defiScore: p.defiScore && typeof p.defiScore.score === 'number' ? p.defiScore : null,
          href: '/?pool=' + encodeURIComponent(p.pool) + (lang && lang !== 'en' ? '&lang=' + encodeURIComponent(lang) : '')
        };
      });
    }

    // Fallback quick-explore item when neither NL intent, facets, nor pools match
    if (!summary && facets.length === 0 && poolItems.length === 0) {
      var allStats = hasPoolData ? filterPools(allPools, { chain: 'All' }, idx.protocols) : null;
      summary = {
        kind: 'all',
        key: 'all-yields',
        chips: [{ role: 'chain', value: 'All Chains' }],
        filters: { token: '', chain: 'All', poolTypes: [], protocols: [], chainMode: true },
        href: buildAnalyticsHref({ chain: 'All' }, lang),
        count: hasPoolData ? allStats.count : null,
        maxApy: hasPoolData ? allStats.maxApy : null,
        totalTvl: hasPoolData ? allStats.totalTvl : null,
        hasStats: hasPoolData
      };
    }

    var items = [];
    if (summary) items.push(summary);
    facets.forEach(function (f) { items.push(f); });
    poolItems.forEach(function (p) { items.push(p); });

    return {
      isOpen: true,
      parsed: resolved,
      summary: summary,
      facets: facets,
      pools: poolItems,
      items: items
    };
  }

  function resolveLandingSubmitHref(query, pools, index, lang) {
    var clean = String(query || '').trim();
    if (!clean) return null;
    var idx = index || getDefaultSeedIndex(pools);
    var resolved = resolveSearchTarget(clean, idx);
    if (resolved.hasIntent) {
      return {
        href: buildAnalyticsHref(resolved, lang),
        destination: 'filtered',
        resolved: resolved
      };
    }
    var model = buildTypeaheadModel(clean, pools, idx, { lang: lang, hasPoolData: !!(pools && pools.length) });
    if (model.facets && model.facets.length > 0) {
      return {
        href: model.facets[0].href,
        destination: 'facet',
        resolved: resolved
      };
    }
    if (model.pools && model.pools.length > 0) {
      return {
        href: model.pools[0].href,
        destination: 'pool',
        resolved: resolved
      };
    }
    // Single unknown token ticker (no spaces) still queries ?token=<SYMBOL> directly.
    if (/^[a-z0-9][a-z0-9._-]*$/i.test(clean) && idx.tokens.indexOf(clean.toUpperCase()) !== -1) {
      return {
        href: buildAnalyticsHref({ token: clean.toUpperCase() }, lang),
        destination: 'filtered',
        resolved: resolved
      };
    }
    // Replace the old /?app=1 fallback step: go straight to live results.
    return {
      href: buildAnalyticsHref({ chain: 'All' }, lang),
      destination: 'all',
      resolved: resolved
    };
  }

  function formatUsdCompact(value) {
    var num = Number(value) || 0;
    return '$' + new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(num);
  }

  function formatPct(value) {
    return (Number(value) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
  }

  function formatInt(value) {
    return (Number(value) || 0).toLocaleString('en-US');
  }

  var DEFAULT_UI_COPY = {
    parsedLabel: 'Natural language match',
    filtersLabel: 'Matching filters',
    poolsLabel: 'Matching pools',
    tokenKind: 'Token',
    chainKind: 'Chain',
    protocolKind: 'Protocol',
    categoryKind: 'Category',
    viewResults: 'View results →',
    browseAll: 'Browse all scored yields',
    allChains: 'All chains',
    loadingPools: 'Loading live pool stats…',
    poolCount: function (n) { return n + ' pool' + (String(n) === '1' ? '' : 's'); },
    upToApy: function (apy) { return 'up to ' + apy + ' APY'; },
    tvlLabel: function (tvl) { return tvl + ' TVL'; },
    scoreLabel: 'Score',
    hintKeys: '↑↓ navigate · Enter search · Esc close'
  };

  function uiStr(copy, key) {
    return (copy && copy[key]) ? copy[key] : DEFAULT_UI_COPY[key];
  }

  function roleLabel(copy, role) {
    var map = {
      token: uiStr(copy, 'tokenKind'),
      chain: uiStr(copy, 'chainKind'),
      protocol: uiStr(copy, 'protocolKind'),
      category: uiStr(copy, 'categoryKind')
    };
    return map[role] || role;
  }

  function renderTypeahead(e, model, opts) {
    if (!e || !model || !model.isOpen || !model.items || model.items.length === 0) return null;
    var options = opts || {};
    var copy = options.copy || DEFAULT_UI_COPY;
    var listboxId = options.id || 'search-typeahead';
    var highlightedIndex = typeof options.highlightedIndex === 'number' ? options.highlightedIndex : -1;
    var onHighlight = options.onHighlight || function () {};
    var onSelect = options.onSelect || function () {};
    var isLoadingPools = !!options.isLoadingPools;
    var extraClass = options.className ? (' ' + options.className) : '';

    var summary = model.summary;
    var facets = model.facets || [];
    var pools = model.pools || [];
    var children = [];
    var optionCursor = 0;

    if (summary) {
      var sumIdx = optionCursor++;
      var sumActive = highlightedIndex === sumIdx;
      var chipNodes = (summary.chips || []).map(function (c, ci) {
        var displayVal = c.value === 'All Chains' ? uiStr(copy, 'allChains') : c.value;
        return e('span', { key: c.role + ':' + ci, className: 'st-chip', 'data-role': c.role },
          e('span', { className: 'st-chip-role' }, roleLabel(copy, c.role)),
          e('span', { className: 'st-chip-val' }, displayVal)
        );
      });
      var metaParts = [];
      if (summary.hasStats && summary.count !== null) {
        var cntFn = uiStr(copy, 'poolCount');
        metaParts.push(e('span', { key: 'cnt' }, typeof cntFn === 'function' ? cntFn(formatInt(summary.count)) : formatInt(summary.count)));
        if (summary.maxApy > 0) {
          var apyFn = uiStr(copy, 'upToApy');
          metaParts.push(e('span', { key: 'sep1', className: 'st-sep' }, ' · '));
          metaParts.push(e('span', { key: 'apy' }, typeof apyFn === 'function' ? apyFn(formatPct(summary.maxApy)) : formatPct(summary.maxApy)));
        }
        if (summary.totalTvl > 0) {
          var tvlFn = uiStr(copy, 'tvlLabel');
          metaParts.push(e('span', { key: 'sep2', className: 'st-sep' }, ' · '));
          metaParts.push(e('span', { key: 'tvl' }, typeof tvlFn === 'function' ? tvlFn(formatUsdCompact(summary.totalTvl)) : formatUsdCompact(summary.totalTvl)));
        }
      }
      children.push(
        e('button', {
          key: summary.key,
          type: 'button',
          id: listboxId + '-opt-' + sumIdx,
          role: 'option',
          'aria-selected': sumActive ? 'true' : 'false',
          'data-testid': 'search-typeahead-intent',
          className: 'st-row st-row--intent autocomplete-item' + (sumActive ? ' is-highlighted highlighted' : ''),
          onMouseDown: function (ev) { ev.preventDefault(); },
          onMouseMove: function () { if (!sumActive) onHighlight(sumIdx); },
          onClick: function () { onSelect(summary); }
        },
          e('div', { className: 'st-row-main' },
            e('div', { className: 'st-eyebrow' }, summary.kind === 'all' ? uiStr(copy, 'browseAll') : uiStr(copy, 'parsedLabel')),
            e('div', { className: 'st-chips' }, chipNodes),
            metaParts.length > 0 ? e('div', { className: 'st-meta' }, metaParts) : null
          ),
          e('span', { className: 'st-action' }, uiStr(copy, 'viewResults'))
        )
      );
    }

    if (facets.length > 0) {
      children.push(e('div', { key: 'hdr-facets', className: 'st-section-label', role: 'presentation' }, uiStr(copy, 'filtersLabel')));
      facets.forEach(function (facet) {
        var idx = optionCursor++;
        var active = highlightedIndex === idx;
        var cntFn = uiStr(copy, 'poolCount');
        var apyFn = uiStr(copy, 'upToApy');
        var statStr = '';
        if (facet.count !== null) {
          statStr = typeof cntFn === 'function' ? cntFn(formatInt(facet.count)) : formatInt(facet.count);
          if (facet.maxApy > 0) {
            statStr += ' · ' + (typeof apyFn === 'function' ? apyFn(formatPct(facet.maxApy)) : formatPct(facet.maxApy));
          }
        }
        children.push(
          e('button', {
            key: facet.key,
            type: 'button',
            id: listboxId + '-opt-' + idx,
            role: 'option',
            'aria-selected': active ? 'true' : 'false',
            'data-testid': 'search-typeahead-facet',
            className: 'st-row st-row--facet autocomplete-item' + (active ? ' is-highlighted highlighted' : ''),
            onMouseDown: function (ev) { ev.preventDefault(); },
            onMouseMove: function () { if (!active) onHighlight(idx); },
            onClick: function () { onSelect(facet); }
          },
            e('span', { className: 'st-kind-tag' }, roleLabel(copy, facet.kind)),
            e('span', { className: 'st-facet-name' }, facet.label),
            statStr ? e('span', { className: 'st-facet-stats' }, statStr) : null
          )
        );
      });
    }

    if (pools.length > 0) {
      children.push(e('div', { key: 'hdr-pools', className: 'st-section-label', role: 'presentation' }, uiStr(copy, 'poolsLabel')));
      pools.forEach(function (poolItem) {
        var idx = optionCursor++;
        var active = highlightedIndex === idx;
        var subtitle = poolItem.friendlyProject + ' · ' + poolItem.chain +
          (poolItem.pool && poolItem.pool.poolMeta ? ' · ' + poolItem.pool.poolMeta : '');
        children.push(
          e('button', {
            key: poolItem.key,
            type: 'button',
            id: listboxId + '-opt-' + idx,
            role: 'option',
            'aria-selected': active ? 'true' : 'false',
            'data-testid': 'search-typeahead-pool',
            className: 'st-row st-row--pool autocomplete-item' + (active ? ' is-highlighted highlighted' : ''),
            onMouseDown: function (ev) { ev.preventDefault(); },
            onMouseMove: function () { if (!active) onHighlight(idx); },
            onClick: function () { onSelect(poolItem); }
          },
            e('div', { className: 'st-pool-left' },
              e('div', { className: 'st-pool-title-line' },
                e('span', { className: 'st-pool-symbol' }, poolItem.symbol),
                poolItem.defiScore
                  ? e('span', { className: 'st-score-pill' },
                      poolItem.defiScore.score.toFixed(1) + (poolItem.defiScore.rating ? ' · ' + poolItem.defiScore.rating : '')
                    )
                  : null
              ),
              e('div', { className: 'st-pool-sub' }, subtitle)
            ),
            e('div', { className: 'st-pool-right' },
              e('span', { className: 'st-pool-apy' }, formatPct(poolItem.apy)),
              e('span', { className: 'st-pool-tvl' }, formatUsdCompact(poolItem.tvlUsd))
            )
          )
        );
      });
    }

    children.push(
      e('div', { key: 'st-footer', className: 'st-footer' + (isLoadingPools ? ' is-loading' : ''), role: 'presentation' },
        e('span', null, isLoadingPools ? uiStr(copy, 'loadingPools') : uiStr(copy, 'hintKeys'))
      )
    );

    return e('div', {
      id: listboxId,
      className: 'search-typeahead' + extraClass,
      role: 'listbox',
      'aria-label': uiStr(copy, 'parsedLabel'),
      'data-testid': 'search-typeahead',
      onMouseDown: function (ev) { ev.preventDefault(); }
    }, children);
  }

  var api = {
    APY_SANITY_LIMIT: APY_SANITY_LIMIT,
    DEFAULT_MIN_TVL: DEFAULT_MIN_TVL,
    POPULAR_CHAINS: POPULAR_CHAINS,
    CATEGORIES: CATEGORIES,
    parseNaturalLanguageQuery: parseNaturalLanguageQuery,
    normalizeProtocolName: normalizeProtocolName,
    getFriendlyProtocolName: getFriendlyProtocolName,
    symbolMatchesToken: symbolMatchesToken,
    getPoolType: getPoolType,
    getTotalApy: getTotalApy,
    isAnomalousApy: isAnomalousApy,
    hasNoSupplyYield: hasNoSupplyYield,
    passesTrustRails: passesTrustRails,
    buildSearchIndex: buildSearchIndex,
    getDefaultSeedIndex: getDefaultSeedIndex,
    filterPools: filterPools,
    buildAnalyticsHref: buildAnalyticsHref,
    resolveSearchTarget: resolveSearchTarget,
    buildTypeaheadModel: buildTypeaheadModel,
    resolveLandingSubmitHref: resolveLandingSubmitHref,
    renderTypeahead: renderTypeahead
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.SearchNL = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
