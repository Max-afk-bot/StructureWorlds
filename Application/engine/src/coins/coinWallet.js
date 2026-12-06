import { ageReady, hasAgeAccess } from '../age/ageAccess.js';
import { getAllExportedStructures } from '../storage/worldStorage.js';
import { newWalletState, validateWalletState, changeExportBalance } from './walletState.js';

const LOCK = 'structureworld-coin-export';
let initialized, listening = false, activeId = '', releaseLock = null, revision = 0;
let snapshot = {balance:null,walletAvailable:false,adState:'blocked',message:'Opening coin storage…',pendingExport:''};
const listeners = new Set();
const bridge = () => typeof window.AndroidNative?.getCoinStatus === 'function' ? window.AndroidNative : null;
export const coinSnapshot = () => snapshot;
export function subscribeCoins(listener) { listeners.add(listener); listener(snapshot); return () => listeners.delete(listener); }
function publish(value) { snapshot = value; for (const listener of listeners) listener(value); }

async function browserWallet(action = null, id = '', saved = false) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('structureworld-coins', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('wallet');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction('wallet', 'readwrite'), store = tx.objectStore('wallet');
      let state, failure;
      const read = store.get('balance');
      read.onsuccess = () => {
        try {
          state = read.result === undefined ? newWalletState() : validateWalletState(read.result);
          if (action) state = changeExportBalance(state, action, id, saved);
          store.put(state, 'balance');
        } catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => { db.close(); resolve(state); };
      tx.onabort = () => { db.close(); reject(failure || tx.error || new Error('Could not save coins.')); };
    };
  });
}
async function acquireBrowserLock() {
  if (!navigator.locks) throw new Error('Coin exports require the Android app or a browser with Web Locks support.');
  return new Promise((resolve, reject) => {
    navigator.locks.request(LOCK, {ifAvailable:true}, lock => {
      if (!lock) { reject(new Error('Another export is finishing. Try again shortly.')); return; }
      return new Promise(release => resolve(release));
    }).catch(reject);
  });
}
function browserStatus(state) {
  return {balance:state.balance,pendingExport:state.pending,pendingSaved:state.saved,walletAvailable:true,
    adState:'browser',message:'Rewarded ads are available in the Android app.',reward:10,exportCost:5};
}
function parseStatus(raw) {
  const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!value || !Number.isInteger(value.balance) || value.balance < 0 || value.balance > 1_000_000_000
      || typeof value.pendingExport !== 'string' || typeof value.walletAvailable !== 'boolean') {
    throw new Error('Coin storage returned an invalid balance.');
  }
  return value;
}
async function readStatus() { return bridge() ? parseStatus(await bridge().getCoinStatus()) : browserStatus(await browserWallet()); }
async function finish(id, saved) {
  if (bridge()) await bridge().finishCoinExport(id, !!saved);
  else await browserWallet('finish', id, !!saved);
}

export async function refreshCoins() {
  await ageReady;
  if (!hasAgeAccess()) return snapshot;
  const request = ++revision;
  try {
    let value = await readStatus();
    if (value.pendingExport && value.pendingExport !== activeId && !value.exportSaving) {
      let release;
      try {
        if (!bridge()) release = await acquireBrowserLock();
        const structures = value.pendingSaved ? [] : await getAllExportedStructures();
        await finish(value.pendingExport, value.pendingSaved || structures.some(item => item.coinExportId === value.pendingExport));
        value = await readStatus();
      } finally { release?.(); }
    }
    if (request === revision) publish(value);
    return value;
  } catch (error) {
    if (request === revision) publish({...snapshot,walletAvailable:false,adState:'error',message:error.message});
    throw error;
  }
}
export function initCoins() {
  if (!listening) {
    listening = true;
    window.addEventListener('coinstoreupdated', () => { refreshCoins().catch(() => {}); });
    window.addEventListener('ageaccessupdated', event => { if (event.detail?.allowed) refreshCoins().catch(() => {}); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshCoins().catch(() => {}); });
  }
  if (!initialized) {
    initialized = refreshCoins();
    initialized.catch(() => { initialized = null; });
  }
  return initialized;
}
export async function setCoinStoreOpen(open) {
  await ageReady;
  if (bridge()) await bridge().setCoinStoreOpen(open);
  if (open) await refreshCoins();
}
export async function requestCoinReward() {
  if (!hasAgeAccess()) throw new Error('StructureWorld requires age 13 or above.');
  if (!bridge()) throw new Error('Rewarded ads are available in the Android app.');
  await bridge().showCoinReward(crypto.randomUUID());
  await refreshCoins();
}
export async function claimFreeCoins() {
  await initCoins();
  if (!hasAgeAccess()) throw new Error('StructureWorld requires age 13 or above.');
  if (bridge()) await bridge().claimFreeCoins();
  else await browserWallet('free');
  await refreshCoins();
}
export async function beginCoinExport() {
  await initCoins();
  if (!hasAgeAccess()) throw new Error('StructureWorld requires age 13 or above.');
  if (activeId) throw new Error('Another export is finishing.');
  await refreshCoins();
  if (!snapshot.walletAvailable) throw new Error(snapshot.message || 'Coin storage is unavailable.');
  if (snapshot.balance < 5) {
    const error = new Error('You need 5 coins to export. Claim 10 free coins to continue.');
    error.code = 'INSUFFICIENT_COINS'; throw error;
  }
  const id = crypto.randomUUID(); activeId = id;
  try {
    if (bridge()) await bridge().beginCoinExport(id);
    else { releaseLock = await acquireBrowserLock(); await browserWallet('begin', id); }
    await refreshCoins();
  } catch (error) {
    activeId = ''; releaseLock?.(); releaseLock = null;
    if (/need 5 coins/.test(error.message)) error.code = 'INSUFFICIENT_COINS';
    throw error;
  }
  let settled = false;
  return { id, async finish(saved) {
    if (settled) return;
    try { await finish(id, !!saved); settled = true; }
    finally {
      activeId = ''; releaseLock?.(); releaseLock = null;
      await refreshCoins();
    }
  } };
}
