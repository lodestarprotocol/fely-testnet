// Fely · Felynx Pro. The UI never constructs calldata or decodes contracts itself.
import {
  CHAINS, CHAIN_BY_ID, DEFAULT_MAX_QUOTE_AGE_MS, GLACIS_BASELINE_SECS, MIN_FILL_TIME_LEFT_SECS,
  MIN_OPEN_SEND_TIME_LEFT_SECS, MIN_REFUND_DELAY_SECS, TESTNET_CHAINS,
  buildBridgeTxPlan, buildRefundTx, computeFeeBreakdown, createBridgeState, decodeUint256Result,
  deserializePersistedOrders, encodeAllowance, encodeBalanceOf, extractOrderIdFromReceipt, fetchIntentQuote,
  fetchOrderStatusOnChain, formatUnits, formatUsd6, generateOrderNonce, isBytes32, isNonZeroAddress,
  isRefundEligible, mapOrderStatusToPhase, mergePersistedOrders, normalizeChainId, pollOrderStatus,
  serializePersistedOrders, validateQuoteForSend,
} from './fast-bridge-core.mjs';

import {
  CHAIN_ADD_PARAMS, DEV_API_BASE, FLARE_RPC_URL, LIVE_API_BASE, LIVE_READ_RPCS, LIVE_ROUTER_ENABLED,
  PINNED_LIVE_BRIDGES, PINNED_TESTNET_BRIDGES, TESTNET_API_BASE, TESTNET_CHAIN_ADD_PARAMS,
  TESTNET_FLARE_RPC_URL, TESTNET_READ_RPCS, formatLiveQuoteError, isRouteLiveEnabled, pinnedRemoteChains,
} from './live-config.mjs';

// Simulator addresses cannot be used by the live wallet transport.
const PREVIEW_BRIDGES = Object.freeze({
  14: '0x000000000000000000000000000000000000f014',
  42161: '0x00000000000000000000000000000000000a4b10',
  8453: '0x0000000000000000000000000000000000008453',
  1: '0x0000000000000000000000000000000000000001',
});

const DEMO_WALLETS = [
  '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
  '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
];
const $ = id => document.getElementById(id);
// Production live builds set `data-live-mode`; testnet builds also set `data-testnet-mode`;
// reviewer previews set `data-review-only` (and omit Inspector).
const reviewOnly = document.documentElement.hasAttribute('data-review-only');
const testnetMode = !reviewOnly && document.documentElement.hasAttribute('data-testnet-mode');
const liveOnlyMode = !reviewOnly && (testnetMode || document.documentElement.hasAttribute('data-live-mode'));
const reviewerMode = reviewOnly || (!liveOnlyMode && !$('inspector'));
const hasInspector = !reviewerMode && !liveOnlyMode && Boolean($('inspector'));
const ACTIVE_CHAINS = testnetMode ? TESTNET_CHAINS : CHAINS;
const FLARE = ACTIVE_CHAINS.flare;
const FLARE_RPC = testnetMode ? TESTNET_FLARE_RPC_URL : FLARE_RPC_URL;
const ACTIVE_BRIDGES = testnetMode ? PINNED_TESTNET_BRIDGES : PINNED_LIVE_BRIDGES;
const EVM = liveOnlyMode ? pinnedRemoteChains(ACTIVE_CHAINS, ACTIVE_BRIDGES)
  : [ACTIVE_CHAINS.arbitrum, ACTIVE_CHAINS.base, ACTIVE_CHAINS.ethereum];
const defaultRemote = EVM[0] || ACTIVE_CHAINS.arbitrum;
const ACTIVE_API_BASE = testnetMode ? TESTNET_API_BASE : LIVE_API_BASE;
const ACTIVE_READ_RPCS = testnetMode ? TESTNET_READ_RPCS : LIVE_READ_RPCS;
const ACTIVE_CHAIN_ADD_PARAMS = testnetMode ? TESTNET_CHAIN_ADD_PARAMS : CHAIN_ADD_PARAMS;
const ACTIVE_ROUTER_ENABLED = testnetMode ? false : LIVE_ROUTER_ENABLED;
const connectLabel = reviewerMode ? 'Use demo wallet' : 'Connect wallet';
const routeMark = document.querySelector('.intent-mark');
const presets = Array.from(document.querySelectorAll('[data-preset]'), button => ({
  button, amount: BigInt(button.dataset.preset) * 1_000_000n,
}));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const defaultDestToken = liveOnlyMode && !ACTIVE_ROUTER_ENABLED ? FLARE.tokens.USDT0.address : (FLARE.tokens.FXRP || FLARE.tokens.USDT0).address;
const state = createBridgeState({
  originChainId: defaultRemote.chainId,
  destChainId: FLARE.chainId,
  originToken: defaultRemote.tokens.USDC.address,
  destToken: defaultDestToken,
});
const get = state.getState;
// setQuote binds a new frozen copy to the account and recipient. The core's
// price verification belongs to the original object returned by fetchIntentQuote.
const quoteSources = new WeakMap();
const coreQuote = q => quoteSources.get(q) ?? q;
let mode = liveOnlyMode ? 'live' : 'sim';
let apiBase = reviewerMode ? '' : liveOnlyMode ? ACTIVE_API_BASE : ($('apiBaseInput')?.value || DEV_API_BASE);
let boundProvider = null;
let boundWalletName = '';
const discoveredWallets = new Map();
let sessionEpoch = 0;
let executing = false;
let connecting = false;
let switchingNetwork = false;
let confirmedSwitch = null;
let quoteAbort, pollAbort, quoteDebounce, clockTimer, previewUnlockTimer, promptHeartbeatTimer, remotePromptWatchTimer;
let clockDue = 0;
let quotePaused = false;
let walletIndex = 0;
let balances = new Map();
let previewExample = null;
// Track edits in the core's existing form. Never store a second copy of a draft.
let draftEdited = false;
let screen = 'compose';
let review = null;
let trackerView = null;
let pastReceipt = null;
let history = [];
let message = '';
let pickerOptions = [];
let filter = '';
let lastPair = '';
let storageWarning = false;
let lookupSeq = 0;
const isPreview = () => reviewerMode || mode === 'sim';
const openOrder = () => get().activeOrder && !get().activeOrder.terminal;
const selectedOrder = () => pastReceipt || get().activeOrder;
const seconds = () => Math.floor(Date.now() / 1000);
const short = address => address ? `${address.slice(0, 6)}…${address.slice(-4)}` : '—';
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const pin = chain => (isPreview() ? PREVIEW_BRIDGES : ACTIVE_BRIDGES)[chain.chainId];
const pinned = (from, to) => isNonZeroAddress(pin(from)) && isNonZeroAddress(pin(to));
const units = (amount, token) => formatUnits(amount, token.decimals, token.decimals);
const tokenKey = token => (token.symbol === 'USD₮0' || token.symbol === 'tUSDT0') ? 'USDT0' : token.symbol === 'tUSDC' ? 'USDC' : token.symbol;
// Approval, deposit and refund amounts always keep every decimal place.
function amountText(raw, token) {
  const [whole, fraction] = units(raw, token).split('.');
  const grouped = whole.length < 4 ? whole : BigInt(whole).toLocaleString('en-US');
  return `${grouped}${fraction ? '.' + fraction : ''} ${token.symbol}`;
}
const byAddress = (chain, address) => Object.values(chain.tokens).find(t => same(t.address, address));

function route(s = get()) {
  const from = CHAIN_BY_ID[s.originChainId];
  const to = CHAIN_BY_ID[s.destChainId];
  return { from, to, pay: byAddress(from, s.originToken), receive: byAddress(to, s.destToken) };
}

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}

function svg(id, className = '') {
  const ns = 'http://www.w3.org/2000/svg';
  const image = document.createElementNS(ns, 'svg');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', '#' + id);
  image.setAttribute('aria-hidden', 'true');
  image.setAttribute('class', className);
  image.append(use);
  return image;
}
const icon = name => svg('i-' + name, 'icon');

function coin(token, chain) {
  const badge = node('span', 'coin');
  badge.append(svg(tokenKey(token)));
  if (!token.native) badge.append(svg(chain.key, 'network'));
  return badge;
}

function routeArtwork() {
  const mark = routeMark.cloneNode(true);
  mark.classList.remove('arriving');
  return mark;
}

function routeBadge({ pay, from, receive, to }) {
  const pair = node('span', 'route-pair');
  pair.setAttribute('aria-hidden', 'true');
  pair.append(coin(pay, from), routeArtwork(), coin(receive, to));
  return pair;
}

function assetLabel(token, chain) {
  const label = node('span', 'ticker', token.symbol);
  label.append(node('small', '', chain.name));
  return label;
}

function row(label, value, style) {
  const full = typeof value === 'string' && value.length > 21 && !style;
  const line = node('div', full ? 'row full' : 'row');
  line.append(node('span', '', label), value instanceof Node ? value : node('span', style, value));
  return line;
}

function button(className, action, text) {
  const b = node('button', className, text);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
}

function note(id, text = '') {
  const e = $(id);
  updateText(e, text);
  e.toggleAttribute('hidden', !text);
}

function updateText(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

function updateAttribute(element, name, value) {
  const text = String(value);
  if (element.getAttribute(name) !== text) element.setAttribute(name, text);
}

const setText = (id, value) => updateText($(id), value);

function logGuard(msg, kind = '') {
  if (!hasInspector) return;
  const log = $('guardLog');
  if (!log) return;
  log.prepend(node('li', kind, `${new Date().toLocaleTimeString()}  ${msg}`));
  if (log.children.length > 30) log.lastElementChild.remove();
}

function setScreen(next, previous = null, editAmount = false) {
  screen = next;
  pastReceipt = previous;
  // A receipt can be revisited from Activity. Only reuse nodes within one visit.
  trackerView = null;
  for (const name of ['compose', 'review', 'tracker']) $(name).hidden = next !== name;
  render();
  const focus = next !== 'compose' ? $(next + 'Title')
    : $('evmView').hidden ? $('xrplTab')
    : editAmount || $('primaryCta').disabled ? $('amountInput') : $('primaryCta');
  focus.focus({ preventScroll: true });
  if (editAmount && focus === $('amountInput')) focus.select();
  // Returning from a tall quote or the phone keyboard can leave the next step above the viewport.
  const top = $(next).getBoundingClientRect().top;
  if (top < 0) $(next).scrollIntoView({ block: 'start' });
}

function closeDialog() {
  document.querySelector('dialog[open]')?.close();
}

function openDialog(id) {
  closeDialog();
  $(id).showModal();
  $(id).scrollTop = 0;
}

// A few contour lines frame the standalone preview. No images or web fonts are fetched.
function drawContours() {
  const desktop = matchMedia('(min-width: 561px)');
  if (!desktop.matches) {
    desktop.addEventListener('change', drawContours, { once: true });
    return;
  }
  const canvas = $('contours');
  if (canvas.childElementCount) return;
  const lines = document.createDocumentFragment();
  for (let i = 0; i < 38; i++) {
    const path = document.createElementNS(canvas.namespaceURI, 'path');
    const t = i / 37;
    path.setAttribute('d', `M-20 ${190 + t * 400} C260 ${210 + t * 540} 267 ${855 - t * 555} 710 452 S1190 ${29 + t * 555} 1460 ${244 + t * 254}`);
    path.setAttribute('opacity', String(.042 + .109 * Math.sin(Math.PI * t)));
    lines.append(path);
  }
  canvas.append(lines);
}

// --- Wallet isolation, order persistence [W-1] and balances ------------------------------------
function getOrderStorage() {
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
  } catch {
    return null;
  }
}

function orderStorageKey(account = get().account) {
  if (isPreview() || !isNonZeroAddress(account)) return null;
  return `fely:orders:v1:${testnetMode ? 'testnet' : 'mainnet'}:${account.toLowerCase()}`;
}

function flagStorageUnavailable(reason = null) {
  if (!storageWarning) {
    storageWarning = true;
    logGuard(
      reason || 'Browser storage is unavailable. Copy your Intent ID or transaction hash before reloading or closing this tab.',
      'guard',
    );
  }
}

function persistOrderForAccount(targetAccount, activeOrder, clearedId = null, acctHistory = []) {
  const key = orderStorageKey(targetAccount);
  const storage = getOrderStorage();
  if (!key) return null;
  if (!storage) {
    if (activeOrder && !activeOrder.simulated && !activeOrder.example) flagStorageUnavailable();
    return null;
  }
  try {
    const safeActive =
      activeOrder && (!isNonZeroAddress(activeOrder.account) || same(activeOrder.account, targetAccount))
        ? activeOrder
        : null;
    const clearedIds = clearedId ? [String(clearedId)] : [];
    const incoming = serializePersistedOrders({ activeOrder: safeActive, history: acctHistory, account: targetAccount, clearedIds });
    let existing = null;
    try {
      const raw = storage.getItem(key);
      if (raw) existing = JSON.parse(raw);
    } catch {}
    const payload = mergePersistedOrders(existing, incoming);
    if (!payload.activeOrder && payload.history.length === 0) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, JSON.stringify(payload));
    }
    // [W14-9] Clear stale storage warning once writes succeed again!
    if (same(targetAccount, get().account)) storageWarning = false;
    return payload;
  } catch {
    if (activeOrder && !activeOrder.simulated && !activeOrder.example) flagStorageUnavailable();
    return null;
  }
}

function persistOrders(clearedId = null) {
  const account = get().account;
  return persistOrderForAccount(account, get().activeOrder, clearedId, history);
}

function verifyRestoredOrderOnChain(order, epoch) {
  if (!order?.orderId || !pinned(order.from, order.to) || order.simulated) return;
  const controller = new AbortController();
  const rpc = rpcOptions(order, epoch, controller.signal);
  readEscrow(order, rpc)
    .then(snap => {
      if (epoch !== sessionEpoch || !same(get().activeOrder?.orderId, order.orderId)) return;
      if (snap?.ok && snap.source === 'onchain' && matchesEscrow(order, snap)) {
        applySnapshot(snap);
        const updated = get().activeOrder;
        if (updated && !updated.terminal) {
          setScreen('tracker');
          startLiveOrderPolling(updated, epoch);
        }
      } else if (get().activeOrder && (!get().activeOrder.terminal || get().activeOrder.unverifiedRestore)) {
        startLiveOrderPolling(get().activeOrder, epoch);
      }
    })
    .catch(() => {
      if (epoch === sessionEpoch && get().activeOrder && same(get().activeOrder.orderId, order.orderId) &&
          (!get().activeOrder.terminal || get().activeOrder.unverifiedRestore)) {
        startLiveOrderPolling(get().activeOrder, epoch);
      }
    });
}

function restoreOrders(account, epoch) {
  const key = orderStorageKey(account);
  const storage = getOrderStorage();
  if (!key || !storage) return;
  let parsed = null;
  try {
    const raw = storage.getItem(key);
    if (raw) parsed = JSON.parse(raw);
  } catch {
    return;
  }
  if (!parsed || epoch !== sessionEpoch) return;
  const restored = deserializePersistedOrders(parsed, { account, chains: ACTIVE_CHAINS, bridges: ACTIVE_BRIDGES });
  history = restored.history;
  if (restored.activeOrder) {
    const active = restored.activeOrder;
    // [W10-5 / W12-7 / W13-5] NEVER trust persisted delivered/terminal/snap flags; always verify ground-truth on-chain!
    const needsOnChainRecheck = Boolean(active.orderId && pinned(active.from, active.to));
    const needsPromptRecovery = Boolean(active.missingTx && !active.terminal && !active.orderId);
    const needsRetry = !active.terminal && !active.orderId && !active.missingTx;
    const hydrated = needsPromptRecovery
      ? {
          ...active,
          promptOpen: false,
          issue: 'A wallet request was in progress before reload. Paste its transaction hash below, track by Intent ID, or verify on-chain before clearing.',
        }
      : needsRetry
        ? { ...active, retry: true, issue: 'Transfer restored after reload. Refresh status to check its receipt.' }
        : needsOnChainRecheck
          ? { ...active, unverifiedRestore: true, issue: 'Verifying saved transfer status on-chain…' }
          : active;
    state.setTxState({
      activeOrder: hydrated,
      txPhase: hydrated.terminal && !hydrated.unverifiedRestore ? 'IDLE' : 'TRACKING',
      openTxHash: hydrated.openIntent || null,
      approvalTxHash: hydrated.approve || null,
      lastError: null,
    });
    logGuard(`Restored ${hydrated.orderId ? short(hydrated.orderId) : 'pending transfer'} from local storage.`);
    if (!hydrated.terminal || hydrated.unverifiedRestore) {
      setScreen('tracker');
    }
    if (needsOnChainRecheck) {
      verifyRestoredOrderOnChain(hydrated, epoch);
      return;
    }
    if (!hydrated.terminal) return;
  }
  render();
}

function handleLiveNetworkChange(chainId) {
  const wasExecuting = executing;
  sessionEpoch++;
  const epoch = sessionEpoch;
  stopQuotes();
  pollAbort?.abort();
  pollAbort = null;
  // Unlock tab cleanly if user switched networks mid-action (review, openIntent, refund, recovery)
  executing = false;
  switchingNetwork = false;
  confirmedSwitch = null;
  $('compose').inert = false;
  review = null;
  balances.clear();
  message = '';
  state.setChainId(chainId);
  closeDialog();
  // [W10-3] If a wallet send was in progress when the network changed, flag the active transfer for receipt check
  // so a reload or user action never invites a duplicate deposit!
  const midOrder = get().activeOrder;
  if (wasExecuting && midOrder && !midOrder.simulated && !midOrder.terminal && !midOrder.orderId) {
    updateOrder({
      retry: true,
      issue: 'Network changed during wallet request. Check your wallet receipt and refresh status before starting another transfer.',
    });
  }
  if (screen === 'review') setScreen(get().activeOrder ? 'tracker' : 'compose');
  else render();
  logGuard('Network changed. Active transfer preserved.', 'guard');
  if (get().account) loadBalances();
  const order = get().activeOrder;
  // [W14-3] Also restart on-chain verification polling for `unverifiedRestore` orders across chainChanged!
  if (order && !order.simulated && (!order.terminal || order.unverifiedRestore) && order.orderId && pinned(order.from, order.to)) {
    startLiveOrderPolling(order, epoch);
  }
}

function stopPromptTimers() {
  clearTimeout(promptHeartbeatTimer);
  promptHeartbeatTimer = null;
  clearTimeout(remotePromptWatchTimer);
  remotePromptWatchTimer = null;
}

function startLocalPromptHeartbeat(epoch, localId) {
  stopPromptTimers();
  const beat = () => {
    const cur = get().activeOrder;
    if (epoch !== sessionEpoch || !executing || !cur?.promptOpen || (localId && cur.localId !== localId)) {
      stopPromptTimers();
      return;
    }
    state.setTxState({ activeOrder: { ...cur, promptUpdatedAt: Date.now() } });
    persistOrders();
    promptHeartbeatTimer = setTimeout(beat, 4_000);
  };
  promptHeartbeatTimer = setTimeout(beat, 4_000);
}

function watchRemotePromptLiveness(expectedLocalId) {
  clearTimeout(remotePromptWatchTimer);
  remotePromptWatchTimer = setTimeout(() => {
    remotePromptWatchTimer = null;
    if (executing) return;
    const cur = get().activeOrder;
    if (!cur || !cur.promptOpen || (expectedLocalId && cur.localId !== expectedLocalId)) return;
    updateOrder({
      promptOpen: false,
      issue: 'The wallet prompt in another tab stopped responding. Paste the transaction hash or verify on-chain before clearing.',
    });
  }, 10_000);
}

function stopQuotes() {
  quoteAbort?.abort();
  quoteAbort = null;
  clearTimeout(quoteDebounce);
  quoteDebounce = null;
}

function resetSession(account, chainId, reason) {
  sessionEpoch++;
  stopQuotes();
  pollAbort?.abort();
  pollAbort = null;
  clearTimeout(previewUnlockTimer);
  stopPromptTimers();
  switchingNetwork = false;
  confirmedSwitch = null;
  connecting = executing = quotePaused = false;
  previewExample = null;
  draftEdited = false;
  storageWarning = false;
  $('compose').inert = false;
  review = null;
  pickerOptions = [];
  history = [];
  balances.clear();
  message = '';
  state.onAccountChanged(account);
  state.setChainId(chainId);
  $('guardLog')?.replaceChildren();
  $('calldata')?.replaceChildren();
  for (const id of ['trackerHero', 'phaseGrid', 'trackerDetails', 'reviewHero', 'reviewDetails',
    'historyList', 'walletDetails', 'walletAddress', 'assetList', 'reviewWarning', 'trackerSub', 'refundStatusLabel']) {
    $(id).replaceChildren();
  }
  $('announce').textContent = '';
  $('approvalInfo').lastElementChild.textContent = '';
  $('reviewAlert').hidden = true;
  $('reviewAlert').lastElementChild.textContent = '';
  $('searchInput').value = '';
  $('elapsed').textContent = '';
  $('refundCountdown').textContent = '';
  if (!reviewerMode) {
    $('recoveryHash').value = '';
    $('txRecovery').hidden = true;
    note('recoveryError');
  }
  $('trackerTitle').textContent = 'Transfer in progress';
  $('refundRow').hidden = true;
  $('refundBtn').textContent = 'Refund';
  $('recipientBox').hidden = true;
  $('recipientBtn').setAttribute('aria-expanded', 'false');
  $('quoteBox').open = false;
  closeDialog();
  setScreen('compose');
  logGuard(reason, 'guard');
  if (get().account) loadBalances();
}

function accountsChanged(accounts) {
  if (!boundProvider || isPreview()) return;
  if (!isNonZeroAddress(accounts?.[0])) return disconnect();
  resetSession(accounts, get().chainId, 'Account changed. Session cleared.');
  if (get().account) restoreOrders(get().account, sessionEpoch);
}

function chainChanged(chainId) {
  if (!boundProvider || isPreview()) return;
  // Some wallets emit the same switch after eth_chainId already confirmed
  // it. That switch has already applied the new network and loaded balances.
  if (confirmedSwitch !== null && confirmedSwitch === get().chainId && normalizeChainId(chainId) === confirmedSwitch) {
    confirmedSwitch = null;
    return;
  }
  // [W-1] Preserve active live orders and Refund buttons across wallet network switches!
  if (get().account && (get().activeOrder || history.length > 0)) {
    handleLiveNetworkChange(chainId);
    return;
  }
  resetSession(get().account, chainId, 'Network changed. Session cleared.');
}

function detachProvider() {
  if (boundProvider) {
    boundProvider.removeListener?.('accountsChanged', accountsChanged);
    boundProvider.removeListener?.('chainChanged', chainChanged);
    boundProvider.removeListener?.('disconnect', disconnect);
    boundProvider = null;
    boundWalletName = '';
  }
}

function disconnect() {
  detachProvider();
  resetSession(null, null, 'Disconnected. Session cleared.');
}

// EIP-6963 multi-wallet discovery (MetaMask, Rabby, Coinbase Wallet, Brave) with zero dependencies.
if (!reviewerMode && typeof globalThis.addEventListener === 'function') {
  globalThis.addEventListener('eip6963:announceProvider', event => {
    const info = event?.detail?.info;
    const prov = event?.detail?.provider;
    if (!info?.uuid || typeof prov?.request !== 'function' || typeof prov?.on !== 'function' || typeof prov?.removeListener !== 'function') return;
    if (discoveredWallets.size >= 16 && !discoveredWallets.has(info.uuid)) return;
    discoveredWallets.set(info.uuid, {
      uuid: info.uuid,
      name: String(info.name || 'EVM Wallet').slice(0, 48),
      rdns: String(info.rdns || ''),
      provider: prov,
    });
  });
  try { globalThis.dispatchEvent(new Event('eip6963:requestProvider')); } catch {}
}

function availableWallets() {
  const list = Array.from(discoveredWallets.values());
  if (list.length > 0) return list;
  const injected = globalThis.ethereum;
  if (injected?.request) {
    return [{ uuid: 'injected', name: injected.isRabby ? 'Rabby' : injected.isMetaMask ? 'MetaMask' : 'Browser wallet', provider: injected }];
  }
  return [];
}

function openWalletChooser(wallets) {
  setText('walletTitle', 'Choose wallet');
  $('walletAddress').hidden = true;
  $('disconnectBtn').hidden = true;
  const box = $('walletDetails');
  box.replaceChildren(...wallets.map(w => {
    const b = button('secondary wide', () => {
      closeDialog();
      connectWallet(w.provider, w.name);
    }, w.name);
    return b;
  }));
  openDialog('walletDialog');
}

async function connectWallet(chosenProvider = null, chosenName = '') {
  if (connecting || executing || get().account) return;
  if (get().recipientInvalid) return focusInvalidRecipient();
  if (isPreview()) {
    // Only the default example or a public shortcut can seed a fresh quote.
    // Custom inputs, recipients and quotes never survive the session wipe.
    const example = previewExample;
    resetSession(DEMO_WALLETS[walletIndex], get().originChainId, 'Simulator connected. No real funds or wallet requests.');
    if (example) setAmount(example);
    return;
  }
  if (!chosenProvider) {
    const wallets = availableWallets();
    if (wallets.length > 1) return openWalletChooser(wallets);
    if (wallets.length === 1) {
      chosenProvider = wallets[0].provider;
      chosenName = wallets[0].name;
    }
  }
  const epoch = sessionEpoch;
  const provider = chosenProvider || globalThis.ethereum;
  connecting = true;
  render();
  try {
    if (!provider?.request || !provider.on || !provider.removeListener) {
      throw new Error('A compatible EVM wallet is required.');
    }
    const accounts = await provider.request({ method: 'eth_requestAccounts' });
    ensureSession(epoch);
    const chain = await provider.request({ method: 'eth_chainId' });
    if (epoch !== sessionEpoch) return;
    if (!isNonZeroAddress(accounts?.[0])) throw new Error('Wallet unavailable.');
    if (boundProvider !== provider) {
      detachProvider();
      boundProvider = provider;
      boundWalletName = chosenName || 'Connected wallet';
      provider.on('accountsChanged', accountsChanged);
      provider.on('chainChanged', chainChanged);
      provider.on('disconnect', disconnect);
    }
    resetSession(accounts, chain, `Live wallet connected (${boundWalletName}).`);
    if (get().account) restoreOrders(get().account, sessionEpoch);
  } catch (error) {
    if (epoch === sessionEpoch) {
      message = 'Could not connect. Check your wallet and try again.';
      logGuard(error.message, 'guard');
    }
  } finally {
    if (epoch === sessionEpoch) { connecting = false; render(); }
  }
}

async function switchNetwork(targetChain = null) {
  if (switchingNetwork || connecting || executing || (!targetChain && get().activeOrder)) return;
  const from = targetChain || route().from;
  const epoch = sessionEpoch;
  if (isPreview()) return resetSession(get().account, from.chainId, 'Simulator network changed. Session cleared.');
  if (!boundProvider) return;
  switchingNetwork = true;
  confirmedSwitch = null;
  message = '';
  render();
  try {
    try {
      await boundProvider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: from.chainHex }] });
    } catch (switchErr) {
      const errCode = switchErr?.code ?? switchErr?.data?.originalError?.code;
      const addParams = ACTIVE_CHAIN_ADD_PARAMS[from.chainId];
      if (errCode === 4902 && addParams) {
        logGuard(`Adding ${from.name} (${from.chainHex}) to wallet via EIP-3085.`);
        await boundProvider.request({ method: 'wallet_addEthereumChain', params: [addParams] });
      } else {
        throw switchErr;
      }
    }
    if (epoch !== sessionEpoch) return;
    const network = normalizeChainId(await walletRead({ method: 'eth_chainId' }, epoch));
    ensureSession(epoch);
    if (network === get().chainId) throw new Error('Network did not change.');
    chainChanged(network);
    if (network === from.chainId) confirmedSwitch = network;
  } catch {
    if (epoch === sessionEpoch) message = `Switch your wallet to ${from.name} to continue.`;
  } finally {
    if (epoch === sessionEpoch) {
      switchingNetwork = false;
      render();
    }
  }
}

const balanceKey = (chain, token) => chain.key + '/' + tokenKey(token);
const balanceOf = (chain, token) => balances.get(balanceKey(chain, token));

// Bound read-only RPC waits. A wallet confirmation must never time out into a second send.
async function walletRead(request, epoch) {
  ensureSession(epoch);
  let timeout;
  try {
    const result = await Promise.race([
      boundProvider.request(request),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Wallet read timed out.')), 12_000);
      }),
    ]);
    ensureSession(epoch);
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

async function loadBalances() {
  const { account, chainId } = get();
  const epoch = sessionEpoch;
  if (!account) return;
  // Invalidate MAX immediately. A late read from before settlement can belong
  // to the same wallet session, but must never overwrite the new balances.
  if (!isPreview()) {
    balances = new Map();
    for (const option of pickerOptions) updateChoiceBalance(option);
  }
  const batch = balances;
  const assets = [
    ...EVM.flatMap(c => Object.values(c.tokens).map(t => [c, t])),
    [FLARE, FLARE.tokens.USDT0],
    ...(FLARE.tokens.FXRP ? [[FLARE, FLARE.tokens.FXRP]] : []),
    ...(FLARE.tokens.FLR ? [[FLARE, FLARE.tokens.FLR]] : []),
  ];
  await Promise.all(assets.map(async ([chain, token], index) => {
    const key = balanceKey(chain, token);
    if (isPreview()) {
      const fixture = [2500, 340, 1350, 915, 125, 1800, 115, 5200][index];
      if (!balances.has(key)) balances.set(key, BigInt(walletIndex ? Math.floor(fixture / 2) : fixture) * 10n ** BigInt(token.decimals));
    } else if (chain.chainId === chainId) {
      let raw;
      try {
        raw = token.native
          ? BigInt(await walletRead({ method: 'eth_getBalance', params: [account, 'latest'] }, epoch))
          : decodeUint256Result(await walletRead({
              method: 'eth_call', params: [{ to: token.address, data: encodeBalanceOf(account) }, 'latest'],
            }, epoch), 'balance');
      } catch {
        raw = null;
      }
      if (epoch !== sessionEpoch || batch !== balances) return;
      balances.set(key, raw);
      const option = pickerOptions.find(item => item.token === token && item.chain === chain);
      if (option) updateChoiceBalance(option);
      // A slow unrelated token must not hold the current balance or MAX hostage.
      if (screen === 'compose' && route().pay === token) {
        renderBalance(get(), chain, token);
        renderActions();
      }
    }
  }));
  if (epoch === sessionEpoch && isPreview()) render();
}

// --- Quote lifecycle --------------------------------------------------------------------------
function offlineQuote({ from, to, pay, receive }, amount, samplePrice = null) {
  if (amount < 5_000_000n) return { ok: false, reason: 'below_min_amount' };
  if (amount > 2_500_000_000n) return { ok: false, reason: 'above_max_amount' };
  const fixedFee = 250_000n;
  const protocolFee = amount * 5n / 10_000n;
  const stableOut = amount - (amount * 20n + 9_999n) / 10_000n - fixedFee;
  const router = samplePrice !== null;
  const output = router ? stableOut * 10n ** BigInt(receive.decimals) / samplePrice : stableOut;
  const fillDeadline = seconds() + 300;
  return {
    ok: true, mode: router ? 'router' : 'direct',
    originChainId: from.chainId, destChainId: to.chainId, originEid: from.eid, destEid: to.eid,
    originBridge: PREVIEW_BRIDGES[from.chainId], destBridge: PREVIEW_BRIDGES[to.chainId],
    originToken: pay.address, destToken: receive.address, originAmount: amount,
    stableOut, quotedDestAmount: output, minDestAmount: router ? output * 9970n / 10000n : output,
    fixedFee, protocolFee, solverNet: amount - stableOut - fixedFee - protocolFee, spreadBps: 20,
    fillDeadline, refundAfter: fillDeadline + MIN_REFUND_DELAY_SECS,
    estimatedFillSecs: from === CHAINS.ethereum ? 18 : 5,
  };
}

function previewOptions(pair, amount) {
  // Only the simulator supplies illustrative prices. Its in-memory transport
  // lets the core normalize and validate the response without network access.
  const { receive } = pair;
  const price = receive === FLARE.tokens.FXRP ? 2_200_000n : receive === FLARE.tokens.FLR ? 24_000n : null;
  return {
    destUsd6Price: price,
    fetchImpl: () => ({ ok: true, status: 200, json: () => offlineQuote(pair, amount, price) }),
  };
}

function choosePreset({ button, amount }) {
  const s = get();
  const value = button.dataset.preset;
  // Compare in the same units as the pressed chip, including 500.00 vs 500.
  if (s.amountInvalid || s.originAmountUnits !== amount) return setAmount(value, 'preset');
  // Leave the original clock untouched. Late or invalid quotes still refresh.
  if (!quoteAbort) {
    const fresh = !message && !quotePaused && !s.quoteError && !s.activeOrder &&
      remaining(s.quote) > DEFAULT_MAX_QUOTE_AGE_MS / 2;
    if (!fresh || (s.account && !checkSend(s.quote).ok)) return setAmount(value, 'preset');
  }
  if (isPreview() && !s.account && !previewExample) {
    previewExample = value;
    note('amountHint');
  }
}

function setAmount(value, source = 'input') {
  // A repeated shortcut must not cancel an identical solver or price read.
  if (quoteAbort && get().typedAmount === value) return;
  if (get().activeOrder) draftEdited = true;
  previewExample = source === 'preset' && isPreview() && !get().account ? value : null;
  message = '';
  quotePaused = false;
  stopQuotes();
  const s = state.setTypedAmount(value, route().pay.decimals);
  if (s.amountInvalid || !s.originAmountUnits) return render();
  if (source !== 'input' || isPreview()) return requestQuote();
  quoteDebounce = setTimeout(() => {
    quoteDebounce = null;
    requestQuote({ pendingShown: true });
  }, 140);
  render();
}

async function requestQuote({ pendingShown = false, automatic = false } = {}) {
  // Draft and route changes cancel their predecessor in stopQuotes(). Repeated
  // refreshes of the same draft share its one outstanding request.
  if (quoteAbort || screen !== 'compose' || executing || $('evmView').hidden || (document.hidden && !isPreview())) return;
  stopQuotes();
  quotePaused = false;
  const s = get();
  if (!s.originAmountUnits || s.amountInvalid) return render();
  const epoch = sessionEpoch;
  const r = route(s);
  const seq = state.beginQuote();
  const preview = isPreview();
  if (liveOnlyMode && !pinned(r.from, r.to)) {
    state.setQuoteError('unpinned', seq);
    return render();
  }
  // [UI-H1] Enforce Phase-0 direct-only gate before requesting a live quote.
  if (!preview && !isRouteLiveEnabled(r.from, r.pay, r.to, r.receive, { routerEnabled: ACTIVE_ROUTER_ENABLED, flareChain: FLARE })) {
    state.setQuoteError('unsupported_dest_token', seq);
    logGuard('Blocked non-Phase-0 router route in live mode.', 'guard');
    return render();
  }
  const controller = new AbortController();
  quoteAbort = controller;
  const timeout = preview ? null : setTimeout(() => controller.abort('timeout'), 10_000);
  let restoreFocus;
  if (!preview && !pendingShown) {
    const focused = document.activeElement;
    if (s.quote) renderActions();
    else render();
    if ((focused === $('primaryCta') || focused === $('refreshQuoteBtn')) && focused.disabled) {
      restoreFocus = focused;
    }
  }
  try {
    const q = await fetchIntentQuote(preview ? location.origin : apiBase, {
      originChainId: s.originChainId, destChainId: s.destChainId,
      originToken: s.originToken, destToken: s.destToken, originAmount: s.originAmountUnits,
      account: s.account, recipient: state.getEffectiveRecipient(),
    }, preview ? previewOptions(r, s.originAmountUnits) : {
      signal: controller.signal, flareRpcUrl: FLARE_RPC, minFillTimeLeftSecs: MIN_OPEN_SEND_TIME_LEFT_SECS,
    });
    if (epoch !== sessionEpoch || controller !== quoteAbort || seq !== get().quoteSeq) return;
    if (q.ok) {
      // The ticket only offers direct stable pairs and routed FXRP/FLR.
      // Reject display terms inconsistent with the supported route or fee cap.
      const expectsSwap = r.receive === FLARE.tokens.FXRP || r.receive === FLARE.tokens.FLR;
      if ((!preview && !ACTIVE_ROUTER_ENABLED && q.mode === 'router') ||
          (q.mode === 'router') !== expectsSwap ||
          q.protocolFee * 10_000n > q.originAmount * 30n ||
          q.protocolFee + q.fixedFee > q.feeBreakdown.totalFeeUsd6) {
        state.setQuoteError('inconsistent_quote', seq);
        logGuard('Quote does not match the selected route or fee breakdown.', 'guard');
        return;
      }
      const previous = get().quote;
      const { quote } = state.setQuote(q, seq);
      if (!quote || quote === previous) return;
      if (quote !== q && q.mode === 'router') quoteSources.set(quote, q);
      // A quiet renewal of identical terms should not look like a price change.
      const unchanged = automatic && previous &&
        previous.quotedDestAmount === quote.quotedDestAmount && previous.minDestAmount === quote.minDestAmount &&
        previous.stableOut === quote.stableOut && previous.protocolFee === quote.protocolFee &&
        previous.fixedFee === quote.fixedFee;
      if (!unchanged && !reducedMotion.matches && !document.hidden) routeMark.classList.add('arriving');
      logGuard(`${r.pay.symbol} → ${r.receive.symbol} on ${r.to.name} · ${q.feeBreakdown.totalFeeFormatted}`);
    } else {
      state.setQuoteError(q.reason, seq);
      logGuard(`Quote rejected · ${q.reason}`, 'guard');
    }
  } catch (error) {
    if (epoch === sessionEpoch && controller === quoteAbort) {
      state.setQuoteError('network_error', seq);
      logGuard(`Quote failed · ${error.message || 'timeout'}`, 'guard');
    }
  } finally {
    clearTimeout(timeout);
    if (controller === quoteAbort) {
      quoteAbort = null;
      render();
      // Disabling a focused action during renewal can drop focus to the body.
      // Never take it back from another control, a dialog or a new session.
      if (restoreFocus && !restoreFocus.disabled && epoch === sessionEpoch && screen === 'compose' &&
          !document.hidden && document.activeElement === document.body && !document.querySelector('dialog[open]')) {
        restoreFocus.focus({ preventScroll: true });
      }
    }
  }
}

function validationContext() {
  const s = get();
  const { from, to } = route(s);
  return {
    currentAccount: s.account, currentChainId: s.chainId, recipient: state.getEffectiveRecipient(),
    expectedOriginAmount: s.originAmountUnits, expectedOriginToken: s.originToken,
    expectedDestToken: s.destToken, expectedDestChainId: s.destChainId,
    expectedOriginBridge: pin(from), expectedDestBridge: pin(to),
    minFillTimeLeftSecs: MIN_OPEN_SEND_TIME_LEFT_SECS,
    nowMs: Date.now(), maxAgeMs: DEFAULT_MAX_QUOTE_AGE_MS,
  };
}

function checkSend(q = get().quote) {
  const { from, pay, to, receive } = route();
  if (!pinned(from, to)) return { ok: false, reason: 'unpinned', message: 'Live signing requires verified bridges on both networks.' };
  // [UI-H1] Final fail-closed Phase-0 gate before transaction building/signing!
  if (!isPreview()) {
    if (!isRouteLiveEnabled(from, pay, to, receive, { routerEnabled: ACTIVE_ROUTER_ENABLED, flareChain: FLARE })) {
      return { ok: false, reason: 'unsupported_dest_token', message: 'This route is not enabled in Phase 0 live mode.' };
    }
    if (!ACTIVE_ROUTER_ENABLED && q?.mode === 'router') {
      return { ok: false, reason: 'router_disabled_phase0', message: 'Router mode is disabled in Phase 0 live mode.' };
    }
  }
  const check = validateQuoteForSend(coreQuote(q), validationContext());
  if (!check.ok) return check;
  if (q !== get().quote || q.originChainId !== from.chainId) {
    return { ok: false, reason: 'changed', message: 'Review the current route before continuing.' };
  }
  return check;
}

function balanceProblem() {
  const { from, pay } = route();
  const available = balanceOf(from, pay);
  if (get().account && get().chainId === from.chainId) {
    if (available == null) return available === null ? 'Balance unavailable. Reconnect your wallet.' : 'Checking balance…';
    if (get().originAmountUnits > available) return `Insufficient ${pay.symbol} balance.`;
  }
  return '';
}

function quoteProblem(s) {
  if (s.amountInvalid) return 'Use a decimal point, for example 10.50, and up to 6 decimal places.';
  return formatLiveQuoteError(s.quoteError, { isPreview: isPreview() });
}

function outsidePreviewLimits(s) {
  return s.quoteError === 'below_min_amount' || s.quoteError === 'above_max_amount' || s.quoteError === 'above_bridge_max_order';
}

function ensurePhase0LiveRoute() {
  if (isPreview() || ACTIVE_ROUTER_ENABLED) return;
  const r = route();
  if (!isRouteLiveEnabled(r.from, r.pay, r.to, r.receive, { routerEnabled: ACTIVE_ROUTER_ENABLED, flareChain: FLARE })) {
    const from = r.from === FLARE ? defaultRemote : r.from;
    const pay = from.tokens.USDC || Object.values(from.tokens)[0];
    state.setRoute({
      originChainId: from.chainId,
      originToken: pay.address,
      destChainId: FLARE.chainId,
      destToken: FLARE.tokens.USDT0.address,
    });
  }
}

// --- Asset selection ---------------------------------------------------------------------------
function setRoute(from, pay, to, receive) {
  // [UI-H1] Reject disallowed Phase-0 routes directly in setRoute when in live mode.
  if (!isPreview() && !isRouteLiveEnabled(from, pay, to, receive, { routerEnabled: ACTIVE_ROUTER_ENABLED, flareChain: FLARE })) {
    logGuard(`Blocked non-Phase-0 live route ${pay?.symbol} -> ${receive?.symbol}.`, 'guard');
    return;
  }
  stopQuotes();
  quotePaused = false;
  message = '';
  state.setRoute({ originChainId: from.chainId, originToken: pay.address, destChainId: to.chainId, destToken: receive.address });
  // Drafting a different route must not change the wallet servicing an escrow.
  if (isPreview() && get().account && !get().activeOrder) state.setChainId(from.chainId);
  closeDialog();
  requestQuote();
}

function flip() {
  const { from, pay, to, receive } = route();
  if (to === FLARE && receive !== FLARE.tokens.USDT0) {
    // Only stablecoin deposits are denominated in the units supported by the core.
    openPicker('reverse');
    return;
  }
  // Remote USDT can be deposited, while the reverse payout uses the solver's USDC inventory.
  const payout = !isPreview() && to === FLARE ? from.tokens.USDC : pay;
  setRoute(to, receive, from, payout);
}

function openPicker(side) {
  const { from, to, pay, receive } = route();
  const buying = side === 'dest';
  const reversing = side === 'reverse';
  const selected = side === 'origin' ? from : to;
  $('pickerTitle').textContent = side === 'reverse' ? 'Pay from Flare' : side === 'origin' ? 'You pay' : 'You receive';
  $('searchInput').value = '';
  filter = '';
  const filters = $('filters');
  filters.hidden = selected === FLARE || EVM.length < 2;
  if (!filters.hidden && !filters.childElementCount) {
    for (const c of [null, ...EVM]) {
      const b = button('', () => { filter = c?.key || ''; renderChoices(); });
      if (c) b.append(svg(c.key));
      b.append(c?.name || 'All');
      b.dataset.key = c?.key || '';
      filters.append(b);
    }
  }
  const allowRouter = isPreview() || ACTIVE_ROUTER_ENABLED;
  $('pickerHint').textContent = testnetMode
    ? 'Testnet supports Coston2 tUSDT0 ↔ Arbitrum Sepolia tUSDC directly.'
    : side === 'reverse'
      ? 'Reverse transfers use USD₮0. FXRP and native FLR are available as destinations only.'
      : selected === FLARE && side === 'origin'
        ? 'USD₮0 is the supported deposit asset on Flare.'
        : !allowRouter && selected === FLARE && buying
          ? 'Send USDC or USDT to receive USD₮0 on Flare. Transfers from Flare pay out in USDC.'
          : 'Only assets supported for this route are shown.';
  pickerOptions = [];
  for (const chain of (selected === FLARE ? [FLARE] : EVM)) {
    const tokens = chain !== FLARE ? Object.values(chain.tokens)
      : [
          chain.tokens.USDT0,
          ...(buying && allowRouter && chain.tokens.FXRP ? [chain.tokens.FXRP] : []),
          ...(buying && allowRouter && chain.tokens.FLR ? [chain.tokens.FLR] : []),
        ];
    for (const t of tokens) {
      if (!isPreview() && buying && chain !== FLARE && t !== chain.tokens.USDC) continue;
      const active = !reversing && chain === selected && t === (buying ? receive : pay);
      const b = button('', () => {
        if (active) return closeDialog();
        if (reversing) setRoute(chain, t, from, pay);
        else if (buying) setRoute(from, pay, chain, t);
        else setRoute(chain, t, to, receive);
      });
      b.setAttribute('aria-pressed', String(active));
      const detail = node('span', 'end');
      b.append(coin(t, chain), assetLabel(t, chain), detail);
      if (active) b.append(icon('check'));
      if (reversing) b.append(icon('arrow'));
      const search = [chain.name, t.address, t.name, t.symbol, tokenKey(t)].join(' ').toLowerCase();
      const option = { chain, token: t, reversing, detail, search, button: b };
      updateChoiceBalance(option);
      pickerOptions.push(option);
    }
  }
  $('searchBox').hidden = pickerOptions.length < 2;
  $('pickerResults').dataset.rows = pickerOptions.length;
  renderChoices();
  openDialog('picker');
  if (!$('searchBox').hidden && matchMedia('(pointer: fine)').matches) $('searchInput').focus();
}

function updateChoiceBalance({ chain, token, detail, reversing }) {
  const raw = balanceOf(chain, token);
  const amount = raw == null ? null : displayAmount(raw, token);
  detail.textContent = amount?.text ?? (reversing ? 'Reverse route' : '');
  if (amount?.shortened) {
    detail.title = amount.exact;
    detail.setAttribute('aria-label', amount.exact);
  } else {
    detail.removeAttribute('title');
    detail.removeAttribute('aria-label');
  }
}

function renderChoices() {
  const list = $('assetList');
  // Match both “Base USDC” and “USDC on Base” without depending on field order.
  const terms = $('searchInput').value.toLowerCase().trim().replace(/(?:^|\s+)on\s+/g, ' ').trim().split(/\s+/);
  for (const b of $('filters').children) {
    const pressed = String(filter === b.dataset.key);
    if (b.getAttribute('aria-pressed') !== pressed) b.setAttribute('aria-pressed', pressed);
  }
  const matches = [];
  let elsewhere = 0;
  for (const item of pickerOptions) {
    if (!terms.every(term => item.search.includes(term))) continue;
    if (filter && item.chain.key !== filter) elsewhere++;
    else matches.push(item.button);
  }
  if (!matches.length) {
    const empty = $('noAssets');
    if (!empty.querySelector('.intent-mark')) empty.prepend(routeArtwork());
    const title = elsewhere ? 'No matches on ' + EVM.find(c => c.key === filter).name : 'No matching assets';
    $('resetSearch').toggleAttribute('data-keep-query', elsewhere > 0);
    setText('noAssetsTitle', title);
    setText('resetSearch', elsewhere ? 'Search all networks' : 'Clear filters');
    setText('resultCount', title);
  } else {
    setText('resultCount', matches.length === 1 ? '1 asset available' : matches.length + ' assets available');
  }
  if (matches.length === list.childElementCount && matches.every((b, i) => list.children[i] === b)) return;
  list.replaceChildren(...matches);
}

function routeBaseline(selectedChain) {
  if (selectedChain === CHAINS.base) return 'vs ~12m multi-hop bridge';
  if (selectedChain === CHAINS.ethereum) return 'vs ~18m LayerZero OFT';
  return 'vs ~9m LayerZero OFT';
}

function renderPair(r) {
  const pair = `${r.from.key}/${r.pay.symbol}/${r.to.key}/${r.receive.symbol}`;
  if (pair === lastPair) return;
  lastPair = pair;
  // The currently selected EVM network sits in front, even when paying from Flare.
  const selected = r.from === FLARE ? r.to : r.from;
  setText('baseline', routeBaseline(selected));
  const networks = $('evmNetworks');
  if (networks.dataset.network !== selected.key) {
    networks.dataset.network = selected.key;
    const group = [...EVM].reverse().filter(chain => chain !== selected);
    networks.replaceChildren(...group.map(chain => svg(chain.key)), svg(selected.key));
    $('evmTab').title = testnetMode
      ? `${selected.name} selected · Coston2 ↔ Arbitrum Sepolia testnet`
      : `${selected.name} selected · Ethereum, Base and Arbitrum`;
  }
  for (const [id, title, t, chain] of [
    ['originPicker', 'Pay', r.pay, r.from], ['destPicker', 'Receive', r.receive, r.to],
  ]) {
    $(id).replaceChildren(coin(t, chain), assetLabel(t, chain), icon('down'));
    $(id).setAttribute('aria-label', `${title} ${t.symbol} on ${chain.name}. Change asset or network`);
  }
  document.querySelector('.legs').classList.toggle('reversed', r.from === FLARE);
}

function recipientError(check) {
  if (get().recipientBadChecksum) return 'Recipient address checksum is invalid. Check capitalization or paste a verified address.';
  if (get().recipientInvalid) return 'Enter a valid, non-zero EVM address starting with 0x.';
  if (get().recipientOverride && (check || checkSend()).reason === 'forbidden_recipient') {
    return 'A bridge or token contract cannot receive this transfer.';
  }
  return '';
}

function showRecipient(expand) {
  const open = expand || Boolean(recipientError());
  $('recipientBox').hidden = !open;
  $('recipientBtn').setAttribute('aria-expanded', String(open));
  if (open) $('recipientInput').focus();
  else $('recipientBtn').focus({ preventScroll: true });
  renderActions();
}

// A connection can start from the header or the refund example. Keep an
// invalid address visible for correction before either starts a new session.
function focusInvalidRecipient() {
  closeDialog();
  showXrpl(false);
  showRecipient(true);
}

// --- Display and quote expiry -----------------------------------------------------------------
// Display only. Truncate instead of rounding a minimum up. Keep the original
// integer amounts for the full quote, review, transaction plan and receipts.
function displayAmount(raw, token) {
  const exact = units(raw, token);
  const [integer, decimals = ''] = exact.split('.');
  const integerDigits = integer.length;
  const places = Math.max(0, Math.min(token.native ? 4 : 6, 9 - integerDigits));
  const short = decimals.length <= places ? exact : formatUnits(raw, token.decimals, places);
  const value = short === '0' && raw > 0n ? exact : short;
  const fraction = value === exact ? decimals : value.split('.')[1];
  const grouped = integerDigits < 4 ? integer : BigInt(integer).toLocaleString('en-US');
  return { text: fraction ? `${grouped}.${fraction}` : grouped, exact, shortened: value !== exact };
}

// A little spacing keeps 18-decimal quantities legible. Copying the number
// still yields the original decimal string with no separators or ticker.
function exactValue(label, value, token) {
  const text = value ? `${value} ${token.symbol}` : '';
  if (label.textContent === text) return;
  if (!value || value.length <= 12) {
    label.textContent = text;
    return;
  }
  const [whole, fraction] = value.split('.');
  const number = node('span', 'exact-number', whole);
  if (fraction) {
    number.append('.' + fraction.slice(0, 6));
    for (let i = 6; i < fraction.length; i += 3) number.append(node('span', 'digits', fraction.slice(i, i + 3)));
  }
  label.replaceChildren(number, ' ' + token.symbol);
}

function renderOutput(q, token) {
  const expected = q && displayAmount(q.quotedDestAmount, token);
  const minimum = q && (q.minDestAmount === q.quotedDestAmount ? expected : displayAmount(q.minDestAmount, token));
  const output = expected?.text || '0.00';
  const out = $('destAmountOut');
  if (out.textContent !== output) out.textContent = output;
  out.classList.toggle('empty', !q);
  out.classList.toggle('long', output.length >= 9);
  out.classList.toggle('precise', output.length > 12);
  updateAttribute(out, 'title', expected?.shortened ? `${expected.exact} ${token.symbol}` : '');
  setText('minRecvLabel', minimum ? `${minimum.text} ${token.symbol}` : '—');
  const more = Boolean(expected?.shortened || minimum?.shortened);
  const toggle = $('precisionBtn');
  toggle.toggleAttribute('disabled', !more);
  updateAttribute(toggle, 'title', more ? 'Show or hide exact amounts' : '');
  if (!more) {
    updateAttribute(toggle, 'aria-expanded', false);
    $('exactValues').toggleAttribute('hidden', true);
  }
  exactValue($('exactQuote'), more && expected.exact, token);
  exactValue($('exactMinimum'), more && minimum.exact, token);
}

function feeUsd(raw, formatted) {
  // The core already supplies the cent-rounded text. Keep sub-cent fees visible.
  return raw > 0n && raw < 10_000n ? '$' + formatUnits(raw, 6, 6) : formatted;
}

function costText(q) {
  const fee = q.feeBreakdown;
  // Derive basis points from the fee amount, including the fixed cost, even when
  // the API omits effectiveBps. Do not count wallet-paid network gas twice.
  const bps = (fee.totalFeeUsd6 * 1_000_000n + q.originAmount / 2n) / q.originAmount;
  return `${feeUsd(fee.totalFeeUsd6, fee.totalFeeFormatted)} · ${formatUnits(bps, 2, 2)} bps`;
}

function protocolPercent(q) {
  const bps = (q.protocolFee * 10_000n + q.originAmount / 2n) / q.originAmount;
  return q.protocolFee && bps === 0n ? '<0.01%' : formatUnits(bps, 2, 2) + '%';
}

function refreshIn(q, now = Date.now()) {
  return q ? Math.max(0, q.quotedAt + DEFAULT_MAX_QUOTE_AGE_MS - now) : 0;
}

function remaining(q, now = Date.now()) {
  if (!q) return 0;
  // The core accepts equality at its whole-second fill floor. Show the first
  // ineligible second on the clock. Send validation still runs independently.
  const cutoff = (q.fillDeadline - MIN_OPEN_SEND_TIME_LEFT_SECS + 1) * 1000;
  return Math.max(0, Math.min(refreshIn(q, now), cutoff - now));
}

// Only a visible, active quote or transfer needs a display clock. Times are
// always recomputed from timestamps, including after tab suspension.
function scheduleTick(delay) {
  const due = delay > 0 && !document.hidden ? Date.now() + delay : 0;
  if (clockDue === due) return;
  clearTimeout(clockTimer);
  clockDue = due;
  if (due) clockTimer = setTimeout(() => {
    clockDue = 0;
    tick();
  }, delay);
}

function renderClock(ms = remaining(get().quote)) {
  const q = get().quote;
  // CSS interpolates the bar. Only wake at the next visible second, expiry,
  // or the normal renewal time if the fill window closed early.
  const next = ms ? ms % 1000 || 1000 : screen === 'compose' ? refreshIn(q) : 0;
  scheduleTick($('evmView').hidden ? 0 : next);
  const label = !q ? 'Refresh' : !ms ? 'Expired' : `${Math.ceil(ms / 1000)}s`;
  if (screen === 'review') return setText('reviewTtl', label);
  const progress = $('ttlProgress');
  if (ms !== progress.value) {
    progress.classList.toggle('restart', ms > progress.value);
    progress.value = ms;
  }
  if ($('ttlLabel').textContent === label) return;
  progress.hidden = $('quoteLabel').hidden = !q;
  setText('ttlLabel', label);
  $('refreshQuoteBtn').classList.toggle('stale', Boolean(q && !ms));
}

function setMainAction(label, action, symbol) {
  const cta = $('primaryCta');
  if (cta.textContent !== label || cta.dataset.action !== (action || '')) {
    cta.replaceChildren();
    if (symbol) cta.append(icon(symbol));
    cta.append(label);
    cta.dataset.action = action || '';
  }
  cta.toggleAttribute('disabled', !action || executing || connecting);
}

function renderBalance(s, from, pay) {
  const available = balanceOf(from, pay);
  const amount = available == null ? null : displayAmount(available, pay);
  $('balanceWrap').toggleAttribute('hidden', !s.account || from.chainId !== s.chainId);
  setText('balance', amount ? `${amount.text} ${pay.symbol}` : available === null ? 'Unavailable' : 'Checking…');
  updateAttribute($('balance'), 'title', amount ? `${amount.exact} ${pay.symbol}` : '');
  $('maxBtn').toggleAttribute('disabled', !available);
  updateAttribute($('maxBtn'), 'title', amount ? 'Use available balance'
    : reviewerMode ? 'Use the demo wallet to see balances' : 'Connect a wallet on the source network');
}

function renderForm() {
  const s = get();
  const pair = route(s);
  const { from, pay, receive } = pair;
  const { quote: q, originAmountUnits: amount } = s;
  const fb = q?.feeBreakdown;
  renderPair(pair);
  renderBalance(s, from, pay);
  if ($('amountInput').value !== s.typedAmount) $('amountInput').value = s.typedAmount;
  for (const preset of presets) {
    updateAttribute(preset.button, 'aria-pressed', amount === preset.amount);
  }

  renderOutput(q, receive);
  $('amountInput').classList.toggle('long', s.typedAmount.length >= 9);
  $('amountInput').classList.toggle('precise', s.typedAmount.length > 12);
  setText('payUsd', s.amountInvalid ? '—' : amount >= 10n ** 18n ? 'Check amount' : formatUsd6(amount));
  setText('receiveUsd', q ? (q.mode === 'router' ? '≈ ' : '') + formatUsd6(q.stableOut) : '—');
  updateAttribute($('amountInput'), 'aria-invalid', s.amountInvalid);
  setText('feeSpreadVal', fb ? feeUsd(fb.solverSpreadUsd6, fb.solverSpreadFormatted) : '—');
  setText('feeProtoVal', fb ? `${feeUsd(fb.protocolFee, fb.protocolFeeFormatted)} · ${protocolPercent(q)}` : '—');
  setText('feeFixedVal', fb ? feeUsd(fb.fixedFee, fb.fixedFeeFormatted) : '—');
  setText('gasLabel', isPreview() ? 'Simulated' : 'Separate in wallet');
  setText('feeTotalVal', q ? costText(q) : '—');
  setText('cmpFastTime', fb ? fb.estimatedFillLabel + ' fill' : '—');
  renderClock();
  renderActions(s, pair);
}

function renderActions(s = get(), { from, to } = route(s)) {
  const { quote: q, originAmountUnits: amount } = s;
  const pending = Boolean(quoteAbort || quoteDebounce);
  note('amountHint', !s.account && s.typedAmount && !previewExample ? 'Clears when you connect' : '');
  $('refreshQuoteBtn').toggleAttribute('disabled', pending || !amount || s.amountInvalid || outsidePreviewLimits(s) || executing);
  const check = checkSend(q);
  const error = quoteProblem(s) || balanceProblem();
  note('amountError', error);
  const invalid = recipientError(check);
  if ($('recipientInput').value !== s.recipientInputText) $('recipientInput').value = s.recipientInputText;
  if (invalid) {
    $('recipientBox').hidden = false;
    updateAttribute($('recipientBtn'), 'aria-expanded', true);
  }
  note('recipientError', invalid);
  updateAttribute($('recipientInput'), 'aria-invalid', Boolean(invalid));
  const override = s.recipientOverride;
  const toggle = $('recipientBtn');
  const title = override ? short(override) : $('recipientBox').hidden ? 'Recipient' : invalid ? 'Edit address' : 'Close';
  if (toggle.textContent !== title) {
    toggle.replaceChildren(icon(override || invalid ? 'user' : $('recipientBox').hidden ? 'plus' : 'close'), node('span', '', title));
  }

  let issue = message;
  if (!s.account && override) issue = 'Connecting starts a new session. Enter this recipient again after you connect.';
  if (!pinned(from, to)) issue = 'Live signing is off. Both bridge addresses must be pinned locally.';
  else if (!pending && q && !remaining(q)) issue = 'Quote expired. Refresh to review the latest amounts.';
  else if (!pending && s.account && q && !invalid && !check.ok && check.reason !== 'wrong_network') issue = check.message;
  note('guardAlert', issue);
  if (s.activeOrder) setMainAction(s.activeOrder.terminal && !s.activeOrder.unverifiedRestore ? 'View receipt' : 'View active transfer', 'track', 'history');
  else if (connecting) setMainAction('Connecting…');
  else if (switchingNetwork) setMainAction('Switching network…');
  else if (invalid) setMainAction('Check recipient address');
  else if (!s.account) setMainAction(connectLabel, 'connect');
  else if (!pinned(from, to)) setMainAction('Live signing unavailable');
  else if (s.chainId !== from.chainId) setMainAction(`Switch to ${from.name}`, 'network');
  else if (pending) setMainAction(q ? 'Refreshing quote…' : 'Getting quote…');
  else if (q && !remaining(q)) setMainAction('Refresh quote', 'refresh', 'refresh');
  else if (s.amountInvalid || !amount) setMainAction('Enter an amount');
  else if (outsidePreviewLimits(s)) setMainAction('Check amount');
  else if (s.quoteError) setMainAction('Refresh quote', 'refresh', 'refresh');
  else if (!q) setMainAction('Getting quote…');
  else if (error || !check.ok) setMainAction('Review transfer');
  else setMainAction('Review transfer', 'review', 'arrow');
}

function render() {
  const s = get();
  setText('modeBadge', reviewerMode ? 'Simulator' : liveOnlyMode ? 'Live' : isPreview() ? 'Preview' : 'Live API');
  $('modeBadge').classList.toggle('live', !isPreview());
  $('connectBtn').disabled = connecting;
  $('connectBtn').classList.toggle('connected', Boolean(s.account));
  updateAttribute($('connectBtn'), 'title', s.account ? 'View wallet on ' + (CHAIN_BY_ID[s.chainId]?.name || 'unknown network') : '');
  setText('walletCaption', s.account ? short(s.account) : connecting ? 'Connecting…' : connectLabel);
  $('activeCount').toggleAttribute('hidden', !openOrder());
  $('activityBtn').disabled = screen === 'review' || Boolean(executing && !get().activeOrder);
  if (hasInspector) renderSettings(s);
  if (screen === 'compose') renderForm();
  if (screen === 'review') renderReview();
  if (screen === 'tracker') renderTracker();
  if ($('inspector')?.open) renderCalldata();
  if ($('activity').open) renderHistory();
}

function renderSettings(s) {
  $('settings').disabled = executing || screen === 'review' || Boolean(openOrder());
  $('ageQuoteBtn').disabled = !s.quote || screen !== 'compose';
  $('switchNetBtn').disabled = !s.account;
  $('switchWalletBtn').disabled = !s.account;
  $('simSettings').hidden = !isPreview();
  $('liveSettings').hidden = isPreview();
  setText('sourceHint', isPreview()
    ? 'Sample balances and quotes. No wallet requests or real transfers. Preview refund opens a sample intent with an accelerated clock.'
    : 'Switching source clears the wallet session. Live signing requires locally pinned bridges on both chains.');
}

function handleExpiry() {
  if (screen === 'tracker' || $('evmView').hidden || document.hidden) return;
  const { quote: q, originAmountUnits, amountInvalid, quoteError } = get();
  const ms = remaining(q);
  const idle = !executing && !quoteAbort && !quoteDebounce;
  if (q && !ms && idle && screen === 'review' && $('confirmBtn').dataset.stale !== 'true') return renderReview();
  renderClock(ms);
  // A typed amount may have become due while viewing a receipt or another tab.
  // Resume that draft once. Never retry a rejected or manually aged quote here.
  if (screen === 'compose' && idle && !quotePaused && !ms && originAmountUnits && !amountInvalid && !quoteError) {
    // Allow an immediate manual refresh without polling a short-window solver faster.
    if (refreshIn(q)) return renderActions();
    requestQuote({ automatic: true });
  }
}

// --- Review and signing -----------------------------------------------------------------------
function ensureSession(epoch) {
  if (epoch !== sessionEpoch) throw new DOMException('Session changed', 'AbortError');
}

async function verifyWallet(epoch) {
  ensureSession(epoch);
  if (isPreview()) return;
  const wallet = boundProvider;
  if (!wallet) throw new Error('Reconnect your wallet.');
  // Only the two independent identity reads overlap. Each verification still
  // completes before reading allowance, simulating or requesting a signature.
  const [accounts, network] = await Promise.all([
    walletRead({ method: 'eth_accounts' }, epoch),
    walletRead({ method: 'eth_chainId' }, epoch),
  ]);
  ensureSession(epoch);
  const chainId = normalizeChainId(network);
  if (!isNonZeroAddress(accounts?.[0])) {
    disconnect();
    ensureSession(epoch);
  }
  if (wallet !== boundProvider || !same(accounts?.[0], get().account) || chainId !== get().chainId) {
    resetSession(accounts, chainId, 'Wallet state changed. Session cleared.');
    ensureSession(epoch);
  }
}

function assertQuote(q) {
  const check = checkSend(q);
  if (!check.ok || !remaining(q)) throw new Error(check.message || 'Quote expired.');
  if (balanceProblem()) throw new Error(balanceProblem());
}

function makePlan(q, currentAllowance, nonce) {
  assertQuote(q);
  const plan = buildBridgeTxPlan({
    ...validationContext(), quote: coreQuote(q), originBridge: pin(route().from), currentAllowance, nonce,
  });
  if (!plan.ok) throw new Error(plan.message || plan.reason);
  return plan;
}

async function readAllowance(q, epoch) {
  assertQuote(q);
  if (isPreview()) return 0n;
  await verifyWallet(epoch);
  ensureSession(epoch);
  const hex = await walletRead({
    method: 'eth_call',
    params: [{ to: q.originToken, data: encodeAllowance(get().account, pin(route().from)) }, 'latest'],
  }, epoch);
  ensureSession(epoch);
  return decodeUint256Result(hex, 'allowance');
}

// [W-4] Warn before signing if the default recipient (connected wallet) is a smart-contract wallet
// that may not be deployed at the exact same address on the destination chain!
async function checkSmartContractRecipient(recipient, from, to, epoch) {
  if (isPreview() || !isNonZeroAddress(recipient) || get().recipientOverride) return '';
  try {
    const originCode = await walletRead({ method: 'eth_getCode', params: [recipient, 'latest'] }, epoch);
    ensureSession(epoch);
    const isContractOnOrigin = typeof originCode === 'string' && /^0x[0-9a-fA-F]+$/.test(originCode) && originCode !== '0x' && !/^0x0+$/.test(originCode);
    if (!isContractOnOrigin) return '';
    const destRpcUrl = ACTIVE_READ_RPCS[to.chainId] || null;
    if (destRpcUrl) {
      try {
        const destCode = await jsonRpcRead(destRpcUrl, 'eth_getCode', [recipient, 'latest'], AbortSignal.timeout(3500));
        const hasDestCode = typeof destCode === 'string' && /^0x[0-9a-fA-F]+$/.test(destCode) && destCode !== '0x' && !/^0x0+$/.test(destCode);
        if (hasDestCode) return '';
        return `Connected wallet is a smart contract on ${from.name} with no contract deployed at this address on ${to.name}. Set an EOA recipient to avoid losing funds.`;
      } catch {}
    }
    return `Connected wallet is a smart contract on ${from.name}. Verify the exact same address exists on ${to.name} before confirming, or set an EOA recipient.`;
  } catch {
    return '';
  }
}

class BridgePrecheckError extends Error {}
class WriteAheadStorageError extends Error {}

// [W12-9 / W13-6] Independent pre-approve on-chain bridge pause and token cap checks (fail-closed on RPC error!).
async function checkBridgeOpenableOnChain(q, from, epoch) {
  if (isPreview()) return;
  const bridge = pin(from);
  if (!isNonZeroAddress(bridge)) return;
  let pauseRpcErr = null;
  try {
    const pausedRaw = await walletRead({ method: 'eth_call', params: [{ to: bridge, data: '0x8f7cc229' }, 'latest'] }, epoch);
    ensureSession(epoch);
    if (typeof pausedRaw === 'string' && /^0x[0-9a-fA-F]{64,}$/.test(pausedRaw) && decodeUint256Result(pausedRaw) !== 0n) {
      throw new BridgePrecheckError('Bridge is currently paused for new transfers.');
    }
  } catch (err) {
    if (err instanceof BridgePrecheckError) throw err;
    if (epoch !== sessionEpoch) throw err;
    pauseRpcErr = err;
  }

  let capRaw;
  try {
    const capData = '0x28d609bd' + q.originToken.slice(2).toLowerCase().padStart(64, '0');
    capRaw = await walletRead({ method: 'eth_call', params: [{ to: bridge, data: capData }, 'latest'] }, epoch);
    ensureSession(epoch);
  } catch (err) {
    if (epoch !== sessionEpoch) throw err;
    throw new BridgePrecheckError('Could not verify on-chain bridge limit. Try again.');
  }
  if (typeof capRaw === 'string' && /^0x[0-9a-fA-F]{64,}$/.test(capRaw)) {
    const cap = decodeUint256Result(capRaw);
    if (cap === 0n) throw new BridgePrecheckError('This token is not currently enabled on this bridge.');
    if (BigInt(q.originAmount) > cap) throw new BridgePrecheckError('Transfer amount exceeds the current on-chain bridge limit.');
  }
  if (pauseRpcErr) {
    throw new BridgePrecheckError('Could not verify bridge pause status on-chain. Try again.');
  }
}

async function startReview() {
  if (executing || switchingNetwork || quoteAbort || quoteDebounce) return;
  if (get().activeOrder || screen !== 'compose') return;
  const epoch = sessionEpoch;
  const { quote: q } = get();
  if (!remaining(q)) return handleExpiry();
  stopQuotes();
  executing = true;
  $('compose').inert = true;
  message = '';
  render();
  try {
    const r = route();
    const allowance = await readAllowance(q, epoch);
    ensureSession(epoch);
    await checkBridgeOpenableOnChain(q, r.from, epoch);
    ensureSession(epoch);
    const plan = makePlan(q, allowance, generateOrderNonce());
    const contractWalletWarning = await checkSmartContractRecipient(plan.recipient, r.from, r.to, epoch);
    ensureSession(epoch);
    if (contractWalletWarning) logGuard(contractWalletWarning, 'guard');
    review = { q, plan, allowance, recipient: plan.recipient, contractWalletWarning, ...r, ready: false };
    renderReviewTerms();
    // The primary actions align across screens. A double click on Review
    // must never double as consent to the wallet request below it.
    const pendingReview = review;
    setTimeout(() => {
      if (review !== pendingReview || epoch !== sessionEpoch || screen !== 'review') return;
      pendingReview.ready = true;
      renderReview();
    }, 450);
    setScreen('review');
  } catch (error) {
    if (epoch === sessionEpoch) {
      logGuard(error.message, 'guard');
      message = error instanceof BridgePrecheckError
        ? error.message
        : 'Could not verify this transfer. Check your wallet or refresh the quote.';
    }
  } finally {
    if (epoch === sessionEpoch) {
      $('compose').inert = false;
      executing = false;
      render();
    }
  }
}

function hero(id, transfer, refund = false) {
  const box = $(id);
  const token = refund ? transfer.pay : transfer.receive;
  const chain = refund ? transfer.from : transfer.to;
  const text = node('div');
  const label = node('small');
  const value = node('strong');
  const badge = refund ? coin(token, chain) : routeBadge(transfer);
  text.append(label, value);
  box.replaceChildren(text, badge);
  return { box, label, value, badge, chain, token };
}

function updateHero({ box, label, value, chain, token }, title, raw, success = false) {
  const amount = `${displayAmount(raw, token).text} ${token.symbol}`;
  box.classList.toggle('success', success);
  box.classList.toggle('precise', amount.length > 12);
  updateText(label, `${title} on ${chain.name}`);
  updateText(value, amount);
}

function outputDetails(q, token) {
  function detail(name, raw) {
    const value = units(raw, token);
    const field = node('span');
    exactValue(field, value, token);
    const line = row(name, field);
    line.classList.toggle('full', value.length > 12);
    return line;
  }
  const rows = [];
  if (displayAmount(q.quotedDestAmount, token).shortened) {
    rows.push(detail('Exact quote', q.quotedDestAmount));
  }
  rows.push(detail('Minimum received', q.minDestAmount));
  return rows;
}

// The amounts, recipient and approval plan are fixed for this review.
// Expiry, confirmation readiness and send validation remain live.
function renderReviewTerms() {
  const { q, plan, from, pay, receive, recipient } = review;
  const count = plan.steps.length;
  updateHero(hero('reviewHero', review), 'You receive', q.quotedDestAmount);
  $('reviewDetails').replaceChildren(
    row('You pay', `${amountText(q.originAmount, pay)} on ${from.name}`),
    ...outputDetails(q, receive),
    row('Recipient', recipient, 'address'),
    row('Estimated fill', q.feeBreakdown.estimatedFillLabel),
    row('Bridge cost', costText(q)),
    row('Protocol fee included', protocolPercent(q)),
    row('Network gas', isPreview() ? 'Simulated' : 'Separate in wallet'),
  );
  note('reviewWarning', review.contractWalletWarning);
  const approval = $('approvalInfo').lastElementChild;
  const amount = node('strong', '', amountText(q.originAmount, pay));
  if (isPreview()) {
    approval.replaceChildren('This demo simulates an exact approval of ', amount, '. No real funds move.');
    return;
  }
  const actions = count === 1 ? ['Allowance sufficient. Open intent only.']
    : [count === 3 ? 'Reset the old allowance, then approve exactly ' : 'Approve exactly ', amount, ' and open the intent.'];
  approval.replaceChildren(`${count} wallet ${count === 1 ? 'request' : 'requests'}. `, ...actions,
    ' Confirm promptly in your wallet before quote expiry.');
}

function renderReview() {
  const { q } = review;
  const ms = remaining(q);
  const stale = !ms || !checkSend(q).ok;
  $('reviewAlert').toggleAttribute('hidden', !stale);
  if (stale) updateText($('reviewAlert').lastElementChild, !ms
    ? 'Quote expired. Refresh to review new amounts.'
    : 'Transfer details changed. Refresh to review again.');
  $('confirmBtn').dataset.stale = String(stale);
  $('confirmBtn').classList.toggle('entering', !review.ready);
  $('confirmBtn').disabled = executing || !review.ready;
  $('editBtn').disabled = executing;
  setText('confirmBtn', stale ? 'Refresh quote' : isPreview() ? 'Simulate transfer' : 'Confirm transfer');
  renderClock(ms);
}

function wait(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

// Missing or inconsistent status is indeterminate. A matching receipt with an
// explicit failure is the only evidence that permits a new transfer.
class TransactionReverted extends Error {}
class UnknownSubmission extends Error {
  constructor(step, detail = 'The wallet did not return a transaction hash.') {
    super(detail);
    this.step = step;
  }
}

// [W13-2] Only match strict EIP-1193 / ethers rejection codes — NEVER match free-text error messages!
function isUserRejectionError(error) {
  if (!error) return false;
  return error.code === 4001 || error.code === 'ACTION_REJECTED';
}

function isApprovalOnlyOrder(o) {
  return Boolean(
    o &&
      !o.orderId &&
      !o.opened &&
      !isBytes32(o.openIntent) &&
      !(o.missingTx && o.missingTx.kind === 'openIntent') &&
      o.action?.startsWith('approve'),
  );
}

// [W13-1 / W13-2 / W14-1] Strict TOCTOU-free sandwich verification before EVER clearing an openIntent record:
//   1. Requires saved `expectedOrderId` from pre-send eth_call simulation.
//   2. Reads `eth_getTransactionCount(account, 'pending')` & `'latest'` BEFORE reading `orders()` — refuses if pending != latest!
//   3. Reads `orders(expectedOrderId)` at `'latest'` AFTER verifying mempool empty — if NOT NONE, adopts it (NEVER clears!).
//   4. Re-reads `eth_getTransactionCount(account, 'pending')` & `'latest'` AFTER `orders()` — refuses if nonce moved or pending != latest!
//   Because `orders[id]` is monotonic (NONE -> OPEN -> SETTLED/REFUNDED) and nonces never decrease,
//   `pending1 === latest1 === N` -> `orders === NONE` -> `pending2 === latest2 === N` eliminates the mining TOCTOU window!
async function verifyNoOpenOrderOnChain(order, epoch) {
  if (!order || !order.from || !isNonZeroAddress(order.account)) {
    return { ok: false, reason: 'Cannot verify transfer state. Check your wallet activity.' };
  }
  const expectedId = order.expectedOrderId;
  if (!isBytes32(expectedId)) {
    return { ok: false, reason: 'Cannot verify whether this transfer opened on-chain. Check your wallet activity or paste the tx hash.' };
  }
  const origBridge = ACTIVE_BRIDGES[order.from.chainId];
  if (!isNonZeroAddress(origBridge)) {
    return { ok: false, reason: 'Origin bridge is not pinned for on-chain verification.' };
  }
  const origRpcUrl = ACTIVE_READ_RPCS[order.from.chainId] || null;
  const sig = AbortSignal.timeout(8000);
  const callOriginRpc = async (method, params) => {
    if (get().chainId === order.from.chainId && boundProvider && epoch === sessionEpoch) {
      try {
        return await walletRead({ method, params }, epoch);
      } catch (e) {
        if (!origRpcUrl) throw e;
      }
    }
    if (!origRpcUrl) throw new Error('No origin RPC available.');
    if (normalizeChainId(await jsonRpcRead(origRpcUrl, 'eth_chainId', [], sig)) !== order.from.chainId) {
      throw new Error(`Unexpected ${order.from.name} network.`);
    }
    return jsonRpcRead(origRpcUrl, method, params, sig);
  };

  const readNonces = async () => {
    const pHex = await callOriginRpc('eth_getTransactionCount', [order.account, 'pending']);
    const lHex = await callOriginRpc('eth_getTransactionCount', [order.account, 'latest']);
    if (typeof pHex !== 'string' || typeof lHex !== 'string' || !/^0x[0-9a-fA-F]+$/.test(pHex) || !/^0x[0-9a-fA-F]+$/.test(lHex)) {
      throw new Error('invalid_nonce');
    }
    return { pending: BigInt(pHex), latest: BigInt(lHex) };
  };

  const readOrder = () =>
    fetchOrderStatusOnChain({
      orderId: expectedId,
      originBridge: origBridge,
      originRpcCall: ({ to: address, data }) => callOriginRpc('eth_call', [{ to: address, data }, 'latest']),
    });

  // Step 1: Check orders(expectedOrderId) first so an already-mined escrow is ALWAYS adopted immediately,
  // even if the user has another unrelated pending transaction in their mempool.
  let firstSnap;
  try {
    firstSnap = await readOrder();
  } catch {
    return { ok: false, reason: 'Cannot reach the bridge RPC to verify whether the transfer opened. Keep tracking and retry.' };
  }
  if (!firstSnap?.origin) {
    return { ok: false, reason: 'Could not read bridge escrow state. Keep tracking and retry.' };
  }
  if (firstSnap.origin.status !== 'NONE') {
    return { ok: false, adopt: true, orderId: expectedId, origSnap: firstSnap };
  }

  // Step 2: Verify mempool is empty BEFORE sandwich orders() read
  let noncesBefore;
  try {
    noncesBefore = await readNonces();
  } catch {
    return { ok: false, reason: 'Cannot verify pending wallet transactions right now. Check your wallet activity before clearing.' };
  }
  if (noncesBefore.pending !== noncesBefore.latest) {
    return { ok: false, reason: 'Your wallet still has a pending transaction in flight. Wait for it to confirm or drop before clearing.' };
  }

  // Step 3: Re-read orders(expectedOrderId) AFTER confirming pending === latest
  let origSnap;
  try {
    origSnap = await readOrder();
  } catch {
    return { ok: false, reason: 'Cannot reach the bridge RPC to verify whether the transfer opened. Keep tracking and retry.' };
  }
  if (!origSnap?.origin) {
    return { ok: false, reason: 'Could not read bridge escrow state. Keep tracking and retry.' };
  }
  if (origSnap.origin.status !== 'NONE') {
    return { ok: false, adopt: true, orderId: expectedId, origSnap };
  }

  // Step 4: Confirm nonces did NOT advance while orders() was read (closes TOCTOU mining race!)
  let noncesAfter;
  try {
    noncesAfter = await readNonces();
  } catch {
    return { ok: false, reason: 'Cannot re-verify pending wallet transactions right now. Check your wallet activity before clearing.' };
  }
  if (noncesAfter.pending !== noncesAfter.latest || noncesAfter.latest !== noncesBefore.latest) {
    // Nonce moved during verification — re-read orders() once so a just-mined escrow is immediately adopted!
    try {
      const reSnap = await readOrder();
      if (reSnap?.origin && reSnap.origin.status !== 'NONE') {
        return { ok: false, adopt: true, orderId: expectedId, origSnap: reSnap };
      }
    } catch {}
    return { ok: false, reason: 'Wallet transaction activity changed during verification. Check your wallet activity and retry.' };
  }
  return { ok: true };
}

async function adoptVerifiedOrderOnTracker(order, orderId, origSnap, epoch) {
  const destRpcUrl = order.to ? ACTIVE_READ_RPCS[order.to.chainId] : null;
  let fullSnap = origSnap;
  if (destRpcUrl && order.to && pinned(order.from, order.to)) {
    try {
      const sig = AbortSignal.timeout(8000);
      fullSnap = await fetchOrderStatusOnChain({
        orderId,
        originBridge: ACTIVE_BRIDGES[order.from.chainId],
        destBridge: ACTIVE_BRIDGES[order.to.chainId],
        originRpcCall: ({ to: address, data }) => jsonRpcRead(ACTIVE_READ_RPCS[order.from.chainId], 'eth_call', [{ to: address, data }, 'latest'], sig),
        destRpcCall: async ({ to: address, data }) => {
          if (normalizeChainId(await jsonRpcRead(destRpcUrl, 'eth_chainId', [], sig)) !== order.to.chainId) {
            throw new Error(`Unexpected ${order.to.name} network.`);
          }
          return jsonRpcRead(destRpcUrl, 'eth_call', [{ to: address, data }, 'latest'], sig);
        },
        fillDeadline: order.q.fillDeadline,
      });
    } catch {}
  }
  // [W14-7] Allow adoption even if user switched networks mid-prompt, as long as connected account still owns this order!
  const cur = get().activeOrder;
  if (!cur || !same(cur.account, order.account) || (order.localId && cur.localId && cur.localId !== order.localId)) return;
  const activeEpoch = sessionEpoch;
  const prevVerified = typeof cur.verifiedAt === 'number' && cur.verifiedAt <= Date.now() + 60_000 ? cur.verifiedAt : 0;
  stopPromptTimers();
  updateOrder({
    orderId,
    opened: true,
    approved: true,
    pendingHash: null,
    missingTx: null,
    recoveryStep: null,
    promptOpen: false,
    retry: false,
    unverifiedRestore: false,
    verifiedAt: Math.max(Date.now(), prevVerified + 1),
    delivered: Boolean(fullSnap.dest?.filled || fullSnap.phase === 'SETTLED'),
    terminal: Boolean(fullSnap.terminal),
    ended: fullSnap.terminal ? Date.now() : null,
    phase: fullSnap.phase,
    snap: fullSnap,
    issue: 'Found this transfer already on-chain — tracking automatically.',
  }, { txPhase: fullSnap.terminal ? 'IDLE' : 'TRACKING' });
  setScreen('tracker');
  if (!fullSnap.terminal) startLiveOrderPolling(get().activeOrder, activeEpoch);
}

async function readReceipt(txHash, target, epoch) {
  const receipt = await walletRead({ method: 'eth_getTransactionReceipt', params: [txHash] }, epoch);
  if (!receipt) return null;
  if (!isBytes32(receipt.transactionHash) || !same(receipt.transactionHash, txHash)
      || (receipt.from != null && !same(receipt.from, get().account))
      || (receipt.to != null && !same(receipt.to, target))
      || (!receiptSucceeded(receipt) && ![0, false, '0x0', '0x00'].includes(receipt.status))) {
    throw new Error('Wallet receipt could not be verified.');
  }
  return receipt;
}

async function waitForReceipt(txHash, target, epoch) {
  // Check again at 0.5s and 1.5s for fast chains. Three longer gaps near the
  // end retain the previous 60-read budget and 88.5s span between polls.
  for (let i = 0; i < 60; i++) {
    const receipt = await readReceipt(txHash, target, epoch);
    ensureSession(epoch);
    if (receipt) return receipt;
    if (i === 59) break;
    const delay = i === 0 ? 500 : i === 1 ? 1000 : i >= 56 ? 2000 : 1500;
    await wait(delay);
  }
  return null;
}

function receiptSucceeded(receipt) {
  return [1, true, '0x1', '0x01'].includes(receipt?.status);
}

// All three wallet actions use the same sequential path. Never pre-simulate
// later calls against an allowance that is still waiting for a mined receipt.
async function walletStep(step, epoch, check, submitted, beforeSend = null) {
  ensureSession(epoch);
  if (isPreview()) throw new Error('Simulator cannot send transactions.');
  await verifyWallet(epoch);
  ensureSession(epoch);
  check();
  const callTx = { from: get().account, to: step.to, data: step.data, value: step.value };
  // [W-2] Pin explicit hex chainId on every eth_sendTransaction payload (approve, openIntent, refund)
  if (step.chainId != null && get().chainId !== step.chainId) {
    throw new Error('Wrong network.');
  }
  const chainHex = step.chainHex || (step.chainId != null ? '0x' + Number(step.chainId).toString(16) : null);
  const sendTx = chainHex ? { ...callTx, chainId: chainHex } : callTx;
  const result = await walletRead({ method: 'eth_call', params: [{ ...callTx }, 'latest'] }, epoch);
  ensureSession(epoch);
  if (step.kind.startsWith('approve') && result !== '0x' && decodeUint256Result(result) !== 1n) {
    throw new Error('Approval simulation failed.');
  }
  await verifyWallet(epoch);
  ensureSession(epoch);
  // [W-5] On openIntent, verify latest origin block.timestamp right before eth_sendTransaction so a
  // lagging local clock or slow approval never broadcasts an order too close to fillDeadline!
  let onChainNowSec = null;
  if (step.kind === 'openIntent') {
    try {
      const blk = await walletRead({ method: 'eth_getBlockByNumber', params: ['latest', false] }, epoch);
      ensureSession(epoch);
      const ts = blk?.timestamp ? Number(BigInt(blk.timestamp)) : null;
      if (Number.isFinite(ts) && ts > 0) onChainNowSec = ts;
    } catch {}
  }
  ensureSession(epoch);
  check(onChainNowSec);
  const expectedOrderId = step.kind === 'openIntent' && isBytes32(result) ? result : null;
  // [W12-1 / W13-4] Persist write-ahead record BEFORE eth_sendTransaction opens the wallet popup;
  // if browser storage fails at write-ahead, STOP BEFORE sending so W12-1 is never voided!
  if (typeof beforeSend === 'function') {
    const saved = beforeSend(step, expectedOrderId);
    if (saved === false) {
      throw new WriteAheadStorageError(
        'Browser storage is unavailable. Enable site storage so your transfer can be safely tracked before signing.',
      );
    }
  }
  const sentAccount = get().account;
  const sentOrder = get().activeOrder ? { ...get().activeOrder } : null;
  const sentLocalId = sentOrder?.localId || null;
  if (step.kind === 'openIntent' && sentLocalId) startLocalPromptHeartbeat(epoch, sentLocalId);
  let hash;
  try {
    hash = await boundProvider.request({ method: 'eth_sendTransaction', params: [sendTx] });
  } catch (error) {
    stopPromptTimers();
    if (isUserRejectionError(error)) {
      // [W13-2 / W14-7] Even on 4001/ACTION_REJECTED (including after mid-prompt chainChanged!),
      // run strict sandwich on-chain verification before clearing!
      if (step.kind === 'openIntent' && sentOrder) {
        const checkRes = await verifyNoOpenOrderOnChain(sentOrder, sessionEpoch);
        const cur = get().activeOrder;
        const sameActiveOrder = Boolean(cur && same(cur.account, sentAccount) && (!sentLocalId || cur.localId === sentLocalId));
        if (checkRes.adopt) {
          if (sameActiveOrder) {
            await adoptVerifiedOrderOnTracker(cur, checkRes.orderId, checkRes.origSnap, sessionEpoch);
            const adoptedErr = new Error('Found this transfer already on-chain.');
            adoptedErr.adoptedOnChain = true;
            throw adoptedErr;
          }
          persistOrderForAccount(sentAccount, {
            ...sentOrder,
            orderId: checkRes.orderId,
            opened: true,
            missingTx: null,
            promptOpen: false,
            verifiedAt: Date.now(),
          });
          throw new UnknownSubmission(step, 'Transfer opened on-chain.');
        }
        if (!checkRes.ok) {
          // If network changed mid-prompt (stale epoch), still clear promptOpen:false & retry:false so #txRecovery unlocks cleanly!
          if (epoch !== sessionEpoch && sameActiveOrder) {
            updateOrder({ missingTx: step, recoveryStep: step, promptOpen: false, retry: false, issue: checkRes.reason });
          }
          throw new UnknownSubmission(step, checkRes.reason);
        }
        // Verified safe to clear! If network changed mid-prompt (stale epoch), clear directly here instead of leaving promptOpen trapped!
        if (epoch !== sessionEpoch && sameActiveOrder) {
          state.setTxState({ activeOrder: null, txPhase: 'IDLE', openTxHash: null, approvalTxHash: null, lastError: error.message });
          persistOrders(sentLocalId ? `${sentLocalId}@1` : null);
          message = 'Transfer stopped before opening. Check your wallet and review again.';
          setScreen('compose');
          handleExpiry();
          throw error;
        }
      }
      const cur = get().activeOrder;
      if (!cur || !same(cur.account, sentAccount)) {
        if (sentOrder && isNonZeroAddress(sentAccount) && step.kind === 'openIntent') {
          persistOrderForAccount(sentAccount, null, sentLocalId ? `${sentLocalId}@1` : null);
        }
      }
      throw error;
    }
    const cur = get().activeOrder;
    if (epoch !== sessionEpoch && cur && same(cur.account, sentAccount) && (!sentLocalId || cur.localId === sentLocalId)) {
      updateOrder({ missingTx: step, recoveryStep: step, promptOpen: false, retry: false, issue: 'The wallet did not return a transaction hash.' });
    }
    throw new UnknownSubmission(step);
  }
  stopPromptTimers();
  // [W10-3 / W12-4] Record any valid returned tx hash BEFORE ensureSession(epoch) — even if the user
  // switched networks OR switched accounts while the wallet popup was open!
  if (isBytes32(hash)) {
    const cur = get().activeOrder;
    if (cur && same(cur.account, sentAccount) && (!sentLocalId || cur.localId === sentLocalId)) {
      submitted(hash);
      logGuard(`Submitted ${step.kind} · ${short(hash)}`);
    } else if (sentOrder && isNonZeroAddress(sentAccount)) {
      const updatedForSent = step.kind === 'refund'
        ? { ...sentOrder, refundHash: hash, refundPending: true, missingTx: null, promptOpen: false, retry: true }
        : {
            ...sentOrder,
            [step.kind]: hash,
            pendingHash: hash,
            missingTx: null,
            promptOpen: false,
            retry: true,
            issue: 'Transaction submitted while another wallet was active. Refresh status to check its receipt.',
          };
      persistOrderForAccount(sentAccount, updatedForSent);
    }
  }
  ensureSession(epoch);
  if (!isBytes32(hash)) throw new UnknownSubmission(step);
  const receipt = await waitForReceipt(hash, step.to, epoch);
  ensureSession(epoch);
  if (!receipt) throw new Error('Confirmation is taking longer than expected.');
  if (!receiptSucceeded(receipt)) throw new TransactionReverted('Transaction reverted.');
  logGuard(`Confirmed ${step.kind} · ${short(hash)}`);
  return receipt;
}

function updateOrder(patch, tx = {}) {
  const order = { ...get().activeOrder, ...patch };
  if (order.terminal && !order.ended) order.ended = Date.now();
  state.setTxState({ activeOrder: order, ...tx });
  const saved = persistOrders();
  if (screen === 'tracker' && !pastReceipt) {
    renderTracker();
    $('activeCount').hidden = !openOrder();
    if ($('inspector')?.open) renderCalldata();
    if ($('activity').open) renderHistory();
  } else render();
  return saved;
}

function startOrder(data) {
  // A refund example can be opened from Activity over an unsent draft.
  // A submitted transfer is complete in itself and starts with no new draft.
  const s = get();
  draftEdited = Boolean(data.example && (draftEdited || (!s.activeOrder && (s.typedAmount || s.recipientInputText))));
  state.setTxState({
    txPhase: 'TRACKING', approvalTxHash: null, openTxHash: null, lastError: null,
    activeOrder: { ...data, localId: data.localId || sampleId().slice(0, 18), started: Date.now(), simulated: isPreview(), account: get().account },
  });
  persistOrders();
  setScreen('tracker');
}

function sampleId() {
  return '0x' + Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
}

async function runBridgeExecution() {
  if (executing) return;
  if (!review?.ready || screen !== 'review' || get().activeOrder) return;
  const epoch = sessionEpoch;
  const reviewed = review;
  const { q, from, to } = reviewed;
  executing = true;
  renderReview();
  let pending = false;
  try {
    const allowance = await readAllowance(q, epoch);
    ensureSession(epoch);
    await checkBridgeOpenableOnChain(q, from, epoch);
    ensureSession(epoch);
    const plan = makePlan(q, allowance, reviewed.plan.nonce);
    if (allowance !== reviewed.allowance || plan.recipient !== reviewed.recipient
        || plan.steps.length !== reviewed.plan.steps.length
        || plan.steps.some((step, i) => ['kind', 'chainId', 'to', 'data', 'value'].some(key => step[key] !== reviewed.plan.steps[i][key]))) {
      throw new Error('Wallet conditions changed. Review again.');
    }
    startOrder({ ...reviewed, plan, approved: plan.steps.length === 1 });
    review = null;
    for (const step of plan.steps) {
      ensureSession(epoch);
      const opening = step.kind === 'openIntent';
      const check = (onChainNowSec = null) => {
        assertQuote(q);
        // [W-5] Guard against slow wallet confirmation or local clock lag leaving fillDeadline too close to solver refusal floor!
        const effectiveNowSec = onChainNowSec != null ? Math.max(seconds(), onChainNowSec) : seconds();
        if (opening && q.fillDeadline - effectiveNowSec < MIN_OPEN_SEND_TIME_LEFT_SECS) {
          throw new Error('Fill deadline too close to expiry. Refresh for a new quote.');
        }
        if (get().account !== get().activeOrder.account || state.getEffectiveRecipient() !== plan.recipient) {
          throw new Error('Wallet or recipient changed.');
        }
      };
      check();
      updateOrder({ action: step.kind }, { txPhase: opening ? 'OPENING' : 'APPROVING' });
      let receipt;
      if (isPreview()) {
        logGuard(`Simulated ${step.kind} · ${step.data.slice(0, 10)}`);
        await wait(opening ? 740 : 610);
        ensureSession(epoch);
      } else {
        receipt = await walletStep(
          step,
          epoch,
          check,
          hash => {
            pending = true;
            updateOrder({ [step.kind]: hash, pendingHash: hash, missingTx: null, promptOpen: false });
          },
          opening
            ? (s, expectedId) => Boolean(updateOrder({
                missingTx: s,
                recoveryStep: s,
                promptOpen: true,
                promptUpdatedAt: Date.now(),
                ...(expectedId ? { expectedOrderId: expectedId } : {}),
              }))
            : null,
        );
        ensureSession(epoch);
      }
      pending = false;
      const hash = get().activeOrder[step.kind];
      if (!opening) {
        updateOrder({ approved: step.kind === 'approve', pendingHash: null },
          { approvalTxHash: hash || null, txPhase: 'APPROVED' });
        continue;
      }
      const orderId = isPreview() ? sampleId() : extractOrderIdFromReceipt(receipt, pin(from));
      let minedAtSec = seconds();
      if (!isPreview() && receipt?.blockNumber) {
        try {
          const blk = await walletRead({ method: 'eth_getBlockByNumber', params: [receipt.blockNumber, false] }, epoch);
          const ts = blk?.timestamp ? Number(BigInt(blk.timestamp)) : null;
          if (Number.isFinite(ts) && ts > 0) minedAtSec = ts;
        } catch {}
      }
      ensureSession(epoch);
      const lateConfirmIssue = !isPreview() && q.fillDeadline - minedAtSec < MIN_FILL_TIME_LEFT_SECS
        ? 'Confirmed near or past the fill deadline. If unfilled, trustless refund unlocks after the refund delay.'
        : null;
      if (lateConfirmIssue) logGuard(lateConfirmIssue, 'guard');
      updateOrder({ orderId, openedAtSec: minedAtSec, pendingHash: null, missingTx: null, recoveryStep: null, promptOpen: false, opened: true, ...(lateConfirmIssue ? { issue: lateConfirmIssue } : {}) },
        { txPhase: 'TRACKING', openTxHash: hash || null });
      if (!orderId) {
        updateOrder({ retry: true, issue: 'Opening confirmed. Refresh the receipt to find the intent ID.' });
        return;
      }
      if (isPreview()) await simulateFill(epoch);
      else startLiveOrderPolling(get().activeOrder, epoch);
    }
  } catch (error) {
    if (epoch !== sessionEpoch) return;
    if (error?.adoptedOnChain) return;
    const order = get().activeOrder;
    logGuard(error.message, 'guard');
    if (error instanceof UnknownSubmission) {
      updateOrder({ missingTx: error.step, recoveryStep: error.step, promptOpen: false, issue: error.message });
      return;
    }
    if ((pending || order?.opened) && !(error instanceof TransactionReverted)) {
      const action = order?.action === 'openIntent' ? 'Opening' : 'Approval';
      updateOrder({ retry: true, promptOpen: false, issue: `${action} submitted. Check the original receipt without sending again.` });
      return;
    }
    message = error instanceof TransactionReverted ? 'Transaction reverted. Review the transfer before retrying.'
      : (error instanceof BridgePrecheckError || error instanceof WriteAheadStorageError) ? error.message
      : (!remaining(q) || q.fillDeadline - seconds() < MIN_OPEN_SEND_TIME_LEFT_SECS)
      ? `${order?.approved && reviewed.plan.steps.length > 1 ? 'Approval confirmed. ' : ''}The transfer hasn’t started. Review a new quote.`
      : pending ? 'Check the wallet transaction receipt before retrying.'
        : 'Transfer stopped before opening. Check your wallet and review again.';
    review = null;
    // [W12-2 / W13-1] Stage-scoped tombstone: key confirmed reverted openIntent by its reverted tx hash so
    // a replacement hash in another tab is NEVER deleted!
    const failedStage = isBytes32(order?.openIntent) && error instanceof TransactionReverted ? 2 : order?.action === 'openIntent' ? 1 : 0;
    const clearedLocalId =
      failedStage === 2 && isBytes32(order?.openIntent)
        ? `${order.openIntent}@2`
        : order?.localId
          ? `${order.localId}@${failedStage}`
          : order?.orderId || null;
    state.setTxState({ activeOrder: null, txPhase: 'IDLE', lastError: error.message });
    persistOrders(clearedLocalId);
    setScreen('compose');
  } finally {
    if (epoch === sessionEpoch) {
      executing = false;
      render();
      if (screen === 'compose' && !remaining(q)) requestQuote();
    }
  }
}

// --- Intent snapshots and recovery -------------------------------------------------------------
function matchesEscrow(order, snap) {
  const origin = snap?.origin;
  return snap?.ok && snap.source === 'onchain' && same(snap.orderId, order.orderId)
    && same(origin?.sender, order.account) && same(origin.originToken, order.pay.address)
    && origin.originAmount === String(order.q.originAmount) && origin.destEid === order.to.eid
    && origin.refundAfter === order.q.refundAfter;
}

function applySnapshot(snap) {
  const order = get().activeOrder;
  const recheckingRestored = Boolean(order?.unverifiedRestore && snap?.source === 'onchain');
  if (!order || (!recheckingRestored && order.terminal) || (snap.orderId && !same(snap.orderId, order.orderId))) return;
  if (!snap.ok) {
    if (!order.issue) updateOrder({ issue: 'Checking the network. Your transfer is still being tracked.' });
    return;
  }
  if (!order.simulated && snap.source === 'onchain' && !matchesEscrow(order, snap)) {
    updateOrder({ retry: true, unverifiedRestore: false, issue: 'The bridge record could not be verified. Refresh to check again.' });
    return;
  }
  // Incomplete RPC reads must never undo a known delivery (except when correcting unverified restored storage [W12-7]).
  if (!recheckingRestored && order.delivered && !snap.dest?.filled && snap.phase !== 'SETTLED') return;
  const changed = snap.phase !== order.phase || (recheckingRestored && (Boolean(snap.terminal) !== Boolean(order.terminal) || Boolean(snap.dest?.filled) !== Boolean(order.delivered)));
  const delivered = recheckingRestored
    ? Boolean(snap.dest?.filled === true || snap.phase === 'SETTLED')
    : snap.dest?.filled === true || Boolean(order.delivered);
  const refunding = order.refundPending && !snap.terminal;
  const destHash = (delivered && (snap.dest?.txHash || snap.dest?.fillTxHash)) || (recheckingRestored && !delivered ? null : order.destHash);
  const settleHash = (snap.phase === 'SETTLED' && snap.origin?.settleTxHash) || (recheckingRestored && snap.phase !== 'SETTLED' ? null : order.settleHash);
  // A repeat poll should leave the visible receipt, focus and copy controls alone.
  if (!recheckingRestored && !changed && order.snap?.source === snap.source && delivered === order.delivered &&
      order.destHash === destHash && order.settleHash === settleHash && !order.issue &&
      order.reportedFill === snap.reportedFill && !order.action && !order.retry) return;
  // Fetch once in the background, without holding the execution lock for a balance read.
  if (snap.terminal && !order.simulated) loadBalances();
  const prevVerified = typeof order.verifiedAt === 'number' && order.verifiedAt <= Date.now() + 60_000 ? order.verifiedAt : 0;
  updateOrder({
    snap, phase: snap.phase, terminal: Boolean(snap.terminal), delivered, refundPending: refunding,
    destHash, settleHash, reportedFill: snap.reportedFill, unverifiedRestore: false,
    ...(snap.source === 'onchain' ? { verifiedAt: Math.max(Date.now(), prevVerified + 1) } : {}),
    ended: snap.terminal ? (order.ended || Date.now()) : null,
    issue: '', retry: Boolean(refunding), action: null,
  }, { txPhase: snap.terminal ? 'IDLE' : 'TRACKING' });
  if (changed) {
    logGuard(`${short(order.orderId)} · ${snap.label} · ${snap.source}`);
    setText('announce', orderLabel(get().activeOrder));
  }
}

function simulateSnapshot(originStatus, filled, extra = {}) {
  const order = get().activeOrder;
  if (!order?.simulated || !isPreview()) return;
  const data = {
    orderId: order.orderId, source: 'simulator', ok: true,
    origin: {
      status: originStatus, originAmount: order.q.originAmount, sender: order.account,
      originToken: order.pay.address, refundAfter: order.q.refundAfter,
    },
    dest: { filled, filledAt: filled ? order.openedAtSec + 4 : 0 },
    ...extra,
  };
  applySnapshot({ ...data, ...mapOrderStatusToPhase(data, {
    openedAtSec: order.openedAtSec, prevPhase: order.phase, fillDeadline: order.q.fillDeadline,
    isOnChainBlockTime: true,
  }) });
}

async function simulateFill(epoch) {
  const { q, from, to, pay, receive, recipient, account } = get().activeOrder;
  const key = balanceKey(from, pay);
  balances.set(key, balances.get(key) - q.originAmount);
  simulateSnapshot('OPEN', false);
  await wait(530);
  ensureSession(epoch);
  simulateSnapshot('OPEN', false, { filling: true });
  await wait(3470);
  ensureSession(epoch);
  if (same(account, recipient)) {
    const dest = balanceKey(to, receive);
    balances.set(dest, (balances.get(dest) || 0n) + q.quotedDestAmount);
  }
  simulateSnapshot('OPEN', true);
  await wait(1150);
  ensureSession(epoch);
  simulateSnapshot('SETTLED', true);
}

// An isolated historical example. Its original window was two hours. Only
// the final seconds remain on the simulated origin chain when it is loaded.
function previewRefund() {
  if (!isPreview() || executing || openOrder()) return;
  if (get().activeOrder?.terminal) history = [get().activeOrder, ...history].slice(0, 25);
  // Keep existing receipts in the same simulator wallet and network session.
  const from = CHAIN_BY_ID[get().chainId] || ACTIVE_CHAINS.arbitrum;
  const to = from === FLARE ? ACTIVE_CHAINS.arbitrum : FLARE;
  const pay = from === FLARE ? from.tokens.USDT0 : from.tokens.USDC;
  const receive = to === FLARE ? to.tokens.USDT0 : to.tokens.USDC;
  if (!get().account || get().chainId !== from.chainId) {
    if (get().recipientInvalid) return focusInvalidRecipient();
    resetSession(DEMO_WALLETS[walletIndex], from.chainId, 'Loaded simulator refund session.');
  }
  closeDialog();
  const r = { from, to, pay, receive };
  const refundAfter = seconds() + 8;
  const fillDeadline = refundAfter - MIN_REFUND_DELAY_SECS;
  const sample = offlineQuote(r, 250_000_000n);
  const q = { ...sample, fillDeadline, refundAfter, quotedAt: Date.now(), feeBreakdown: computeFeeBreakdown(sample) };
  startOrder({
    ...r, q, orderId: sampleId(), recipient: get().account, approved: true, opened: true,
    openedAtSec: fillDeadline - 300, example: true,
  });
  simulateSnapshot('OPEN', false);
  syncPreviewUnlock();
}

// Only the accelerated simulator example has a local unlock timer. The live
// path always waits for a verified chain snapshot and checks escrow again.
function syncPreviewUnlock() {
  clearTimeout(previewUnlockTimer);
  const order = get().activeOrder;
  if (document.hidden || !isPreview() || !order?.simulated || !order.example ||
      order.phase !== 'AWAITING_REFUND' || order.terminal || order.delivered) return;
  const status = isRefundEligible(order.snap, seconds(), { isOnChainBlockTime: true });
  if (status.eligible) return simulateSnapshot('OPEN', false);
  if (!status.secondsUntilRefund) return;
  const epoch = sessionEpoch;
  previewUnlockTimer = setTimeout(() => {
    if (epoch === sessionEpoch && get().activeOrder?.orderId === order.orderId) syncPreviewUnlock();
  }, Math.max(1, status.refundAfter * 1000 - Date.now()));
}

async function jsonRpcRead(rpcUrl, method, params, signal) {
  const response = await fetch(rpcUrl, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  if (!response.ok) throw new Error('Destination RPC unavailable.');
  const data = await response.json();
  if (data.error || data.result === undefined) throw new Error('Destination read failed.');
  return data.result;
}

function rpcOptions(order, epoch, signal) {
  const { from, to } = order;
  if (isPreview() || order.simulated || !pinned(from, to)) throw new Error('No pinned live route.');
  const originRpcUrl = ACTIVE_READ_RPCS[from.chainId] || null;
  const destRpcUrl = ACTIVE_READ_RPCS[to.chainId] || null;
  return {
    originBridge: pin(from), destBridge: pin(to),
    originRpcCall: async ({ to: address, data }) => {
      ensureSession(epoch);
      if (signal.aborted) throw new Error('Aborted.');
      if (get().chainId === from.chainId) {
        return walletRead({ method: 'eth_call', params: [{ to: address, data }, 'latest'] }, epoch);
      }
      // [W-1] When wallet is on another chain, read origin escrow cleanly via independent pinned RPC!
      if (!originRpcUrl) throw new Error('Wrong network.');
      if (normalizeChainId(await jsonRpcRead(originRpcUrl, 'eth_chainId', [], signal)) !== from.chainId) {
        throw new Error(`Unexpected ${from.name} network.`);
      }
      return jsonRpcRead(originRpcUrl, 'eth_call', [{ to: address, data }, 'latest'], signal);
    },
    // Never read a destination contract through the wallet's origin network.
    destRpcCall: !destRpcUrl ? undefined : async ({ to: address, data }) => {
      if (normalizeChainId(await jsonRpcRead(destRpcUrl, 'eth_chainId', [], signal)) !== to.chainId) {
        throw new Error(`Unexpected ${to.name} network.`);
      }
      return jsonRpcRead(destRpcUrl, 'eth_call', [{ to: address, data }, 'latest'], signal);
    },
    originBlockTimestamp: async () => {
      try {
        if (signal.aborted) return null;
        const blk = get().chainId === from.chainId
          ? await walletRead({ method: 'eth_getBlockByNumber', params: ['latest', false] }, epoch)
          : originRpcUrl
            ? await jsonRpcRead(originRpcUrl, 'eth_getBlockByNumber', ['latest', false], signal)
            : null;
        const ts = blk?.timestamp ? Number(BigInt(blk.timestamp)) : null;
        return Number.isFinite(ts) && ts > 0 ? ts : null;
      } catch {
        return null;
      }
    },
  };
}

async function readEscrow(order, rpc) {
  const options = {
    ...rpc, orderId: order.orderId, openedAtSec: order.openedAtSec,
    fillDeadline: order.q.fillDeadline, prevPhase: order.phase,
  };
  try {
    return await fetchOrderStatusOnChain(options);
  } catch (error) {
    // The independent destination RPC can be offline while the origin still answers.
    if (!rpc.destRpcCall) throw error;
    return fetchOrderStatusOnChain({ ...options, destRpcCall: undefined });
  }
}

function startLiveOrderPolling(order, epoch) {
  ensureSession(epoch);
  pollAbort?.abort();
  const controller = new AbortController();
  pollAbort = controller;
  const { signal } = controller;
  const { orderId, q, openedAtSec } = order;
  const rpc = rpcOptions(order, epoch, signal);
  const current = () => !signal.aborted && epoch === sessionEpoch && get().activeOrder?.orderId === orderId;
  // API progress is advisory. Require pinned reads for delivery, settlement
  // and refund states, including a solver that loses the order or its schema.
  let verifying;
  pollOrderStatus(apiBase, { orderId, originChainId: q.originChainId, destChainId: q.destChainId }, {
    signal, openedAtSec, fillDeadline: q.fillDeadline, onChainFallback: rpc,
    maxAttempts: 600, longWaitIntervalMs: 25_000, stopOnRefundable: false,
    fetchImpl: (url, init) => fetch(url, { ...init, signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) }),
    onUpdate(snap) {
      const active = get().activeOrder;
      if (!current() || verifying || (active.terminal && !active.unverifiedRestore)) return;
      if (snap.source === 'onchain') return applySnapshot(snap);
      const progress = ['PENDING', 'OPEN', 'FILLING'].includes(snap.phase);
      const beforeDeadline = seconds() <= q.fillDeadline;
      if (!active.unverifiedRestore && beforeDeadline && (snap.status === 429 ||
          (snap.ok && progress && (snap.dest?.filled == null || snap.dest.filled === false)))) {
        return applySnapshot(snap);
      }
      // Core has already attempted both chains on transport failure or 5xx.
      const retryOrigin = !snap.ok && (snap.status === 0 || snap.status >= 500);
      verifying = readEscrow(get().activeOrder, retryOrigin ? { ...rpc, destRpcCall: undefined } : rpc)
        .then(result => {
          if (!current()) return;
          const reportedFill = !result.dest && !result.terminal && !result.refundable && snap.dest?.filled === true;
          applySnapshot({
            ...result, reportedFill,
            dest: result.dest?.filled ? { ...result.dest, txHash: snap.dest?.txHash || snap.dest?.fillTxHash } : result.dest,
            origin: result.phase === 'SETTLED' ? { ...result.origin, settleTxHash: snap.origin?.settleTxHash } : result.origin,
          });
          if (get().activeOrder.terminal && !get().activeOrder.unverifiedRestore) controller.abort();
        })
        .catch(() => { if (current()) applySnapshot({ ok: false }); })
        .finally(() => { verifying = null; });
    },
  }).then(async () => {
    await verifying;
    if (!current() || (get().activeOrder.terminal && !get().activeOrder.unverifiedRestore)) return;
    updateOrder({ retry: true, issue: 'Tracking paused. Refresh status to check the latest on-chain state.' });
  }).catch(() => {
    if (current()) updateOrder({ retry: true, issue: 'Status unavailable. Refresh to keep tracking.' });
  });
}

// Recover a lost wallet response OR a sped-up/replaced transaction without replaying ([W12-3]).
// Require the same wallet, chain, pinned target, amount and exact reviewed calldata.
async function recoverTransaction() {
  const order = get().activeOrder;
  const step = order?.missingTx || (!order?.orderId ? order?.recoveryStep : null);
  if (!step || executing || pastReceipt || order.simulated || isPreview() || order.terminal) return;
  const hash = $('recoveryHash').value.trim();
  if (!isBytes32(hash)) return note('recoveryError', 'Enter the full transaction hash from your wallet.');
  const epoch = sessionEpoch;
  executing = true;
  render();
  try {
    await verifyWallet(epoch);
    ensureSession(epoch);
    if (!pinned(order.from, order.to) || get().chainId !== order.from.chainId || !same(order.account, get().account)) {
      throw new Error('Wallet changed.');
    }
    const tx = await walletRead({ method: 'eth_getTransactionByHash', params: [hash] }, epoch);
    ensureSession(epoch);
    if (!same(tx?.hash, hash) || !same(tx.from, order.account) || !same(tx.to, step.to)
        || !same(tx.input, step.data) || tx.value == null || BigInt(tx.value) !== BigInt(step.value)) {
      throw new Error('Transaction mismatch.');
    }
    if (get().activeOrder?.terminal) return;
    const found = order.orderId ? { refundHash: hash, refundPending: true } : { [step.kind]: hash, pendingHash: hash };
    updateOrder({ ...found, missingTx: null, promptOpen: false, retry: true, issue: '' });
    $('recoveryHash').value = '';
    note('recoveryError');
  } catch {
    if (epoch === sessionEpoch) note('recoveryError', 'No matching transaction found. Check the hash and network.');
    return;
  } finally {
    if (epoch === sessionEpoch) { executing = false; render(); }
  }
  if (epoch === sessionEpoch) return retryTracking(get().activeOrder);
}

// [W13-1 / W13-3] Verified dismiss:
//   - For approval-only stuck drafts (zero escrow at risk): clears immediately with stage @0 tombstone.
//   - For openIntent records: NEVER allowed when openIntent/pendingHash is set or promptOpen is true;
//     requires live on-chain verification (`orders(expectedOrderId) === NONE` AND `pendingNonce === latestNonce`),
//     automatically adopting the order if it already exists on-chain!
async function dismissUnconfirmedRecovery() {
  const order = get().activeOrder;
  if (!order || executing || pastReceipt || order.simulated || order.terminal || order.orderId) return;
  if (isApprovalOnlyOrder(order)) {
    const clearedToken = order.localId ? `${order.localId}@0` : null;
    state.setTxState({ activeOrder: null, txPhase: 'IDLE', openTxHash: null, approvalTxHash: null, lastError: null });
    const merged = persistOrders(clearedToken);
    if (merged?.activeOrder && !merged.activeOrder.terminal && same(merged.activeOrder.account, get().account)) {
      const restored = deserializePersistedOrders(merged, { account: get().account, chains: ACTIVE_CHAINS, bridges: ACTIVE_BRIDGES });
      if (restored.activeOrder) {
        state.setTxState({ activeOrder: { ...restored.activeOrder, retry: !restored.activeOrder.orderId && !restored.activeOrder.missingTx }, txPhase: 'TRACKING' });
        if (restored.activeOrder.orderId && pinned(restored.activeOrder.from, restored.activeOrder.to)) {
          startLiveOrderPolling(get().activeOrder, sessionEpoch);
        }
        render();
        return;
      }
    }
    message = 'Cleared stuck approval. Review a fresh quote when ready.';
    setScreen('compose');
    handleExpiry();
    return;
  }
  if (order.promptOpen || isBytes32(order.openIntent) || isBytes32(order.pendingHash)) {
    return note('recoveryError', 'A transaction hash or wallet prompt is active. Check the receipt or wait for it to finish.');
  }
  const epoch = sessionEpoch;
  executing = true;
  note('recoveryError');
  render();
  try {
    const checkRes = await verifyNoOpenOrderOnChain(order, epoch);
    if (epoch !== sessionEpoch) return;
    if (checkRes.adopt) {
      await adoptVerifiedOrderOnTracker(order, checkRes.orderId, checkRes.origSnap, epoch);
      return;
    }
    if (!checkRes.ok) {
      note('recoveryError', checkRes.reason);
      return;
    }
    const clearedToken = order.localId ? `${order.localId}@1` : null;
    state.setTxState({ activeOrder: null, txPhase: 'IDLE', openTxHash: null, approvalTxHash: null, lastError: null });
    const merged = persistOrders(clearedToken);
    if (merged?.activeOrder && !merged.activeOrder.terminal && same(merged.activeOrder.account, get().account)) {
      const restored = deserializePersistedOrders(merged, { account: get().account, chains: ACTIVE_CHAINS, bridges: ACTIVE_BRIDGES });
      if (restored.activeOrder) {
        state.setTxState({ activeOrder: { ...restored.activeOrder, retry: !restored.activeOrder.orderId && !restored.activeOrder.missingTx }, txPhase: 'TRACKING' });
        if (restored.activeOrder.orderId && pinned(restored.activeOrder.from, restored.activeOrder.to)) {
          startLiveOrderPolling(get().activeOrder, sessionEpoch);
        }
        render();
        return;
      }
    }
    message = 'Verified on-chain that no intent opened. Check your wallet before starting a new transfer.';
    setScreen('compose');
    handleExpiry();
  } finally {
    if (epoch === sessionEpoch) {
      executing = false;
      render();
    }
  }
}

// A receipt timeout is not proof of failure. Only re-read the original hash.
async function retryTracking(order) {
  if (executing || order.simulated || isPreview() || (order.terminal && !order.unverifiedRestore) || order.missingTx) return;
  const epoch = sessionEpoch;
  executing = true;
  render();
  try {
    await verifyWallet(epoch);
    ensureSession(epoch);
    if (!pinned(order.from, order.to)) throw new Error('Wrong network.');
    if ((!order.orderId || order.refundPending) && get().chainId !== order.from.chainId) {
      throw new Error(`Switch wallet to ${order.from.name} to check this receipt.`);
    }
    if (!order.orderId || order.refundPending) {
      const approval = !order.orderId && order.action?.startsWith('approve');
      const opening = !order.orderId && !approval;
      const hash = approval ? order.pendingHash : opening ? order.openIntent : order.refundHash;
      if (!isBytes32(hash)) throw new Error('No valid transaction hash.');
      const receipt = await readReceipt(hash, approval ? order.pay.address : pin(order.from), epoch);
      ensureSession(epoch);
      if (get().activeOrder?.terminal && !get().activeOrder?.unverifiedRestore) return;
      if (!receipt) {
        // [W13-3 / W14-6] Directly read on-chain ERC-20 allowance (no assertQuote/TTL dependency!)
        // and check allowance === 0n for approve_reset or allowance >= originAmount for approve!
        if (approval) {
          try {
            const allowRaw = await walletRead(
              { method: 'eth_call', params: [{ to: order.pay.address, data: encodeAllowance(order.account, pin(order.from)) }, 'latest'] },
              epoch,
            );
            ensureSession(epoch);
            const curAllow = decodeUint256Result(allowRaw);
            const satisfied = order.action === 'approve_reset' ? curAllow === 0n : curAllow >= BigInt(order.q.originAmount);
            if (satisfied) {
              const clearedToken = order?.localId ? `${order.localId}@0` : null;
              state.setTxState({ activeOrder: null, txPhase: 'IDLE', openTxHash: null, approvalTxHash: null });
              const merged = persistOrders(clearedToken);
              if (merged?.activeOrder && !merged.activeOrder.terminal && same(merged.activeOrder.account, get().account)) {
                const synced = deserializePersistedOrders(merged, { account: get().account, chains: ACTIVE_CHAINS, bridges: ACTIVE_BRIDGES });
                if (synced.activeOrder) {
                  state.setTxState({ activeOrder: { ...synced.activeOrder, retry: !synced.activeOrder.orderId && !synced.activeOrder.missingTx }, txPhase: 'TRACKING', openTxHash: synced.activeOrder.openIntent || null });
                  setScreen('tracker');
                  if (synced.activeOrder.orderId && pinned(synced.activeOrder.from, synced.activeOrder.to)) {
                    startLiveOrderPolling(get().activeOrder, epoch);
                  }
                  return;
                }
              }
              message = order.action === 'approve_reset'
                ? 'Allowance reset confirmed. Review a fresh quote to approve and open.'
                : 'Approval confirmed. Review a fresh quote before opening.';
              setScreen('compose');
              return;
            }
          } catch {}
        }
        throw new Error('Still waiting for confirmation.');
      }
      if (approval || (opening && !receiptSucceeded(receipt))) {
        // [W12-2 / W13-1] Stage-scoped tombstone: approval clears @0; reverted openIntent clears its exact tx hash @2!
        const clearedToken = approval
          ? (order?.localId ? `${order.localId}@0` : null)
          : isBytes32(hash)
            ? `${hash}@2`
            : order?.localId
              ? `${order.localId}@2`
              : null;
        state.setTxState({ activeOrder: null, txPhase: 'IDLE', openTxHash: null, approvalTxHash: null });
        const merged = persistOrders(clearedToken);
        if (merged?.activeOrder && !merged.activeOrder.terminal && same(merged.activeOrder.account, get().account)) {
          const synced = deserializePersistedOrders(merged, { account: get().account, chains: ACTIVE_CHAINS, bridges: ACTIVE_BRIDGES });
          if (synced.activeOrder) {
            state.setTxState({
              activeOrder: { ...synced.activeOrder, retry: !synced.activeOrder.orderId && !synced.activeOrder.missingTx },
              txPhase: 'TRACKING',
              openTxHash: synced.activeOrder.openIntent || null,
            });
            setScreen('tracker');
            return;
          }
        }
        message = receiptSucceeded(receipt) ? 'Approval confirmed. Review a fresh quote before opening.'
          : 'The transaction reverted. Review a new quote to retry.';
        setScreen('compose');
        return;
      }
      if (!receiptSucceeded(receipt)) {
        updateOrder({ refundPending: false, refundHash: null });
      } else if (opening) {
        const orderId = extractOrderIdFromReceipt(receipt, pin(order.from));
        if (!orderId) throw new Error('Intent event unavailable. Check the transaction receipt.');
        updateOrder({ orderId, opened: true, pendingHash: null, missingTx: null, recoveryStep: null, promptOpen: false, openedAtSec: null }, { txPhase: 'TRACKING', openTxHash: hash });
      }
    }
    // A manual refresh of a known intent always checks the bridge independently.
    if (order.orderId) {
      pollAbort?.abort();
      pollAbort = new AbortController();
      const rpc = rpcOptions(order, epoch, pollAbort.signal);
      const snap = await readEscrow(order, rpc);
      ensureSession(epoch);
      if (!matchesEscrow(order, snap)) throw new Error('Unexpected escrow record.');
      applySnapshot(snap);
      if (snap.terminal) return;
    }
    updateOrder({ retry: false, issue: '' });
    startLiveOrderPolling(get().activeOrder, epoch);
  } catch (error) {
    if (epoch === sessionEpoch && (!get().activeOrder?.terminal || get().activeOrder?.unverifiedRestore)) {
      logGuard(error.message, 'guard');
      updateOrder({ issue: 'Check the linked receipt, then refresh status. No new transfer will be submitted.', retry: true });
    }
  } finally {
    if (epoch === sessionEpoch) {
      executing = false;
      render();
      if (screen === 'compose' && !get().activeOrder) requestQuote();
    }
  }
}

function checkRefund(order) {
  if (!order || order.delivered || order.terminal || order.phase !== 'REFUNDABLE' ||
      order.simulated !== isPreview() || !same(order.account, get().account) ||
      order.from.chainId !== get().chainId || !pinned(order.from, order.to) ||
      order.orderId !== get().activeOrder?.orderId) throw new Error('Refund unavailable.');
}

async function refund() {
  if (executing) return;
  const order = get().activeOrder;
  if (pastReceipt || !order?.snap?.refundable || order.refundPending || order.missingTx) return;
  // [W-1] If user switched networks while tracking, switch smoothly back to origin chain for refund!
  if (!isPreview() && get().chainId !== order.from.chainId) {
    return switchNetwork(order.from);
  }
  const epoch = sessionEpoch;
  let refundHash;
  executing = true;
  render();
  try {
    checkRefund(order);
    const tx = buildRefundTx({
      orderId: order.orderId, originBridge: pin(order.from),
      originChainId: order.from.chainId, currentChainId: get().chainId,
    });
    logGuard(`Checking refund · ${short(order.orderId)}`);
    if (isPreview()) {
      if (!isRefundEligible(order.snap, seconds(), { isOnChainBlockTime: true }).eligible) return;
      await wait(500);
      ensureSession(epoch);
      simulateSnapshot('REFUNDED', false);
      return;
    }
    await verifyWallet(epoch);
    ensureSession(epoch);
    pollAbort?.abort();
    pollAbort = new AbortController();
    const rpc = rpcOptions(order, epoch, pollAbort.signal);
    const snap = await readEscrow(order, rpc);
    ensureSession(epoch);
    if (!matchesEscrow(order, snap)) throw new Error('Unexpected escrow record.');
    applySnapshot(snap);
    // Use the fresh on-chain decision, including its origin block time or buffered fallback.
    if (!snap.refundable) {
      if (!snap.terminal) startLiveOrderPolling(order, epoch);
      return;
    }
    const receipt = await walletStep(tx, epoch, () => checkRefund(get().activeOrder), hash => {
      refundHash = hash;
      updateOrder({ refundHash, refundPending: true });
    });
    ensureSession(epoch);
    if (!receiptSucceeded(receipt)) return;
    const confirmed = await readEscrow(order, { ...rpc, destRpcCall: undefined });
    ensureSession(epoch);
    if (!matchesEscrow(order, confirmed)) throw new Error('Unexpected escrow record.');
    applySnapshot(confirmed);
    if (!confirmed.terminal) startLiveOrderPolling(order, epoch);
  } catch (error) {
    if (epoch === sessionEpoch) {
      logGuard(error.message, 'guard');
      if (error instanceof UnknownSubmission) {
        updateOrder({ missingTx: error.step, issue: error.message, refundPending: true });
        startLiveOrderPolling(order, epoch);
        return;
      }
      const submitted = refundHash && !(error instanceof TransactionReverted);
      updateOrder({
        issue: submitted ? 'Refund submitted. Checking its receipt.' : 'Refund not confirmed. Check your wallet and refresh the status.',
        refundHash: submitted ? refundHash : null, refundPending: Boolean(submitted), retry: true,
      });
      if (submitted) startLiveOrderPolling(order, epoch);
    }
  } finally {
    if (epoch === sessionEpoch) { executing = false; render(); }
  }
}

// --- Receipt, progress and wallet-scoped activity -----------------------------------------------
function timer(total) {
  const n = Math.max(0, Math.floor(total));
  return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
    .slice(n < 3600 ? 1 : 0).map(value => String(value).padStart(2, '0')).join(':');
}

function renderElapsed() {
  const order = selectedOrder();
  if (screen !== 'tracker' || !order) return;
  const elapsed = (order.ended || Date.now()) - order.started;
  scheduleTick(order.terminal ? 0 : 1000 - elapsed % 1000);
  setText('elapsed', timer(elapsed / 1000));
  if (order.phase !== 'AWAITING_REFUND') return;
  const eligibility = isRefundEligible(order.snap, seconds(), { isOnChainBlockTime: order.simulated });
  setText('refundCountdown', eligibility.eligible ? 'Checking…' : timer(eligibility.secondsUntilRefund));
}

function txLink(chain, hash, title) {
  if (!isBytes32(hash)) return null;
  const link = node('a', '', title);
  link.href = `${chain.explorer}/tx/${hash}`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', `${title} · View transaction on ${chain.name}`);
  link.append(icon('upRight'));
  return link;
}

function buildStep() {
  const item = node('li');
  const marker = node('span', 'step-icon');
  const copy = node('div');
  const title = node('strong');
  const subtitle = node('small');
  const links = node('span', 'inline');
  links.hidden = true;
  copy.append(title, subtitle);
  item.append(marker, copy, links);
  return { item, marker, title, subtitle, links };
}

function step(index, status, title, subtitle, chain, hash, resetHash) {
  const view = trackerView.steps[index - 1];
  const { item, marker, links } = view;
  if (item.className !== status) {
    item.className = status;
    if (status === 'active') item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
    marker.replaceChildren(status === 'done' ? icon('check') : String(index));
  }
  updateText(view.title, title);
  updateText(view.subtitle, subtitle);
  if (view.hash === hash && view.resetHash === resetHash) return;
  view.hash = hash;
  view.resetHash = resetHash;
  links.replaceChildren(...[txLink(chain, resetHash, 'Reset'), txLink(chain, hash, 'View')].filter(Boolean));
  links.hidden = !links.childElementCount;
}

function buildTracker(o, refundFlow) {
  const steps = trackerView?.steps ?? Array.from({ length: 4 }, buildStep);
  if (!trackerView) $('phaseGrid').replaceChildren(...steps.map(s => s.item));
  const details = $('trackerDetails');
  const showDeposit = refundFlow || o.lookupOnly;
  const accountLabel = refundFlow ? 'Return to' : o.lookupOnly ? 'Sender' : 'Recipient';
  details.replaceChildren(row(accountLabel, showDeposit ? o.account : o.recipient, 'address'));
  if (o.lookupOnly && !refundFlow) {
    details.append(row('Destination', o.to.name), row('Recipient and amount', 'Unavailable in escrow record'));
  }
  const amounts = showDeposit ? [] : outputDetails(o.q, o.receive);
  details.append(...amounts);
  const exactLabel = amounts.length === 2 ? amounts[0].firstElementChild : null;
  return { steps, details, refundFlow, exactLabel, hero: hero('trackerHero', o, showDeposit) };
}

function showIntentId(orderId) {
  const copy = button('plain', async () => {
    try { await navigator.clipboard.writeText(orderId); copy.textContent = 'Copied'; }
    catch { copy.textContent = orderId; }
  }, short(orderId));
  copy.title = orderId;
  copy.setAttribute('aria-label', 'Copy intent ID');
  copy.append(icon('copy'));
  trackerView.details.append(row('Intent ID', copy));
  trackerView.orderId = orderId;
}

function orderLabel(o) {
  if (o.unverifiedRestore && !o.simulated) return 'Unverified — checking on-chain';
  if (o.missingTx && !o.promptOpen && !o.terminal) return 'Check wallet history';
  if (o.phase === 'REFUNDED') return 'Refund complete';
  if (o.refundPending) return 'Refund submitted';
  if (o.phase === 'SETTLED') return 'Transfer settled';
  if (o.phase === 'REFUNDABLE') return 'Refund available';
  if (o.phase === 'AWAITING_REFUND') return 'Awaiting refund';
  if (o.delivered) return 'Funds delivered';
  if (o.reportedFill) return 'Confirming delivery';
  if (o.lookupOnly) return 'Tracking transfer';
  if (o.opened) return 'Solver filling';
  return o.approved ? 'Opening intent' : 'Exact approval';
}

function renderTracker() {
  const o = selectedOrder();
  if (!o) return;
  const { phase, q, from, to, pay, delivered, terminal } = o;
  const settled = phase === 'SETTLED';
  const returned = phase === 'REFUNDED';
  const refundFlow = ['REFUNDABLE', 'AWAITING_REFUND', 'REFUNDED'].includes(phase);
  const filled = Boolean(settled || delivered);
  const receipt = filled && (o.simulated || q.mode === 'direct');
  $('tracker').classList.toggle('complete', Boolean(terminal));
  setText('trackerTitle', orderLabel(o));
  if (trackerView?.refundFlow !== refundFlow) trackerView = buildTracker(o, refundFlow);
  const view = trackerView;
  if (!refundFlow) view.hero.badge.classList.toggle('in-flight', Boolean(o.opened && !filled && !terminal));
  if (view.filled !== filled || view.returned !== returned) {
    if (refundFlow) updateHero(view.hero, returned ? 'Returned' : 'In escrow', q.originAmount, returned);
    else if (o.lookupOnly) updateHero(view.hero, 'Deposited', q.originAmount);
    else if (receipt) updateHero(view.hero, 'Received', q.quotedDestAmount, true);
    else if (filled) updateHero(view.hero, 'Received at least', q.minDestAmount, true);
    else updateHero(view.hero, 'Expected', q.quotedDestAmount);
    if (view.exactLabel) updateText(view.exactLabel, receipt ? 'Amount received' : 'Exact quote');
    view.filled = filled;
    view.returned = returned;
  }
  if (o.orderId && !view.orderId) showIntentId(o.orderId);
  const paid = amountText(q.originAmount, pay);
  const approvalNote = o.plan?.steps.length === 1 ? 'Already approved'
    : o.action === 'approve_reset' ? 'Resetting existing allowance' : paid;
  const confirming = o.reportedFill && !filled && !refundFlow;
  const solverNote = delivered ? `Received on ${to.name}` : settled ? 'Settlement confirmed'
    : refundFlow ? 'Fill window closed' : confirming ? `Waiting for ${to.name} confirmation`
    : o.lookupOnly ? `Checking delivery on ${to.name}`
    : o.simulated ? 'Simulated fill in ~4s' : `Estimated fill in ${q.feeBreakdown.estimatedFillLabel}`;
  step(1, o.approved ? 'done' : 'active', o.lookupOnly ? 'Deposit' : 'Exact approval', approvalNote, from, o.approve, o.approve_reset);
  step(2, o.opened ? 'done' : o.approved ? 'active' : 'upcoming', 'Open intent',
    `${paid} on ${from.name}`, from, o.openIntent);
  step(3, filled ? 'done' : o.opened && !refundFlow ? 'active' : 'upcoming',
    filled ? 'Solver filled' : refundFlow ? 'Unfilled' : confirming ? 'Confirming delivery'
      : o.lookupOnly ? 'Delivery status' : 'Solver filling', solverNote, to, o.destHash);
  step(4, terminal ? 'done' : filled || refundFlow ? 'active' : 'upcoming',
    returned ? 'Refunded' : refundFlow ? 'Trustless refund' : settled ? 'Escrow settled' : 'Escrow settlement',
    returned ? 'Returned to sender' : filled && !settled && !refundFlow ? 'Funds delivered. No action needed.' : 'On ' + from.name,
    from, o.refundHash || o.settleHash);
  const info = o.simulated ? (refundFlow ? '' : 'Simulated transfer. No real funds moved.')
    : o.unverifiedRestore ? 'Saved status unverified. Checking the bridge directly on-chain.'
    : o.reportedFill ? 'Solver reported a fill. Waiting for on-chain confirmation.'
    : o.snap?.source === 'onchain' ? terminal ? 'Confirmed on-chain.' : 'Checking the bridge directly on-chain.'
    : o.pendingHash ? 'Waiting for network confirmation.'
    : !o.opened ? 'Confirm the request in your wallet.' : '';
  $('trackerSub').classList.toggle('neutral', !o.issue && !(storageWarning && !terminal && !o.simulated));
  const approvalStuck = Boolean(isApprovalOnlyOrder(o) && o.retry);
  const missingRecovery = Boolean(o.missingTx && !o.promptOpen);
  const spedUpRecovery = Boolean(!o.orderId && o.retry && (o.recoveryStep || o.openIntent));
  const recovering = !reviewerMode && !terminal && !pastReceipt && !executing && (missingRecovery || spedUpRecovery || approvalStuck);
  // [W13-1 / W13-3] NEVER show #dismissRecoveryBtn when openIntent or pendingHash is set (except approval-only stuck drafts)
  // or while promptOpen is true!
  const canDismiss =
    recovering &&
    !o.orderId &&
    (approvalStuck || (missingRecovery && !isBytes32(o.openIntent) && !isBytes32(o.pendingHash)));
  if (!reviewerMode) {
    $('txRecovery').hidden = !recovering;
    const hasHashInput = Boolean(missingRecovery || spedUpRecovery);
    $('recoverBtn').hidden = !hasHashInput;
    $('recoveryHash').hidden = !hasHashInput;
    $('recoverBtn').disabled = $('recoveryHash').disabled = executing || !hasHashInput;
    const dismissBtn = $('dismissRecoveryBtn');
    if (dismissBtn) {
      dismissBtn.hidden = !canDismiss;
      dismissBtn.disabled = executing;
      setText('dismissRecoveryBtn', approvalStuck ? 'Clear stuck approval' : 'Verify on-chain & clear transfer');
    }
  }
  const storageNote = storageWarning && !terminal && !o.simulated
    ? ' Browser storage is unavailable — copy your Intent ID or tx hash before reloading.'
    : '';
  const baseSub = missingRecovery && recovering
    ? (o.issue || 'The wallet didn’t return a transaction hash. Check wallet activity before retrying.')
    : o.issue || info;
  note('trackerSub', (baseSub + storageNote).trim());
  $('refundRow').hidden = !refundFlow || terminal || Boolean(pastReceipt) || missingRecovery;
  if (refundFlow && !terminal) {
    const eligible = o.snap?.refundable && !o.refundPending;
    const wrongAccountForRefund = eligible && !o.simulated && (!get().account || !same(o.account, get().account));
    const wrongChainForRefund = eligible && !o.simulated && !wrongAccountForRefund && get().chainId !== from.chainId;
    $('refundCountdown').textContent = eligible ? 'Unlocked' : '';
    $('refundStatusLabel').textContent = o.simulated
      ? 'Accelerated preview. The full deposit returns to your original wallet.'
      : wrongAccountForRefund
        ? `Connect the opening wallet (${short(o.account)}) to claim the full deposit with no protocol fee.`
        : wrongChainForRefund
          ? `Switch your wallet back to ${from.name} to claim the full deposit with no protocol fee.`
          : 'The full deposit returns to the sending wallet. No protocol fee. Wallet gas applies.';
    $('refundBtn').textContent = o.refundPending
      ? 'Checking refund…'
      : wrongAccountForRefund
        ? `Connect ${short(o.account)} to refund`
        : wrongChainForRefund
          ? `Switch to ${from.name} to refund`
          : 'Refund ' + amountText(q.originAmount, pay);
    $('refundBtn').disabled = !eligible || wrongAccountForRefund || executing || switchingNetwork;
  }
  const verifiedTerminal = Boolean(terminal && !o.unverifiedRestore);
  $('finishBtn').hidden = !verifiedTerminal && !o.retry && !o.issue && !refundFlow && !o.opened;
  $('finishBtn').disabled = executing;
  if ((missingRecovery && recovering) || (executing && !verifiedTerminal)) $('finishBtn').hidden = true;
  const next = draftEdited ? 'Return to draft' : 'New transfer';
  setText('finishBtn', o.retry && !pastReceipt ? 'Refresh status' : verifiedTerminal && !pastReceipt ? next : 'Back to Fely');
  if (get().activeOrder) {
    setMainAction(get().activeOrder.terminal && !get().activeOrder.unverifiedRestore ? 'View receipt' : 'View active transfer', 'track', 'history');
  }
  renderElapsed();
}

function finish() {
  if (executing) return;
  const order = get().activeOrder;
  if (!pastReceipt && order?.retry && !order.simulated) {
    return retryTracking(order);
  }
  if (pastReceipt && order) return setScreen('tracker');
  if (!pastReceipt && order?.terminal && !order.unverifiedRestore) {
    history = [order, ...history].slice(0, 25);
    state.setTxState({ activeOrder: null, approvalTxHash: null, openTxHash: null, txPhase: 'IDLE' });
    persistOrders();
    if (order.simulated) state.setChainId(get().originChainId);
    // Returning to a draft always gets a new quote. Keep the raw recipient,
    // including any validation error, in this wallet session only.
    stopQuotes();
    quotePaused = false;
    if (!draftEdited) {
      state.setRecipientInput('');
      $('recipientBox').hidden = true;
      $('recipientBtn').setAttribute('aria-expanded', 'false');
      $('quoteBox').open = false;
    }
    state.setTypedAmount(draftEdited ? get().typedAmount : '', route().pay.decimals);
    draftEdited = false;
    message = '';
  }
  setScreen('compose');
  handleExpiry();
}

function populateLookupOrigins() {
  const sel = $('lookupOriginSel');
  if (!sel) return;
  const chains = Object.values(ACTIVE_CHAINS).filter(c => isNonZeroAddress(ACTIVE_BRIDGES[c.chainId]));
  if (sel.childElementCount === chains.length) return;
  sel.replaceChildren();
  for (const c of chains) {
    const opt = document.createElement('option');
    opt.value = String(c.chainId);
    opt.textContent = c.name;
    sel.append(opt);
  }
}

function canAdoptLookup(active, rawId, from, origSnap) {
  if (!active || active.terminal || active.simulated || active.orderId || !origSnap?.origin) return false;
  // [W13-7] Bind adoption strictly to the exact simulated expectedOrderId — NEVER adopt a twin/different orderId!
  if (!isBytes32(active.expectedOrderId) || !same(rawId, active.expectedOrderId)) return false;
  const o = origSnap.origin;
  return (
    active.from?.chainId === from.chainId &&
    same(o.sender, active.account) &&
    same(o.originToken, active.pay?.address) &&
    BigInt(o.originAmount) === BigInt(active.q?.originAmount ?? 0n) &&
    Number(o.destEid) === Number(active.to?.eid) &&
    Number(o.refundAfter) === Number(active.q?.refundAfter)
  );
}

async function lookupOrderById() {
  if (isPreview() || executing) return;
  const rawId = $('lookupOrderIdInput')?.value?.trim() || '';
  if (!isBytes32(rawId)) {
    return note('lookupOrderError', 'Enter a full 64-hex intent ID starting with 0x.');
  }
  const origChainId = Number($('lookupOriginSel')?.value);
  const from = CHAIN_BY_ID[origChainId];
  if (!from || !isNonZeroAddress(ACTIVE_BRIDGES[from.chainId])) {
    return note('lookupOrderError', 'Select a supported origin network.');
  }
  // Preserve the full receipt and any pending wallet action for a known intent.
  const current = get().activeOrder;
  if (same(current?.orderId, rawId) && current.from.chainId === from.chainId) {
    closeDialog();
    setScreen('tracker');
    if (!current.terminal || current.unverifiedRestore) await retryTracking(current);
    return;
  }
  // [W10-2 / W12-3] Never overwrite an already-confirmed active transfer with a different intent,
  // while still allowing an unconfirmed/sped-up transfer (no orderId yet) to adopt its matching on-chain ID!
  if (current && !current.terminal && !current.simulated && current.orderId) {
    return note('lookupOrderError', 'Finish or track your active transfer first before looking up another intent.');
  }
  const origRpcUrl = ACTIVE_READ_RPCS[from.chainId];
  if (!origRpcUrl) {
    return note('lookupOrderError', `No pinned RPC available for ${from.name}.`);
  }
  note('lookupOrderError');
  const btn = $('lookupOrderBtn');
  if (btn) btn.disabled = true;
  const epoch = sessionEpoch;
  const seq = ++lookupSeq;
  try {
    const sig = AbortSignal.timeout(8000);
    const origSnap = await fetchOrderStatusOnChain({
      orderId: rawId,
      originBridge: ACTIVE_BRIDGES[from.chainId],
      originRpcCall: async ({ to: address, data }) => {
        if (normalizeChainId(await jsonRpcRead(origRpcUrl, 'eth_chainId', [], sig)) !== from.chainId) {
          throw new Error(`Unexpected ${from.name} network.`);
        }
        return jsonRpcRead(origRpcUrl, 'eth_call', [{ to: address, data }, 'latest'], sig);
      },
      originBlockTimestamp: async () => {
        try {
          const blk = await jsonRpcRead(origRpcUrl, 'eth_getBlockByNumber', ['latest', false], sig);
          const ts = blk?.timestamp ? Number(BigInt(blk.timestamp)) : null;
          return Number.isFinite(ts) && ts > 0 ? ts : null;
        } catch { return null; }
      },
    });
    if (epoch !== sessionEpoch || seq !== lookupSeq || executing) return;
    if (!origSnap?.origin || origSnap.origin.status === 'NONE') {
      return note('lookupOrderError', `Intent not found on ${from.name}. Check the network or ID.`);
    }
    // [W12-3 / W12-6] Re-check activeOrder after async RPC read: if a live transfer exists, only adopt if on-chain fields match!
    const liveNow = get().activeOrder;
    const adopting = Boolean(liveNow && !liveNow.terminal && !liveNow.simulated);
    if (adopting && !canAdoptLookup(liveNow, rawId, from, origSnap)) {
      return note('lookupOrderError', 'Finish or track your active transfer first before looking up another intent.');
    }
    const to = Object.values(ACTIVE_CHAINS).find(c => c.eid === Number(origSnap.origin.destEid));
    if (!to || !pinned(from, to)) {
      return note('lookupOrderError', 'Destination chain for this intent is not configured here.');
    }
    const pay = byAddress(from, origSnap.origin.originToken);
    if (!pay) return note('lookupOrderError', 'The deposit token for this intent is not configured here.');
    const originAmount = BigInt(origSnap.origin.originAmount);
    const refundAfter = Number(origSnap.origin.refundAfter);
    const fillDeadline = adopting ? liveNow.q.fillDeadline : Math.max(1, refundAfter - MIN_REFUND_DELAY_SECS);
    const qObj = adopting
      ? liveNow.q
      : {
          ok: false, originChainId: from.chainId, destChainId: to.chainId,
          originEid: from.eid, destEid: to.eid, originBridge: ACTIVE_BRIDGES[from.chainId], destBridge: ACTIVE_BRIDGES[to.chainId],
          originToken: pay.address, originAmount, fillDeadline, refundAfter,
        };

    const destRpcUrl = ACTIVE_READ_RPCS[to.chainId];
    let fullSnap = origSnap;
    if (destRpcUrl) {
      try {
        fullSnap = await fetchOrderStatusOnChain({
          orderId: rawId,
          originBridge: ACTIVE_BRIDGES[from.chainId],
          destBridge: ACTIVE_BRIDGES[to.chainId],
          originRpcCall: async ({ to: address, data }) => jsonRpcRead(origRpcUrl, 'eth_call', [{ to: address, data }, 'latest'], sig),
          destRpcCall: async ({ to: address, data }) => {
            if (normalizeChainId(await jsonRpcRead(destRpcUrl, 'eth_chainId', [], sig)) !== to.chainId) {
              throw new Error(`Unexpected ${to.name} network.`);
            }
            return jsonRpcRead(destRpcUrl, 'eth_call', [{ to: address, data }, 'latest'], sig);
          },
          originBlockTimestampSec: origSnap.originBlockTimestampSec,
          fillDeadline,
        });
      } catch {}
    }
    // [W12-6] Guard again after second RPC read in case a transfer started while lookup was in flight!
    if (epoch !== sessionEpoch || seq !== lookupSeq || executing) return;
    const latestActive = get().activeOrder;
    const adoptingNow = Boolean(latestActive && !latestActive.terminal && !latestActive.simulated);
    if (adoptingNow && !canAdoptLookup(latestActive, rawId, from, origSnap)) {
      return note('lookupOrderError', 'Finish or track your active transfer first before looking up another intent.');
    }

    const lookedUp = adoptingNow
      ? {
          ...latestActive,
          orderId: rawId,
          opened: true,
          approved: true,
          pendingHash: null,
          missingTx: null,
          recoveryStep: null,
          promptOpen: false,
          retry: false,
          unverifiedRestore: false,
          verifiedAt: Date.now(),
          delivered: Boolean(fullSnap.dest?.filled || fullSnap.phase === 'SETTLED'),
          terminal: Boolean(fullSnap.terminal),
          ended: fullSnap.terminal ? Date.now() : null,
          phase: fullSnap.phase,
          snap: fullSnap,
          issue: '',
        }
      : {
          account: origSnap.origin.sender,
          recipient: null,
          from, to, pay, receive: null,
          simulated: false,
          lookupOnly: true,
          orderId: rawId,
          started: Date.now(),
          ended: fullSnap.terminal ? Date.now() : null,
          openedAtSec: null,
          approved: true,
          opened: true,
          delivered: Boolean(fullSnap.dest?.filled || fullSnap.phase === 'SETTLED'),
          terminal: Boolean(fullSnap.terminal),
          phase: fullSnap.phase,
          q: Object.freeze(qObj),
          snap: fullSnap,
          issue: !same(origSnap.origin.sender, get().account || '') && fullSnap.refundable
            ? `Connect opening wallet ${short(origSnap.origin.sender)} to claim refund.`
            : null,
        };
    // [W10-2] Archive any completed active order before showing the looked-up receipt, and never overwrite
    // the connected wallet's storage with a foreign-account lookup.
    const prevActive = get().activeOrder;
    if (!adoptingNow && prevActive && prevActive.terminal && !prevActive.simulated) {
      history = [prevActive, ...history].slice(0, 25);
    }
    state.setTxState({
      activeOrder: lookedUp,
      txPhase: lookedUp.terminal ? 'IDLE' : 'TRACKING',
      openTxHash: lookedUp.openIntent || null,
      approvalTxHash: lookedUp.approve || null,
      lastError: null,
    });
    persistOrders();
    closeDialog();
    setScreen('tracker');
    logGuard(`${adoptingNow ? 'Adopted' : 'Loaded'} intent ${short(rawId)} on-chain (${fullSnap.phase}).`);
    if (!lookedUp.terminal && get().account) startLiveOrderPolling(get().activeOrder, epoch);
  } catch (error) {
    note('lookupOrderError', error?.message || 'Could not look up intent on-chain.');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function renderHistory() {
  const list = $('historyList');
  const lookupBox = $('intentLookup');
  if (lookupBox) {
    lookupBox.hidden = isPreview();
    if (!lookupBox.hidden) populateLookupOrigins();
  }
  $('tryRefund').hidden = !reviewerMode || executing || Boolean(openOrder());
  const records = [get().activeOrder, ...history].filter(Boolean);
  // Only the active row changes while the dialog is open. Preserve focus on
  // the selected receipt and release the other actions when execution ends.
  if ($('activity').open && list.childElementCount === records.length) {
    if (get().activeOrder) {
      const label = list.firstElementChild.querySelector('.end').firstChild;
      const status = orderLabel(get().activeOrder);
      if (label.nodeValue !== status) label.nodeValue = status;
    }
    for (const [i, o] of records.entries()) {
      const disabled = executing && o !== get().activeOrder;
      if (list.children[i].disabled !== disabled) list.children[i].disabled = disabled;
    }
    return;
  }
  $('emptyActivity').hidden = records.length > 0;
  $('activityHint').textContent = records.length ? 'Active and past intents for this wallet session.' : 'No transfers yet in this wallet session.';
  list.replaceChildren();
  for (const o of records) {
    const active = o === get().activeOrder;
    const item = button('', () => {
      if (executing && !active) return;
      closeDialog();
      setScreen('tracker', active ? null : o);
    });
    item.disabled = executing && !active;
    const deposit = `${displayAmount(o.q.originAmount, o.pay).text} ${o.pay.symbol}`;
    const pair = node('span', 'ticker', o.lookupOnly ? deposit : `${deposit} → ${o.receive.symbol}`);
    pair.append(node('small', '', `${o.from.name} → ${o.to.name}`));
    const status = node('span', 'end', orderLabel(o));
    status.append(node('small', '', new Date(o.started).toLocaleTimeString([], { hour12: false })));
    item.append(coin(o.pay, o.from), pair, status, icon('right'));
    list.append(item);
  }
}

function renderCalldata() {
  const box = $('calldata');
  box.replaceChildren();
  const o = screen === 'tracker' ? selectedOrder() : null;
  try {
    const plan = o ? o.plan : review?.plan ||
      (isPreview() && !$('evmView').hidden && checkSend().ok ? makePlan(get().quote, 0n, 0n) : null);
    if (plan) {
      if (isPreview() && !o && !review) box.append(node('p', '', 'Preview only. The final nonce is generated at review.'));
      for (const step of plan.steps) box.append(node('p', '', step.label), node('code', '', step.data));
    }
    if (o?.snap?.refundable) {
      const tx = buildRefundTx({ originBridge: pin(o.from), orderId: o.orderId,
        originChainId: o.from.chainId, currentChainId: get().chainId });
      box.append(node('p', '', 'Refund'), node('code', '', tx.data));
    }
  } catch { box.replaceChildren(); }
  if (!box.children.length) box.append(node('p', '', o?.example
    ? 'Refund calldata becomes available when the escrow unlocks.'
    : 'Connect and review a valid transfer to inspect its transaction plan.'));
}

// --- Bindings ----------------------------------------------------------------------------------
routeMark.addEventListener('animationend', event => {
  if (event.animationName === 'route-arrival') routeMark.classList.remove('arriving');
});
for (const close of document.querySelectorAll('[data-close]')) close.addEventListener('click', closeDialog);
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
}

$('connectBtn').addEventListener('click', () => {
  if (!get().account) return connectWallet();
  setText('walletTitle', 'Wallet');
  $('walletAddress').hidden = false;
  $('disconnectBtn').hidden = false;
  $('walletAddress').textContent = get().account;
  $('walletDetails').replaceChildren(
    row('Network', CHAIN_BY_ID[get().chainId]?.name || 'Unsupported network'),
    row('Wallet', isPreview() ? 'Simulator ' + (walletIndex ? 'B' : 'A') : (boundWalletName || 'Connected wallet')),
  );
  openDialog('walletDialog');
});
$('disconnectBtn').addEventListener('click', disconnect);
$('activityBtn').addEventListener('click', () => { renderHistory(); openDialog('activity'); });
$('originPicker').addEventListener('click', () => openPicker('origin'));
$('destPicker').addEventListener('click', () => openPicker('dest'));
$('picker').addEventListener('close', () => {
  if ($('picker').open) return;
  pickerOptions = [];
  $('assetList').replaceChildren();
});
$('searchInput').addEventListener('input', renderChoices);
$('searchInput').addEventListener('keydown', event => {
  if (event.isComposing) return;
  const list = $('assetList');
  if (event.key === 'ArrowDown' && list.querySelector('button')) {
    event.preventDefault();
    list.firstElementChild.focus();
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    if (!event.repeat && event.target.value.trim() && list.childElementCount === 1) {
      list.querySelector('button')?.click();
    }
  }
  // Close the picker in one keystroke even if the search field has text.
  if (event.key === 'Escape') {
    event.preventDefault();
    closeDialog();
  }
});
$('resetSearch').addEventListener('click', () => {
  if (!$('resetSearch').hasAttribute('data-keep-query')) $('searchInput').value = '';
  filter = '';
  renderChoices();
  $('searchInput').focus({ preventScroll: true });
});
$('assetList').addEventListener('keydown', event => {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  const row = event.target.closest('button');
  if (!row) return;
  event.preventDefault();
  if (event.key === 'ArrowDown') row.nextElementSibling?.focus();
  else if (row.previousElementSibling) row.previousElementSibling.focus();
  else if (!$('searchBox').hidden) $('searchInput').focus();
});
$('flipBtn').addEventListener('click', flip);
$('amountInput').addEventListener('input', () => setAmount($('amountInput').value));
for (const preset of presets) {
  preset.button.addEventListener('click', () => choosePreset(preset));
}
$('maxBtn').addEventListener('click', () => {
  const { from, pay } = route();
  const available = balanceOf(from, pay);
  if (available) setAmount(units(available, pay), 'max');
});
$('recipientBtn').addEventListener('click', () => showRecipient($('recipientBox').hidden));
$('precisionBtn').addEventListener('click', () => {
  const expand = $('exactValues').hidden;
  $('exactValues').hidden = !expand;
  $('precisionBtn').setAttribute('aria-expanded', String(expand));
});
$('recipientInput').addEventListener('input', () => {
  if (get().activeOrder) draftEdited = true;
  state.setRecipientInput($('recipientInput').value);
  renderActions();
});
$('clearRecipientBtn').addEventListener('click', () => {
  if (get().activeOrder) draftEdited = true;
  state.setRecipientInput('');
  showRecipient(false);
});
$('refreshQuoteBtn').addEventListener('click', () => { message = ''; requestQuote(); });
$('primaryCta').addEventListener('click', () => {
  if (executing || connecting || screen !== 'compose') return;
  switch ($('primaryCta').dataset.action) {
    case 'connect': return connectWallet();
    case 'network': return switchNetwork();
    case 'refresh': message = ''; return requestQuote();
    case 'track': return setScreen('tracker');
    case 'review': return startReview();
  }
});
function leaveReview(action) {
  if (executing || !review) return;
  const editAmount = action === 'edit';
  review = null;
  setScreen('compose', null, editAmount);
  if (!editAmount || !remaining(get().quote)) requestQuote();
}
$('editBtn').addEventListener('click', () => leaveReview('edit'));
$('confirmBtn').addEventListener('click', () => {
  if (!review) return;
  if ($('confirmBtn').dataset.stale === 'true' || !remaining(review.q) || !checkSend(review.q).ok) {
    return leaveReview('refresh');
  }
  runBridgeExecution();
});
$('finishBtn').addEventListener('click', finish);
$('refundBtn').addEventListener('click', refund);
if (!reviewerMode) {
  $('recoverBtn').addEventListener('click', recoverTransaction);
  $('dismissRecoveryBtn')?.addEventListener('click', dismissUnconfirmedRecovery);
  $('recoveryHash').addEventListener('input', () => note('recoveryError'));
}

function showXrpl(show) {
  if ($('evmView').hidden === show) return;
  $('evmTab').setAttribute('aria-pressed', String(!show));
  $('xrplTab').setAttribute('aria-pressed', String(show));
  $('evmView').hidden = show;
  $('xrplView').hidden = !show;
  if (show) {
    $('evmView').classList.add('returning');
    stopQuotes();
    scheduleTick(0);
    document.querySelector('.path-preview > .icon')?.replaceWith(routeArtwork());
  } else {
    renderActions();
    handleExpiry();
  }
}
$('evmTab').addEventListener('click', () => showXrpl(false));
$('xrplTab').addEventListener('click', () => showXrpl(true));
$('backToEvm').addEventListener('click', () => {
  showXrpl(false);
  $('evmTab').focus();
});

$('tryRefund').addEventListener('click', previewRefund);
$('lookupOrderBtn')?.addEventListener('click', lookupOrderById);
$('lookupOrderIdInput')?.addEventListener('input', () => note('lookupOrderError'));
if (typeof globalThis.addEventListener === 'function') {
  // [W14-4] On clean tab close / reload while a wallet prompt is open, drop promptOpen so other open tabs
  // immediately gain recovery visibility (still gated by full on-chain verification!).
  const releasePromptOnUnload = () => {
    stopPromptTimers();
    const cur = get().activeOrder;
    if (cur && cur.promptOpen && !cur.simulated && !cur.orderId) {
      persistOrderForAccount(cur.account, { ...cur, promptOpen: false }, null, history);
    }
  };
  globalThis.addEventListener('pagehide', releasePromptOnUnload);
  globalThis.addEventListener('beforeunload', releasePromptOnUnload);

  globalThis.addEventListener('storage', event => {
    const key = orderStorageKey();
    if (!key || event.key !== key || executing) return;
    try {
      const curActive = get().activeOrder;
      // [W14-4] Handle storage.removeItem(key) (`event.newValue === null`): when another tab verified a safe clear
      // and removed the key, clear a matching non-confirmed prompt/pre-open order here instead of deadlocking!
      if (!event.newValue) {
        clearTimeout(remotePromptWatchTimer);
        remotePromptWatchTimer = null;
        history = [];
        if (curActive && !curActive.simulated && !curActive.orderId && !isBytes32(curActive.openIntent)) {
          state.setTxState({ activeOrder: null, txPhase: 'IDLE', openTxHash: null, approvalTxHash: null, lastError: null });
          if (screen === 'tracker') setScreen('compose');
        }
        render();
        return;
      }
      const incoming = JSON.parse(event.newValue);
      const local = serializePersistedOrders({ activeOrder: curActive, history, account: get().account });
      const merged = mergePersistedOrders(local, incoming);
      const restored = deserializePersistedOrders(merged, { account: get().account, chains: ACTIVE_CHAINS, bridges: ACTIVE_BRIDGES });
      history = restored.history;
      if (restored.activeOrder && !restored.activeOrder.terminal) {
        const progressed =
          !curActive ||
          (!curActive.orderId && Boolean(restored.activeOrder.orderId)) ||
          (!curActive.openIntent && Boolean(restored.activeOrder.openIntent)) ||
          (!curActive.missingTx && Boolean(restored.activeOrder.missingTx)) ||
          (Boolean(curActive.promptOpen) && !restored.activeOrder.promptOpen) ||
          (curActive.localId && restored.activeOrder.localId && curActive.localId !== restored.activeOrder.localId);
        if (restored.activeOrder.promptOpen) {
          watchRemotePromptLiveness(restored.activeOrder.localId);
        } else {
          clearTimeout(remotePromptWatchTimer);
          remotePromptWatchTimer = null;
        }
        if (progressed) {
          const needsRetry = !restored.activeOrder.orderId && !restored.activeOrder.missingTx;
          state.setTxState({
            activeOrder: needsRetry ? { ...restored.activeOrder, retry: true } : restored.activeOrder,
            txPhase: 'TRACKING',
            openTxHash: restored.activeOrder.openIntent || null,
          });
          if (restored.activeOrder.orderId && pinned(restored.activeOrder.from, restored.activeOrder.to)) {
            startLiveOrderPolling(get().activeOrder, sessionEpoch);
          }
        }
      } else if (!restored.activeOrder) {
        clearTimeout(remotePromptWatchTimer);
        remotePromptWatchTimer = null;
        if (curActive && !curActive.simulated && !curActive.orderId && !isBytes32(curActive.openIntent)) {
          state.setTxState({ activeOrder: null, txPhase: 'IDLE', openTxHash: null, approvalTxHash: null, lastError: null });
          if (screen === 'tracker') setScreen('compose');
        }
      } else if (restored.activeOrder.terminal && curActive && same(curActive.orderId, restored.activeOrder.orderId)) {
        clearTimeout(remotePromptWatchTimer);
        remotePromptWatchTimer = null;
        state.setTxState({ activeOrder: restored.activeOrder, txPhase: 'IDLE' });
      }
      render();
    } catch {}
  });
}
if (hasInspector) bindInspector();

function bindInspector() {
  $('inspectorBtn').addEventListener('click', () => {
    render();
    renderCalldata();
    openDialog('inspector');
  });
  $('quoteModeSel').addEventListener('change', () => {
    if (executing || openOrder()) return;
    mode = $('quoteModeSel').value === 'live' ? 'live' : 'sim';
    disconnect();
    if (!isPreview()) ensurePhase0LiveRoute();
    note('apiMessage');
    render();
    openDialog('inspector');
  });
  $('applyApiBtn').addEventListener('click', () => {
    if (executing || openOrder() || isPreview()) return;
    try {
      const url = new URL($('apiBaseInput').value.trim());
      const local = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
      const approvedApiOrigin = new URL(ACTIVE_API_BASE).origin;
      if (url.username || url.password || url.search || url.hash ||
          (!local && url.origin !== approvedApiOrigin && url.origin !== location.origin)) {
        throw new Error('Untrusted endpoint');
      }
      apiBase = url.origin + url.pathname.replace(/\/+$/, '');
      $('apiBaseInput').value = apiBase;
      stopQuotes();
      state.setRoute();
      note('apiMessage', 'API URL applied.');
      logGuard('Solver API URL updated.');
      requestQuote();
      render();
    } catch {
      note('apiMessage', 'Use a local HTTP solver or the approved Felynx endpoint.');
      logGuard('Rejected solver API URL.', 'guard');
    }
  });
  $('switchWalletBtn').addEventListener('click', () => {
    if (!isPreview()) return;
    walletIndex = 1 - walletIndex;
    resetSession(DEMO_WALLETS[walletIndex], get().chainId, 'Preview wallet changed. Session cleared.');
  });
  $('switchNetBtn').addEventListener('click', () => {
    if (!isPreview()) return;
    const s = get();
    resetSession(s.account, s.chainId === s.originChainId ? s.destChainId : s.originChainId, 'Preview network changed. Session cleared.');
  });
  $('ageQuoteBtn').addEventListener('click', () => {
    if (!isPreview() || !get().quote || executing || screen !== 'compose') return;
    stopQuotes();
    quotePaused = true;
    state.setQuote({ ...get().quote, quotedAt: Date.now() - DEFAULT_MAX_QUOTE_AGE_MS - 1 });
    logGuard('Simulated expired quote. Manual refresh required.', 'guard');
    closeDialog();
    render();
  });
  $('refundDemoBtn').addEventListener('click', previewRefund);
  $('clearLogBtn').addEventListener('click', () => $('guardLog').replaceChildren());
}

setText('baseline', routeBaseline(defaultRemote));
setText('comparisonNote', testnetMode
  ? `Live testnet on Coston2 (114) ↔ Arbitrum Sepolia (421614) using verified FelynxIntentBridge (${short(PINNED_TESTNET_BRIDGES[114])} ↔ ${short(PINNED_TESTNET_BRIDGES[421614])}) and LayerZero V2 settlement.`
  : 'Fill time starts after opening. Baseline compares typical LayerZero USD₮0 OFT (~9m Arbitrum, ~18m Ethereum) and multi-hop bridge times (~12m Base). Actual times vary.');
// Preserve early edits, including an empty input or invalid punctuation,
// while the two modules were still loading on a slower connection.
const initialAmount = $('amountInput');
previewExample = isPreview() && initialAmount.value === initialAmount.defaultValue ? '500.00' : null;
// [W-1] Passive non-prompting reconnect on reload in live mode so an already-authorized wallet
// immediately restores its open transfer and Refund button after a page refresh!
async function tryAutoReconnect() {
  if (isPreview() || connecting || executing || get().account) return;
  const wallets = availableWallets();
  for (const w of wallets) {
    try {
      const accounts = await w.provider.request({ method: 'eth_accounts' });
      if (!isNonZeroAddress(accounts?.[0])) continue;
      const chain = await w.provider.request({ method: 'eth_chainId' });
      if (get().account) return;
      detachProvider();
      boundProvider = w.provider;
      boundWalletName = w.name || 'Connected wallet';
      w.provider.on('accountsChanged', accountsChanged);
      w.provider.on('chainChanged', chainChanged);
      w.provider.on('disconnect', disconnect);
      resetSession(accounts, chain, `Reconnected (${boundWalletName}).`);
      if (get().account) restoreOrders(get().account, sessionEpoch);
      return;
    } catch {}
  }
}

state.setTypedAmount(initialAmount.value);
requestQuote().then(() => {
  for (const element of document.querySelectorAll('[data-pending]')) {
    element.inert = false;
    element.removeAttribute('data-pending');
  }
  if (!isPreview()) setTimeout(tryAutoReconnect, 150);
});
// The decorative background never blocks the first quote.
requestAnimationFrame(drawContours);
function tick() {
  if (document.hidden) return scheduleTick(0);
  if (screen === 'tracker') {
    if (!selectedOrder()?.terminal) renderElapsed();
  } else handleExpiry();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearTimeout(quoteDebounce);
    quoteDebounce = null;
  }
  syncPreviewUnlock();
  tick();
});
