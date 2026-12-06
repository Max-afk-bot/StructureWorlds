/**
 * =========================================================================================
 * StructureWorld - Legal, Tutorials & Grant Access Modals
 * 
 * Developer: Manish aka Max
 * Manages official tutorial video walkthroughs, offline step-by-step instructions,
 * Shizuku connection checks, and Terms of Service & Privacy Policy document viewers.
 * =========================================================================================
 */

import { 
  getNativeShizukuDetails, 
  checkNativeShizukuStatus, 
  requestNativeShizukuPermission, 
  openNativeShizukuApp, 
  syncNativeShizukuWorlds 
} from '../bridge/androidBridge.js';
import { showMinecraftToast } from './toastManager.js';
import { initTutorialVideos } from './tutorialVideos.js';

export function initLegalAndTutorialModals({ onShizukuWorldsSynced }) {
  initTutorialVideos().catch(error => showMinecraftToast('Video unavailable', error.message, '⚠️'));
  // Grant Access Elements
  const grantAccessBtn = document.getElementById('grant-access-btn');
  const grantAccessModal = document.getElementById('grant-access-modal');
  const grantModalBackdrop = document.getElementById('grant-modal-backdrop');
  const closeGrantModalBtn = document.getElementById('close-grant-modal-btn');
  const offlineInstructionsBtn = document.getElementById('offline-instructions-btn');
  const backToVideoBtn = document.getElementById('back-to-video-btn');
  const closeInstructionsBtn = document.getElementById('close-instructions-btn');
  const grantViewVideo = document.getElementById('grant-view-video');
  const grantViewInstructions = document.getElementById('grant-view-instructions');

  const tutorialOnlinePlayer = document.getElementById('tutorial-online-player');
  const tutorialOfflineNotice = document.getElementById('tutorial-offline-notice');

  const shizukuGrantAccessBtn = document.getElementById('shizuku-grant-access-btn');
  const shizukuNotConnectedMsg = document.getElementById('shizuku-not-connected-msg');
  const shizukuLoadingContainer = document.getElementById('shizuku-loading-container');
  const shizukuProgressFill = document.getElementById('shizuku-progress-fill');
  const shizukuProgressMsg = document.getElementById('shizuku-progress-msg');
  const shizukuConnectionStatus = document.getElementById('shizuku-connection-status');
  const noteWatchVideoBtn = document.getElementById('note-watch-video-btn');

  // Tutorials Modal Elements
  const tutorialsModal = document.getElementById('tutorials-modal');
  const tutorialsBackdrop = document.getElementById('tutorials-backdrop');
  const closeTutorialsModalBtn = document.getElementById('close-tutorials-modal-btn');
  const closeTutorialsBtn = document.getElementById('close-tutorials-btn');

  // Legal Doc Modal Elements
  const legalDocModal = document.getElementById('legal-doc-modal');
  const legalDocBackdrop = document.getElementById('legal-doc-backdrop');
  const closeLegalDocBtn = document.getElementById('close-legal-doc-btn');
  const legalFooterCloseBtn = document.getElementById('legal-footer-close-btn');

  function showStatusError(heading, message) {
    if (shizukuNotConnectedMsg) {
      const headingEl = shizukuNotConnectedMsg.querySelector('.status-heading');
      const subEl = shizukuNotConnectedMsg.querySelector('.status-sub');
      if (headingEl) headingEl.textContent = heading;
      if (subEl) subEl.textContent = message;
      shizukuNotConnectedMsg.style.display = 'flex';
    }
    if (shizukuLoadingContainer) shizukuLoadingContainer.style.display = 'none';
  }

  function hideStatusError() {
    if (shizukuNotConnectedMsg) shizukuNotConnectedMsg.style.display = 'none';
  }

  function showStatusLoading(message) {
    if (shizukuLoadingContainer) {
      if (shizukuProgressMsg) shizukuProgressMsg.textContent = message;
      if (shizukuProgressFill) shizukuProgressFill.style.width = '60%';
      shizukuLoadingContainer.style.display = 'flex';
    }
    if (shizukuNotConnectedMsg) shizukuNotConnectedMsg.style.display = 'none';
  }

  function hideStatusLoading() {
    if (shizukuLoadingContainer) shizukuLoadingContainer.style.display = 'none';
  }

  async function checkShizukuConnection() {
    const details = await getNativeShizukuDetails();
    if (!shizukuConnectionStatus) return details.running && details.authorized;

    if (!details.installed) {
      shizukuConnectionStatus.textContent = 'Not Installed';
      shizukuConnectionStatus.className = 'shizuku-status-val disconnected';
      if (shizukuGrantAccessBtn) {
        const btnText = shizukuGrantAccessBtn.querySelector('.btn-text');
        if (btnText) btnText.textContent = 'Install Shizuku App';
      }
      return false;
    }

    if (!details.running) {
      shizukuConnectionStatus.textContent = 'Service Not Running';
      shizukuConnectionStatus.className = 'shizuku-status-val disconnected';
      if (shizukuGrantAccessBtn) {
        const btnText = shizukuGrantAccessBtn.querySelector('.btn-text');
        if (btnText) btnText.textContent = 'Start Shizuku First';
      }
      return false;
    }

    if (!details.authorized) {
      shizukuConnectionStatus.textContent = 'Needs Permission';
      shizukuConnectionStatus.className = 'shizuku-status-val warning';
      if (shizukuGrantAccessBtn) {
        const btnText = shizukuGrantAccessBtn.querySelector('.btn-text');
        if (btnText) btnText.textContent = 'Authorize in Shizuku';
      }
      return false;
    }

    // Both running and authorized!
    shizukuConnectionStatus.textContent = 'Connected & Authorized';
    shizukuConnectionStatus.className = 'shizuku-status-val connected';
    if (shizukuGrantAccessBtn) {
      const btnText = shizukuGrantAccessBtn.querySelector('.btn-text');
      if (btnText) btnText.textContent = 'Sync Minecraft Worlds';
    }
    return true;
  }

  function showGrantModalView(viewName) {
    if (viewName === 'instructions') {
      if (grantViewVideo) grantViewVideo.style.display = 'none';
      if (grantViewInstructions) grantViewInstructions.style.display = 'block';
      checkShizukuConnection();
    } else {
      if (grantViewVideo) grantViewVideo.style.display = 'block';
      if (grantViewInstructions) grantViewInstructions.style.display = 'none';
    }
  }

  function updateTutorialVideoNetworkStatus() {
    const isOnline = navigator.onLine;
    if (tutorialOnlinePlayer && tutorialOfflineNotice) {
      if (isOnline) {
        tutorialOnlinePlayer.style.display = 'block';
        tutorialOfflineNotice.style.display = 'none';
      } else {
        tutorialOnlinePlayer.style.display = 'none';
        tutorialOfflineNotice.style.display = 'flex';
      }
    }
  }

  function openGrantAccessModal(defaultView = 'instructions') {
    showGrantModalView(defaultView);
    updateTutorialVideoNetworkStatus();
    hideStatusError();
    hideStatusLoading();
    if (grantAccessModal && grantModalBackdrop) {
      grantAccessModal.classList.add('open');
      grantModalBackdrop.classList.add('open');
    }
    checkShizukuConnection();
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function closeGrantAccessModal() {
    if (grantAccessModal && grantModalBackdrop) {
      grantAccessModal.classList.remove('open');
      grantModalBackdrop.classList.remove('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  if (grantAccessBtn) grantAccessBtn.addEventListener('click', openGrantAccessModal);
  if (closeGrantModalBtn) closeGrantModalBtn.addEventListener('click', closeGrantAccessModal);
  if (closeInstructionsBtn) closeInstructionsBtn.addEventListener('click', closeGrantAccessModal);
  if (grantModalBackdrop) grantModalBackdrop.addEventListener('click', closeGrantAccessModal);

  window.addEventListener('online', updateTutorialVideoNetworkStatus);
  window.addEventListener('offline', updateTutorialVideoNetworkStatus);

  if (offlineInstructionsBtn) {
    offlineInstructionsBtn.addEventListener('click', () => {
      showGrantModalView('instructions');
    });
  }

  if (backToVideoBtn) {
    backToVideoBtn.addEventListener('click', () => {
      showGrantModalView('video');
    });
  }

  if (noteWatchVideoBtn) {
    noteWatchVideoBtn.addEventListener('click', () => {
      showGrantModalView('video');
    });
  }

  if (shizukuGrantAccessBtn) {
    shizukuGrantAccessBtn.addEventListener('click', async () => {
      try {
        const details = await getNativeShizukuDetails();

        // Case 1: Shizuku is not installed
        if (!details.installed) {
          await openNativeShizukuApp();
          showStatusError('Shizuku Not Installed', 'Please install the Shizuku app first to access Android/data Minecraft worlds.');
          return;
        }

        // Case 2: Shizuku service is not running
        if (!details.running) {
          await openNativeShizukuApp();
          showStatusError(
            'Shizuku Service Not Running',
            'Shizuku is installed, but its background service is not started. Opening Shizuku app now: start it via Wireless Debugging or PC, then return here.'
          );
          checkShizukuConnection();
          return;
        }

        // Case 3: Shizuku service is running, but permission not granted
        if (!details.authorized) {
          hideStatusError();
          showStatusLoading('Requesting permission from Shizuku...');
          const requested = await requestNativeShizukuPermission();
          if (requested) {
            showStatusError(
              'Permission Prompt Displayed',
              'Please tap "Allow" or "Always allow" on the Shizuku popup prompt on your screen to authorize StructureWorld.'
            );
          } else {
            showStatusError(
              'Authorization Needed',
              'Please open Shizuku > Authorized Applications and enable StructureWorld.'
            );
          }
          checkShizukuConnection();
          return;
        }

        // Case 4: Running AND authorized - REAL-TIME SCAN
        hideStatusError();
        showStatusLoading('Scanning /Android/data/com.mojang.minecraftpe/...');

        const result = await syncNativeShizukuWorlds();
        hideStatusLoading();

        if (result && result.success) {
          const count = result.worlds ? result.worlds.length : 0;
          if (count > 0) {
            closeGrantAccessModal();
            if (typeof onShizukuWorldsSynced === 'function') {
              await onShizukuWorldsSynced(result.worlds);
            }
            showMinecraftToast('Worlds Detected', `Found and added ${count} Minecraft world(s)!`, '📂');
          } else {
            showStatusError(
              '0 Worlds Found',
              'Connected to Minecraft data folder successfully, but 0 worlds were found. If you have worlds in Minecraft, make sure Minecraft Settings > Storage is set to "External", not "Application".'
            );
          }
        } else {
          showStatusError(
            'Sync Failed',
            result && result.message ? result.message : 'Could not read Minecraft worlds. Ensure Minecraft Bedrock is installed.'
          );
        }
      } catch (err) {
        hideStatusLoading();
        showStatusError('Error', err && err.message ? err.message : 'Failed to scan worlds.');
      }
    });
  }

  function openTutorialsModal() {
    if (tutorialsModal && tutorialsBackdrop) {
      tutorialsModal.classList.add('open');
      tutorialsBackdrop.classList.add('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function closeTutorialsModal() {
    if (tutorialsModal && tutorialsBackdrop) {
      tutorialsModal.classList.remove('open');
      tutorialsBackdrop.classList.remove('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  if (closeTutorialsModalBtn) closeTutorialsModalBtn.addEventListener('click', closeTutorialsModal);
  if (closeTutorialsBtn) closeTutorialsBtn.addEventListener('click', closeTutorialsModal);
  if (tutorialsBackdrop) tutorialsBackdrop.addEventListener('click', closeTutorialsModal);

  function openLegalDocModal() {
    if (legalDocModal && legalDocBackdrop) {
      legalDocModal.classList.add('open');
      legalDocBackdrop.classList.add('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function closeLegalDocModal() {
    if (legalDocModal && legalDocBackdrop) {
      legalDocModal.classList.remove('open');
      legalDocBackdrop.classList.remove('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  if (closeLegalDocBtn) closeLegalDocBtn.addEventListener('click', closeLegalDocModal);
  if (legalFooterCloseBtn) legalFooterCloseBtn.addEventListener('click', closeLegalDocModal);
  if (legalDocBackdrop) legalDocBackdrop.addEventListener('click', closeLegalDocModal);

  return {
    openGrantAccessModal,
    closeGrantAccessModal,
    openTutorialsModal,
    closeTutorialsModal,
    openLegalDocModal,
    closeLegalDocModal,
    checkShizukuConnection,
    isGrantAccessOpen: () => grantAccessModal ? grantAccessModal.classList.contains('open') : false,
    isTutorialsOpen: () => tutorialsModal ? tutorialsModal.classList.contains('open') : false,
    isLegalDocOpen: () => legalDocModal ? legalDocModal.classList.contains('open') : false
  };
}
