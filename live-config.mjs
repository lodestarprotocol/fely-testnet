// Fely Live Deployment & Phase-0 Launch Configuration.
// Single source of truth for locally pinned bridge deployments, Phase-0 route gating,
// EIP-3085 wallet chain-addition metadata, and live solver error copy.
// Zero external dependencies; safe for strict CSP browser execution and Node tests.

import { CHAINS, TESTNET_CHAINS, isNonZeroAddress } from './fast-bridge-core.mjs';

// Populate ONLY with locally verified on-chain FelynxIntentBridge deployments before
// enabling production signing. Both origin and destination ends must be non-zero.
export const PINNED_LIVE_BRIDGES = Object.freeze({
  14: null, // Flare Mainnet
  42161: null, // Arbitrum One
  8453: null, // Base
  1: null, // Ethereum Mainnet
});

// Verified live testnet FelynxIntentBridge deployments (Round-8 C-1 patched, Coston2 114 <-> Arbitrum Sepolia 421614).
export const PINNED_TESTNET_BRIDGES = Object.freeze({
  114: '0x5c782565a2e7d3a2C5feB6101282564750A1838e', // Coston2 (Round-8 C-1 patched)
  421614: '0xEE5fcBD6858b31e9c7FE32a364450458B2Ac742C', // Arbitrum Sepolia (Round-8 C-1 patched)
});

// Phase 0 accepts USDC and USDT deposits. The solver pays out USDC on remote chains.
// Flip to `true` in Phase-1 once router mode (FXRP / native FLR) is armed on mainnet.
export const LIVE_ROUTER_ENABLED = false;

export const LIVE_API_BASE = 'https://rpc.felynx.xyz';
export const TESTNET_API_BASE = 'https://testnet-api.felynx.xyz';
export const DEV_API_BASE = 'http://127.0.0.1:43880';
// [UI-M1] Independent canonical Flare RPC (separate from LIVE_API_BASE!) so FTSO v2 price checks and
// destination `fills()` verification NEVER trust the quote API server as its own oracle/verifier.
export const FLARE_RPC_URL = 'https://flare-api.flare.network/ext/C/rpc';
export const TESTNET_FLARE_RPC_URL = 'https://coston2-api.flare.network/ext/C/rpc';

// Approved read-only JSON-RPC endpoints for independent destination `fills()` verification
// and EIP-3085 `wallet_addEthereumChain` metadata.
export const LIVE_READ_RPCS = Object.freeze({
  14: FLARE_RPC_URL,
  42161: 'https://arb1.arbitrum.io/rpc',
  8453: 'https://mainnet.base.org',
  1: 'https://ethereum-rpc.publicnode.com',
});

export const TESTNET_READ_RPCS = Object.freeze({
  114: TESTNET_FLARE_RPC_URL,
  421614: 'https://sepolia-rollup.arbitrum.io/rpc',
});

// Canonical EIP-3085 `wallet_addEthereumChain` payloads (triggered automatically on code 4902).
export const CHAIN_ADD_PARAMS = Object.freeze({
  14: Object.freeze({
    chainId: '0xe',
    chainName: 'Flare Mainnet',
    nativeCurrency: Object.freeze({ name: 'Flare', symbol: 'FLR', decimals: 18 }),
    rpcUrls: Object.freeze(['https://flare-api.flare.network/ext/C/rpc', 'https://rpc.felynx.xyz']),
    blockExplorerUrls: Object.freeze(['https://flare-explorer.flare.network']),
  }),
  42161: Object.freeze({
    chainId: '0xa4b1',
    chainName: 'Arbitrum One',
    nativeCurrency: Object.freeze({ name: 'Ether', symbol: 'ETH', decimals: 18 }),
    rpcUrls: Object.freeze(['https://arb1.arbitrum.io/rpc']),
    blockExplorerUrls: Object.freeze(['https://arbiscan.io']),
  }),
  8453: Object.freeze({
    chainId: '0x2105',
    chainName: 'Base',
    nativeCurrency: Object.freeze({ name: 'Ether', symbol: 'ETH', decimals: 18 }),
    rpcUrls: Object.freeze(['https://mainnet.base.org']),
    blockExplorerUrls: Object.freeze(['https://basescan.org']),
  }),
});

export const TESTNET_CHAIN_ADD_PARAMS = Object.freeze({
  114: Object.freeze({
    chainId: '0x72',
    chainName: 'Flare Testnet Coston2',
    nativeCurrency: Object.freeze({ name: 'Coston2 Flare', symbol: 'C2FLR', decimals: 18 }),
    rpcUrls: Object.freeze(['https://coston2-api.flare.network/ext/C/rpc']),
    blockExplorerUrls: Object.freeze(['https://coston2-explorer.flare.network']),
  }),
  421614: Object.freeze({
    chainId: '0x66eee',
    chainName: 'Arbitrum Sepolia',
    nativeCurrency: Object.freeze({ name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 }),
    rpcUrls: Object.freeze(['https://sepolia-rollup.arbitrum.io/rpc']),
    blockExplorerUrls: Object.freeze(['https://sepolia.arbiscan.io']),
  }),
});

// The build and the asset picker must agree on which networks have deployed bridges.
export function pinnedRemoteChains(chains, bridges) {
  if (!isNonZeroAddress(bridges?.[chains.flare.chainId])) return [];
  return [chains.arbitrum, chains.base, chains.ethereum].filter(
    (chain) => chain && isNonZeroAddress(bridges?.[chain.chainId]),
  );
}

export function hasAnyPinnedLiveCorridor(bridges = PINNED_LIVE_BRIDGES) {
  return pinnedRemoteChains(CHAINS, bridges).length > 0;
}

/**
 * Returns true if the Coston2 <-> Arbitrum Sepolia testnet corridor has locally pinned non-zero bridges on both ends.
 */
export function hasAnyPinnedTestnetCorridor(bridges = PINNED_TESTNET_BRIDGES) {
  return pinnedRemoteChains(TESTNET_CHAINS, bridges).length > 0;
}

/**
 * Determine whether a token pair is enabled in live mode.
 * In Phase-0 (`routerEnabled: false`), only direct stablecoin routes (USDC/USDT to USDt0, USDt0 to USDC)
 * are offered; FXRP and native FLR router routes remain showcase-only in Simulator mode until Phase 1.
 */
export function isRouteLiveEnabled(
  fromChain,
  payToken,
  toChain,
  receiveToken,
  { routerEnabled = LIVE_ROUTER_ENABLED, flareChain = CHAINS.flare } = {},
) {
  if (!fromChain || !toChain || !payToken || !receiveToken) return false;
  if (fromChain.chainId === toChain.chainId) return false;
  const network = flareChain?.chainId === TESTNET_CHAINS.flare.chainId ? TESTNET_CHAINS : CHAINS;
  const flare = network.flare;
  if (flareChain?.chainId !== flare.chainId) return false;
  const fromFlare = fromChain.chainId === flare.chainId;
  if (!fromFlare && toChain.chainId !== flare.chainId) return false;

  // Match both token addresses to the selected networks. Symbols alone cannot
  // distinguish, for example, Arbitrum USDC from Base USDC.
  const remoteId = fromFlare ? toChain.chainId : fromChain.chainId;
  const remote = Object.values(network).find((chain) => chain.chainId === remoteId);
  if (!remote) return false;
  const matches = (token, expected) => typeof token.address === 'string' &&
    token.address.toLowerCase() === expected?.address.toLowerCase();
  const stable = fromFlare ? receiveToken : payToken;
  if (!matches(stable, remote.tokens.USDC) && !matches(stable, remote.tokens.USDT)) return false;
  if (fromFlare) return matches(payToken, flare.tokens.USDT0) && matches(receiveToken, remote.tokens.USDC);
  if (matches(receiveToken, flare.tokens.USDT0)) return true;
  return routerEnabled === true &&
    (matches(receiveToken, flare.tokens.FXRP) || matches(receiveToken, flare.tokens.FLR));
}

/**
 * Map real solver API (`solver/api.mjs` + `solver/engine.mjs`) and widget validation reason codes
 * into clear, non-technical, honest user messages.
 */
export function formatLiveQuoteError(reason, { isPreview = false } = {}) {
  if (!reason) return '';
  const r = String(reason);
  if (r === 'below_min_amount') return 'The minimum transfer is $5.';
  if (r === 'above_max_amount' || r === 'above_bridge_max_order') {
    return isPreview ? 'The maximum transfer is $2,500.' : 'Exceeds the current per-transfer cap.';
  }
  if (r === 'insufficient_dest_liquidity' || r === 'insufficient_liquidity') {
    return 'Solver liquidity on the destination chain is temporarily low. Try a smaller amount.';
  }
  if (r === 'origin_bridge_paused') return 'New transfers are temporarily paused on this network.';
  if (r === 'unpinned') return 'Bridge addresses for this route are awaiting verification.';
  if (r === 'solver_dry_run') return 'The solver is in rehearsal mode. Live transfers are unavailable.';
  if (r === 'solver_halted') return 'Fast fills are temporarily paused for safety checks. Please try again shortly.';
  if (r === 'solver_busy_retry') return 'Solver is busy right now. Please refresh in a moment.';
  if (r === 'depeg_guard_triggered') return 'Stablecoin peg spread is temporarily outside safety limits.';
  if (r === 'origin_token_not_enabled') {
    return 'This token is not enabled on the origin bridge yet.';
  }
  if (r === 'unsupported_origin_token' || r === 'unsupported_dest_token') {
    return 'This asset is not enabled on the live corridor yet.';
  }
  if (r === 'fill_deadline_too_far' || r === 'fill_deadline_too_close') {
    return 'Quote timing window expired. Please refresh.';
  }
  if (r === 'inconsistent_quote' || r === 'quote_origin_token_mismatch' || r === 'quote_dest_token_mismatch') {
    return 'The quote did not match this route or fee limit. Please refresh.';
  }
  if (r === 'router_price_oracle_required' || r.includes('ftso')) {
    return 'Couldn\u2019t verify the price on Flare. Refresh the quote.';
  }
  if (['router_min_dest_tampered', 'invalid_router_price_reference', 'invalid_router_deviation_bound'].includes(r)) {
    return 'Couldn\u2019t verify the minimum received. Refresh the quote.';
  }
  if (r === 'network_error') return 'Could not reach the solver API. Check your connection and refresh.';
  return 'Quote unavailable. Try a different amount or refresh.';
}
