/**
 * =========================================================================================
 * StructureWorld - First-Launch Support & Community Onboarding Modal
 * 
 * Developer: Manish aka Max
 * Displays a one-time welcome dialog to new players advising them to join the Discord server
 * for help, support, and bug reporting on any topic.
 * =========================================================================================
 */

const STORAGE_KEY = 'structureworld_support_notice_seen';

export function initFirstLaunchSupportModal() {
  const modal = document.getElementById('first-launch-support-modal');
  const backdrop = document.getElementById('first-launch-support-backdrop');
  const closeBtn = document.getElementById('first-launch-close-btn');
  const dismissBtn = document.getElementById('first-launch-dismiss-btn');
  const discordLinkBtn = document.getElementById('first-launch-discord-link-btn');

  function markSeen() {
    try {
      localStorage.setItem(STORAGE_KEY, 'true');
    } catch (e) {
      console.warn('Unable to persist first-launch support state to localStorage:', e);
    }
  }

  function hasSeen() {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true';
    } catch (e) {
      return false;
    }
  }

  function openModal() {
    if (modal && backdrop) {
      modal.classList.add('open');
      backdrop.classList.add('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  function closeModal() {
    markSeen();
    if (modal && backdrop) {
      modal.classList.remove('open');
      backdrop.classList.remove('open');
    }
    if (window.updateBackPressState) window.updateBackPressState();
  }

  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (dismissBtn) dismissBtn.addEventListener('click', closeModal);
  if (backdrop) backdrop.addEventListener('click', closeModal);

  if (discordLinkBtn) {
    discordLinkBtn.addEventListener('click', () => {
      // Mark as seen and close modal when clicking to join discord
      closeModal();
    });
  }

  // Check if first-launch and trigger once gently after screen load
  function checkFirstTimeLaunch() {
    if (!hasSeen()) {
      setTimeout(() => {
        openModal();
      }, 700);
    }
  }

  return {
    checkFirstTimeLaunch,
    openModal,
    closeModal,
    isOpen: () => modal ? modal.classList.contains('open') : false
  };
}
