/**
 * =========================================================================================
 * StructureWorld - 3D Minecraft Bedrock World & Structure Exporter
 * 
 * Developer: Manish aka Max
 * Copyright (c) 2026 Manish aka Max. All Rights Reserved.
 * 
 * PROPRIETARY SOURCE CODE NOTICE:
 * This software and its underlying source code, algorithms, logic, architecture, and
 * assets are the exclusive intellectual property of Developer Manish aka Max.
 * 
 * NO CHANGE RIGHTS / NO REDISTRIBUTION / RESTRICTED ACCESS:
 * No individual, entity, or organization is granted permission or rights to copy, modify,
 * alter, reverse-engineer, decompile, redistribute, publish, sublicense, or reuse any part
 * of this codebase or application without explicit, prior written consent from Developer Manish aka Max.
 * Access to this code is private and protected.
 * 
 * If you have any issue, question, or inquiry related to this software, please contact me directly.
 * Developer: Manish aka Max
 * =========================================================================================
 */

import { 
  setNativeOrientation, 
  setNativeBackPressIntercepted, 
  getNativeShizukuDetails, 
  syncNativeShizukuWorlds, 
  prepareNativeShizukuWorld, 
  isNativeAvailable 
} from './bridge/androidBridge.js';
import { initToastManager, showMinecraftToast, showMinecraftConfirm, closeMinecraftConfirm, isMinecraftConfirmOpen } from './ui/toastManager.js';
import { initNavigationMenu } from './ui/navigationMenu.js';
import { initImportModal } from './ui/importModal.js';
import { initSavedStructuresUI } from './ui/savedStructuresUI.js';
import { initSettingsModal } from './ui/settingsModal.js';
import { initLegalAndTutorialModals } from './ui/legalTutorialModals.js';
import { initDetectedWorldsUI } from './ui/detectedWorldsUI.js';
import { initFirstLaunchSupportModal } from './ui/firstLaunchSupportModal.js';
import { getImportedWorld } from './storage/worldStorage.js';
import { StructureWorldGame } from './game/structureWorldGame.js';
import { evaluateDetectedFolderWorld } from './importer/detectedWorldsValidator.js';
import { initAdPrivacyUI } from './ui/adPrivacyUI.js';
import { initAdPlacements } from './bridge/adPlacements.js';
import { initCoinStore } from './ui/coinStore.js';
import './ui/exportCoinMenu.css';
import { initAgeGate } from './ui/ageGate.js';
import { initLegalInfo } from './ui/legalInfo.js';

console.log('StructureWorld Application Initializing...');

// Set native portrait lock on launch
setNativeOrientation('portrait');

// Shared 3D Game instance
let structureWorldGame = null;
let coinStore = null;
let agePausedEngine = null;

// Initialize Toast & Confirmation Dialog Manager
initToastManager();
initAdPlacements();
const ageGate = initAgeGate({
  onBlocked: () => {
    coinStore?.close();
    const engine = structureWorldGame?.isInGame ? structureWorldGame.engine : null;
    if (engine && !engine.isPaused) { agePausedEngine = engine; engine.pause(); }
    structureWorldGame?.controls?.resetMovement();
  },
  onAllowed: () => {
    if (agePausedEngine && structureWorldGame?.isInGame && structureWorldGame.engine === agePausedEngine)
      agePausedEngine.resume();
    agePausedEngine = null;
  }
});
initAdPrivacyUI();
coinStore = initCoinStore({
  onOpen: () => {
    const game = structureWorldGame;
    const engine = game?.isInGame ? game.engine : null;
    const resume = engine && !engine.isPaused;
    engine?.pause();
    game?.controls?.resetMovement();
    return () => { if (resume && game.isInGame && game.engine === engine) engine.resume(); };
  }
});

// 1. Detected & Imported Worlds UI
const detectedWorldsUI = initDetectedWorldsUI({
  onEnterWorld: async (world) => {
    if (world?.type === 'imported') {
      try { world = await getImportedWorld(world.id); } catch (error) { showMinecraftToast('World unavailable',error.message,'⚠️'); return; }
      if (!world) { showMinecraftToast('World unavailable','The imported world was removed.','⚠️'); return; }
    }
    if (world && world.source === 'shizuku' && world.path) {
      if (!await prepareNativeShizukuWorld(world.path)) { showMinecraftToast('World unavailable','Could not copy the world. Close Minecraft, then retry Shizuku access.','⚠️'); return; }
    }
    if (!structureWorldGame) {
      structureWorldGame = new StructureWorldGame();
      window.structureWorldGame = structureWorldGame;
    }
    await structureWorldGame.enterGame(world, () => {
      console.log('Returned from StructureWorld 3D engine back to world list');
      detectedWorldsUI.loadAndRenderImportedWorlds();
    });
  },
  onOpenGrantAccess: async () => {
    const details = await getNativeShizukuDetails();
    if (details.running && details.authorized) {
      const res = await syncNativeShizukuWorlds();
      if (res && res.success && Array.isArray(res.worlds) && res.worlds.length > 0) {
        detectedWorldsUI.renderDetectedMinecraftWorlds(res.worlds);
        showMinecraftToast('Worlds Loaded', `Loaded ${res.worlds.length} Minecraft world(s)!`, '📂');
        return;
      }
    }
    legalTutorialModals.openGrantAccessModal('instructions');
  }
});

// 2. Saved Structures UI
const savedStructuresUI = initSavedStructuresUI({
  onPreviewStructure: async (structureRecord, onExitCallback) => {
    if (!structureWorldGame) {
      structureWorldGame = new StructureWorldGame();
    }
    await structureWorldGame.enterStructurePreview(structureRecord, () => {
      switchView('structures');
      if (typeof onExitCallback === 'function') onExitCallback();
    });
  }
});

// 3. Import Modal Pipeline
const importModal = initImportModal({
  onWorldImported: async () => {
    await detectedWorldsUI.loadAndRenderImportedWorlds();
  }
});

// 4. Legal & Tutorial Modals
const legalTutorialModals = initLegalAndTutorialModals({
  onShizukuWorldsSynced: async (worlds) => {
    if (Array.isArray(worlds) && worlds.length > 0) {
      detectedWorldsUI.renderDetectedMinecraftWorlds(worlds);
    } else {
      detectedWorldsUI.setDetectedWorldsState('empty');
    }
  }
});

// 5. Settings Modal
const settingsModal = initSettingsModal({
  onOpenGrantAccess: () => {
    legalTutorialModals.openGrantAccessModal();
  },
  onOpenLegalDoc: () => {
    legalTutorialModals.openLegalDocModal();
  }
});

// 6. First-Launch Support & Community Onboarding Modal
const firstLaunchSupportModal = initFirstLaunchSupportModal();
const legalInfo = initLegalInfo({ openPolicy: () => legalTutorialModals.openLegalDocModal() });

// Current Active Page View ('home', 'structures', 'settings', 'tutorials')
let currentView = 'home';

const VIEW_TITLES = {
  home: 'WORLD EDITOR',
  'exported-structures': 'EXPORTED STRUCTURES',
  structures: 'EXPORTED STRUCTURES',
  settings: 'SETTINGS',
  tutorials: 'TUTORIALS'
};

export function switchView(targetView) {
  const normalized = (targetView === 'exported-structures' || targetView === 'structures')
    ? 'structures'
    : targetView;

  currentView = normalized;

  // 1. Toggle visibility of the 4 full-page views inside Box 2
  const viewMap = {
    home: document.getElementById('view-home'),
    structures: document.getElementById('view-structures'),
    settings: document.getElementById('view-settings'),
    tutorials: document.getElementById('view-tutorials')
  };

  Object.entries(viewMap).forEach(([viewKey, elem]) => {
    if (!elem) return;
    if (viewKey === normalized) {
      elem.classList.add('active');
      elem.style.display = 'flex';
    } else {
      elem.classList.remove('active');
      elem.style.display = 'none';
    }
  });

  // 2. Dynamically update Header Title in Box 1
  const headerTitle = document.getElementById('app-header-title');
  if (headerTitle) {
    headerTitle.textContent = VIEW_TITLES[normalized] || 'WORLD EDITOR';
  }

  // 3. Sync Active Item in Navigation Drawer
  if (navigationMenu && navigationMenu.setActiveItem) {
    navigationMenu.setActiveItem(normalized === 'structures' ? 'exported-structures' : normalized);
  }

  // 4. View-specific activation handlers
  if (normalized === 'structures') {
    savedStructuresUI.exitStructureSelectionMode();
    savedStructuresUI.renderExportedStructuresList();
  } else if (normalized === 'settings') {
    settingsModal.syncSettingsUI();
  } else if (normalized === 'home') {
    detectedWorldsUI.exitSelectionMode();
  }

  if (window.updateBackPressState) window.updateBackPressState();
}

// 6. Side Drawer Navigation Menu
const navigationMenu = initNavigationMenu({
  onBeforeOpen: () => {
    detectedWorldsUI.closeWorldDetailModal();
    detectedWorldsUI.exitSelectionMode();
    savedStructuresUI.exitStructureSelectionMode();
  },
  onSelectView: (viewName) => {
    switchView(viewName);
  }
});

// Export setDetectedWorldsState for external access if needed
export const setDetectedWorldsState = detectedWorldsUI.setDetectedWorldsState;

// =========================================================================
// Android Hardware Back-Button & Back-Press State Interception
// =========================================================================

window.updateBackPressState = function() {
  if (!isNativeAvailable()) return;

  const isInGame = structureWorldGame && structureWorldGame.isInGame;
  const isConfirmOpen = isMinecraftConfirmOpen();
  const hasModalOpen = !!document.querySelector('.modal.open, .modal-backdrop.open');
  const isMenuOpen = navigationMenu.isOpen();
  const isSelectionActive = detectedWorldsUI.isSelectionModeActive() || savedStructuresUI.isSelectionModeActive();
  const isNotOnHome = currentView !== 'home';

  const shouldIntercept = !ageGate.isOpen() && !!(isInGame || isConfirmOpen || coinStore.isOpen() || legalInfo.isOpen() || isSelectionActive || hasModalOpen || isMenuOpen || isNotOnHome);
  try {
    setNativeBackPressIntercepted(shouldIntercept);
  } catch (e) {
    // Ignore native bridge errors during shutdown
  }
};

window.handleAndroidBackPress = function() {
  if (ageGate.isOpen()) return true;
  if (legalInfo.isOpen()) { legalInfo.close(); return true; }
  if (coinStore.isOpen()) {
    coinStore.close();
    return true;
  }
  // 0. If Minecraft confirmation dialog is open, close it
  if (isMinecraftConfirmOpen()) {
    closeMinecraftConfirm();
    window.updateBackPressState();
    return true;
  }

  // 1. If inside 3D Game / Structure Preview, return to menu
  if (structureWorldGame && structureWorldGame.isInGame) {
    structureWorldGame.handleBackPress();
    window.updateBackPressState();
    return true;
  }

  // 2. If world selection mode is active on Home, exit selection
  if (detectedWorldsUI.isSelectionModeActive()) {
    detectedWorldsUI.exitSelectionMode();
    window.updateBackPressState();
    return true;
  }

  // 3. If structure selection mode is active on Structures page, exit selection
  if (savedStructuresUI.isSelectionModeActive()) {
    savedStructuresUI.exitStructureSelectionMode();
    window.updateBackPressState();
    return true;
  }

  // 4. If world detail modal is open, close it
  if (detectedWorldsUI.isDetailModalOpen()) {
    detectedWorldsUI.closeWorldDetailModal();
    window.updateBackPressState();
    return true;
  }

  // 5. If import modal is open, close it
  if (importModal.isOpen()) {
    importModal.closeImportModal();
    window.updateBackPressState();
    return true;
  }

  // 6. If grant access or legal doc modals are open, close them
  if (legalTutorialModals.isGrantAccessOpen()) {
    legalTutorialModals.closeGrantAccessModal();
    window.updateBackPressState();
    return true;
  }
  if (legalTutorialModals.isLegalDocOpen()) {
    legalTutorialModals.closeLegalDocModal();
    window.updateBackPressState();
    return true;
  }

  // 7. If first-launch support dialog is open, close it
  if (firstLaunchSupportModal.isOpen()) {
    firstLaunchSupportModal.closeModal();
    window.updateBackPressState();
    return true;
  }

  // 8. If side navigation drawer is open, close it
  if (navigationMenu.isOpen()) {
    navigationMenu.closeMenu();
    window.updateBackPressState();
    return true;
  }

  // 9. If on a subpage (Exported Structures, Settings, Tutorials), back button takes user directly to Home page!
  if (currentView !== 'home') {
    switchView('home');
    return true;
  }

  // Otherwise, already on home screen with nothing overlaying
  window.updateBackPressState();
  return false;
};

// Document-wide click listener to keep back-press state synced
document.addEventListener('click', () => {
  setTimeout(() => {
    if (window.updateBackPressState) window.updateBackPressState();
  }, 100);
});

// Keyboard Escape listener
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    window.handleAndroidBackPress();
  }
});

// Real-time synchronization for Shizuku & Minecraft worlds
export async function refreshDetectedWorldsRealtime() {
  const details = await getNativeShizukuDetails();
  if (details.running && details.authorized) {
    const res = await syncNativeShizukuWorlds();
    if (res && res.success && Array.isArray(res.worlds) && res.worlds.length > 0) {
      detectedWorldsUI.renderDetectedMinecraftWorlds(res.worlds);
      return true;
    } else {
      detectedWorldsUI.setDetectedWorldsState('empty');
      return false;
    }
  } else if (details.running && !details.authorized) {
    detectedWorldsUI.setDetectedWorldsState('need_permission');
    return false;
  } else {
    detectedWorldsUI.setDetectedWorldsState('empty');
    return false;
  }
}

// Native bridge event: triggered when user allows/denies Shizuku permission dialog
window.onShizukuPermissionResult = async (granted) => {
  console.log('Native onShizukuPermissionResult received:', granted);
  await legalTutorialModals.checkShizukuConnection();
  if (granted) {
    legalTutorialModals.closeGrantAccessModal();
    const loaded = await refreshDetectedWorldsRealtime();
    if (loaded) {
      showMinecraftToast('Access Granted', 'Minecraft worlds loaded in real time!', '📂');
    }
  } else {
    showMinecraftToast('Permission Required', 'Shizuku authorization is required to access worlds.', '⚠️');
  }
};

// Native bridge event: triggered when Shizuku service starts or disconnects
window.onShizukuStatusChanged = async () => {
  console.log('Native onShizukuStatusChanged received');
  await legalTutorialModals.checkShizukuConnection();
  await refreshDetectedWorldsRealtime();
};

// Initial world list render & default Home view activation
switchView('home');
detectedWorldsUI.loadAndRenderImportedWorlds();
refreshDetectedWorldsRealtime();

// Trigger one-time support & community welcome dialog for first-time players
firstLaunchSupportModal.checkFirstTimeLaunch();

console.log('StructureWorld Initialized Cleanly with Modular Architecture');
