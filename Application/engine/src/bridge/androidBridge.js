/**
 * =========================================================================================
 * StructureWorld - Native Android Bridge Abstraction
 * 
 * Developer: Manish aka Max
 * Provides async access to the private main-document Android message channel.
 * =========================================================================================
 */

import './nativeChannel.js';

export const isNativeAvailable = () => {
  return typeof window.AndroidNative !== 'undefined' && window.AndroidNative !== null;
};

export async function getNativeTutorialPlayerBaseUrl() {
  if (isNativeAvailable() && typeof window.AndroidNative.getTutorialPlayerBaseUrl === 'function') {
    return await window.AndroidNative.getTutorialPlayerBaseUrl();
  }
  return null;
}

export async function setNativeOrientation(mode) {
  if (isNativeAvailable() && typeof window.AndroidNative.setOrientation === 'function') {
    try { await window.AndroidNative.setOrientation(mode); } catch (error) { console.warn('Android orientation update failed:', error); }
  }
}

export async function openExternalUrl(url) {
  if (isNativeAvailable() && typeof window.AndroidNative.openUrl === 'function') {
    await window.AndroidNative.openUrl(url);
  } else {
    window.open(url, '_blank');
  }
}

export async function openNativeFolderPicker() {
  if (isNativeAvailable() && typeof window.AndroidNative.openFolderPicker === 'function') {
    await window.AndroidNative.openFolderPicker();
    return true;
  }
  return false;
}

export async function getNativeTempFileList() {
  if (isNativeAvailable() && typeof window.AndroidNative.getTempWorldFileList === 'function') {
    let result;
    try {
      const raw = await window.AndroidNative.getTempWorldFileList();
      result = JSON.parse(raw);
    } catch (e) {
      throw new Error('The selected world files could not be listed. Please select the folder again.');
    }
    if (result?.error) throw new Error(result.error);
    return Array.isArray(result) ? result : [];
  }
  return [];
}

export async function getNativeTempFileBase64(relativePath) {
  if (isNativeAvailable() && typeof window.AndroidNative.getTempWorldFileBase64 === 'function') {
    return window.AndroidNative.getTempWorldFileBase64(relativePath);
  }
  return '';
}

export async function saveStructureNative(filename, base64Data) {
  if (isNativeAvailable()) {
    if (typeof window.AndroidNative.saveStructureToDownloads === 'function') {
      return await window.AndroidNative.saveStructureToDownloads(filename, base64Data);
    }
    if (typeof window.AndroidNative.saveStructureFile === 'function') {
      return await window.AndroidNative.saveStructureFile(filename, base64Data);
    }
  }
  return false;
}

export async function getNativeShizukuDetails() {
  if (isNativeAvailable() && typeof window.AndroidNative.getShizukuStatus === 'function') {
    try {
      const raw = await window.AndroidNative.getShizukuStatus();
      return JSON.parse(raw);
    } catch (e) {
      console.warn('Failed parsing Shizuku status:', e);
    }
  }
  return { installed: false, running: false, authorized: false };
}

export async function checkNativeShizukuStatus() {
  if (isNativeAvailable()) {
    if (typeof window.AndroidNative.isShizukuRunning === 'function') {
      return await window.AndroidNative.isShizukuRunning();
    }
    if (typeof window.AndroidNative.isShizukuAvailable === 'function') {
      return await window.AndroidNative.isShizukuAvailable();
    }
  }
  return false;
}

export async function isNativeShizukuAuthorized() {
  if (isNativeAvailable() && typeof window.AndroidNative.isShizukuAuthorized === 'function') {
    return await window.AndroidNative.isShizukuAuthorized();
  }
  return false;
}

export async function openNativeShizukuApp() {
  if (isNativeAvailable() && typeof window.AndroidNative.openShizukuApp === 'function') {
    await window.AndroidNative.openShizukuApp();
    return true;
  }
  return false;
}

export async function requestNativeShizukuPermission() {
  if (isNativeAvailable() && typeof window.AndroidNative.requestShizukuPermission === 'function') {
    return await window.AndroidNative.requestShizukuPermission();
  }
  return false;
}

export async function syncNativeShizukuWorlds() {
  if (isNativeAvailable()) {
    let raw = null;
    if (typeof window.AndroidNative.syncDetectedWorldsWithShizuku === 'function') {
      raw = await window.AndroidNative.syncDetectedWorldsWithShizuku();
    } else if (typeof window.AndroidNative.syncShizukuWorlds === 'function') {
      raw = await window.AndroidNative.syncShizukuWorlds();
    }
    if (!raw) return { success: false, error: 'NO_RESPONSE', worlds: [] };
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return { success: true, worlds: parsed };
      }
      return parsed;
    } catch (e) {
      console.warn('Failed to parse Shizuku worlds:', e);
      return { success: false, error: 'PARSE_ERROR', worlds: [] };
    }
  }
  return { success: false, error: 'NOT_NATIVE', worlds: [] };
}

export async function prepareNativeShizukuWorld(worldPath) {
  if (isNativeAvailable() && typeof window.AndroidNative.prepareShizukuWorld === 'function') {
    try { return await window.AndroidNative.prepareShizukuWorld(worldPath); }
    catch (error) { console.warn('Android world copy failed:', error); }
  }
  return false;
}

export async function setNativeBackPressIntercepted(intercepted) {
  if (isNativeAvailable() && typeof window.AndroidNative.setBackPressIntercepted === 'function') {
    try { await window.AndroidNative.setBackPressIntercepted(intercepted); } catch (error) { console.warn('Android back state update failed:', error); }
  }
}

