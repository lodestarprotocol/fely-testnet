// Felynx Pro Fast Bridge — Zero-Dependency, CSP-Safe ES Module Core.
// Works identically in modern browsers (ES modules) and Node.js (no npm deps, no eval).
// Every 4-byte selector, event topic0, and return-tuple layout is pinned against src/FelynxIntentBridge.sol
// and out/FelynxIntentBridge.sol/FelynxIntentBridge.json.

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
export const ZERO_BYTES32 = '0x0000000000000000000000000000000000000000000000000000000000000000';

export const BPS = 10_000n;
export const MAX_UINT32 = 0xffff_ffffn;
export const MAX_UINT64 = 0xffff_ffff_ffff_ffffn;
export const MAX_UINT256 = (1n << 256n) - 1n;

// Hard upper bound for exact-amount ERC-20 approvals: rejects MaxUint256, MaxInt256, MaxUint160, MaxUint128, etc.
export const MAX_EXACT_APPROVAL = (1n << 128n) - 2n;

// Contract timing invariants from src/FelynxIntentBridge.sol
export const MAX_FILL_WINDOW_SECS = 86_400; // 24 hours (contract hard cap)
export const MIN_REFUND_DELAY_SECS = 7_200; // 2 hours (contract floor)
export const MAX_REFUND_DELAY_SECS = 86_400; // 24 hours (contract hard cap)
export const MIN_FILL_TIME_LEFT_SECS = 45; // solver refusal floor
export const MIN_OPEN_SEND_TIME_LEFT_SECS = 120; // [W-5] client send floor (75s buffer above solver 45s refusal)

// Tighter client safety defaults (defense-in-depth against malicious quote APIs locking user funds;
// aligned with solver & enclave 1500s [F-3] max fill window)
export const DEFAULT_MAX_CLIENT_FILL_WINDOW_SECS = 1_500; // 25 minutes
export const DEFAULT_MAX_CLIENT_REFUND_DELAY_SECS = 10_800; // 3 hours
export const DEFAULT_REFUND_CLOCK_BUFFER_SECS = 15; // local clock skew buffer vs origin block.timestamp

// Quote economics anti-tampering bounds [W-C1]
export const DEFAULT_MAX_SLIPPAGE_BPS = 200n; // 2.00% max allowed gap between quotedDestAmount and minDestAmount
export const DEFAULT_MAX_DIRECT_COST_BPS = 300n; // 3.00% max allowed variable bridge cost
export const DEFAULT_MAX_FIXED_FEE_USD6 = 2_000_000n; // $2.00 max fixed cost allowance

// Client freshness & benchmark defaults
export const DEFAULT_MAX_QUOTE_AGE_MS = 20_000; // 20s max quote age before send refusal
export const GLACIS_BASELINE_SECS = 1_189; // ~20 min LayerZero/Glacis USD₮0 baseline

// Ethereum mainnet USDT requires resetting a non-zero allowance to 0 before setting a new non-zero allowance.
export const ETHEREUM_USDT = '0xdAC17F958D2ee523a2206206994597C13D831ec7';

// Pin-verified 4-byte selectors from out/FelynxIntentBridge.sol/FelynxIntentBridge.json + ERC-20 standard.
export const SELECTORS = Object.freeze({
  approve: '0x095ea7b3', // approve(address,uint256)
  allowance: '0xdd62ed3e', // allowance(address,address)
  balanceOf: '0x70a08231', // balanceOf(address)
  openIntent: '0x0f43710e', // openIntent(uint64,(uint32,uint32,address,address,address,uint256,uint256,uint64,uint256))
  refund: '0x7249fbb6', // refund(bytes32)
  orders: '0x9c3f1e90', // orders(bytes32)
  fills: '0x20158c44', // fills(bytes32)
  openPaused: '0x8f7cc229', // openPaused()
  maxOrderAmount: '0x28d609bd', // maxOrderAmount(address)
  protocolFeeBps: '0x35659fb8', // protocolFeeBps()
});

// Pin-verified event topic0 hashes from out/FelynxIntentBridge.sol/FelynxIntentBridge.json.
export const EVENTS = Object.freeze({
  IntentOpened: '0xa24cc841658a5ac7ea66ff31837a31a1d4b4389c006444a504ebbabeb797137e',
  Open: '0xa576d0af275d0c6207ef43ceee8c498a5d7a26b8157a32d3fdf361e64371628c',
  IntentFilled: '0x931b1420c6c3cc714f94c5d80cb226835506fb0b1296d791fd2fccecdeb7aa7f',
  IntentSettled: '0x3ab3c9f21dfe362c4f0f38e2aa7822ae2346e3896ce22705126a9006498e6a35',
  IntentRefunded: '0xd1e3d51e5e30d3df29d43e15436a70c5c1540c3ae08b4cc95bbe4d7b3da724c6',
});

const ORDER_STATUS_NAMES = Object.freeze(['NONE', 'OPEN', 'SETTLED', 'REFUNDED']);

// Verified mainnet chain metadata, LayerZero V2 EIDs, and canonical token addresses.
export const CHAINS = Object.freeze({
  flare: Object.freeze({
    key: 'flare',
    name: 'Flare',
    chainId: 14,
    chainHex: '0xe',
    eid: 30295,
    nativeSymbol: 'FLR',
    explorer: 'https://flare-explorer.flare.network',
    tokens: Object.freeze({
      USDT0: Object.freeze({
        symbol: 'USD₮0',
        name: 'Tether USD₮0',
        address: '0xe7cd86e13AC4309349F30B3435a9d337750fC82D',
        decimals: 6,
      }),
      FXRP: Object.freeze({
        symbol: 'FXRP',
        name: 'FAsset XRP',
        address: '0xAd552A648C74D49E10027AB8a618A3ad4901c5bE',
        decimals: 6,
      }),
      FLR: Object.freeze({
        symbol: 'FLR',
        name: 'Flare Native',
        address: ZERO_ADDRESS,
        decimals: 18,
        native: true,
      }),
      WFLR: Object.freeze({
        symbol: 'WFLR',
        name: 'Wrapped Flare',
        address: '0x1D80c49BbBCd1C0911346656B529DF9E5c2F783d',
        decimals: 18,
      }),
      sFLR: Object.freeze({
        symbol: 'sFLR',
        name: 'Staked FLR',
        address: '0x12e605bc104e93B45e1aD99F9e555f659051c2BB',
        decimals: 18,
      }),
    }),
  }),
  arbitrum: Object.freeze({
    key: 'arbitrum',
    name: 'Arbitrum',
    chainId: 42161,
    chainHex: '0xa4b1',
    eid: 30110,
    nativeSymbol: 'ETH',
    explorer: 'https://arbiscan.io',
    tokens: Object.freeze({
      USDC: Object.freeze({
        symbol: 'USDC',
        name: 'USD Coin',
        address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
        decimals: 6,
      }),
      USDT: Object.freeze({
        symbol: 'USDT',
        name: 'Tether USD',
        address: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9',
        decimals: 6,
      }),
    }),
  }),
  base: Object.freeze({
    key: 'base',
    name: 'Base',
    chainId: 8453,
    chainHex: '0x2105',
    eid: 30184,
    nativeSymbol: 'ETH',
    explorer: 'https://basescan.org',
    tokens: Object.freeze({
      USDC: Object.freeze({
        symbol: 'USDC',
        name: 'USD Coin',
        address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        decimals: 6,
      }),
    }),
  }),
  ethereum: Object.freeze({
    key: 'ethereum',
    name: 'Ethereum',
    chainId: 1,
    chainHex: '0x1',
    eid: 30101,
    nativeSymbol: 'ETH',
    explorer: 'https://etherscan.io',
    tokens: Object.freeze({
      USDC: Object.freeze({
        symbol: 'USDC',
        name: 'USD Coin',
        address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        decimals: 6,
      }),
      USDT: Object.freeze({
        symbol: 'USDT',
        name: 'Tether USD',
        address: ETHEREUM_USDT,
        decimals: 6,
      }),
    }),
  }),
});

// Verified live testnet chain metadata (Coston2 <-> Arbitrum Sepolia), LayerZero V2 Testnet EIDs,
// and verified TestnetStableERC20 token deployments.
export const TESTNET_CHAINS = Object.freeze({
  flare: Object.freeze({
    key: 'flare',
    name: 'Coston2',
    chainId: 114,
    chainHex: '0x72',
    eid: 40294,
    nativeSymbol: 'C2FLR',
    explorer: 'https://coston2-explorer.flare.network',
    tokens: Object.freeze({
      USDT0: Object.freeze({
        symbol: 'tUSDT0',
        name: 'Testnet USD₮0',
        address: '0x053328729Ba8AFf96D938ba1DCE45E364Df8FE9A',
        decimals: 6,
      }),
    }),
  }),
  arbitrum: Object.freeze({
    key: 'arbitrum',
    name: 'Arb Sepolia',
    chainId: 421614,
    chainHex: '0x66eee',
    eid: 40231,
    nativeSymbol: 'ETH',
    explorer: 'https://sepolia.arbiscan.io',
    tokens: Object.freeze({
      USDC: Object.freeze({
        symbol: 'tUSDC',
        name: 'Testnet USD Coin',
        address: '0x053328729Ba8AFf96D938ba1DCE45E364Df8FE9A',
        decimals: 6,
      }),
    }),
  }),
});

export const CHAIN_BY_ID = Object.freeze(
  Object.fromEntries([...Object.values(CHAINS), ...Object.values(TESTNET_CHAINS)].map((c) => [c.chainId, c])),
);

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const BYTES32_RE = /^0x[0-9a-fA-F]{64}$/;
const UINT_STR_RE = /^[0-9]+$/;
const HEX_UINT_RE = /^0x[0-9a-fA-F]+$/;
const US_GROUPED_DECIMAL_RE = /^\d{1,3}(,\d{3})+(\.\d*)?$/;
const PLAIN_DECIMAL_RE = /^\d*(\.\d*)?$/;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

// ------------------------------------------------------------------ validation & formatting helpers

// Pure zero-dependency FIPS-202 Keccak-256 (Ethereum 0x01 domain padding) for EIP-55 address checksums ([W-3]).
const KECCAK_RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const KECCAK_ROTC = [1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 2, 14, 27, 41, 56, 8, 25, 43, 62, 18, 39, 61, 20, 44];
const KECCAK_PILN = [10, 7, 11, 17, 18, 3, 5, 16, 8, 21, 24, 4, 15, 23, 19, 13, 12, 2, 20, 14, 22, 9, 6, 1];
const MASK64 = 0xffff_ffff_ffff_ffffn;

function rotl64(x, n) {
  const s = BigInt(n);
  return ((x << s) | (x >> (64n - s))) & MASK64;
}

function keccakF1600(st) {
  const bc = new Array(5);
  for (let r = 0; r < 24; r++) {
    for (let i = 0; i < 5; i++) bc[i] = st[i] ^ st[i + 5] ^ st[i + 10] ^ st[i + 15] ^ st[i + 20];
    for (let i = 0; i < 5; i++) {
      const t = bc[(i + 4) % 5] ^ rotl64(bc[(i + 1) % 5], 1);
      for (let j = 0; j < 25; j += 5) st[j + i] ^= t;
    }
    let t = st[1];
    for (let i = 0; i < 24; i++) {
      const j = KECCAK_PILN[i];
      bc[0] = st[j];
      st[j] = rotl64(t, KECCAK_ROTC[i]);
      t = bc[0];
    }
    for (let j = 0; j < 25; j += 5) {
      for (let i = 0; i < 5; i++) bc[i] = st[j + i];
      for (let i = 0; i < 5; i++) st[j + i] ^= (~bc[(i + 1) % 5] & MASK64) & bc[(i + 2) % 5];
    }
    st[0] ^= KECCAK_RC[r];
  }
}

function keccak256AsciiHex(str) {
  const rate = 136;
  const st = new Array(25).fill(0n);
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0xff;
  let offset = 0;
  const absorbBlock = (blk) => {
    for (let i = 0; i < rate; i += 8) {
      let lane = 0n;
      for (let b = 0; b < 8; b++) lane |= BigInt(blk[i + b]) << BigInt(b * 8);
      st[i >> 3] ^= lane;
    }
    keccakF1600(st);
  };
  while (bytes.length - offset >= rate) {
    absorbBlock(bytes.subarray(offset, offset + rate));
    offset += rate;
  }
  const rem = bytes.length - offset;
  const pad = new Uint8Array(rate);
  pad.set(bytes.subarray(offset));
  pad[rem] = 0x01;
  pad[rate - 1] |= 0x80;
  absorbBlock(pad);
  let out = '';
  for (let i = 0; i < 4; i++) {
    let lane = st[i];
    for (let b = 0; b < 8; b++) {
      out += Number((lane >> BigInt(b * 8)) & 0xffn).toString(16).padStart(2, '0');
    }
  }
  return out;
}

export function isAddress(value) {
  return typeof value === 'string' && ADDR_RE.test(value);
}

export function isNonZeroAddress(value) {
  return isAddress(value) && value.toLowerCase() !== ZERO_ADDRESS;
}

/**
 * [W-3] Compute canonical EIP-55 mixed-case checksum address (zero dependencies).
 */
export function toChecksumAddress(value) {
  if (!isAddress(value)) throw new TypeError('invalid EVM address');
  const lower = value.slice(2).toLowerCase();
  const hash = keccak256AsciiHex(lower);
  let out = '0x';
  for (let i = 0; i < 40; i++) {
    const ch = lower[i];
    out += ch >= 'a' && ch <= 'f' && parseInt(hash[i], 16) >= 8 ? ch.toUpperCase() : ch;
  }
  return out;
}

/**
 * [W-3] Validate EIP-55 checksum: accepts all-lowercase, all-uppercase, or valid EIP-55 mixed-case;
 * rejects corrupted mixed-case typos.
 */
export function isValidChecksumAddress(value) {
  if (!isAddress(value)) return false;
  const body = value.slice(2);
  if (body === body.toLowerCase() || body === body.toUpperCase()) return true;
  return value === toChecksumAddress(value);
}

export function isValidRecipientAddress(value) {
  return isNonZeroAddress(value) && isValidChecksumAddress(value);
}

export function isBytes32(value) {
  return typeof value === 'string' && BYTES32_RE.test(value);
}

/**
 * Normalize EIP-1193 wallet chain IDs (hex string "0xe", "0xE", decimal "14", number 14, or bigint 14n).
 * [W-L1] Parses both decimal and hex strings via BigInt before safe-integer bounds check so values
 * above Number.MAX_SAFE_INTEGER (e.g. "9007199254740993") are never silently rounded into a valid ID.
 */
export function normalizeChainId(id) {
  if (typeof id === 'number') return Number.isSafeInteger(id) && id > 0 ? id : NaN;
  if (typeof id === 'bigint') return id > 0n && id <= MAX_SAFE_BIGINT ? Number(id) : NaN;
  if (typeof id !== 'string') return NaN;
  const s = id.trim();
  if (!HEX_UINT_RE.test(s) && !UINT_STR_RE.test(s)) return NaN;
  try {
    const bi = BigInt(s);
    return bi > 0n && bi <= MAX_SAFE_BIGINT ? Number(bi) : NaN;
  } catch {
    return NaN;
  }
}

function toBigIntStrict(value, label) {
  if (typeof value === 'bigint') {
    if (value < 0n) throw new RangeError(`${label}: negative integer`);
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`${label}: expected non-negative safe integer`);
    }
    return BigInt(value);
  }
  if (typeof value === 'string') {
    const s = value.trim();
    if (UINT_STR_RE.test(s) || HEX_UINT_RE.test(s)) {
      return BigInt(s);
    }
  }
  throw new TypeError(`${label}: invalid unsigned integer`);
}

function toStrictSafePositiveInt(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? value : NaN;
  if (typeof value === 'bigint') return value > 0n && value <= MAX_SAFE_BIGINT ? Number(value) : NaN;
  if (typeof value === 'string') {
    const s = value.trim();
    if (!UINT_STR_RE.test(s)) return NaN;
    const bi = BigInt(s);
    return bi > 0n && bi <= MAX_SAFE_BIGINT ? Number(bi) : NaN;
  }
  return NaN;
}

function encodeAddressWord(addr, label, { allowZero = false } = {}) {
  if (!isAddress(addr)) throw new TypeError(`${label}: invalid address`);
  const lower = addr.slice(2).toLowerCase();
  if (!allowZero && lower === '0'.repeat(40)) {
    throw new RangeError(`${label}: zero address forbidden`);
  }
  return lower.padStart(64, '0');
}

function encodeUintWord(value, bits, label) {
  const v = toBigIntStrict(value, label);
  const max = (1n << BigInt(bits)) - 1n;
  if (v > max) throw new RangeError(`${label}: overflows uint${bits}`);
  return v.toString(16).padStart(64, '0');
}

function encodeBytes32Word(hex, label, { allowZero = false } = {}) {
  if (!isBytes32(hex)) throw new TypeError(`${label}: invalid bytes32`);
  const lower = hex.slice(2).toLowerCase();
  if (!allowZero && lower === '0'.repeat(64)) {
    throw new RangeError(`${label}: zero bytes32 forbidden`);
  }
  return lower;
}

function isForbiddenRecipient(recipient, { originBridge, destBridge, originToken, destToken } = {}) {
  if (!isNonZeroAddress(recipient)) return true;
  const r = recipient.toLowerCase();
  if (isNonZeroAddress(originBridge) && r === originBridge.toLowerCase()) return true;
  if (isNonZeroAddress(destBridge) && r === destBridge.toLowerCase()) return true;
  if (isNonZeroAddress(originToken) && r === originToken.toLowerCase()) return true;
  if (isNonZeroAddress(destToken) && r === destToken.toLowerCase()) return true;
  return false;
}

/**
 * Validate whether a user-typed amount string is unambiguous decimal notation.
 * [W-H5] Rejects European decimal commas like "10,50"; commas are ONLY accepted when strictly
 * matching US thousands grouping `/^\d{1,3}(,\d{3})+(\.\d*)?$/` (e.g. "1,250.50").
 */
export function isValidDecimalInput(amountStr, decimals = 6) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return false;
  const s = String(amountStr ?? '').trim();
  if (!s) return true; // empty input is not a syntax error
  if (s === '.') return false;
  let normalized = s;
  if (s.includes(',')) {
    if (!US_GROUPED_DECIMAL_RE.test(s)) return false;
    normalized = s.replace(/,/g, '');
  }
  if (!PLAIN_DECIMAL_RE.test(normalized) || normalized === '.') return false;
  const [, frac = ''] = normalized.split('.');
  return frac.length <= decimals;
}

/**
 * Parse a user-typed decimal amount into exact BigInt token units (zero floating-point loss).
 * [W-H5] ONLY strips commas when matching strict US thousands grouping `/^\d{1,3}(,\d{3})+(\.\d*)?$/`.
 * Ambiguous inputs like "10,50" are rejected (0n in non-strict mode, RangeError/TypeError in strict mode).
 */
export function parseUnits(amountStr, decimals = 6, { strict = false } = {}) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
    throw new RangeError('decimals: must be integer in [0, 36]');
  }
  const raw = String(amountStr ?? '').trim();
  if (!raw || raw === '.') {
    if (strict) throw new TypeError('amount: empty');
    return 0n;
  }

  let s = raw;
  if (raw.includes(',')) {
    if (!US_GROUPED_DECIMAL_RE.test(raw)) {
      if (strict) {
        throw new TypeError('amount: ambiguous comma separator; use "." for decimals');
      }
      return 0n;
    }
    s = raw.replace(/,/g, '');
  }

  if (!PLAIN_DECIMAL_RE.test(s) || s === '.') {
    if (strict) throw new TypeError('amount: invalid decimal format');
    return 0n;
  }
  const [whole = '0', frac = ''] = s.split('.');
  if (strict && frac.length > decimals) {
    throw new RangeError(`amount: exceeds ${decimals} decimal places`);
  }
  const fracPadded = (frac + '0'.repeat(decimals)).slice(0, decimals);
  const scale = 10n ** BigInt(decimals);
  return BigInt(whole || '0') * scale + BigInt(fracPadded || '0');
}

/**
 * Format exact BigInt token units into a readable decimal string.
 */
export function formatUnits(raw, decimals = 6, maxFrac = Math.min(decimals, 6)) {
  const v = toBigIntStrict(raw, 'raw');
  const scale = 10n ** BigInt(decimals);
  const whole = v / scale;
  if (decimals === 0 || maxFrac === 0) return whole.toString();
  const fracFull = (v % scale).toString().padStart(decimals, '0');
  const trimmed = fracFull.slice(0, maxFrac).replace(/0+$/, '');
  return trimmed ? `${whole.toString()}.${trimmed}` : whole.toString();
}

/**
 * Format 6-decimal USD stablecoin units as "$1,234.56" (half-up rounding to cents).
 */
export function formatUsd6(raw) {
  const v = typeof raw === 'bigint' ? raw : BigInt(raw || 0);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const cents = (abs + 5_000n) / 10_000n;
  const whole = cents / 100n;
  const frac = cents % 100n;
  return `${neg ? '-$' : '$'}${whole.toLocaleString('en-US')}.${String(frac).padStart(2, '0')}`;
}

/**
 * Generate a cryptographically random 128-bit order nonce using Web Crypto (browser + Node).
 */
export function generateOrderNonce() {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('crypto_unavailable: Web Crypto getRandomValues is required');
  }
  const bytes = new Uint8Array(16);
  cryptoObj.getRandomValues(bytes);
  let hex = '0x';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  const n = BigInt(hex);
  return n === 0n ? 1n : n;
}

// ------------------------------------------------------------------ pin-verified calldata builders & ABI decoders

/**
 * Encode ERC-20 `approve(address spender, uint256 amount)` (`0x095ea7b3`).
 * SECURITY: Enforces exact-amount approval ONLY — infinite/excessive approvals are unconditionally rejected.
 * Pass `{ allowZero: true }` only when resetting legacy tokens such as Ethereum mainnet USDT from non-zero to 0.
 */
export function encodeApprove(spender, amount, { allowZero = false, expectedAmount } = {}) {
  const spenderWord = encodeAddressWord(spender, 'spender');
  const amt = toBigIntStrict(amount, 'amount');

  if (amt === 0n && !allowZero) {
    throw new RangeError('exact_approval_only: zero approval requires explicit allowZero=true');
  }
  if (amt > MAX_EXACT_APPROVAL || amt === MAX_UINT256) {
    throw new RangeError('exact_approval_only: infinite or excessive approval is forbidden');
  }
  if (expectedAmount !== undefined && expectedAmount !== null) {
    const exp = toBigIntStrict(expectedAmount, 'expectedAmount');
    if (amt !== exp) {
      throw new RangeError('exact_approval_only: approval amount does not match exact order amount');
    }
  }

  return SELECTORS.approve + spenderWord + encodeUintWord(amt, 256, 'amount');
}

/**
 * Encode `FelynxIntentBridge.openIntent(uint64 fillDeadline, OrderData d)` (`0x0f43710e`).
 * All 9 fields of `OrderData` are static ABI types, producing an exact 324-byte (650 hex char) payload.
 * Mirrors every contract invariant from `FelynxIntentBridge._open()` (including L-4 forbidden recipients
 * and canonical destEid binding) before wallet signing.
 */
export function encodeOpenIntent(fillDeadline, orderData, { originBridge, destBridge } = {}) {
  if (!orderData || typeof orderData !== 'object') {
    throw new TypeError('orderData: expected object');
  }

  const dl = toBigIntStrict(fillDeadline, 'fillDeadline');
  if (dl === 0n || dl > MAX_UINT32) {
    throw new RangeError('fillDeadline: must be in [1, uint32.max]');
  }

  const destChainId = toBigIntStrict(orderData.destChainId, 'orderData.destChainId');
  if (destChainId === 0n || destChainId > MAX_UINT32) {
    throw new RangeError('orderData.destChainId: must be in [1, uint32.max]');
  }

  const destEid = toBigIntStrict(orderData.destEid, 'orderData.destEid');
  if (destEid === 0n || destEid > MAX_UINT32) {
    throw new RangeError('orderData.destEid: must be in [1, uint32.max]');
  }
  const knownDest = CHAIN_BY_ID[Number(destChainId)];
  if (knownDest && Number(destEid) !== knownDest.eid) {
    throw new RangeError(`orderData.destEid: expected ${knownDest.eid} for chain ${knownDest.chainId}`);
  }

  const originAmount = toBigIntStrict(orderData.originAmount, 'orderData.originAmount');
  if (originAmount === 0n || originAmount > MAX_UINT256) {
    throw new RangeError('orderData.originAmount: must be > 0');
  }

  const minDestAmount = toBigIntStrict(orderData.minDestAmount, 'orderData.minDestAmount');
  if (minDestAmount === 0n || minDestAmount > MAX_UINT256) {
    throw new RangeError('orderData.minDestAmount: must be > 0');
  }

  const refundAfter = toBigIntStrict(orderData.refundAfter, 'orderData.refundAfter');
  if (refundAfter > MAX_UINT64) {
    throw new RangeError('orderData.refundAfter: overflows uint64');
  }
  const minRefund = dl + BigInt(MIN_REFUND_DELAY_SECS);
  const maxRefund = dl + BigInt(MAX_REFUND_DELAY_SECS);
  if (refundAfter < minRefund || refundAfter > maxRefund) {
    throw new RangeError(
      `orderData.refundAfter: must be between fillDeadline+${MIN_REFUND_DELAY_SECS}s and fillDeadline+${MAX_REFUND_DELAY_SECS}s`,
    );
  }

  const recipientWord = encodeAddressWord(orderData.recipient, 'orderData.recipient');
  const originTokenWord = encodeAddressWord(orderData.originToken, 'orderData.originToken');
  const destTokenWord = encodeAddressWord(orderData.destToken, 'orderData.destToken', { allowZero: true });

  // [W-H4 / L-4] Refuse sending funds to bridge or token contract addresses
  if (
    isForbiddenRecipient(orderData.recipient, {
      originBridge,
      destBridge,
      originToken: orderData.originToken,
      destToken: orderData.destToken,
    })
  ) {
    throw new RangeError('orderData.recipient: forbidden bridge or token contract address');
  }

  const nonce = toBigIntStrict(orderData.nonce, 'orderData.nonce');

  return (
    SELECTORS.openIntent +
    encodeUintWord(dl, 64, 'fillDeadline') +
    encodeUintWord(destChainId, 32, 'orderData.destChainId') +
    encodeUintWord(destEid, 32, 'orderData.destEid') +
    recipientWord +
    originTokenWord +
    destTokenWord +
    encodeUintWord(originAmount, 256, 'orderData.originAmount') +
    encodeUintWord(minDestAmount, 256, 'orderData.minDestAmount') +
    encodeUintWord(refundAfter, 64, 'orderData.refundAfter') +
    encodeUintWord(nonce, 256, 'orderData.nonce')
  );
}

/**
 * Encode `FelynxIntentBridge.refund(bytes32 orderId)` (`0x7249fbb6`).
 * Permissionless 1-click trustless full refund (0% protocol fee) after `refundAfter`.
 */
export function encodeRefund(orderId) {
  return SELECTORS.refund + encodeBytes32Word(orderId, 'orderId');
}

/**
 * Encode ERC-20 `allowance(address owner, address spender)` (`0xdd62ed3e`).
 */
export function encodeAllowance(owner, spender) {
  return (
    SELECTORS.allowance +
    encodeAddressWord(owner, 'owner') +
    encodeAddressWord(spender, 'spender')
  );
}

/**
 * Encode ERC-20 `balanceOf(address account)` (`0x70a08231`).
 */
export function encodeBalanceOf(account) {
  return SELECTORS.balanceOf + encodeAddressWord(account, 'account');
}

/**
 * Encode `FelynxIntentBridge.orders(bytes32 orderId)` (`0x9c3f1e90`).
 */
export function encodeOrders(orderId) {
  return SELECTORS.orders + encodeBytes32Word(orderId, 'orderId');
}

/**
 * Encode `FelynxIntentBridge.fills(bytes32 orderId)` (`0x20158c44`).
 */
export function encodeFills(orderId) {
  return SELECTORS.fills + encodeBytes32Word(orderId, 'orderId');
}

function sliceAbiWords(hex, expectedWords, label) {
  if (typeof hex !== 'string' || !/^0x[0-9a-fA-F]+$/.test(hex)) {
    throw new TypeError(`${label}: invalid hex return data`);
  }
  const body = hex.slice(2);
  if (body.length < expectedWords * 64 || body.length % 64 !== 0) {
    throw new RangeError(`${label}: expected at least ${expectedWords} ABI words (${expectedWords * 32} bytes)`);
  }
  const words = [];
  for (let i = 0; i < expectedWords; i++) {
    words.push(body.slice(i * 64, (i + 1) * 64));
  }
  return words;
}

function decodeAbiAddress(word, label) {
  if (!/^0{24}[0-9a-fA-F]{40}$/.test(word)) {
    throw new RangeError(`${label}: dirty upper address bits`);
  }
  return '0x' + word.slice(24).toLowerCase();
}

function decodeAbiUint(word, maxBits, label) {
  const v = BigInt('0x' + word);
  const max = (1n << BigInt(maxBits)) - 1n;
  if (v > max) throw new RangeError(`${label}: overflows uint${maxBits}`);
  return v;
}

/**
 * [W-H3] Decode `FelynxIntentBridge.orders(bytes32)` return data (3-slot `OrderState` tuple):
 *   `(address originToken, uint8 status, uint32 destEid, uint16 feeBps, uint256 originAmount, address sender, uint64 refundAfter)`
 */
export function decodeOrdersResult(hex) {
  const [wToken, wStatus, wDestEid, wFeeBps, wAmount, wSender, wRefundAfter] = sliceAbiWords(
    hex,
    7,
    'orders',
  );
  const originToken = decodeAbiAddress(wToken, 'orders.originToken');
  const statusCode = Number(decodeAbiUint(wStatus, 8, 'orders.status'));
  const status = ORDER_STATUS_NAMES[statusCode] || 'UNKNOWN';
  const destEid = Number(decodeAbiUint(wDestEid, 32, 'orders.destEid'));
  const feeBps = Number(decodeAbiUint(wFeeBps, 16, 'orders.feeBps'));
  const originAmount = decodeAbiUint(wAmount, 256, 'orders.originAmount');
  const sender = decodeAbiAddress(wSender, 'orders.sender');
  const refundAfter = Number(decodeAbiUint(wRefundAfter, 64, 'orders.refundAfter'));

  return Object.freeze({
    originToken,
    status,
    statusCode,
    destEid,
    feeBps,
    originAmount,
    sender,
    refundAfter,
  });
}

/**
 * [W-H3] Decode `FelynxIntentBridge.fills(bytes32)` return data (`FillRecord` tuple):
 *   `(address solver, uint32 originEid, uint64 filledAt, uint64 lastSettledAt)`
 */
export function decodeFillsResult(hex) {
  const [wSolver, wOriginEid, wFilledAt, wLastSettledAt] = sliceAbiWords(hex, 4, 'fills');
  const solver = decodeAbiAddress(wSolver, 'fills.solver');
  const originEid = Number(decodeAbiUint(wOriginEid, 32, 'fills.originEid'));
  const filledAt = Number(decodeAbiUint(wFilledAt, 64, 'fills.filledAt'));
  const lastSettledAt = Number(decodeAbiUint(wLastSettledAt, 64, 'fills.lastSettledAt'));

  return Object.freeze({
    filled: solver !== ZERO_ADDRESS,
    solver,
    originEid,
    filledAt,
    lastSettledAt,
  });
}

/**
 * Decode a single `uint256` eth_call return (e.g. ERC-20 `allowance` or `balanceOf`).
 */
export function decodeUint256Result(hex, label = 'uint256') {
  const [w] = sliceAbiWords(hex, 1, label);
  return decodeAbiUint(w, 256, label);
}

/**
 * Extract the canonical `bytes32 orderId` from an `openIntent` / `open` transaction receipt.
 * [W-M1] Requires a pinned non-zero `expectedBridge`, rejects reverted receipts (`status === 0 / '0x0'`),
 * and skips chain-reorg `log.removed === true` entries.
 */
export function extractOrderIdFromReceipt(receipt, expectedBridge) {
  if (!isNonZeroAddress(expectedBridge)) {
    throw new TypeError('expectedBridge: non-zero pinned bridge address is required');
  }
  if (!receipt || !Array.isArray(receipt.logs)) return null;

  // Reject reverted receipts
  const st = receipt.status;
  if (st === 0 || st === 0n || st === false || st === '0x0' || st === '0x00' || st === '0') {
    return null;
  }

  const bridgeLower = expectedBridge.toLowerCase();
  for (const log of receipt.logs) {
    if (!log || log.removed === true || !Array.isArray(log.topics) || log.topics.length < 2) continue;
    if (String(log.address || '').toLowerCase() !== bridgeLower) continue;
    const t0 = String(log.topics[0] || '').toLowerCase();
    if (t0 === EVENTS.IntentOpened || t0 === EVENTS.Open) {
      const orderId = String(log.topics[1]);
      if (isBytes32(orderId) && orderId.toLowerCase() !== ZERO_BYTES32) {
        return orderId;
      }
    }
  }
  return null;
}

/**
 * Check whether an approval needs an explicit `approve(spender, 0)` reset transaction first
 * (required by Ethereum mainnet USDT when replacing a non-zero allowance).
 */
export function requiresZeroResetFirst(originChainId, originToken, currentAllowance, requiredAmount) {
  const cid = normalizeChainId(originChainId);
  if (cid !== 1 || !isAddress(originToken)) return false;
  if (originToken.toLowerCase() !== ETHEREUM_USDT.toLowerCase()) return false;
  const cur = toBigIntStrict(currentAllowance ?? 0n, 'currentAllowance');
  const req = toBigIntStrict(requiredAmount ?? 0n, 'requiredAmount');
  return cur > 0n && cur < req;
}

// ------------------------------------------------------------------ quote economics & deadline guards

// Canonical Flare Mainnet FTSO v2 contract & feed IDs for client-side router price verification ([N-3 / R7-M1]).
// Selector verified against `ethers.id('getFeedById(bytes21)').slice(0, 10) === '0x93e9f806'`.
// Note: sFLR is intentionally omitted (liquid staking token trades at ~1.3-1.5x FLR/USD and requires
// exchange-rate-adjusted pricing via sFLR.getPooledFlrByShares rather than raw FLR/USD!).
export const FLARE_FTSO_V2_ADDRESS = '0x7BDE3Df0624114eDB3A67dFe6753e62f4e7c1d20';
export const FTSO_GET_FEED_BY_ID_SELECTOR = '0x93e9f806'; // getFeedById(bytes21)
export const FLARE_FTSO_FEED_BY_TOKEN = Object.freeze({
  '0xad552a648c74d49e10027ab8a618a3ad4901c5be': Object.freeze({
    symbol: 'XRP/USD',
    decimals: 6,
    feedId: '0x015852502f55534400000000000000000000000000',
  }),
  [ZERO_ADDRESS]: Object.freeze({
    symbol: 'FLR/USD',
    decimals: 18,
    feedId: '0x01464c522f55534400000000000000000000000000',
  }),
  '0x1d80c49bbbcd1c0911346656b529df9e5c2f783d': Object.freeze({
    symbol: 'FLR/USD',
    decimals: 18,
    feedId: '0x01464c522f55534400000000000000000000000000',
  }),
});

// [R7-M1] Unforgeable module-private WeakMap binding fetchIntentQuote-verified FTSO prices to normalized quote
// objects so a malicious API response can NEVER spoof a plain `verifiedDestUsd6Price` JSON property!
const VERIFIED_QUOTE_PRICES = new WeakMap();

/**
 * Zero-dependency client-side Flare FTSO v2 spot price reader ([N-3]).
 * Calls canonical FtsoV2.getFeedById(bytes21) over any Flare JSON-RPC or EIP-1193 provider,
 * validates freshness (`<= maxAgeSecs`), and returns exact 6-decimal USD price (`usd6` BigInt).
 */
export async function fetchFlareFtsoPriceUsd6(
  destToken,
  {
    flareRpcUrl = null,
    provider = null,
    ftsoAddress = FLARE_FTSO_V2_ADDRESS,
    fetchImpl = globalThis.fetch,
    maxAgeSecs = 120,
    nowSec = () => Math.floor(Date.now() / 1000),
    signal,
  } = {},
) {
  const meta = destToken ? FLARE_FTSO_FEED_BY_TOKEN[String(destToken).toLowerCase()] : null;
  if (!meta) return { ok: false, reason: 'unsupported_ftso_dest_token' };

  // ABI-encode bytes21 left-aligned in a 32-byte word (21 bytes = 42 hex chars + 22 zero hex chars)
  const rawFeed = meta.feedId.slice(2).toLowerCase().padEnd(64, '0');
  const data = `${FTSO_GET_FEED_BY_ID_SELECTOR}${rawFeed}`;

  let resultHex;
  try {
    if (provider && typeof provider.request === 'function') {
      resultHex = await provider.request({ method: 'eth_call', params: [{ to: ftsoAddress, data }, 'latest'] });
    } else if (flareRpcUrl && typeof fetchImpl === 'function') {
      const res = await fetchImpl(flareRpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_call',
          params: [{ to: ftsoAddress, data }, 'latest'],
        }),
        signal,
      });
      if (!res.ok) return { ok: false, reason: `ftso_rpc_http_${res.status}` };
      const j = await res.json();
      if (j?.error) return { ok: false, reason: 'ftso_rpc_error' };
      resultHex = j?.result;
    } else {
      return { ok: false, reason: 'missing_flare_rpc_provider' };
    }
  } catch {
    return { ok: false, reason: 'ftso_rpc_fetch_failed' };
  }

  if (typeof resultHex !== 'string' || !/^0x[0-9a-fA-F]{192,}$/.test(resultHex)) {
    return { ok: false, reason: 'invalid_ftso_response' };
  }
  const hex = resultHex.slice(2);
  const rawValue = BigInt(`0x${hex.slice(0, 64)}`);
  const decWord = BigInt(`0x${hex.slice(64, 128)}`);
  const decSigned = decWord >= 1n << 255n ? Number(decWord - (1n << 256n)) : Number(decWord);
  const timestamp = Number(BigInt(`0x${hex.slice(128, 192)}`));
  const age = nowSec() - timestamp;
  if (rawValue <= 0n || !Number.isInteger(decSigned) || decSigned < -18 || decSigned > 36 || age > maxAgeSecs || age < -120) {
    return { ok: false, reason: 'stale_or_invalid_ftso_feed' };
  }
  const usd6 =
    decSigned === 6
      ? rawValue
      : decSigned < 6
        ? rawValue * 10n ** BigInt(6 - decSigned)
        : rawValue / 10n ** BigInt(decSigned - 6);
  if (usd6 <= 0n) return { ok: false, reason: 'ftso_price_zero' };
  return { ok: true, usd6, decimals: meta.decimals, symbol: meta.symbol, timestamp };
}

// Conservative upper-bound implied USD6 prices for known destination tokens (secondary defense layer).
export const MAX_IMPLIED_DEST_PRICE_USD6 = Object.freeze({
  // Flare FXRP (6 dec): even at $500 / XRP, $1,000 must receive >= 2 FXRP (2_000_000 base units), NEVER 1 unit!
  '0xad552a648c74d49e10027ab8a618a3ad4901c5be': Object.freeze({ decimals: 6, maxPriceUsd6: 500_000_000n }),
  // Flare native FLR (18 dec): even at $50 / FLR, $1,000 must receive >= 20 FLR
  [ZERO_ADDRESS]: Object.freeze({ decimals: 18, maxPriceUsd6: 50_000_000n }),
  // WFLR (18 dec): max $50 / WFLR
  '0x1d80c49bbbcd1c0911346656b529df9e5c2f783d': Object.freeze({ decimals: 18, maxPriceUsd6: 50_000_000n }),
  // sFLR (18 dec): max $100 / sFLR
  '0x12e605bc104e93b45e1ad99f9e555f659051c2bb': Object.freeze({ decimals: 18, maxPriceUsd6: 100_000_000n }),
  // Stablecoins (6 dec): max $1.10
  '0xe7cd86e13ac4309349f30b3435a9d337750fc82d': Object.freeze({ decimals: 6, maxPriceUsd6: 1_100_000n }),
  '0xaf88d065e77c8cc2239327c5edb3a432268e5831': Object.freeze({ decimals: 6, maxPriceUsd6: 1_100_000n }),
  '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9': Object.freeze({ decimals: 6, maxPriceUsd6: 1_100_000n }),
  '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913': Object.freeze({ decimals: 6, maxPriceUsd6: 1_100_000n }),
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': Object.freeze({ decimals: 6, maxPriceUsd6: 1_100_000n }),
  '0xdac17f958d2ee523a2206206994597c13d831ec7': Object.freeze({ decimals: 6, maxPriceUsd6: 1_100_000n }),
});

function checkQuoteEconomics({
  mode,
  originAmount,
  stableOut,
  quotedDestAmount,
  minDestAmount,
  destToken = null,
  destDecimals = null,
  destUsd6Price = null,
  allowUnverifiedRouterFloor = false,
  maxRouterValueDeviationBps = 500n, // max 5% below live FTSO/reference USD value when destUsd6Price is supplied
  maxSlippageBps = DEFAULT_MAX_SLIPPAGE_BPS,
  maxDirectCostBps = DEFAULT_MAX_DIRECT_COST_BPS,
  maxFixedFeeUsd6 = DEFAULT_MAX_FIXED_FEE_USD6,
}) {
  const slipBps = toBigIntStrict(maxSlippageBps, 'maxSlippageBps');
  const costBps = toBigIntStrict(maxDirectCostBps, 'maxDirectCostBps');
  const maxFixed = toBigIntStrict(maxFixedFeeUsd6, 'maxFixedFeeUsd6');

  if (slipBps > 1_000n) {
    return { ok: false, reason: 'invalid_slippage_bound', message: 'maxSlippageBps exceeds safety cap.' };
  }
  if (costBps > 1_000n) {
    return { ok: false, reason: 'invalid_cost_bound', message: 'maxDirectCostBps exceeds safety cap.' };
  }
  if (originAmount <= 0n || minDestAmount <= 0n || quotedDestAmount <= 0n) {
    return { ok: false, reason: 'invalid_quote_output', message: 'Quote amounts must be positive.' };
  }
  if (quotedDestAmount < minDestAmount) {
    return { ok: false, reason: 'invalid_quote_output', message: 'minDestAmount exceeds quotedDestAmount.' };
  }

  // [W-C1] Hard slippage ceiling between quoted output and guaranteed minDestAmount
  if (minDestAmount * BPS < quotedDestAmount * (BPS - slipBps)) {
    return {
      ok: false,
      reason: 'excessive_quote_slippage',
      message: 'Quoted minDestAmount is unreasonably below quotedDestAmount (possible quote tampering).',
    };
  }

  const pctFloor = (originAmount * (BPS - costBps)) / BPS;
  const minAcceptableStableOut = pctFloor > maxFixed ? pctFloor - maxFixed : 1n;

  if (mode === 'direct') {
    if (minDestAmount !== quotedDestAmount || stableOut !== minDestAmount) {
      return {
        ok: false,
        reason: 'direct_quote_mismatch',
        message: 'Direct stablecoin quote fields (quotedDestAmount, minDestAmount, stableOut) do not match.',
      };
    }
    if (minDestAmount > originAmount) {
      return {
        ok: false,
        reason: 'invalid_quote_output',
        message: 'Direct stablecoin output exceeds origin deposit.',
      };
    }
    if (minDestAmount < minAcceptableStableOut) {
      return {
        ok: false,
        reason: 'excessive_bridge_cost',
        message: 'Direct bridge quote cost exceeds safety ceiling.',
      };
    }
    return { ok: true };
  }

  if (mode === 'router') {
    if (stableOut <= 0n || stableOut > originAmount) {
      return {
        ok: false,
        reason: 'invalid_stable_out',
        message: 'Router quote stableOut must be in (0, originAmount].',
      };
    }
    if (stableOut < minAcceptableStableOut) {
      return {
        ok: false,
        reason: 'excessive_bridge_cost',
        message: 'Router bridge stablecoin leg cost exceeds safety ceiling.',
      };
    }
    // [M-5 + N-3] Guard against tampered router quotes (e.g. `2.1 FXRP` or `21 FLR` for a $1,000 USDC deposit).
    // Fail CLOSED by default if no authoritative live FTSO/reference `destUsd6Price` is verified, unless the caller
    // explicitly opts into `allowUnverifiedRouterFloor: true` (never recommended in production).
    const tokLower = destToken ? String(destToken).toLowerCase() : null;
    const knownMeta = tokLower ? MAX_IMPLIED_DEST_PRICE_USD6[tokLower] : null;
    const effDec = destDecimals != null ? Number(destDecimals) : knownMeta?.decimals ?? null;

    if (destUsd6Price != null) {
      const refPrice = toBigIntStrict(destUsd6Price, 'destUsd6Price');
      const devBps = toBigIntStrict(maxRouterValueDeviationBps, 'maxRouterValueDeviationBps');
      // [R6-L3] Fail closed if caller passes an absurd deviation bound (> 20%), preventing BPS - devBps < 0!
      if (devBps > 2_000n) {
        return {
          ok: false,
          reason: 'invalid_router_deviation_bound',
          message: 'maxRouterValueDeviationBps exceeds safety cap (2000 bps).',
        };
      }
      if (refPrice <= 0n || effDec == null || !Number.isInteger(effDec) || effDec < 0 || effDec > 36) {
        return {
          ok: false,
          reason: 'invalid_router_price_reference',
          message: 'Invalid reference price or decimals for router quote verification.',
        };
      }
      const scale = 10n ** BigInt(effDec);
      const minDestValueUsd6 = (minDestAmount * refPrice) / scale;
      const minAcceptableUsd6 = (stableOut * (BPS - devBps)) / BPS;
      if (minDestValueUsd6 < minAcceptableUsd6) {
        return {
          ok: false,
          reason: 'router_min_dest_tampered',
          message: 'Quoted router minDestAmount is materially below reference market value (possible quote tampering).',
        };
      }
    } else if (!allowUnverifiedRouterFloor) {
      return {
        ok: false,
        reason: 'router_price_oracle_required',
        message: 'Router-mode quotes require a live FTSO v2 destUsd6Price reference to prevent tampered output amounts.',
      };
    } else if (knownMeta && stableOut >= 1_000_000n) {
      const scale = 10n ** BigInt(knownMeta.decimals);
      const maxPossibleUsd6 = (minDestAmount * knownMeta.maxPriceUsd6) / scale;
      if (maxPossibleUsd6 < stableOut) {
        return {
          ok: false,
          reason: 'router_min_dest_tampered',
          message: 'Quoted router minDestAmount implies an impossible token price (possible quote tampering).',
        };
      }
    } else if (stableOut >= 10_000_000n && minDestAmount <= 10n) {
      return {
        ok: false,
        reason: 'router_min_dest_tampered',
        message: 'Quoted router minDestAmount is dust relative to deposit amount.',
      };
    }
    return { ok: true };
  }

  return { ok: false, reason: 'invalid_quote_mode', message: 'Quote mode must be direct or router.' };
}

function checkQuoteDeadlines({
  fillDeadline,
  refundAfter,
  nowSec,
  minFillTimeLeftSecs = MIN_FILL_TIME_LEFT_SECS,
  maxClientFillWindowSecs = DEFAULT_MAX_CLIENT_FILL_WINDOW_SECS,
  maxClientRefundDelaySecs = DEFAULT_MAX_CLIENT_REFUND_DELAY_SECS,
}) {
  const dl = toStrictSafePositiveInt(fillDeadline);
  const ref = toStrictSafePositiveInt(refundAfter);
  if (Number.isNaN(dl) || Number.isNaN(ref)) {
    return {
      ok: false,
      reason: 'missing_quote_deadlines',
      message: 'Quote must include valid fillDeadline and refundAfter timestamps.',
    };
  }
  if (dl > Number(MAX_UINT32)) {
    return {
      ok: false,
      reason: 'invalid_quote_deadlines',
      message: 'Quote fillDeadline exceeds uint32 contract limit.',
    };
  }

  const minFillLeft = Math.max(
    MIN_FILL_TIME_LEFT_SECS,
    Math.floor(Number(minFillTimeLeftSecs) || MIN_FILL_TIME_LEFT_SECS),
  );
  const maxFillWin = Math.min(
    MAX_FILL_WINDOW_SECS,
    Math.max(minFillLeft, Math.floor(Number(maxClientFillWindowSecs) || DEFAULT_MAX_CLIENT_FILL_WINDOW_SECS)),
  );
  const maxRefDelay = Math.min(
    MAX_REFUND_DELAY_SECS,
    Math.max(MIN_REFUND_DELAY_SECS, Math.floor(Number(maxClientRefundDelaySecs) || DEFAULT_MAX_CLIENT_REFUND_DELAY_SECS)),
  );

  if (dl - nowSec < minFillLeft) {
    return {
      ok: false,
      reason: 'fill_deadline_too_close',
      message: 'Quote fill deadline is too close to expiry. Refresh quote.',
    };
  }
  if (dl > nowSec + maxFillWin) {
    return {
      ok: false,
      reason: 'fill_deadline_too_far',
      message: `Quote fillDeadline exceeds ${maxFillWin}s client safety limit.`,
    };
  }
  if (ref < dl + MIN_REFUND_DELAY_SECS) {
    return {
      ok: false,
      reason: 'invalid_refund_window',
      message: 'Quote refundAfter violates contract minimum 2-hour delay.',
    };
  }
  if (ref > dl + maxRefDelay) {
    return {
      ok: false,
      reason: 'refund_delay_too_long',
      message: `Quote refundAfter exceeds ${maxRefDelay}s client safety limit.`,
    };
  }
  return { ok: true, fillDeadline: dl, refundAfter: ref };
}

function checkQuoteEids({ originChainId, destChainId, originEid, destEid }) {
  const oEid = toStrictSafePositiveInt(originEid);
  const dEid = toStrictSafePositiveInt(destEid);

  const knownOrig = CHAIN_BY_ID[originChainId];
  const knownDest = CHAIN_BY_ID[destChainId];

  if (Number.isNaN(dEid) || dEid > Number(MAX_UINT32)) {
    return { ok: false, reason: 'invalid_dest_eid', message: 'Quote is missing a valid destEid.' };
  }
  if (knownDest && dEid !== knownDest.eid) {
    return {
      ok: false,
      reason: 'dest_eid_mismatch',
      message: `Quote destEid ${dEid} does not match canonical EID ${knownDest.eid} for chain ${destChainId}.`,
    };
  }
  if (originEid !== undefined && originEid !== null) {
    if (Number.isNaN(oEid) || oEid > Number(MAX_UINT32)) {
      return { ok: false, reason: 'invalid_origin_eid', message: 'Quote has an invalid originEid.' };
    }
    if (knownOrig && oEid !== knownOrig.eid) {
      return {
        ok: false,
        reason: 'origin_eid_mismatch',
        message: `Quote originEid ${oEid} does not match canonical EID ${knownOrig.eid} for chain ${originChainId}.`,
      };
    }
    if (oEid === dEid) {
      return { ok: false, reason: 'same_origin_dest_eid', message: 'Origin and destination EIDs must differ.' };
    }
  } else if (knownOrig && knownOrig.eid === dEid) {
    return { ok: false, reason: 'same_origin_dest_eid', message: 'Origin and destination EIDs must differ.' };
  }

  return { ok: true, originEid: Number.isNaN(oEid) ? knownOrig?.eid ?? null : oEid, destEid: dEid };
}

// ------------------------------------------------------------------ fee breakdown & quote fetching

function normalizeApiBase(apiBase) {
  if (typeof apiBase !== 'string' || !apiBase.trim()) {
    throw new TypeError('apiBase: expected non-empty http(s) URL');
  }
  const u = new URL(apiBase.trim());
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new TypeError('apiBase: only http and https protocols are allowed');
  }
  return u.origin + u.pathname.replace(/\/+$/, '');
}

/**
 * Compute transparent human-readable fee & speed comparison breakdown from a quote payload.
 */
export function computeFeeBreakdown(quote, { glacisBaselineSecs = GLACIS_BASELINE_SECS } = {}) {
  const originAmount = toBigIntStrict(quote?.originAmount ?? 0n, 'quote.originAmount');
  const stableOut =
    quote?.stableOut !== undefined && quote?.stableOut !== null
      ? toBigIntStrict(quote.stableOut, 'quote.stableOut')
      : quote?.mode === 'direct' && quote?.minDestAmount !== undefined
        ? toBigIntStrict(quote.minDestAmount, 'quote.minDestAmount')
        : originAmount;
  const protocolFee = toBigIntStrict(quote?.protocolFee ?? 0n, 'quote.protocolFee');
  const fixedFee = toBigIntStrict(quote?.fixedFee ?? 0n, 'quote.fixedFee');
  const solverNet = toBigIntStrict(quote?.solverNet ?? 0n, 'quote.solverNet');

  const totalFeeUsd6 = originAmount > stableOut ? originAmount - stableOut : 0n;
  // [W-L2] Use >= so a legitimate 0-spread quote resolves to 0n instead of falling back to solverNet
  const solverSpreadUsd6 =
    totalFeeUsd6 >= protocolFee + fixedFee ? totalFeeUsd6 - protocolFee - fixedFee : solverNet;

  const spreadBps = Number.isFinite(Number(quote?.spreadBps)) ? Number(quote.spreadBps) : 0;
  const skewBps = Number.isFinite(Number(quote?.skewBps)) ? Number(quote.skewBps) : 0;
  const protocolFeeBps = originAmount > 0n ? Number((protocolFee * BPS) / originAmount) : 0;
  const solverSpreadBps = Math.max(0, spreadBps - protocolFeeBps);
  const effectiveBps = Number.isFinite(Number(quote?.effectiveBps))
    ? Number(quote.effectiveBps)
    : originAmount > 0n
      ? Number((totalFeeUsd6 * BPS) / originAmount)
      : 0;

  const estimatedFillSecs =
    Number.isFinite(Number(quote?.estimatedFillSecs)) && Number(quote.estimatedFillSecs) > 0
      ? Math.round(Number(quote.estimatedFillSecs))
      : 5;
  const baselineSecs = Math.max(1, Math.round(Number(glacisBaselineSecs) || GLACIS_BASELINE_SECS));
  const timeSavedSecs = Math.max(0, baselineSecs - estimatedFillSecs);
  const speedupFactor = Math.max(1, Math.round(baselineSecs / Math.max(1, estimatedFillSecs)));

  const effectivePct = (effectiveBps / 100).toFixed(2) + '%';
  const spreadPct = (spreadBps / 100).toFixed(2) + '%';
  const protocolFeePct = (protocolFeeBps / 100).toFixed(2) + '%';
  const baselineMins = Math.round(baselineSecs / 60);

  return Object.freeze({
    originAmount,
    stableOut,
    totalFeeUsd6,
    protocolFee,
    fixedFee,
    solverSpreadUsd6,
    solverNet,
    spreadBps,
    skewBps,
    protocolFeeBps,
    solverSpreadBps,
    effectiveBps,
    estimatedFillSecs,
    glacisBaselineSecs: baselineSecs,
    timeSavedSecs,
    speedupFactor,
    totalFeeFormatted: formatUsd6(totalFeeUsd6),
    protocolFeeFormatted: formatUsd6(protocolFee),
    fixedFeeFormatted: formatUsd6(fixedFee),
    solverSpreadFormatted: formatUsd6(solverSpreadUsd6),
    effectivePctFormatted: effectivePct,
    spreadPctFormatted: spreadPct,
    protocolFeePctFormatted: protocolFeePct,
    estimatedFillLabel: `~${estimatedFillSecs}s`,
    glacisBaselineLabel: `~${baselineMins} min (${baselineSecs.toLocaleString('en-US')}s)`,
    comparisonSummary: `~${estimatedFillSecs}s fill vs ~${baselineMins} min LayerZero USD₮0 (~${speedupFactor}x faster)`,
  });
}

/**
 * Request a live intent quote from `POST <apiBase>/v1/intent/quote`, strictly validating every
 * returned field (economics, deadlines, EIDs, bridges, amounts), stamping `quotedAt`,
 * and attaching a complete fee & speed breakdown.
 */
export async function fetchIntentQuote(
  apiBase,
  params,
  {
    signal,
    fetchImpl = globalThis.fetch,
    nowMs = () => Date.now(),
    maxSlippageBps = DEFAULT_MAX_SLIPPAGE_BPS,
    maxDirectCostBps = DEFAULT_MAX_DIRECT_COST_BPS,
    maxFixedFeeUsd6 = DEFAULT_MAX_FIXED_FEE_USD6,
    destUsd6Price = null,
    destDecimals = null,
    flareRpcUrl = null,
    flareProvider = null,
    allowUnverifiedRouterFloor = false,
    maxRouterValueDeviationBps = 500n,
    minFillTimeLeftSecs = MIN_FILL_TIME_LEFT_SECS,
    maxClientFillWindowSecs = DEFAULT_MAX_CLIENT_FILL_WINDOW_SECS,
    maxClientRefundDelaySecs = DEFAULT_MAX_CLIENT_REFUND_DELAY_SECS,
  } = {},
) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch_unavailable');
  }
  const base = normalizeApiBase(apiBase);

  const originChainId = normalizeChainId(params?.originChainId);
  const destChainId = normalizeChainId(params?.destChainId);
  if (Number.isNaN(originChainId) || Number.isNaN(destChainId) || originChainId === destChainId) {
    throw new TypeError('invalid_chain_ids');
  }
  if (!isNonZeroAddress(params?.originToken)) {
    throw new TypeError('invalid_origin_token');
  }
  if (!isAddress(params?.destToken)) {
    throw new TypeError('invalid_dest_token');
  }
  const requestedAmount = toBigIntStrict(params?.originAmount, 'originAmount');
  if (requestedAmount <= 0n) {
    throw new RangeError('originAmount: must be > 0');
  }

  // Charge solver, network and price verification latency to the quote's lifetime.
  const quotedAt = Number(nowMs());
  const res = await fetchImpl(`${base}/v1/intent/quote`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      originChainId,
      destChainId,
      originToken: params.originToken,
      destToken: params.destToken,
      originAmount: requestedAmount.toString(),
    }),
    signal,
  });

  let data;
  try {
    data = await res.json();
  } catch {
    return { ok: false, reason: `invalid_json_http_${res.status}`, status: res.status };
  }

  if (!res.ok || !data || data.ok !== true) {
    // [W-M4] Never let malformed server error amounts throw uncaught BigInt errors
    let minAmount;
    let maxAmount;
    try {
      if (data?.minAmount !== undefined && data?.minAmount !== null) {
        minAmount = toBigIntStrict(data.minAmount, 'minAmount');
      }
      if (data?.maxAmount !== undefined && data?.maxAmount !== null) {
        maxAmount = toBigIntStrict(data.maxAmount, 'maxAmount');
      }
    } catch {
      return { ok: false, reason: 'malformed_quote_amounts', status: res.status };
    }
    return {
      ok: false,
      reason: String(data?.reason || data?.error || `quote_http_${res.status}`),
      status: res.status,
      minAmount,
      maxAmount,
    };
  }

  if (data.dryRun === true) {
    return { ok: false, reason: 'solver_dry_run', status: res.status };
  }
  if (data.mode !== 'direct' && data.mode !== 'router') {
    return { ok: false, reason: 'invalid_quote_mode', status: res.status };
  }
  const mode = data.mode;

  // [W-M4] Parse EVERY server-returned integer inside try/catch
  let respOriginAmount;
  let minDestAmount;
  let quotedDestAmount;
  let stableOut;
  let protocolFee;
  let fixedFee;
  let solverNet;
  try {
    respOriginAmount = toBigIntStrict(data.originAmount, 'quote.originAmount');
    minDestAmount = toBigIntStrict(data.minDestAmount, 'quote.minDestAmount');
    quotedDestAmount =
      data.quotedDestAmount !== undefined && data.quotedDestAmount !== null
        ? toBigIntStrict(data.quotedDestAmount, 'quote.quotedDestAmount')
        : minDestAmount;
    if (mode === 'router') {
      if (data.stableOut === undefined || data.stableOut === null) {
        return { ok: false, reason: 'missing_router_stable_out', status: res.status };
      }
      stableOut = toBigIntStrict(data.stableOut, 'quote.stableOut');
    } else {
      stableOut =
        data.stableOut !== undefined && data.stableOut !== null
          ? toBigIntStrict(data.stableOut, 'quote.stableOut')
          : minDestAmount;
    }
    protocolFee = toBigIntStrict(data.protocolFee ?? 0n, 'quote.protocolFee');
    fixedFee = toBigIntStrict(data.fixedFee ?? 0n, 'quote.fixedFee');
    solverNet = toBigIntStrict(data.solverNet ?? 0n, 'quote.solverNet');
  } catch {
    return { ok: false, reason: 'malformed_quote_amounts', status: res.status };
  }

  if (respOriginAmount !== requestedAmount) {
    return {
      ok: false,
      reason: 'quote_amount_mismatch',
      status: res.status,
      expected: requestedAmount,
      got: respOriginAmount,
    };
  }

  // [N-3] For router mode, auto-resolve authoritative on-chain Flare FTSO v2 price when flareRpcUrl/flareProvider is provided
  let resolvedDestUsd6Price = destUsd6Price;
  if (mode === 'router' && resolvedDestUsd6Price == null && (flareRpcUrl || flareProvider)) {
    const ftsoRes = await fetchFlareFtsoPriceUsd6(params.destToken, {
      flareRpcUrl,
      provider: flareProvider,
      fetchImpl,
      nowSec: () => Math.floor(Number(nowMs()) / 1000),
      signal,
    });
    if (!ftsoRes.ok) {
      return {
        ok: false,
        reason: ftsoRes.reason || 'router_price_oracle_required',
        message: 'Failed to verify destination token price from Flare FTSO v2.',
        status: res.status,
      };
    }
    resolvedDestUsd6Price = ftsoRes.usd6;
  }

  // [W-C1 + M-5 + N-3] Enforce hard quote economics, slippage ceilings & live FTSO router minDest parity
  const econ = checkQuoteEconomics({
    mode,
    originAmount: respOriginAmount,
    stableOut,
    quotedDestAmount,
    minDestAmount,
    destToken: params.destToken,
    destDecimals,
    destUsd6Price: resolvedDestUsd6Price,
    allowUnverifiedRouterFloor,
    maxRouterValueDeviationBps,
    maxSlippageBps,
    maxDirectCostBps,
    maxFixedFeeUsd6,
  });
  if (!econ.ok) {
    return { ok: false, reason: econ.reason, message: econ.message, status: res.status };
  }

  if (data.originChainId !== undefined && normalizeChainId(data.originChainId) !== originChainId) {
    return { ok: false, reason: 'quote_origin_chain_mismatch', status: res.status };
  }
  if (data.destChainId !== undefined && normalizeChainId(data.destChainId) !== destChainId) {
    return { ok: false, reason: 'quote_dest_chain_mismatch', status: res.status };
  }
  if (
    data.originToken !== undefined &&
    String(data.originToken).toLowerCase() !== params.originToken.toLowerCase()
  ) {
    return { ok: false, reason: 'quote_origin_token_mismatch', status: res.status };
  }
  if (
    data.destToken !== undefined &&
    String(data.destToken).toLowerCase() !== params.destToken.toLowerCase()
  ) {
    return { ok: false, reason: 'quote_dest_token_mismatch', status: res.status };
  }
  if (data.originBridge !== undefined && !isNonZeroAddress(data.originBridge)) {
    return { ok: false, reason: 'invalid_origin_bridge', status: res.status };
  }
  if (data.destBridge !== undefined && !isNonZeroAddress(data.destBridge)) {
    return { ok: false, reason: 'invalid_dest_bridge', status: res.status };
  }

  // [W-H1] Strictly require & validate origin/dest EIDs and fillDeadline/refundAfter bounds
  const eidCheck = checkQuoteEids({
    originChainId,
    destChainId,
    originEid: data.originEid,
    destEid: data.destEid,
  });
  if (!eidCheck.ok) {
    return { ok: false, reason: eidCheck.reason, message: eidCheck.message, status: res.status };
  }

  const nowSec = Math.floor(Number(nowMs()) / 1000);
  const dlCheck = checkQuoteDeadlines({
    fillDeadline: data.fillDeadline,
    refundAfter: data.refundAfter,
    nowSec,
    minFillTimeLeftSecs,
    maxClientFillWindowSecs,
    maxClientRefundDelaySecs,
  });
  if (!dlCheck.ok) {
    return { ok: false, reason: dlCheck.reason, message: dlCheck.message, status: res.status };
  }

  const estimatedFillSecs =
    Number.isFinite(Number(data.estimatedFillSecs)) && Number(data.estimatedFillSecs) > 0
      ? Math.round(Number(data.estimatedFillSecs))
      : 5;

  const normalized = {
    ok: true,
    mode,
    originChainId,
    destChainId,
    originEid: eidCheck.originEid,
    destEid: eidCheck.destEid,
    originBridge: data.originBridge || null,
    destBridge: data.destBridge || null,
    originToken: params.originToken,
    destToken: params.destToken,
    originAmount: respOriginAmount,
    stableOut,
    quotedDestAmount,
    minDestAmount,
    protocolFee,
    fixedFee,
    solverNet,
    spreadBps: Number.isFinite(Number(data.spreadBps)) ? Number(data.spreadBps) : 0,
    skewBps: Number.isFinite(Number(data.skewBps)) ? Number(data.skewBps) : 0,
    effectiveBps: Number.isFinite(Number(data.effectiveBps)) ? Number(data.effectiveBps) : 0,
    fillDeadline: dlCheck.fillDeadline,
    refundAfter: dlCheck.refundAfter,
    estimatedFillSecs,
    recipient: params.recipient && isNonZeroAddress(params.recipient) ? params.recipient : null,
    account: params.account && isNonZeroAddress(params.account) ? params.account : null,
    quotedAt,
  };

  normalized.feeBreakdown = computeFeeBreakdown(normalized);
  const frozen = Object.freeze(normalized);
  if (resolvedDestUsd6Price != null) {
    VERIFIED_QUOTE_PRICES.set(frozen, toBigIntStrict(resolvedDestUsd6Price, 'destUsd6Price'));
  }
  return frozen;
}

/**
 * Pre-send safety gate. Refuses stale quotes (>20s), wrong wallet chain, disconnected wallet,
 * missing/zero/forbidden recipient, account switch drift, origin amount drift, tampered economics,
 * missing/out-of-bounds deadlines, mismatched EIDs, or unpinned bridge mismatches.
 */
export function validateQuoteForSend(
  quote,
  {
    nowMs = Date.now(),
    maxAgeMs = DEFAULT_MAX_QUOTE_AGE_MS,
    currentAccount,
    currentChainId,
    recipient,
    expectedOriginAmount,
    expectedOriginToken,
    expectedDestToken,
    expectedDestChainId,
    expectedOriginBridge,
    expectedDestBridge,
    maxSlippageBps = DEFAULT_MAX_SLIPPAGE_BPS,
    maxDirectCostBps = DEFAULT_MAX_DIRECT_COST_BPS,
    maxFixedFeeUsd6 = DEFAULT_MAX_FIXED_FEE_USD6,
    destUsd6Price = null,
    destDecimals = null,
    allowUnverifiedRouterFloor = false,
    maxRouterValueDeviationBps = 500n,
    minFillTimeLeftSecs = MIN_FILL_TIME_LEFT_SECS,
    maxClientFillWindowSecs = DEFAULT_MAX_CLIENT_FILL_WINDOW_SECS,
    maxClientRefundDelaySecs = DEFAULT_MAX_CLIENT_REFUND_DELAY_SECS,
  } = {},
) {
  if (!quote || quote.ok !== true) {
    return { ok: false, reason: 'missing_quote', message: 'Fetch a live quote before sending.' };
  }

  const quotedAt = Number(quote.quotedAt);
  if (!Number.isFinite(quotedAt) || quotedAt <= 0) {
    return {
      ok: false,
      reason: 'missing_quote_timestamp',
      message: 'Quote is missing a timestamp. Refresh before sending.',
    };
  }
  const now = Number(nowMs);
  if (!Number.isFinite(now) || now < quotedAt - 5_000) {
    return {
      ok: false,
      reason: 'invalid_quote_timestamp',
      message: 'Quote timestamp is invalid relative to current clock.',
    };
  }

  const ageMs = Math.max(0, now - quotedAt);
  const limitMs = Number(maxAgeMs);
  if (!Number.isFinite(limitMs) || limitMs <= 0 || ageMs > limitMs) {
    return {
      ok: false,
      reason: 'stale_quote',
      message: `Quote expired (${(ageMs / 1000).toFixed(1)}s old, max ${(limitMs / 1000).toFixed(0)}s). Refresh quote.`,
      ageMs,
      maxAgeMs: limitMs,
    };
  }

  if (!isNonZeroAddress(currentAccount)) {
    return { ok: false, reason: 'wallet_not_connected', message: 'Connect a wallet before sending.' };
  }
  if (quote.account && quote.account.toLowerCase() !== currentAccount.toLowerCase()) {
    return {
      ok: false,
      reason: 'account_mismatch',
      message: 'Active wallet changed since this quote was fetched. Refresh quote.',
    };
  }

  const effectiveRecipient = recipient !== undefined ? recipient : quote.recipient;
  if (!isNonZeroAddress(effectiveRecipient)) {
    return {
      ok: false,
      reason: 'missing_recipient',
      message: 'A valid non-zero destination recipient address is required.',
    };
  }
  if (!isValidChecksumAddress(effectiveRecipient)) {
    return {
      ok: false,
      reason: 'invalid_recipient_checksum',
      message: 'Destination recipient address has an invalid EIP-55 checksum.',
    };
  }

  // [W-H4 / L-4] Reject recipients matching bridge contracts or token contracts
  if (
    isForbiddenRecipient(effectiveRecipient, {
      originBridge: expectedOriginBridge || quote.originBridge,
      destBridge: expectedDestBridge || quote.destBridge,
      originToken: expectedOriginToken || quote.originToken,
      destToken: expectedDestToken || quote.destToken,
    })
  ) {
    return {
      ok: false,
      reason: 'forbidden_recipient',
      message: 'Recipient cannot be a bridge contract or token contract address.',
    };
  }

  const chainNum = normalizeChainId(currentChainId);
  const quoteOriginChain = normalizeChainId(quote.originChainId);
  const quoteDestChain = normalizeChainId(quote.destChainId);
  if (Number.isNaN(chainNum) || Number.isNaN(quoteOriginChain) || Number.isNaN(quoteDestChain)) {
    return {
      ok: false,
      reason: 'invalid_chain_id',
      message: 'Unable to verify active wallet or quote chain ID.',
    };
  }
  if (quoteOriginChain === quoteDestChain) {
    return { ok: false, reason: 'invalid_chain_id', message: 'Origin and destination chains must differ.' };
  }
  if (chainNum !== quoteOriginChain) {
    const expectedName = CHAIN_BY_ID[quoteOriginChain]?.name || `chain ${quoteOriginChain}`;
    return {
      ok: false,
      reason: 'wrong_network',
      message: `Switch wallet network to ${expectedName} (chainId ${quoteOriginChain}).`,
      expectedChainId: quoteOriginChain,
      actualChainId: chainNum,
    };
  }

  // [W-H1] Validate EID bindings
  const eidCheck = checkQuoteEids({
    originChainId: quoteOriginChain,
    destChainId: quoteDestChain,
    originEid: quote.originEid,
    destEid: quote.destEid,
  });
  if (!eidCheck.ok) {
    return eidCheck;
  }

  // Parse & validate quote economics [W-C1]
  let originAmt;
  let minDestAmt;
  let quotedDestAmt;
  let stableOutAmt;
  try {
    originAmt = toBigIntStrict(quote.originAmount, 'quote.originAmount');
    minDestAmt = toBigIntStrict(quote.minDestAmount, 'quote.minDestAmount');
    quotedDestAmt =
      quote.quotedDestAmount !== undefined && quote.quotedDestAmount !== null
        ? toBigIntStrict(quote.quotedDestAmount, 'quote.quotedDestAmount')
        : minDestAmt;
    if (quote.mode === 'router') {
      if (quote.stableOut === undefined || quote.stableOut === null) {
        return { ok: false, reason: 'missing_router_stable_out', message: 'Router quote missing stableOut.' };
      }
      stableOutAmt = toBigIntStrict(quote.stableOut, 'quote.stableOut');
    } else {
      stableOutAmt =
        quote.stableOut !== undefined && quote.stableOut !== null
          ? toBigIntStrict(quote.stableOut, 'quote.stableOut')
          : minDestAmt;
    }
  } catch {
    return { ok: false, reason: 'invalid_quote_amounts', message: 'Quote amounts are invalid.' };
  }

  const mode = quote.mode === 'router' ? 'router' : quote.mode === 'direct' ? 'direct' : null;
  if (!mode) {
    return { ok: false, reason: 'invalid_quote_mode', message: 'Quote mode must be direct or router.' };
  }

  const econ = checkQuoteEconomics({
    mode,
    originAmount: originAmt,
    stableOut: stableOutAmt,
    quotedDestAmount: quotedDestAmt,
    minDestAmount: minDestAmt,
    destToken: expectedDestToken || quote.destToken,
    destDecimals,
    destUsd6Price: destUsd6Price != null ? destUsd6Price : VERIFIED_QUOTE_PRICES.get(quote) ?? null,
    allowUnverifiedRouterFloor,
    maxRouterValueDeviationBps,
    maxSlippageBps,
    maxDirectCostBps,
    maxFixedFeeUsd6,
  });
  if (!econ.ok) return econ;

  if (expectedOriginAmount !== undefined && expectedOriginAmount !== null) {
    let expectedAmt;
    try {
      expectedAmt = toBigIntStrict(expectedOriginAmount, 'expectedOriginAmount');
    } catch {
      return { ok: false, reason: 'amount_drift', message: 'Entered amount is invalid.' };
    }
    if (expectedAmt !== originAmt) {
      return {
        ok: false,
        reason: 'amount_drift',
        message: 'Entered amount changed since the quote was fetched. Refresh quote.',
        expectedAmount: expectedAmt,
        quotedAmount: originAmt,
      };
    }
  }

  if (
    expectedOriginToken &&
    String(expectedOriginToken).toLowerCase() !== String(quote.originToken || '').toLowerCase()
  ) {
    return { ok: false, reason: 'token_mismatch', message: 'Origin token changed since quote.' };
  }
  if (
    expectedDestToken &&
    String(expectedDestToken).toLowerCase() !== String(quote.destToken || '').toLowerCase()
  ) {
    return { ok: false, reason: 'token_mismatch', message: 'Destination token changed since quote.' };
  }
  if (
    expectedDestChainId !== undefined &&
    expectedDestChainId !== null &&
    normalizeChainId(expectedDestChainId) !== quoteDestChain
  ) {
    return {
      ok: false,
      reason: 'dest_chain_mismatch',
      message: 'Destination chain changed since quote.',
    };
  }
  if (expectedOriginBridge) {
    if (
      !isNonZeroAddress(quote.originBridge) ||
      quote.originBridge.toLowerCase() !== expectedOriginBridge.toLowerCase()
    ) {
      return {
        ok: false,
        reason: 'bridge_mismatch',
        message: 'Quoted origin bridge does not match locally pinned bridge contract.',
      };
    }
  }
  if (expectedDestBridge) {
    if (
      !isNonZeroAddress(quote.destBridge) ||
      quote.destBridge.toLowerCase() !== expectedDestBridge.toLowerCase()
    ) {
      return {
        ok: false,
        reason: 'dest_bridge_mismatch',
        message: 'Quoted destination bridge does not match locally pinned bridge contract.',
      };
    }
  }

  // [W-H1 + W-5] Strictly require & bound fillDeadline and refundAfter (never skip when null/omitted)
  const nowSec = Math.floor(now / 1000);
  const dlCheck = checkQuoteDeadlines({
    fillDeadline: quote.fillDeadline,
    refundAfter: quote.refundAfter,
    nowSec,
    minFillTimeLeftSecs,
    maxClientFillWindowSecs,
    maxClientRefundDelaySecs,
  });
  if (!dlCheck.ok) return dlCheck;

  return {
    ok: true,
    quote,
    recipient: effectiveRecipient,
    ageMs,
    remainingMs: Math.max(0, limitMs - ageMs),
  };
}

// ------------------------------------------------------------------ transaction plan builders

/**
 * Build an ordered wallet transaction plan for a validated quote:
 *  - [W-C2] Caller MUST supply locally pinned `originBridge` (NEVER falls back to untrusted `quote.originBridge`)
 *  - Optional `approve(bridge, 0)` reset (only for Ethereum mainnet USDT with existing partial allowance)
 *  - Exact-amount `approve(bridge, originAmount)` if `currentAllowance < originAmount`
 *  - `openIntent(fillDeadline, orderData)` (`0x0f43710e`)
 */
export function buildBridgeTxPlan({
  quote,
  originBridge,
  expectedDestBridge,
  expectedOriginToken,
  expectedDestToken,
  expectedDestChainId,
  currentAccount,
  currentChainId,
  recipient,
  currentAllowance = 0n,
  nonce,
  nowMs = Date.now(),
  maxAgeMs = DEFAULT_MAX_QUOTE_AGE_MS,
  expectedOriginAmount,
  maxSlippageBps = DEFAULT_MAX_SLIPPAGE_BPS,
  maxDirectCostBps = DEFAULT_MAX_DIRECT_COST_BPS,
  maxFixedFeeUsd6 = DEFAULT_MAX_FIXED_FEE_USD6,
  minFillTimeLeftSecs = MIN_FILL_TIME_LEFT_SECS,
  maxClientFillWindowSecs = DEFAULT_MAX_CLIENT_FILL_WINDOW_SECS,
  maxClientRefundDelaySecs = DEFAULT_MAX_CLIENT_REFUND_DELAY_SECS,
}) {
  // [W-C2] NEVER trust server-supplied quote.originBridge without an explicit locally pinned originBridge!
  if (!isNonZeroAddress(originBridge)) {
    return {
      ok: false,
      reason: 'missing_pinned_origin_bridge',
      message: 'A locally pinned originBridge address is required (refusing untrusted quote bridge).',
    };
  }

  const check = validateQuoteForSend(quote, {
    nowMs,
    maxAgeMs,
    currentAccount,
    currentChainId,
    recipient,
    expectedOriginAmount,
    expectedOriginToken,
    expectedDestToken,
    expectedDestChainId,
    expectedOriginBridge: originBridge,
    expectedDestBridge,
    maxSlippageBps,
    maxDirectCostBps,
    maxFixedFeeUsd6,
    minFillTimeLeftSecs,
    maxClientFillWindowSecs,
    maxClientRefundDelaySecs,
  });
  if (!check.ok) return check;

  const orderNonce =
    nonce !== undefined && nonce !== null ? toBigIntStrict(nonce, 'nonce') : generateOrderNonce();
  const orderData = Object.freeze({
    destChainId: Number(quote.destChainId),
    destEid: Number(quote.destEid),
    recipient: check.recipient,
    originToken: quote.originToken,
    destToken: quote.destToken,
    originAmount: BigInt(quote.originAmount),
    minDestAmount: BigInt(quote.minDestAmount),
    refundAfter: Number(quote.refundAfter),
    nonce: orderNonce,
  });

  const originCid = Number(quote.originChainId);
  const originChainHex = '0x' + originCid.toString(16);
  const steps = [];
  const allowance = toBigIntStrict(currentAllowance ?? 0n, 'currentAllowance');
  if (allowance < orderData.originAmount) {
    if (requiresZeroResetFirst(quote.originChainId, quote.originToken, allowance, orderData.originAmount)) {
      steps.push(
        Object.freeze({
          kind: 'approve_reset',
          label: 'Reset USDT allowance to 0',
          chainId: originCid,
          chainHex: originChainHex,
          to: orderData.originToken,
          data: encodeApprove(originBridge, 0n, { allowZero: true }),
          value: '0x0',
        }),
      );
    }
    steps.push(
      Object.freeze({
        kind: 'approve',
        label: 'Approve exact deposit amount',
        chainId: originCid,
        chainHex: originChainHex,
        to: orderData.originToken,
        data: encodeApprove(originBridge, orderData.originAmount, {
          expectedAmount: orderData.originAmount,
        }),
        value: '0x0',
      }),
    );
  }

  steps.push(
    Object.freeze({
      kind: 'openIntent',
      label: 'Open fast bridge intent',
      chainId: originCid,
      chainHex: originChainHex,
      to: originBridge,
      data: encodeOpenIntent(quote.fillDeadline, orderData, {
        originBridge,
        destBridge: expectedDestBridge || quote.destBridge,
      }),
      value: '0x0',
    }),
  );

  return {
    ok: true,
    nonce: orderNonce,
    orderData,
    recipient: check.recipient,
    steps: Object.freeze(steps),
    feeBreakdown: quote.feeBreakdown || computeFeeBreakdown(quote),
  };
}

/**
 * [W-H3 + W-2] Build a 1-click trustless refund transaction for an expired, unfilled intent.
 * Requires matching `currentChainId === originChainId` so users never sign refund() on the wrong chain.
 */
export function buildRefundTx({ originBridge, orderId, originChainId, currentChainId }) {
  if (!isNonZeroAddress(originBridge)) {
    throw new TypeError('originBridge: invalid non-zero address');
  }
  const origCid = normalizeChainId(originChainId);
  const curCid = normalizeChainId(currentChainId);
  if (Number.isNaN(origCid)) {
    throw new TypeError('originChainId: valid positive chain ID is required');
  }
  if (Number.isNaN(curCid) || curCid !== origCid) {
    const expectedName = CHAIN_BY_ID[origCid]?.name || `chain ${origCid}`;
    throw new RangeError(`wrong_network: switch wallet to ${expectedName} (chainId ${origCid}) before refund`);
  }
  return Object.freeze({
    kind: 'refund',
    chainId: origCid,
    chainHex: '0x' + origCid.toString(16),
    to: originBridge,
    data: encodeRefund(orderId),
    value: '0x0',
  });
}

// ------------------------------------------------------------------ immutable-style bridge state container

/**
 * Create an immutable-style state store for the Fast Bridge UI.
 * SECURITY:
 * - `onAccountChanged()` unconditionally wipes typedAmount, amountInvalid, active quote,
 *   pending approval/open tx state, active order tracking, and recipient input/override.
 * - [W-H4] Mistyped custom recipient text stays in state with `recipientInvalid: true` and
 *   `getEffectiveRecipient()` returning `null` (never silently falls back to `state.account`).
 * - [W-H5] European decimal comma inputs like "10,50" flag `amountInvalid: true` instead of
 *   multiplying the amount by 100x.
 */
export function createBridgeState(initial = {}) {
  const defaultOriginChain = normalizeChainId(initial.originChainId ?? CHAINS.arbitrum.chainId);
  const defaultDestChain = normalizeChainId(initial.destChainId ?? CHAINS.flare.chainId);

  let state = Object.freeze({
    originChainId: Number.isNaN(defaultOriginChain) ? CHAINS.arbitrum.chainId : defaultOriginChain,
    destChainId: Number.isNaN(defaultDestChain) ? CHAINS.flare.chainId : defaultDestChain,
    originToken: initial.originToken || CHAINS.arbitrum.tokens.USDC.address,
    destToken: initial.destToken || CHAINS.flare.tokens.USDT0.address,
    account: isNonZeroAddress(initial.account) ? initial.account : null,
    chainId:
      initial.chainId !== undefined && initial.chainId !== null
        ? (() => {
            const c = normalizeChainId(initial.chainId);
            return Number.isNaN(c) ? null : c;
          })()
        : null,
    typedAmount: '',
    amountInvalid: false,
    originAmountUnits: 0n,
    recipientInputText: '',
    recipientOverride: null,
    recipientInvalid: false,
    recipientBadChecksum: false,
    quote: null,
    quoteError: null,
    quoteSeq: 0,
    txPhase: 'IDLE',
    approvalTxHash: null,
    openTxHash: null,
    activeOrder: null,
    lastError: null,
  });

  const listeners = new Set();

  function commit(patch) {
    state = Object.freeze({ ...state, ...patch });
    for (const fn of listeners) {
      fn(state);
    }
    return state;
  }

  return {
    getState() {
      return state;
    },

    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('listener must be a function');
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    setRoute({ originChainId, destChainId, originToken, destToken } = {}) {
      const nextOriginChain =
        originChainId !== undefined ? normalizeChainId(originChainId) : state.originChainId;
      const nextDestChain =
        destChainId !== undefined ? normalizeChainId(destChainId) : state.destChainId;
      return commit({
        originChainId: Number.isNaN(nextOriginChain) ? state.originChainId : nextOriginChain,
        destChainId: Number.isNaN(nextDestChain) ? state.destChainId : nextDestChain,
        originToken: originToken !== undefined ? originToken : state.originToken,
        destToken: destToken !== undefined ? destToken : state.destToken,
        quote: null,
        quoteError: null,
        quoteSeq: state.quoteSeq + 1,
        txPhase: 'IDLE',
        approvalTxHash: null,
        openTxHash: null,
        lastError: null,
      });
    },

    setTypedAmount(value, decimals = 6) {
      const text = String(value ?? '');
      const trimmed = text.trim();
      const valid = isValidDecimalInput(text, decimals);
      const units = valid && trimmed ? parseUnits(trimmed, decimals) : 0n;
      return commit({
        typedAmount: text,
        amountInvalid: trimmed.length > 0 && !valid,
        originAmountUnits: units,
        quote: null,
        quoteError: null,
        quoteSeq: state.quoteSeq + 1,
        lastError: null,
      });
    },

    /**
     * [W-H4] Track raw recipient input text so mistyped custom addresses remain visible and block
     * sending (`recipientInvalid: true`, `getEffectiveRecipient() === null`) instead of silently
     * clearing on blur and routing funds to `state.account`.
     */
    setRecipientInput(raw) {
      const text = String(raw ?? '');
      const trimmed = text.trim();
      if (!trimmed) {
        return commit({
          recipientInputText: '',
          recipientOverride: null,
          recipientInvalid: false,
          recipientBadChecksum: false,
          lastError: null,
        });
      }
      if (isValidRecipientAddress(trimmed)) {
        return commit({
          recipientInputText: trimmed,
          recipientOverride: trimmed,
          recipientInvalid: false,
          recipientBadChecksum: false,
          lastError: null,
        });
      }
      const badChecksum = isNonZeroAddress(trimmed) && !isValidChecksumAddress(trimmed);
      return commit({
        recipientInputText: text,
        recipientOverride: null,
        recipientInvalid: true,
        recipientBadChecksum: badChecksum,
      });
    },

    setRecipientOverride(addr) {
      if (addr === null || addr === undefined || String(addr).trim() === '') {
        return commit({
          recipientInputText: '',
          recipientOverride: null,
          recipientInvalid: false,
          recipientBadChecksum: false,
          lastError: null,
        });
      }
      const trimmed = String(addr).trim();
      if (!isValidRecipientAddress(trimmed)) {
        throw new TypeError(
          isNonZeroAddress(trimmed)
            ? 'recipientOverride: invalid EIP-55 checksum'
            : 'recipientOverride: invalid non-zero address',
        );
      }
      return commit({
        recipientInputText: trimmed,
        recipientOverride: trimmed,
        recipientInvalid: false,
        recipientBadChecksum: false,
        lastError: null,
      });
    },

    setChainId(rawChainId) {
      const c = normalizeChainId(rawChainId);
      const nextChain = Number.isNaN(c) ? null : c;
      const changed = nextChain !== state.chainId;
      return commit({
        chainId: nextChain,
        ...(changed
          ? {
              txPhase: state.txPhase === 'TRACKING' ? 'TRACKING' : 'IDLE',
              approvalTxHash: null,
              lastError: null,
            }
          : {}),
      });
    },

    beginQuote() {
      const seq = state.quoteSeq + 1;
      commit({ quoteSeq: seq, quoteError: null });
      return seq;
    },

    setQuote(quote, seq) {
      if (seq !== undefined && seq !== state.quoteSeq) {
        return state; // drop stale out-of-order async quote
      }
      if (!quote || quote.ok !== true) {
        return commit({ quote: null, quoteError: quote?.reason || 'quote_failed' });
      }
      // [W-L2] Refuse committing quotes that do not match the current store route & amount
      if (
        normalizeChainId(quote.originChainId) !== state.originChainId ||
        normalizeChainId(quote.destChainId) !== state.destChainId
      ) {
        return state;
      }
      if (
        quote.originToken &&
        String(quote.originToken).toLowerCase() !== state.originToken.toLowerCase()
      ) {
        return state;
      }
      if (
        quote.destToken &&
        String(quote.destToken).toLowerCase() !== state.destToken.toLowerCase()
      ) {
        return state;
      }
      try {
        if (toBigIntStrict(quote.originAmount, 'quote.originAmount') !== state.originAmountUnits) {
          return state;
        }
      } catch {
        return state;
      }

      const effectiveRecip = state.recipientInvalid
        ? null
        : state.recipientOverride || state.account || quote.recipient || null;
      const boundQuote = Object.freeze({
        ...quote,
        account: state.account,
        recipient: effectiveRecip,
      });
      return commit({ quote: boundQuote, quoteError: null, lastError: null });
    },

    setQuoteError(reason, seq) {
      if (seq !== undefined && seq !== state.quoteSeq) {
        return state;
      }
      return commit({ quote: null, quoteError: String(reason || 'quote_failed') });
    },

    setTxState({ txPhase, approvalTxHash, openTxHash, activeOrder, lastError } = {}) {
      const patch = {};
      if (txPhase !== undefined) patch.txPhase = txPhase;
      if (approvalTxHash !== undefined) patch.approvalTxHash = approvalTxHash;
      if (openTxHash !== undefined) patch.openTxHash = openTxHash;
      if (activeOrder !== undefined) {
        patch.activeOrder = activeOrder ? Object.freeze({ ...activeOrder }) : null;
      }
      if (lastError !== undefined) patch.lastError = lastError;
      return commit(patch);
    },

    /**
     * Unconditionally wipes all wallet-bound user state on account connect, switch, or disconnect.
     * Accepts a single address string, an EIP-1193 `accountsChanged` array, or null/undefined.
     */
    onAccountChanged(newAccount) {
      const raw = Array.isArray(newAccount) ? newAccount[0] : newAccount;
      const nextAccount = isNonZeroAddress(raw) ? raw : null;
      return commit({
        account: nextAccount,
        typedAmount: '',
        amountInvalid: false,
        originAmountUnits: 0n,
        recipientInputText: '',
        recipientOverride: null,
        recipientInvalid: false,
        recipientBadChecksum: false,
        quote: null,
        quoteError: null,
        quoteSeq: state.quoteSeq + 1,
        txPhase: 'IDLE',
        approvalTxHash: null,
        openTxHash: null,
        activeOrder: null,
        lastError: null,
      });
    },

    getEffectiveRecipient() {
      if (state.recipientInvalid || (state.recipientInputText.trim().length > 0 && !state.recipientOverride)) {
        return null;
      }
      return state.recipientOverride || state.account || null;
    },
  };
}

// ------------------------------------------------------------------ order status, refund eligibility & polling

/**
 * Evaluate whether an intent order is currently eligible for a 1-click trustless refund on origin.
 * [W-H3] Applies a 15-second local clock skew safety buffer unless `isOnChainBlockTime: true` is passed
 * (preferring verified origin block.timestamp when available).
 */
export function isRefundEligible(
  statusPayload,
  nowSec = Math.floor(Date.now() / 1000),
  { clockBufferSecs = DEFAULT_REFUND_CLOCK_BUFFER_SECS, isOnChainBlockTime = false } = {},
) {
  const originStatus = String(statusPayload?.origin?.status || 'NONE').toUpperCase();
  const refundAfter = Number(statusPayload?.origin?.refundAfter || 0);
  const destFilled = Boolean(statusPayload?.dest?.filled);
  const now = Math.floor(Number(nowSec));
  const buffer = isOnChainBlockTime ? 0 : Math.max(0, Math.floor(Number(clockBufferSecs) || 0));

  if (originStatus === 'REFUNDED') {
    return Object.freeze({ eligible: false, reason: 'already_refunded', secondsUntilRefund: 0, refundAfter });
  }
  if (originStatus === 'SETTLED') {
    return Object.freeze({ eligible: false, reason: 'already_settled', secondsUntilRefund: 0, refundAfter });
  }
  if (destFilled) {
    return Object.freeze({
      eligible: false,
      reason: 'already_filled_on_dest',
      secondsUntilRefund: 0,
      refundAfter,
    });
  }
  if (originStatus !== 'OPEN') {
    return Object.freeze({ eligible: false, reason: 'not_open', secondsUntilRefund: 0, refundAfter });
  }
  if (!Number.isFinite(refundAfter) || refundAfter <= 0) {
    return Object.freeze({ eligible: false, reason: 'unknown_refund_time', secondsUntilRefund: 0, refundAfter: 0 });
  }

  const readyAt = refundAfter + buffer;
  if (now < readyAt) {
    return Object.freeze({
      eligible: false,
      reason: 'refund_not_ready',
      secondsUntilRefund: readyAt - now,
      refundAfter,
    });
  }
  return Object.freeze({ eligible: true, reason: 'refundable', secondsUntilRefund: 0, refundAfter });
}

/**
 * Map a `/v1/intent/status/:orderId` or on-chain `orders`/`fills` snapshot into a canonical UI phase:
 *   PENDING -> OPEN -> FILLING -> FILLED (~4s) -> SETTLED
 *   or OPEN -> AWAITING_REFUND (after fillDeadline, before refundAfter) -> REFUNDABLE -> REFUNDED
 */
export function mapOrderStatusToPhase(
  statusPayload,
  {
    nowSec = Math.floor(Date.now() / 1000),
    prevPhase = null,
    openedAtSec = null,
    fillDeadline = null,
    clockBufferSecs = DEFAULT_REFUND_CLOCK_BUFFER_SECS,
    isOnChainBlockTime = false,
  } = {},
) {
  const originStatus = String(statusPayload?.origin?.status || 'NONE').toUpperCase();
  const destFilled = Boolean(statusPayload?.dest?.filled);
  const filledAt = Number(statusPayload?.dest?.filledAt || 0);
  const now = Math.floor(Number(nowSec));
  const effFillDeadline = Number(
    fillDeadline ?? statusPayload?.fillDeadline ?? statusPayload?.origin?.fillDeadline ?? 0,
  );
  const refundCheck = isRefundEligible(statusPayload, now, {
    clockBufferSecs,
    isOnChainBlockTime,
  });

  if (originStatus === 'REFUNDED') {
    return Object.freeze({
      phase: 'REFUNDED',
      label: 'REFUNDED',
      terminal: true,
      refundable: false,
      fillDurationSecs: null,
      refund: refundCheck,
    });
  }
  if (originStatus === 'SETTLED') {
    const dur =
      openedAtSec != null && filledAt > 0 ? Math.max(1, filledAt - Math.floor(openedAtSec)) : null;
    return Object.freeze({
      phase: 'SETTLED',
      label: 'SETTLED',
      terminal: true,
      refundable: false,
      fillDurationSecs: dur,
      refund: refundCheck,
    });
  }
  if (destFilled) {
    const dur =
      openedAtSec != null && filledAt > 0 ? Math.max(1, filledAt - Math.floor(openedAtSec)) : 4;
    return Object.freeze({
      phase: 'FILLED',
      label: `FILLED (~${dur}s)`,
      terminal: false,
      refundable: false,
      fillDurationSecs: dur,
      refund: refundCheck,
    });
  }
  if (refundCheck.eligible) {
    return Object.freeze({
      phase: 'REFUNDABLE',
      label: 'REFUNDABLE',
      terminal: false,
      refundable: true,
      fillDurationSecs: null,
      refund: refundCheck,
    });
  }
  if (originStatus === 'OPEN') {
    // [W-M3] After fillDeadline passes (solvers can no longer fill) and before refundAfter unlocks,
    // honestly report AWAITING_REFUND instead of claiming FILLING.
    if (effFillDeadline > 0 && now > effFillDeadline) {
      return Object.freeze({
        phase: 'AWAITING_REFUND',
        label: 'AWAITING_REFUND',
        terminal: false,
        refundable: false,
        fillDurationSecs: null,
        refund: refundCheck,
      });
    }
    const filling =
      Boolean(statusPayload?.filling) || prevPhase === 'OPEN' || prevPhase === 'FILLING';
    return Object.freeze({
      phase: filling ? 'FILLING' : 'OPEN',
      label: filling ? 'FILLING' : 'OPEN',
      terminal: false,
      refundable: false,
      fillDurationSecs: null,
      refund: refundCheck,
    });
  }
  return Object.freeze({
    phase: 'PENDING',
    label: 'PENDING',
    terminal: false,
    refundable: false,
    fillDurationSecs: null,
    refund: refundCheck,
  });
}

function parseRetryAfterMs(headerVal, nowMs = Date.now()) {
  if (!headerVal) return 0;
  const s = String(headerVal).trim();
  if (/^\d+$/.test(s)) return Number(s) * 1000;
  const dt = Date.parse(s);
  if (Number.isFinite(dt) && dt > nowMs) return dt - nowMs;
  return 0;
}

/**
 * Fetch a single order status snapshot from `GET <apiBase>/v1/intent/status/:orderId`.
 * [W-M2] Strictly verifies `data.orderId` matches the requested `orderId`.
 */
export async function fetchOrderStatus(
  apiBase,
  { orderId, originChainId, destChainId },
  {
    signal,
    fetchImpl = globalThis.fetch,
    nowSec = () => Math.floor(Date.now() / 1000),
    prevPhase = null,
    openedAtSec = null,
    fillDeadline = null,
    clockBufferSecs = DEFAULT_REFUND_CLOCK_BUFFER_SECS,
  } = {},
) {
  if (typeof fetchImpl !== 'function') throw new Error('fetch_unavailable');
  if (!isBytes32(orderId)) throw new TypeError('orderId: invalid bytes32');
  const origId = normalizeChainId(originChainId);
  const destId = normalizeChainId(destChainId);
  if (Number.isNaN(origId) || Number.isNaN(destId)) {
    throw new TypeError('invalid_chain_ids');
  }

  const base = normalizeApiBase(apiBase);
  const url = `${base}/v1/intent/status/${orderId}?originChainId=${origId}&destChainId=${destId}`;
  const res = await fetchImpl(url, { method: 'GET', signal });
  const retryAfterMs = res.status === 429 ? parseRetryAfterMs(res.headers?.get?.('retry-after')) : 0;

  let data;
  try {
    data = await res.json();
  } catch {
    return {
      ok: false,
      reason: `invalid_json_http_${res.status}`,
      status: res.status,
      retryAfterMs,
    };
  }
  if (!res.ok || !data || data.ok === false) {
    return {
      ok: false,
      reason: String(data?.error || data?.reason || `status_http_${res.status}`),
      status: res.status,
      retryAfterMs,
    };
  }

  // [W-M2] Reject mismatched or missing orderId in API response
  if (!isBytes32(data.orderId) || data.orderId.toLowerCase() !== orderId.toLowerCase()) {
    return {
      ok: false,
      reason: 'order_id_mismatch',
      status: res.status,
      retryAfterMs: 0,
    };
  }

  const phaseInfo = mapOrderStatusToPhase(data, {
    nowSec: nowSec(),
    prevPhase,
    openedAtSec,
    fillDeadline,
    clockBufferSecs,
  });

  return Object.freeze({
    ok: true,
    source: 'api',
    orderId: data.orderId,
    origin: data.origin || null,
    dest: data.dest || null,
    ...phaseInfo,
  });
}

/**
 * [W-H3] Trustless direct on-chain order status lookup via `orders(bytes32)` + `fills(bytes32)`
 * eth_call RPC fallback so users can verify status and claim 1-click refunds even when the solver API is offline.
 *
 * Accepts either:
 *   - `rpcCall({ chain: 'origin' | 'dest', to, data })` returning hex string
 *   - OR separate `originRpcCall({ to, data })` and `destRpcCall({ to, data })`
 * Supply `originBlockTimestampSec` or an async `originBlockTimestamp()` for the exact refund clock.
 * The local clock buffer still applies when that read is unavailable.
 */
export async function fetchOrderStatusOnChain({
  rpcCall,
  originRpcCall,
  destRpcCall,
  originBridge,
  destBridge = null,
  orderId,
  fillDeadline = null,
  originBlockTimestampSec = null,
  originBlockTimestamp = null,
  nowSec = () => Math.floor(Date.now() / 1000),
  prevPhase = null,
  openedAtSec = null,
  clockBufferSecs = DEFAULT_REFUND_CLOCK_BUFFER_SECS,
} = {}) {
  if (!isBytes32(orderId)) throw new TypeError('orderId: invalid bytes32');
  if (!isNonZeroAddress(originBridge)) {
    throw new TypeError('originBridge: non-zero pinned bridge address is required');
  }
  const callOrigin =
    typeof originRpcCall === 'function'
      ? originRpcCall
      : typeof rpcCall === 'function'
        ? (p) => rpcCall({ chain: 'origin', ...p })
        : null;
  if (!callOrigin) {
    throw new TypeError('originRpcCall or rpcCall function is required');
  }

  const callDest =
    typeof destRpcCall === 'function'
      ? destRpcCall
      : typeof rpcCall === 'function'
        ? (p) => rpcCall({ chain: 'dest', ...p })
        : null;

  // The independent read-only calls can overlap. Either required contract read
  // failing still rejects the snapshot. Only the optional clock can be missing.
  async function readOrigin() {
    return decodeOrdersResult(await callOrigin({ to: originBridge, data: encodeOrders(orderId) }));
  }
  async function readDest() {
    if (!isNonZeroAddress(destBridge) || !callDest) return null;
    return decodeFillsResult(await callDest({ to: destBridge, data: encodeFills(orderId) }));
  }
  async function readClock() {
    try {
      const ts = originBlockTimestampSec ?? (typeof originBlockTimestamp === 'function' ? await originBlockTimestamp() : null);
      const seconds = Number(ts);
      return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
    } catch {
      return null;
    }
  }
  const [orig, dest, blockTime] = await Promise.all([readOrigin(), readDest(), readClock()]);

  const originPayload = Object.freeze({
    status: orig.status,
    sender: orig.sender,
    originToken: orig.originToken,
    originAmount: orig.originAmount.toString(),
    refundAfter: orig.refundAfter,
    destEid: orig.destEid,
    feeBps: orig.feeBps,
  });

  const phaseInfo = mapOrderStatusToPhase(
    { orderId, origin: originPayload, dest },
    {
      nowSec: blockTime ?? nowSec(),
      prevPhase,
      openedAtSec,
      fillDeadline,
      clockBufferSecs,
      isOnChainBlockTime: blockTime !== null,
    },
  );

  return Object.freeze({
    ok: true,
    source: 'onchain',
    orderId,
    originBlockTimestampSec: blockTime,
    origin: originPayload,
    dest,
    ...phaseInfo,
  });
}

function abortableDelay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason || new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(signal.reason || new DOMException('Aborted', 'AbortError'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Poll `/v1/intent/status/:orderId` with:
 *  - [W-H3] Automatic on-chain `orders()`/`fills()` fallback when API is down or returns 5xx
 *  - [W-H3] Adaptive backoff: fast `intervalMs` (1.5s) initially -> `longWaitIntervalMs` (15s) during
 *    long settlement or `AWAITING_REFUND` waits, plus exponential backoff honoring HTTP 429 `Retry-After`
 *  - Clean UI phase transitions: `OPEN -> FILLING -> FILLED (~4s) -> SETTLED` or `AWAITING_REFUND -> REFUNDABLE`
 */
export async function pollOrderStatus(
  apiBase,
  { orderId, originChainId, destChainId },
  {
    intervalMs = 1_500,
    longWaitIntervalMs = 30_000,
    fastPhaseAttempts = 20,
    maxBackoffMs = 60_000,
    maxAttempts = 280,
    signal,
    onUpdate,
    stopOnFilled = false,
    stopOnRefundable = true,
    openedAtSec = null,
    fillDeadline = null,
    clockBufferSecs = DEFAULT_REFUND_CLOCK_BUFFER_SECS,
    onChainFallback = null,
    fetchImpl = globalThis.fetch,
    delayImpl = abortableDelay,
    nowSec = () => Math.floor(Date.now() / 1000),
  } = {},
) {
  let prevPhase = null;
  let last = null;
  let consecutive429 = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) {
      throw signal.reason || new DOMException('Aborted', 'AbortError');
    }

    let snap;
    let apiTransportErr = false;
    try {
      snap = await fetchOrderStatus(
        apiBase,
        { orderId, originChainId, destChainId },
        { signal, fetchImpl, nowSec, prevPhase, openedAtSec, fillDeadline, clockBufferSecs },
      );
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError') throw err;
      apiTransportErr = true;
      snap = { ok: false, reason: err?.message || 'network_error', status: 0, retryAfterMs: 0 };
    }

    // [W-H3] Automatic trustless on-chain fallback if solver API is unreachable or returning 5xx
    const shouldFallback =
      onChainFallback &&
      (!snap.ok && (apiTransportErr || snap.status === 0 || snap.status >= 500));
    if (shouldFallback) {
      try {
        snap = await fetchOrderStatusOnChain({
          ...onChainFallback,
          orderId,
          fillDeadline: fillDeadline ?? onChainFallback.fillDeadline ?? null,
          nowSec,
          prevPhase,
          openedAtSec,
          clockBufferSecs,
        });
      } catch {
        // Keep original API failure snapshot if fallback RPC also fails
      }
    }

    if (!snap.ok) {
      last = snap;
      if (typeof onUpdate === 'function') onUpdate(snap);
      if (attempt < maxAttempts) {
        let waitMs = attempt <= fastPhaseAttempts ? intervalMs : longWaitIntervalMs;
        if (snap.status === 429) {
          consecutive429++;
          const expWait = Math.min(maxBackoffMs, intervalMs * 2 ** consecutive429);
          waitMs = Math.max(expWait, Number(snap.retryAfterMs || 0));
        }
        await delayImpl(waitMs, signal);
      }
      continue;
    }

    consecutive429 = 0;
    last = snap;
    prevPhase = snap.phase;
    if (typeof onUpdate === 'function') onUpdate(snap);

    if (snap.terminal) return snap;
    if (stopOnFilled && snap.phase === 'FILLED') return snap;
    if (stopOnRefundable && snap.phase === 'REFUNDABLE') return snap;

    if (attempt < maxAttempts) {
      const inLongWait =
        attempt >= fastPhaseAttempts ||
        snap.phase === 'AWAITING_REFUND' ||
        snap.phase === 'FILLED';
      const waitMs = inLongWait ? longWaitIntervalMs : intervalMs;
      await delayImpl(waitMs, signal);
    }
  }

  return last
    ? Object.freeze({ ...last, timedOut: true })
    : { ok: false, reason: 'poll_timeout', timedOut: true };
}

// ------------------------------------------------------------------ [W-1] account-scoped live order persistence

const HEX_DATA_RE = /^0x[0-9a-fA-F]*$/;

function serializeStep(step, from) {
  if (!step || typeof step !== 'object' || !isNonZeroAddress(step.to) || !HEX_DATA_RE.test(String(step.data || ''))) {
    return null;
  }
  return {
    kind: String(step.kind || ''),
    chainId: Number(step.chainId || from.chainId),
    chainHex: String(step.chainHex || from.chainHex || '0x' + Number(from.chainId).toString(16)),
    to: step.to,
    data: step.data,
    value: String(step.value ?? '0x0'),
  };
}

const MAX_VERIFIED_FUTURE_SKEW_MS = 60_000;

function sanitizeVerifiedAt(val, nowMs = Date.now()) {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return null;
  const v = Math.floor(val);
  // [W14-2] Reject future-dated / tampered persisted timestamps so a forged verifiedAt can never beat live on-chain truth!
  if (v > nowMs + MAX_VERIFIED_FUTURE_SKEW_MS) return null;
  return v;
}

function serializeSingleOrder(o) {
  if (!o || typeof o !== 'object' || o.simulated || o.example) return null;
  // Persist only orders that were actually submitted, opened, or awaiting prompt/recovery/refund
  if (!o.opened && !o.orderId && !o.pendingHash && !o.missingTx && !o.refundPending && !o.terminal) return null;
  const lookupOnly = o.lookupOnly === true && isBytes32(o.orderId);
  if (!o.q || !o.from || !o.to || !o.pay || (!lookupOnly && !o.receive) || !isNonZeroAddress(o.account)) return null;
  const q = o.q;
  const optHash = (h) => (isBytes32(h) ? h : null);
  const missingTx = serializeStep(o.missingTx, o.from);
  const recoveryStep = serializeStep(o.recoveryStep, o.from);

  return {
    v: 1,
    lookupOnly,
    account: o.account,
    recipient: lookupOnly ? null : isNonZeroAddress(o.recipient) ? o.recipient : o.account,
    originChainId: Number(o.from.chainId),
    destChainId: Number(o.to.chainId),
    originToken: o.pay.address,
    destToken: lookupOnly ? null : o.receive.address,
    localId: typeof o.localId === 'string' && o.localId.length > 0 && o.localId.length <= 64 ? o.localId : null,
    originBridge: q.originBridge || null,
    destBridge: q.destBridge || null,
    orderId: optHash(o.orderId),
    expectedOrderId: optHash(o.expectedOrderId),
    started: Number(o.started || Date.now()),
    ended: o.ended ? Number(o.ended) : null,
    openedAtSec: o.openedAtSec != null ? Number(o.openedAtSec) : null,
    verifiedAt: sanitizeVerifiedAt(o.verifiedAt),
    promptUpdatedAt: sanitizeVerifiedAt(o.promptUpdatedAt),
    approved: Boolean(o.approved),
    opened: Boolean(o.opened),
    delivered: Boolean(o.delivered),
    terminal: Boolean(o.terminal),
    promptOpen: Boolean(o.promptOpen),
    phase: o.phase ? String(o.phase) : null,
    reportedFill: Boolean(o.reportedFill),
    refundPending: Boolean(o.refundPending),
    action: o.action ? String(o.action) : null,
    approve: optHash(o.approve),
    approve_reset: optHash(o.approve_reset),
    openIntent: optHash(o.openIntent),
    destHash: optHash(o.destHash),
    settleHash: optHash(o.settleHash),
    refundHash: optHash(o.refundHash),
    pendingHash: optHash(o.pendingHash),
    missingTx,
    recoveryStep,
    q: lookupOnly ? {
      originAmount: BigInt(q.originAmount).toString(),
      refundAfter: Number(q.refundAfter),
    } : {
      mode: q.mode === 'router' ? 'router' : 'direct',
      originChainId: Number(q.originChainId),
      destChainId: Number(q.destChainId),
      originEid: Number(q.originEid),
      destEid: Number(q.destEid),
      originBridge: q.originBridge || null,
      destBridge: q.destBridge || null,
      originToken: q.originToken || o.pay.address,
      destToken: q.destToken || o.receive.address,
      originAmount: BigInt(q.originAmount).toString(),
      stableOut: BigInt(q.stableOut ?? q.minDestAmount).toString(),
      quotedDestAmount: BigInt(q.quotedDestAmount ?? q.minDestAmount).toString(),
      minDestAmount: BigInt(q.minDestAmount).toString(),
      fixedFee: BigInt(q.fixedFee ?? 0n).toString(),
      protocolFee: BigInt(q.protocolFee ?? 0n).toString(),
      solverNet: BigInt(q.solverNet ?? 0n).toString(),
      spreadBps: Number(q.spreadBps || 0),
      skewBps: Number(q.skewBps || 0),
      effectiveBps: Number(q.effectiveBps || 0),
      fillDeadline: Number(q.fillDeadline),
      refundAfter: Number(q.refundAfter),
      estimatedFillSecs: Number(q.estimatedFillSecs || 5),
    },
    snap: o.snap && typeof o.snap === 'object'
      ? {
          ok: Boolean(o.snap.ok),
          source: o.snap.source ? String(o.snap.source) : 'persisted',
          orderId: optHash(o.snap.orderId) || optHash(o.orderId),
          phase: o.snap.phase ? String(o.snap.phase) : null,
          label: o.snap.label ? String(o.snap.label) : null,
          terminal: Boolean(o.snap.terminal),
          refundable: Boolean(o.snap.refundable),
          origin: o.snap.origin
            ? {
                status: String(o.snap.origin.status || 'OPEN'),
                originAmount: String(o.snap.origin.originAmount ?? q.originAmount),
                sender: o.snap.origin.sender || o.account,
                originToken: o.snap.origin.originToken || o.pay.address,
                destEid: Number(o.snap.origin.destEid ?? q.destEid),
                refundAfter: Number(o.snap.origin.refundAfter ?? q.refundAfter),
              }
            : null,
          dest: o.snap.dest
            ? {
                filled: Boolean(o.snap.dest.filled),
                filledAt: Number(o.snap.dest.filledAt || 0),
                txHash: optHash(o.snap.dest.txHash || o.snap.dest.fillTxHash),
              }
            : null,
        }
      : null,
  };
}

/**
 * [W-1 / W10-1 / W10-2] Serialize live non-simulated active order & recent history into a bounded JSON-safe payload.
 * Optionally accepts `account` (drops mismatched foreign-account orders) and `clearedIds` (explicit tombstones so
 * a deliberately cleared pre-open/reverted transfer is never resurrected by mergePersistedOrders).
 */
export function serializePersistedOrders({ activeOrder = null, history = [], account = null, clearedIds = [] } = {}) {
  const acctLower = isNonZeroAddress(account) ? account.toLowerCase() : null;
  const rawAct = serializeSingleOrder(activeOrder);
  const act = rawAct && (!acctLower || rawAct.account.toLowerCase() === acctLower) ? rawAct : null;
  const hist = [];
  const seenKeys = new Set();
  const keyOf = (item) =>
    item?.orderId
      ? `id:${item.orderId.toLowerCase()}`
      : item?.openIntent
        ? `tx:${item.openIntent.toLowerCase()}`
        : item?.localId
          ? `loc:${item.localId}`
          : null;
  const actKey = keyOf(act);
  if (actKey) seenKeys.add(actKey);
  for (const item of Array.isArray(history) ? history : []) {
    if (hist.length >= 25) break;
    const ser = serializeSingleOrder(item);
    if (!ser) continue;
    if (acctLower && ser.account.toLowerCase() !== acctLower) continue;
    const key = keyOf(ser);
    if (key && seenKeys.has(key)) continue;
    if (key) seenKeys.add(key);
    hist.push(ser);
  }
  const cleared = [...new Set(
    (Array.isArray(clearedIds) ? clearedIds : [])
      .filter((x) => typeof x === 'string' && x.length > 0 && x.length <= 80)
      .map((x) => x.toLowerCase()),
  )].slice(-25);
  return { v: 1, activeOrder: act, history: hist, ...(cleared.length > 0 ? { cleared } : {}) };
}

function hydrateSingleOrder(raw, { account, chains, bridges }) {
  if (!raw || typeof raw !== 'object' || !isNonZeroAddress(account)) return null;
  if (!isNonZeroAddress(raw.account) || raw.account.toLowerCase() !== account.toLowerCase()) return null;
  const chainList = Object.values(chains || {});
  const from = chainList.find((c) => c.chainId === Number(raw.originChainId));
  const to = chainList.find((c) => c.chainId === Number(raw.destChainId));
  if (!from || !to || from.chainId === to.chainId) return null;

  const pinnedOrig = bridges?.[from.chainId];
  const pinnedDest = bridges?.[to.chainId];
  if (!isNonZeroAddress(pinnedOrig) || !isNonZeroAddress(pinnedDest)) return null;
  if (raw.originBridge && (!isNonZeroAddress(raw.originBridge) || raw.originBridge.toLowerCase() !== pinnedOrig.toLowerCase())) return null;
  if (raw.destBridge && (!isNonZeroAddress(raw.destBridge) || raw.destBridge.toLowerCase() !== pinnedDest.toLowerCase())) return null;

  const findTok = (chain, addr) =>
    Object.values(chain.tokens || {}).find((t) => String(t.address).toLowerCase() === String(addr || '').toLowerCase());
  const lookupOnly = raw.lookupOnly === true && isBytes32(raw.orderId);
  const pay = findTok(from, raw.originToken);
  const receive = lookupOnly ? null : findTok(to, raw.destToken);
  if (!pay || (!lookupOnly && !receive)) return null;

  if (!raw.q || typeof raw.q !== 'object') return null;
  let originAmount;
  let stableOut;
  let quotedDestAmount;
  let minDestAmount;
  let fixedFee;
  let protocolFee;
  let solverNet;
  try {
    originAmount = toBigIntStrict(raw.q.originAmount, 'originAmount');
    if (!lookupOnly) {
      stableOut = toBigIntStrict(raw.q.stableOut, 'stableOut');
      quotedDestAmount = toBigIntStrict(raw.q.quotedDestAmount, 'quotedDestAmount');
      minDestAmount = toBigIntStrict(raw.q.minDestAmount, 'minDestAmount');
      fixedFee = toBigIntStrict(raw.q.fixedFee ?? 0n, 'fixedFee');
      protocolFee = toBigIntStrict(raw.q.protocolFee ?? 0n, 'protocolFee');
      solverNet = toBigIntStrict(raw.q.solverNet ?? 0n, 'solverNet');
      if (minDestAmount <= 0n || quotedDestAmount <= 0n) return null;
    }
  } catch {
    return null;
  }
  if (originAmount <= 0n) return null;
  const refundAfter = Number(raw.q.refundAfter);
  const fillDeadline = lookupOnly ? refundAfter - MIN_REFUND_DELAY_SECS : Number(raw.q.fillDeadline);
  if (!Number.isSafeInteger(fillDeadline) || fillDeadline <= 0 || !Number.isSafeInteger(refundAfter) || refundAfter < fillDeadline + MIN_REFUND_DELAY_SECS) {
    return null;
  }

  const recipient = lookupOnly ? null : isValidRecipientAddress(raw.recipient) ? raw.recipient : raw.account;
  const optHash = (h) => (isBytes32(h) ? h : null);
  const orderId = optHash(raw.orderId);

  const hydrateStep = (mt) => {
    if (!mt || typeof mt !== 'object') return null;
    const mtTo = String(mt.to || '').toLowerCase();
    const allowedTarget = mtTo === pay.address.toLowerCase() || mtTo === pinnedOrig.toLowerCase();
    if (allowedTarget && Number(mt.chainId) === from.chainId && HEX_DATA_RE.test(String(mt.data || ''))) {
      return Object.freeze({
        kind: String(mt.kind || ''),
        chainId: from.chainId,
        chainHex: '0x' + from.chainId.toString(16),
        to: mt.to,
        data: mt.data,
        value: String(mt.value ?? '0x0'),
      });
    }
    return null;
  };
  const missingTx = hydrateStep(raw.missingTx);
  const recoveryStep = hydrateStep(raw.recoveryStep);

  const qObj = {
    ok: !lookupOnly,
    originChainId: from.chainId,
    destChainId: to.chainId,
    originEid: from.eid,
    destEid: to.eid,
    originBridge: pinnedOrig,
    destBridge: pinnedDest,
    originToken: pay.address,
    originAmount,
    fillDeadline,
    refundAfter,
  };
  if (!lookupOnly) {
    Object.assign(qObj, {
      mode: raw.q.mode === 'router' ? 'router' : 'direct',
      destToken: receive.address,
      stableOut, quotedDestAmount, minDestAmount, fixedFee, protocolFee, solverNet,
      spreadBps: Number(raw.q.spreadBps || 0),
      skewBps: Number(raw.q.skewBps || 0),
      effectiveBps: Number(raw.q.effectiveBps || 0),
      estimatedFillSecs: Number(raw.q.estimatedFillSecs || 5),
    });
    qObj.feeBreakdown = computeFeeBreakdown(qObj);
  }

  return {
    localId: typeof raw.localId === 'string' && raw.localId.length > 0 && raw.localId.length <= 64 ? raw.localId : null,
    lookupOnly,
    account: raw.account,
    recipient,
    from,
    to,
    pay,
    receive,
    simulated: false,
    orderId,
    expectedOrderId: optHash(raw.expectedOrderId),
    started: Number(raw.started || Date.now()),
    ended: raw.ended ? Number(raw.ended) : null,
    openedAtSec: raw.openedAtSec != null ? Number(raw.openedAtSec) : null,
    verifiedAt: sanitizeVerifiedAt(raw.verifiedAt),
    promptUpdatedAt: sanitizeVerifiedAt(raw.promptUpdatedAt),
    approved: Boolean(raw.approved),
    opened: Boolean(raw.opened || orderId),
    delivered: Boolean(raw.delivered),
    terminal: Boolean(raw.terminal),
    promptOpen: Boolean(raw.promptOpen),
    phase: raw.phase ? String(raw.phase) : null,
    reportedFill: Boolean(raw.reportedFill),
    refundPending: Boolean(raw.refundPending),
    action: raw.action ? String(raw.action) : null,
    approve: optHash(raw.approve),
    approve_reset: optHash(raw.approve_reset),
    openIntent: optHash(raw.openIntent),
    destHash: optHash(raw.destHash),
    settleHash: optHash(raw.settleHash),
    refundHash: optHash(raw.refundHash),
    pendingHash: optHash(raw.pendingHash),
    missingTx,
    recoveryStep,
    q: Object.freeze(qObj),
    snap: raw.snap && typeof raw.snap === 'object' ? raw.snap : null,
  };
}

/**
 * [W-1] Strictly re-hydrate persisted live orders for `account` against canonical `chains` and pinned `bridges`.
 * Never throws on malformed/corrupted storage; drops tampered or mismatched entries cleanly.
 */
export function deserializePersistedOrders(raw, { account, chains = CHAINS, bridges = {} } = {}) {
  if (!raw || typeof raw !== 'object' || !isNonZeroAddress(account)) {
    return { activeOrder: null, history: [] };
  }
  const activeOrder = hydrateSingleOrder(raw.activeOrder, { account, chains, bridges });
  const history = [];
  const seen = new Set(activeOrder?.orderId ? [activeOrder.orderId.toLowerCase()] : []);
  for (const item of Array.isArray(raw.history) ? raw.history : []) {
    if (history.length >= 25) break;
    const h = hydrateSingleOrder(item, { account, chains, bridges });
    if (!h) continue;
    const key = h.orderId ? h.orderId.toLowerCase() : null;
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    history.push(h);
  }
  return { activeOrder, history };
}

function orderStageRank(o) {
  if (!o || typeof o !== 'object') return 0;
  if (o.opened || (typeof o.orderId === 'string' && isBytes32(o.orderId))) return 3;
  if (typeof o.openIntent === 'string' && isBytes32(o.openIntent)) return 2;
  if ((o.missingTx && o.missingTx.kind === 'openIntent') || (o.action === 'openIntent' && Boolean(o.missingTx || o.promptOpen))) {
    return 1;
  }
  return 0;
}

function orderProgressRank(o) {
  if (!o || typeof o !== 'object') return 0;
  let score = 0;
  if (o.terminal) score += 1000;
  if (o.delivered) score += 400;
  if (o.opened || (typeof o.orderId === 'string' && isBytes32(o.orderId))) score += 150;
  if (typeof o.openIntent === 'string' && isBytes32(o.openIntent)) score += 60;
  if (o.approved) score += 20;
  if (o.missingTx && o.missingTx.kind === 'openIntent') score += 10;
  if (typeof o.pendingHash === 'string' && isBytes32(o.pendingHash)) score += 5;
  if (o.refundHash || o.settleHash || o.destHash) score += 50;
  return score;
}

function pickRicherOrder(a, b, nowMs = Date.now()) {
  if (!a) return b || null;
  if (!b) return a;
  // [W13-5 / W14-2] A fresher ground-truth on-chain verification (`verifiedAt`) overrides stale/tampered persisted flags,
  // while future-dated/forged persisted `verifiedAt` (> now + 60s) is clamped to 0 so it can NEVER beat live on-chain truth!
  const va = sanitizeVerifiedAt(a.verifiedAt, nowMs) || 0;
  const vb = sanitizeVerifiedAt(b.verifiedAt, nowMs) || 0;
  if (va !== vb) {
    const winner = vb > va ? b : a;
    const other = winner === b ? a : b;
    // Preserve non-conflicting local tx metadata (openIntent / refundHash / destHash / settleHash) if winner lacks them
    if (
      (!winner.openIntent && other.openIntent) ||
      (!winner.refundHash && other.refundHash) ||
      (!winner.destHash && other.destHash && winner.delivered) ||
      (!winner.settleHash && other.settleHash && winner.phase === 'SETTLED')
    ) {
      return {
        ...winner,
        openIntent: winner.openIntent || other.openIntent || null,
        refundHash: winner.refundHash || other.refundHash || null,
        destHash: winner.destHash || (winner.delivered ? other.destHash : null) || null,
        settleHash: winner.settleHash || (winner.phase === 'SETTLED' ? other.settleHash : null) || null,
      };
    }
    return winner;
  }
  const ra = orderProgressRank(a);
  const rb = orderProgressRank(b);
  if (rb !== ra) return rb > ra ? b : a;
  // At the same phase, preserve the original quote over an ID-only lookup.
  if (Boolean(a.lookupOnly) !== Boolean(b.lookupOnly)) return a.lookupOnly ? b : a;
  // [W14-4] At identical phase/rank, prefer promptOpen:false over stale promptOpen:true (e.g. UnknownSubmission or tab close)
  if (Boolean(a.promptOpen) !== Boolean(b.promptOpen)) return a.promptOpen ? b : a;
  const ta = Number(a.ended || a.started || 0);
  const tb = Number(b.ended || b.started || 0);
  return tb >= ta ? b : a;
}

/**
 * [W-1 / W12-5 / W13-7 / W14-5] Match two persisted orders representing the same logical transfer:
 *   1. If BOTH carry canonical `orderId`s -> match ONLY if `aOid === bOid` (NEVER merge two distinct escrows!).
 *   2. Match by `expectedOrderId` (or `orderId === expectedOrderId`) or `localId` BEFORE checking `openIntent` hash,
 *      so a sped-up/duplicate tx hash (`hO2`) with the same `localId` collapses into the same logical transfer
 *      instead of splitting and demoting a live mined escrow into history!
 *   3. Fallback to matching `openIntent` tx hash when `localId` is absent.
 */
function sameOrderIdentity(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const aOid = typeof a.orderId === 'string' && isBytes32(a.orderId) ? a.orderId.toLowerCase() : null;
  const bOid = typeof b.orderId === 'string' && isBytes32(b.orderId) ? b.orderId.toLowerCase() : null;
  if (aOid && bOid) return aOid === bOid;
  const aExp = typeof a.expectedOrderId === 'string' && isBytes32(a.expectedOrderId) ? a.expectedOrderId.toLowerCase() : null;
  const bExp = typeof b.expectedOrderId === 'string' && isBytes32(b.expectedOrderId) ? b.expectedOrderId.toLowerCase() : null;
  if (aExp && bExp && aExp === bExp) return true;
  if (aOid && bExp && aOid === bExp) return true;
  if (bOid && aExp && bOid === aExp) return true;
  if (typeof a.localId === 'string' && a.localId.length > 0 && typeof b.localId === 'string' && b.localId.length > 0) {
    return a.localId.toLowerCase() === b.localId.toLowerCase();
  }
  const aTx = typeof a.openIntent === 'string' && isBytes32(a.openIntent) ? a.openIntent.toLowerCase() : null;
  const bTx = typeof b.openIntent === 'string' && isBytes32(b.openIntent) ? b.openIntent.toLowerCase() : null;
  if (aTx && bTx) return aTx === bTx;
  return false;
}

function orderPersistenceKey(item) {
  if (!item || typeof item !== 'object') return null;
  if (typeof item.orderId === 'string' && isBytes32(item.orderId)) return `id:${item.orderId.toLowerCase()}`;
  if (typeof item.openIntent === 'string' && isBytes32(item.openIntent)) return `tx:${item.openIntent.toLowerCase()}`;
  if (typeof item.localId === 'string' && item.localId.length > 0) return `loc:${item.localId.toLowerCase()}`;
  return null;
}

function hasLiveSubmissionRisk(item) {
  if (!item || typeof item !== 'object') return false;
  // [W10-1] Only orders where openIntent was (or may have been) submitted have live escrow risk;
  // an approval-only pre-open step (action === 'approve' / 'approve_reset' with no openIntent/orderId)
  // MUST NOT be resurrected as a zombie when cleared!
  const isApproveOnly =
    (item.action === 'approve' || item.action === 'approve_reset') &&
    !item.opened &&
    !isBytes32(item.orderId) &&
    !isBytes32(item.openIntent) &&
    !(item.missingTx && item.missingTx.kind === 'openIntent');
  if (isApproveOnly) return false;
  return Boolean(
    (typeof item.orderId === 'string' && isBytes32(item.orderId)) ||
      item.opened ||
      (typeof item.openIntent === 'string' && isBytes32(item.openIntent)) ||
      (typeof item.pendingHash === 'string' && isBytes32(item.pendingHash)) ||
      item.missingTx,
  );
}

function parseClearedTombstone(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  const atIdx = s.lastIndexOf('@');
  if (atIdx > 0) {
    const id = s.slice(0, atIdx);
    const stage = Number(s.slice(atIdx + 1));
    if (id && Number.isInteger(stage) && stage >= 0 && stage <= 3) {
      return { id, maxStage: stage, canonical: `${id}@${stage}` };
    }
  }
  // Legacy bare tombstones (without @stage) clear stage-0 pre-open drafts or exact orderId clears,
  // NEVER deleting an order that another tab already advanced to openIntent/orderId ([W12-2])!
  return { id: s, maxStage: isBytes32(s) ? 3 : 0, canonical: s };
}

/**
 * [W-1 / W10-1 / W10-2 / W12-2 / W12-5] Merge persisted order payloads from two browser tabs without losing
 * either tab's live orders or history entries, scoping tombstones to the stage cleared (so a stale tab's
 * approval clear NEVER deletes another tab's live openIntent!), collapsing lifecycle upgrades via
 * `sameOrderIdentity` (zero phantom history rows), and never letting a foreign-account lookup overwrite
 * the user's own pending order!
 */
export function mergePersistedOrders(existingPayload, incomingPayload) {
  const ex = existingPayload && typeof existingPayload === 'object' ? existingPayload : null;
  const inc = incomingPayload && typeof incomingPayload === 'object' ? incomingPayload : { v: 1, activeOrder: null, history: [] };
  const clearedById = new Map();
  for (const raw of [...(Array.isArray(ex?.cleared) ? ex.cleared : []), ...(Array.isArray(inc?.cleared) ? inc.cleared : [])]) {
    const parsed = parseClearedTombstone(raw);
    if (!parsed) continue;
    const prev = clearedById.get(parsed.id);
    if (prev == null || parsed.maxStage > prev.maxStage) {
      clearedById.set(parsed.id, parsed);
    }
  }
  const isCleared = (item) => {
    if (!item || typeof item !== 'object') return false;
    const stage = orderStageRank(item);
    const loc = typeof item.localId === 'string' ? item.localId.toLowerCase() : null;
    const oid = typeof item.orderId === 'string' && isBytes32(item.orderId) ? item.orderId.toLowerCase() : null;
    const tx = typeof item.openIntent === 'string' && isBytes32(item.openIntent) ? item.openIntent.toLowerCase() : null;
    for (const id of [loc, oid, tx]) {
      if (!id) continue;
      const entry = clearedById.get(id);
      if (entry && stage <= entry.maxStage) return true;
    }
    return false;
  };
  const clearedList = [...clearedById.values()].map((e) => e.canonical).slice(-25);

  if (!ex) {
    return {
      v: 1,
      activeOrder: inc.activeOrder || null,
      history: Array.isArray(inc.history) ? inc.history.slice(0, 25) : [],
      ...(clearedList.length > 0 ? { cleared: clearedList } : {}),
    };
  }

  const histItems = [];
  const addHist = (item) => {
    if (!item || typeof item !== 'object') return;
    const idx = histItems.findIndex((existing) => sameOrderIdentity(existing, item));
    if (idx >= 0) {
      histItems[idx] = pickRicherOrder(histItems[idx], item);
    } else {
      histItems.push(item);
    }
  };

  for (const h of Array.isArray(ex.history) ? ex.history : []) addHist(h);
  for (const h of Array.isArray(inc.history) ? inc.history : []) addHist(h);

  let activeOrder = inc.activeOrder || null;
  const exActive = ex.activeOrder || null;

  if (activeOrder && exActive) {
    const sameAccount =
      !isNonZeroAddress(exActive.account) ||
      !isNonZeroAddress(activeOrder.account) ||
      exActive.account.toLowerCase() === activeOrder.account.toLowerCase();
    if (!sameAccount && activeOrder.lookupOnly) {
      activeOrder = exActive;
    } else if (sameOrderIdentity(exActive, activeOrder)) {
      activeOrder = pickRicherOrder(exActive, activeOrder);
    } else if (activeOrder.lookupOnly && !exActive.terminal && hasLiveSubmissionRisk(exActive)) {
      if (sameAccount) addHist(activeOrder);
      activeOrder = exActive;
    } else if (!isCleared(exActive) && hasLiveSubmissionRisk(exActive)) {
      addHist(exActive);
    }
  } else if (!activeOrder && exActive) {
    const histMatch = histItems.find((h) => sameOrderIdentity(h, exActive));
    const alreadyTerminalInIncoming = Boolean(histMatch?.terminal);
    if (!alreadyTerminalInIncoming && !exActive.terminal && !isCleared(exActive) && hasLiveSubmissionRisk(exActive)) {
      activeOrder = exActive;
    } else if (exActive.terminal || alreadyTerminalInIncoming) {
      addHist(exActive);
    }
  }

  if (activeOrder) {
    for (let i = histItems.length - 1; i >= 0; i--) {
      if (!sameOrderIdentity(histItems[i], activeOrder)) continue;
      const merged = pickRicherOrder(histItems[i], activeOrder);
      if (merged.terminal && !inc.activeOrder) {
        histItems[i] = merged;
        activeOrder = null;
        break;
      }
      activeOrder = merged;
      histItems.splice(i, 1);
    }
  }

  const mergedHistory = histItems
    .sort((x, y) => Number(y.ended || y.started || 0) - Number(x.ended || x.started || 0))
    .slice(0, 25);

  return { v: 1, activeOrder, history: mergedHistory, ...(clearedList.length > 0 ? { cleared: clearedList } : {}) };
}
