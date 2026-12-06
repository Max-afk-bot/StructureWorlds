/**
 * =========================================================================================
 * StructureWorld - Toast & Confirmation Dialog Manager
 * 
 * Developer: Manish aka Max
 * Minecraft-themed in-game notification toasts and custom modal confirmation dialogs.
 * =========================================================================================
 */

let mcToastTimeout = null;
let onMcConfirmCallback = null;
let onMcCancelCallback = null;

export function showMinecraftToast(title, message, icon = '✨') {
  const mcToast = document.getElementById('mc-toast');
  const mcToastTitle = document.getElementById('mc-toast-title');
  const mcToastDesc = document.getElementById('mc-toast-desc');
  const mcToastIcon = document.getElementById('mc-toast-icon');

  if (!mcToast || !mcToastTitle || !mcToastDesc) return;
  if (mcToastTimeout) clearTimeout(mcToastTimeout);

  mcToastTitle.textContent = title || 'Notification';
  mcToastDesc.textContent = message || '';
  if (mcToastIcon) mcToastIcon.textContent = icon;

  mcToast.classList.add('show');

  mcToastTimeout = setTimeout(() => {
    mcToast.classList.remove('show');
  }, 3500);
}

export function showMinecraftConfirm(title, message, onConfirm, onCancel = null, icon = '⚠️') {
  const mcConfirmModal = document.getElementById('mc-confirm-modal');
  const mcConfirmBackdrop = document.getElementById('mc-confirm-backdrop');
  const mcConfirmTitle = document.getElementById('mc-confirm-title');
  const mcConfirmMessage = document.getElementById('mc-confirm-message');
  const mcConfirmIcon = document.getElementById('mc-confirm-icon');

  if (!mcConfirmModal || !mcConfirmBackdrop) {
    if (window.confirm(message)) {
      if (onConfirm) onConfirm();
    } else if (onCancel) {
      onCancel();
    }
    return;
  }

  onMcConfirmCallback = onConfirm;
  onMcCancelCallback = onCancel;

  if (mcConfirmTitle) mcConfirmTitle.textContent = title || 'Confirm Action';
  if (mcConfirmMessage) mcConfirmMessage.textContent = message || '';
  if (mcConfirmIcon) mcConfirmIcon.textContent = icon;

  mcConfirmModal.classList.add('open');
  mcConfirmBackdrop.classList.add('open');

  if (window.updateBackPressState) window.updateBackPressState();
}

export function closeMinecraftConfirm() {
  const mcConfirmModal = document.getElementById('mc-confirm-modal');
  const mcConfirmBackdrop = document.getElementById('mc-confirm-backdrop');

  if (mcConfirmModal && mcConfirmBackdrop) {
    mcConfirmModal.classList.remove('open');
    mcConfirmBackdrop.classList.remove('open');
  }
  if (window.updateBackPressState) window.updateBackPressState();
}

export function isMinecraftConfirmOpen() {
  const mcConfirmModal = document.getElementById('mc-confirm-modal');
  return mcConfirmModal ? mcConfirmModal.classList.contains('open') : false;
}

export function initToastManager() {
  window.showMinecraftToast = showMinecraftToast;
  window.showMinecraftConfirm = showMinecraftConfirm;

  const mcConfirmOkBtn = document.getElementById('mc-confirm-ok-btn');
  const mcConfirmCancelBtn = document.getElementById('mc-confirm-cancel-btn');
  const mcConfirmCloseBtn = document.getElementById('mc-confirm-close-btn');
  const mcConfirmBackdrop = document.getElementById('mc-confirm-backdrop');

  if (mcConfirmOkBtn) {
    mcConfirmOkBtn.addEventListener('click', () => {
      closeMinecraftConfirm();
      if (typeof onMcConfirmCallback === 'function') {
        const cb = onMcConfirmCallback;
        onMcConfirmCallback = null;
        cb();
      }
    });
  }

  if (mcConfirmCancelBtn) {
    mcConfirmCancelBtn.addEventListener('click', () => {
      closeMinecraftConfirm();
      if (typeof onMcCancelCallback === 'function') {
        const cb = onMcCancelCallback;
        onMcCancelCallback = null;
        cb();
      }
    });
  }

  if (mcConfirmCloseBtn) {
    mcConfirmCloseBtn.addEventListener('click', () => {
      closeMinecraftConfirm();
      if (typeof onMcCancelCallback === 'function') {
        const cb = onMcCancelCallback;
        onMcCancelCallback = null;
        cb();
      }
    });
  }

  if (mcConfirmBackdrop) {
    mcConfirmBackdrop.addEventListener('click', () => {
      closeMinecraftConfirm();
      if (typeof onMcCancelCallback === 'function') {
        const cb = onMcCancelCallback;
        onMcCancelCallback = null;
        cb();
      }
    });
  }
}
