/**
 * =========================================================================================
 * StructureWorld - Settings Modal Manager
 * 
 * Developer: Manish aka Max
 * Manages player controls, graphics settings (render distance, FOV, coordinates, FPS),
 * and Shizuku / SAF access status checks.
 * =========================================================================================
 */

import { loadSettings, saveSettings } from '../storage/settingsManager.js';
import { getNativeShizukuDetails } from '../bridge/androidBridge.js';
import { showMinecraftToast, showMinecraftConfirm } from './toastManager.js';

export function initSettingsModal({ onOpenGrantAccess, onOpenLegalDoc }) {
  const appSettingsModal = document.getElementById('app-settings-modal');
  const appSettingsBackdrop = document.getElementById('app-settings-backdrop');
  const closeAppSettingsBtn = document.getElementById('close-app-settings-btn');
  const saveAppSettingsBtn = document.getElementById('save-app-settings-btn');

  const appRenderDistSelector = document.getElementById('app-render-dist-selector');
  const appSpeedSelector = document.getElementById('app-speed-selector');
  const appFovSelector = document.getElementById('app-fov-selector');
  const appToggleCoords = document.getElementById('app-toggle-coords-checkbox');
  const appToggleFps = document.getElementById('app-toggle-fps-checkbox');
  const appToggleFog = document.getElementById('app-toggle-fog-checkbox');
  const appToggleFullbright = document.getElementById('app-toggle-fullbright-checkbox');

  const settingsAccessStatusBadge = document.getElementById('settings-access-status-badge');
  const settingsAccessDesc = document.getElementById('settings-access-desc');
  const checkWorldsAccessBtn = document.getElementById('check-worlds-access-btn');
  const settingsGrantAccessLinkBtn = document.getElementById('settings-grant-access-link-btn');
  const openTermsPrivacyBtn = document.getElementById('open-terms-privacy-btn');

  let currentAppSettings = loadSettings();

  async function updateSettingsAccessStatusUI() {
    const details = await getNativeShizukuDetails();
    const isGranted = details.running && details.authorized;

    if (settingsAccessStatusBadge) {
      if (isGranted) {
        settingsAccessStatusBadge.textContent = '✓ Access Granted';
        settingsAccessStatusBadge.className = 'access-status-badge granted';
        if (settingsAccessDesc) {
          settingsAccessDesc.textContent = 'Minecraft world folder access is connected. Detected worlds can be loaded.';
        }
      } else {
        settingsAccessStatusBadge.textContent = 'Permission Required';
        settingsAccessStatusBadge.className = 'access-status-badge need-perm';
        if (settingsAccessDesc) {
          settingsAccessDesc.textContent = 'Minecraft world folder access is required. Use Shizuku to grant permission.';
        }
      }
    }
  }

  function syncSettingsUI() {
    currentAppSettings = loadSettings();
    updateSettingsAccessStatusUI();

    const renderDistEl = appRenderDistSelector || document.getElementById('app-render-distance-selector');
    if (renderDistEl) {
      const btns = renderDistEl.querySelectorAll('.setting-choice-btn');
      btns.forEach((btn) => {
        const dist = parseInt(btn.getAttribute('data-dist') || '5', 10);
        btn.classList.toggle('active', dist === currentAppSettings.renderDistance);
      });
    }

    if (appSpeedSelector) {
      const btns = appSpeedSelector.querySelectorAll('.setting-choice-btn');
      btns.forEach((btn) => {
        const spd = parseFloat(btn.getAttribute('data-speed') || '14');
        btn.classList.toggle('active', spd === currentAppSettings.speed);
      });
    }

    if (appFovSelector) {
      const btns = appFovSelector.querySelectorAll('.setting-choice-btn');
      btns.forEach((btn) => {
        const fov = parseInt(btn.getAttribute('data-fov') || '70', 10);
        btn.classList.toggle('active', fov === currentAppSettings.fov);
      });
    }

    if (appToggleCoords) {
      appToggleCoords.checked = currentAppSettings.showCoords !== false;
    }
    if (appToggleFps) {
      appToggleFps.checked = currentAppSettings.showFps !== false;
    }
    if (appToggleFog) {
      appToggleFog.checked = currentAppSettings.fogEnabled !== false;
    }
    if (appToggleFullbright) {
      appToggleFullbright.checked = Boolean(currentAppSettings.fullbright === true);
    }
  }

  function openAppSettingsModal() {
    syncSettingsUI();

    if (appSettingsModal && appSettingsBackdrop) {
      appSettingsModal.classList.add('open');
      appSettingsBackdrop.classList.add('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function closeAppSettingsModal() {
    if (appSettingsModal && appSettingsBackdrop) {
      appSettingsModal.classList.remove('open');
      appSettingsBackdrop.classList.remove('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  if (closeAppSettingsBtn) closeAppSettingsBtn.addEventListener('click', closeAppSettingsModal);
  if (appSettingsBackdrop) appSettingsBackdrop.addEventListener('click', closeAppSettingsModal);

  if (saveAppSettingsBtn) {
    saveAppSettingsBtn.addEventListener('click', () => {
      saveSettings(currentAppSettings);
      closeAppSettingsModal();
    });
  }

  const renderDistEl = appRenderDistSelector || document.getElementById('app-render-distance-selector');
  if (renderDistEl) {
    const btns = renderDistEl.querySelectorAll('.setting-choice-btn');
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        btns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        currentAppSettings.renderDistance = parseInt(btn.getAttribute('data-dist') || '5', 10);
        saveSettings(currentAppSettings);
      });
    });
  }

  if (appSpeedSelector) {
    const btns = appSpeedSelector.querySelectorAll('.setting-choice-btn');
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        btns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        currentAppSettings.speed = parseFloat(btn.getAttribute('data-speed') || '14');
        saveSettings(currentAppSettings);
      });
    });
  }

  if (appFovSelector) {
    const btns = appFovSelector.querySelectorAll('.setting-choice-btn');
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        btns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        currentAppSettings.fov = parseInt(btn.getAttribute('data-fov') || '70', 10);
        saveSettings(currentAppSettings);
      });
    });
  }

  if (appToggleCoords) {
    appToggleCoords.addEventListener('change', (e) => {
      currentAppSettings.showCoords = e.target.checked;
      saveSettings(currentAppSettings);
    });
  }

  if (appToggleFps) {
    appToggleFps.addEventListener('change', (e) => {
      currentAppSettings.showFps = e.target.checked;
      saveSettings(currentAppSettings);
    });
  }

  if (appToggleFog) {
    appToggleFog.addEventListener('change', (e) => {
      currentAppSettings.fogEnabled = e.target.checked;
      saveSettings(currentAppSettings);
    });
  }

  if (appToggleFullbright) {
    appToggleFullbright.addEventListener('change', (e) => {
      currentAppSettings.fullbright = e.target.checked;
      saveSettings(currentAppSettings);
    });
  }

  if (checkWorldsAccessBtn) {
    checkWorldsAccessBtn.addEventListener('click', async () => {
      updateSettingsAccessStatusUI();
      const details = await getNativeShizukuDetails();
    const isGranted = details.running && details.authorized;

      if (isGranted) {
        showMinecraftToast('Access Verified', '✓ Minecraft world folder access is active and verified!', '🛡️');
      } else {
        showMinecraftConfirm(
          'Permission Needed',
          'Minecraft world access is currently restricted. Open the Grant Access guide now?',
          () => {
            closeAppSettingsModal();
            if (typeof onOpenGrantAccess === 'function') onOpenGrantAccess();
          },
          null,
          '⚠️'
        );
      }
    });
  }

  if (settingsGrantAccessLinkBtn) {
    settingsGrantAccessLinkBtn.addEventListener('click', () => {
      closeAppSettingsModal();
      if (typeof onOpenGrantAccess === 'function') onOpenGrantAccess();
    });
  }

  if (openTermsPrivacyBtn) {
    openTermsPrivacyBtn.addEventListener('click', () => {
      if (typeof onOpenLegalDoc === 'function') onOpenLegalDoc();
    });
  }

  return {
    syncSettingsUI,
    openAppSettingsModal,
    closeAppSettingsModal,
    isOpen: () => appSettingsModal ? appSettingsModal.classList.contains('open') : false
  };
}
