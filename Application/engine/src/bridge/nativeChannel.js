import { MAX_WORLD_BYTES } from '../importer/importLimits.js';

export const TRUSTED_APP_URL = 'file:///android_asset/www/index.html';
const methods = [
  'getTutorialPlayerBaseUrl', 'setOrientation', 'openUrl', 'openFolderPicker',
  'getTempWorldFileList', 'readTempWorldFileChunk', 'cleanupTempWorld',
  'saveStructureFile', 'saveStructureToDownloads', 'getExportedStructuresList',
  'reDownloadStructure', 'getStructureFileBase64', 'deleteStructureFile',
  'getShizukuStatus', 'isShizukuRunning', 'isShizukuAvailable', 'isShizukuAuthorized',
  'requestShizukuPermission', 'openShizukuApp', 'syncDetectedWorldsWithShizuku',
  'syncShizukuWorlds', 'prepareShizukuWorld', 'setBackPressIntercepted',
  'beginExportBanner', 'showExportBanner', 'cancelExportBanner',
  'getAdPrivacyStatus', 'chooseAdAgeGroup', 'showAdPrivacyOptions', 'setBannerPlacements',
  'getCoinStatus', 'setCoinStoreOpen', 'showCoinReward', 'claimFreeCoins', 'beginCoinExport', 'finishCoinExport'
];

export function createNativeChannel(host) {
  if (host !== host.top || host.location.href !== TRUSTED_APP_URL) throw new Error('Native access is restricted to the app main page.');
  let port = null, token = null, sequence = 0, closed = false;
  const pending = new Map();
  let resolveReady, rejectReady;
  const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  ready.catch(() => {});
  const startupTimer = setTimeout(() => {
    rejectReady(new Error('Android connection did not start. Reopen StructureWorld.')); dispose();
  }, 10000);

  host.__structureWorldNativeBootstrap = value => {
    if (closed || port || host.location.href !== TRUSTED_APP_URL || typeof value !== 'string' || value.length < 16 || value.length > 64) return false;
    token = value; return true;
  };

  function receiveConnection(event) {
    // Native postWebMessage targets the main frame and has no Window source.
    // Never trust origin "null": child frames can have that origin too.
    if (closed || port || event.source !== null || event.data !== token || !token || event.ports?.length !== 1 || host.location.href !== TRUSTED_APP_URL) return;
    port = event.ports[0]; token = null; clearTimeout(startupTimer);
    host.removeEventListener('message', receiveConnection);
    delete host.__structureWorldNativeBootstrap;
    port.onmessage = ({ data }) => {
      let message;
      try { message = JSON.parse(data); } catch { return; }
      const task = pending.get(message.id); if (!task) return;
      if (message.error) { pending.delete(message.id); clearTimeout(task.timer); task.reject(new Error(message.error)); return; }
      if (typeof message.chunk === 'string') {
        task.size += message.chunk.length;
        if (task.size > 150 * 1024 * 1024) {
          pending.delete(message.id); clearTimeout(task.timer); task.reject(new Error('Android response exceeds its size limit.')); return;
        }
        task.chunks.push(message.chunk);
        if (!message.done) return;
      }
      pending.delete(message.id); clearTimeout(task.timer);
      task.resolve(task.chunks.length ? task.chunks.join('') : message.result);
    };
    port.start?.(); resolveReady();
  }
  host.addEventListener('message', receiveConnection);

  async function invoke(method, args = []) {
    if (!methods.includes(method)) throw new Error('Unsupported Android operation.');
    if (closed) throw new Error('Android connection closed.');
    await ready;
    if (closed) throw new Error('Android connection closed.');
    if (pending.size >= 64) throw new Error('Android is busy. Try again shortly.');
    const id = ++sequence, data = JSON.stringify({ id, method, args });
    if (data.length > 32 * 1024 * 1024) throw new Error('Android request exceeds its size limit.');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('Android operation timed out. Try again.')); }, 180000);
      pending.set(id, { resolve, reject, timer, chunks: [], size: 0 });
      try { port.postMessage(data); }
      catch (error) { pending.delete(id); clearTimeout(timer); reject(error); }
    });
  }
  function dispose() {
    if (closed) return;
    closed = true; clearTimeout(startupTimer); rejectReady(new Error('Android connection closed.'));
    host.removeEventListener('message', receiveConnection); host.removeEventListener('pagehide', dispose);
    delete host.__structureWorldNativeBootstrap; port?.close();
    for (const task of pending.values()) { clearTimeout(task.timer); task.reject(new Error('Android connection closed.')); }
    pending.clear();
  }
  host.addEventListener('pagehide', dispose);
  return { invoke, dispose };
}

export function createNativeFacade(channel) {
  const facade = Object.fromEntries(methods.map(method => [method, (...args) => channel.invoke(method, args)]));
  facade.getTempWorldFileBase64 = async path => {
    const parts = []; let offset = 0, size = null;
    do {
      const reply = JSON.parse(await channel.invoke('readTempWorldFileChunk', [path, offset]));
      if (reply.error) throw new Error(reply.error);
      if (!Number.isSafeInteger(reply.size) || reply.size < 0 || reply.size > MAX_WORLD_BYTES ||
          (size !== null && reply.size !== size) || !Number.isSafeInteger(reply.nextOffset) ||
          reply.nextOffset < offset || reply.nextOffset > reply.size || reply.nextOffset - offset > 49152 ||
          (!reply.end && reply.nextOffset === offset) || reply.end !== (reply.nextOffset === reply.size) ||
          typeof reply.data !== 'string' || reply.data.length !== 4 * Math.ceil((reply.nextOffset - offset) / 3)) {
        throw new Error('The selected world file changed or returned invalid data.');
      }
      size = reply.size; offset = reply.nextOffset; parts.push(reply.data);
      if (reply.end) return parts.join('');
    } while (offset < size);
    throw new Error('The selected world file could not be read completely.');
  };
  return Object.freeze(facade);
}

if (typeof window !== 'undefined' && window === window.top && window.location.href === TRUSTED_APP_URL &&
    window.navigator.userAgent.includes('StructureWorldNative/1')) {
  // This is a JavaScript facade in the trusted main frame, never an injected Java interface.
  window.AndroidNative = createNativeFacade(createNativeChannel(window));
}
